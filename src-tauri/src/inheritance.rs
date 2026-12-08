use crate::models::{
    EffectiveRule, InheritanceReport, LayerSummary, NpmrcEntryKind, NpmrcLayerKind, OverriddenRule,
};
use crate::npmrc_parser::is_secret_key;
use crate::scanner::{
    clean_display_path, detect_global_npmrc_path, get_user_npmrc_path, load_npmrc_file_info,
    normalize_path_key,
};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

/// Resolves the effective npmrc configuration for `target_dir` following npm's
/// real precedence order (lowest to highest):
///   1. Global config (<prefix>/etc/npmrc)
///   2. User config (~/.npmrc)
///   3. Ancestor directory .npmrc files (from filesystem root down to parent of target_dir)
///   4. Project config (<target_dir>/.npmrc)
///   5. Environment variables (npm_config_* / NPM_CONFIG_*)
pub fn resolve_inheritance(target_dir: &Path) -> InheritanceReport {
    let target_canon = std::fs::canonicalize(target_dir).unwrap_or_else(|_| target_dir.to_path_buf());
    let user_npmrc = get_user_npmrc_path();
    let user_key = normalize_path_key(&user_npmrc);
    let global_npmrc = detect_global_npmrc_path();
    let global_key = global_npmrc.as_ref().map(|p| normalize_path_key(p));

    let mut ordered_sources: Vec<(NpmrcLayerKind, PathBuf)> = Vec::new();
    let mut seen_keys: HashSet<String> = HashSet::new();

    // 1. Global
    if let Some(ref gp) = global_npmrc {
        if gp.exists() {
            let gk = normalize_path_key(gp);
            seen_keys.insert(gk);
            ordered_sources.push((NpmrcLayerKind::Global, gp.clone()));
        }
    }

    // 2. User
    if user_npmrc.exists() && !seen_keys.contains(&user_key) {
        seen_keys.insert(user_key.clone());
        ordered_sources.push((NpmrcLayerKind::User, user_npmrc.clone()));
    }

    // 3. Ancestors from root down to immediate parent of target_dir
    let mut ancestors: Vec<PathBuf> = target_canon
        .ancestors()
        .skip(1) // skip target_dir itself
        .map(|p| p.to_path_buf())
        .collect();
    ancestors.reverse(); // root -> immediate parent

    for anc in ancestors {
        let candidate = anc.join(".npmrc");
        if candidate.exists() && candidate.is_file() {
            let k = normalize_path_key(&candidate);
            if !seen_keys.contains(&k) && Some(&k) != global_key.as_ref() && k != user_key {
                seen_keys.insert(k);
                ordered_sources.push((NpmrcLayerKind::Parent, candidate));
            }
        }
    }

    // 4. Project (target_dir/.npmrc)
    let project_npmrc = target_canon.join(".npmrc");
    if project_npmrc.exists() && project_npmrc.is_file() {
        let pk = normalize_path_key(&project_npmrc);
        if !seen_keys.contains(&pk) {
            seen_keys.insert(pk);
            ordered_sources.push((NpmrcLayerKind::Project, project_npmrc));
        }
    }

    let mut layers: Vec<LayerSummary> = Vec::new();
    let mut rule_map: HashMap<String, EffectiveRule> = HashMap::new();

    for (rank, (layer_kind, path)) in ordered_sources.into_iter().enumerate() {
        let info = load_npmrc_file_info(&path, layer_kind.clone(), vec![]);
        let mut active_count = 0usize;

        for entry in &info.entries {
            if entry.disabled || matches!(entry.kind, NpmrcEntryKind::Comment | NpmrcEntryKind::Blank) {
                continue;
            }
            let Some(ref raw_key) = entry.key else { continue };
            let val = entry.value.clone().unwrap_or_default();
            active_count += 1;

            let is_array = raw_key.ends_with("[]");
            let norm_key = raw_key.clone();

            if let Some(existing) = rule_map.get_mut(&norm_key) {
                if is_array {
                    existing.array_values.push(val.clone());
                    existing.value = existing.array_values.join(", ");
                    existing.source_path = info.path.clone();
                    existing.source_layer = layer_kind.clone();
                    existing.line_number = Some(entry.line_number);
                } else {
                    existing.overrides.push(OverriddenRule {
                        value: existing.value.clone(),
                        source_path: existing.source_path.clone(),
                        source_layer: existing.source_layer.clone(),
                        line_number: existing.line_number,
                    });
                    existing.value = val;
                    existing.source_path = info.path.clone();
                    existing.source_layer = layer_kind.clone();
                    existing.line_number = Some(entry.line_number);
                }
            } else {
                rule_map.insert(
                    norm_key.clone(),
                    EffectiveRule {
                        key: norm_key,
                        display_key: raw_key.clone(),
                        value: val.clone(),
                        source_path: info.path.clone(),
                        source_layer: layer_kind.clone(),
                        line_number: Some(entry.line_number),
                        is_secret: entry.is_secret,
                        is_array,
                        array_values: if is_array { vec![val] } else { vec![] },
                        overrides: vec![],
                    },
                );
            }
        }

        layers.push(LayerSummary {
            layer: layer_kind,
            path: info.path,
            exists: info.exists,
            rule_count: active_count,
            precedence_rank: rank + 1,
        });
    }

    // 5. Environment variables (npm_config_*)
    let env_rank = layers.len() + 1;
    let mut env_count = 0usize;
    let mut env_vars: Vec<(String, String)> = std::env::vars()
        .filter_map(|(k, v)| {
            let lower = k.to_lowercase();
            if let Some(rest) = lower.strip_prefix("npm_config_") {
                if !rest.is_empty() {
                    let normalized = rest.replace('_', "-");
                    return Some((normalized, v));
                }
            }
            None
        })
        .collect();
    env_vars.sort_by(|a, b| a.0.cmp(&b.0));

    for (key, val) in env_vars {
        env_count += 1;
        let secret = is_secret_key(&key, None);
        if let Some(existing) = rule_map.get_mut(&key) {
            existing.overrides.push(OverriddenRule {
                value: existing.value.clone(),
                source_path: existing.source_path.clone(),
                source_layer: existing.source_layer.clone(),
                line_number: existing.line_number,
            });
            existing.value = val;
            existing.source_path = format!("ENV: npm_config_{}", key.replace('-', "_"));
            existing.source_layer = NpmrcLayerKind::Env;
            existing.line_number = None;
        } else {
            rule_map.insert(
                key.clone(),
                EffectiveRule {
                    key: key.clone(),
                    display_key: key.clone(),
                    value: val,
                    source_path: format!("ENV: npm_config_{}", key.replace('-', "_")),
                    source_layer: NpmrcLayerKind::Env,
                    line_number: None,
                    is_secret: secret,
                    is_array: false,
                    array_values: vec![],
                    overrides: vec![],
                },
            );
        }
    }

    if env_count > 0 {
        layers.push(LayerSummary {
            layer: NpmrcLayerKind::Env,
            path: "Process Environment (npm_config_*)".to_string(),
            exists: true,
            rule_count: env_count,
            precedence_rank: env_rank,
        });
    }

    let mut effective_rules: Vec<EffectiveRule> = rule_map.into_values().collect();
    effective_rules.sort_by(|a, b| a.key.cmp(&b.key));

    InheritanceReport {
        target_dir: clean_display_path(&target_canon),
        layers,
        effective_rules,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn test_project_overrides_parent_rule() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let parent = std::env::temp_dir().join(format!("npmrc_inh_test_{}", nanos));
        let child = parent.join("subproject");
        fs::create_dir_all(&child).unwrap();

        fs::write(parent.join(".npmrc"), "save-exact=false\nloglevel=warn\n").unwrap();
        fs::write(child.join(".npmrc"), "save-exact=true\n").unwrap();

        let report = resolve_inheritance(&child);
        let save_exact = report
            .effective_rules
            .iter()
            .find(|r| r.key == "save-exact")
            .expect("save-exact rule should exist");

        assert_eq!(save_exact.value, "true");
        assert_eq!(save_exact.source_layer, NpmrcLayerKind::Project);
        assert!(save_exact
            .overrides
            .iter()
            .any(|o| o.source_layer == NpmrcLayerKind::Parent && o.value == "false"));

        let loglevel = report
            .effective_rules
            .iter()
            .find(|r| r.key == "loglevel")
            .expect("loglevel rule should inherit from parent");
        assert_eq!(loglevel.value, "warn");
        assert_eq!(loglevel.source_layer, NpmrcLayerKind::Parent);

        let _ = fs::remove_dir_all(&parent);
    }
}
