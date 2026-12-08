use crate::models::{
    DiagnosticFix, DiagnosticItem, InheritanceReport, NpmrcEntryKind, NpmrcFileInfo,
    NpmrcLayerKind,
};
use std::fs;
use std::path::{Path, PathBuf};

fn strip_protocol_for_auth(url: &str) -> Option<String> {
    let trimmed = url.trim();
    if let Some(rest) = trimmed.strip_prefix("https:") {
        Some(rest.to_string())
    } else if let Some(rest) = trimmed.strip_prefix("http:") {
        Some(rest.to_string())
    } else if trimmed.starts_with("//") {
        Some(trimmed.to_string())
    } else {
        None
    }
}

fn find_git_repo_root(start_dir: &Path) -> Option<PathBuf> {
    let mut cur = Some(start_dir);
    while let Some(dir) = cur {
        if dir.join(".git").exists() {
            return Some(dir.to_path_buf());
        }
        cur = dir.parent();
    }
    None
}

fn is_npmrc_gitignored(repo_root: &Path, file_dir: &Path) -> bool {
    let mut candidates = vec![repo_root.join(".gitignore")];
    if file_dir != repo_root {
        candidates.push(file_dir.join(".gitignore"));
    }

    for gi in candidates {
        if let Ok(content) = fs::read_to_string(&gi) {
            for line in content.lines() {
                let t = line.trim();
                if t.is_empty() || t.starts_with('#') || t.starts_with('!') {
                    continue;
                }
                let cleaned = t.trim_start_matches("./").trim_start_matches('/');
                if matches!(cleaned, ".npmrc" | "*.npmrc" | "**/.npmrc") {
                    return true;
                }
            }
        }
    }
    false
}

pub fn analyze_file(
    file: &NpmrcFileInfo,
    inheritance: Option<&InheritanceReport>,
) -> Vec<DiagnosticItem> {
    let mut items = Vec::new();
    if !file.exists {
        return items;
    }

    // Collect defined registry URLs (preserving trailing slash) from both current file & inheritance
    let mut registry_urls: Vec<String> = Vec::new();
    for entry in &file.entries {
        if entry.disabled {
            continue;
        }
        let is_reg_def = matches!(entry.kind, NpmrcEntryKind::ScopedRegistry)
            && entry.sub_key.as_deref() == Some("registry")
            || entry.key.as_deref() == Some("registry");
        if is_reg_def {
            if let Some(ref val) = entry.value {
                if let Some(norm) = strip_protocol_for_auth(val) {
                    registry_urls.push(norm);
                }
            }
        }
    }
    if let Some(inh) = inheritance {
        for rule in &inh.effective_rules {
            if rule.key == "registry" || rule.key.ends_with(":registry") {
                if let Some(norm) = strip_protocol_for_auth(&rule.value) {
                    if !registry_urls.iter().any(|u| u.eq_ignore_ascii_case(&norm)) {
                        registry_urls.push(norm);
                    }
                }
            }
        }
    }

    let mut has_hardcoded_secret = false;

    for entry in &file.entries {
        if entry.disabled || matches!(entry.kind, NpmrcEntryKind::Comment | NpmrcEntryKind::Blank) {
            continue;
        }
        let Some(ref key) = entry.key else { continue };
        let value = entry.value.as_deref().unwrap_or("");

        if entry.is_secret && !value.trim().is_empty() && entry.env_vars.is_empty() {
            has_hardcoded_secret = true;
        }

        // 1. Malformed protocol inside //host auth key (e.g. //https://npm.pkg.github.com/:_authToken)
        let lower_key = key.to_lowercase();
        if lower_key.starts_with("//https://") || lower_key.starts_with("//http://") {
            let fixed_key = if lower_key.starts_with("//https://") {
                format!("//{}", &key["//https://".len()..])
            } else {
                format!("//{}", &key["//http://".len()..])
            };
            items.push(DiagnosticItem {
                id: format!("malformed-proto-{}", entry.line_number),
                severity: "error".to_string(),
                code: "malformed_protocol".to_string(),
                line_number: Some(entry.line_number),
                detail: Some(fixed_key.clone()),
                fix: Some(DiagnosticFix {
                    kind: "replace_key".to_string(),
                    label_key: "diagnostics.fixRemoveProtocol".to_string(),
                    line_number: Some(entry.line_number),
                    new_key: Some(fixed_key),
                    target_path: None,
                }),
            });
            continue;
        }

        // 2. Unscoped credentials (_authToken, _password, _auth without //host/)
        if matches!(
            lower_key.as_str(),
            "_authtoken" | "_password" | "_auth"
        ) {
            items.push(DiagnosticItem {
                id: format!("unscoped-auth-{}", entry.line_number),
                severity: "warning".to_string(),
                code: "unscoped_credential".to_string(),
                line_number: Some(entry.line_number),
                detail: Some(key.clone()),
                fix: None,
            });
        }

        // 3. Trailing slash mismatch between registry= / @scope:registry= and //host/path/:_authToken
        if entry.kind == NpmrcEntryKind::RegistryAuth {
            if let Some(ref prefix) = entry.registry_prefix {
                let prefix_no_slash = prefix.trim_end_matches('/');
                for reg_url in &registry_urls {
                    let reg_no_slash = reg_url.trim_end_matches('/');
                    if prefix_no_slash.eq_ignore_ascii_case(reg_no_slash) {
                        let prefix_has_slash = prefix.ends_with('/');
                        let reg_has_slash = reg_url.ends_with('/');
                        if prefix_has_slash != reg_has_slash {
                            if let Some(ref sub_key) = entry.sub_key {
                                let aligned_prefix = if reg_has_slash {
                                    format!("{}/", prefix_no_slash)
                                } else {
                                    prefix_no_slash.to_string()
                                };
                                let new_key = format!("{}:{}", aligned_prefix, sub_key);
                                items.push(DiagnosticItem {
                                    id: format!("slash-mismatch-{}", entry.line_number),
                                    severity: "warning".to_string(),
                                    code: "trailing_slash_mismatch".to_string(),
                                    line_number: Some(entry.line_number),
                                    detail: Some(reg_url.clone()),
                                    fix: Some(DiagnosticFix {
                                        kind: "replace_key".to_string(),
                                        label_key: "diagnostics.fixAlignSlash".to_string(),
                                        line_number: Some(entry.line_number),
                                        new_key: Some(new_key),
                                        target_path: None,
                                    }),
                                });
                                break;
                            }
                        }
                    }
                }
            }
        }

        // 4. Deprecated keys (informational, non-opinionated for legacy npm users)
        if matches!(
            lower_key.as_str(),
            "always-auth" | "email" | "msvs-version" | "python"
        ) {
            items.push(DiagnosticItem {
                id: format!("deprecated-{}", entry.line_number),
                severity: "info".to_string(),
                code: "deprecated_key".to_string(),
                line_number: Some(entry.line_number),
                detail: Some(key.clone()),
                fix: Some(DiagnosticFix {
                    kind: "delete_rule".to_string(),
                    label_key: "diagnostics.fixRemoveKey".to_string(),
                    line_number: Some(entry.line_number),
                    new_key: None,
                    target_path: None,
                }),
            });
        }
    }

    // 5. Git secret leak risk (only for project/parent files inside a git repo without .gitignore entry)
    if file.layer != NpmrcLayerKind::User && has_hardcoded_secret {
        let dir = Path::new(&file.directory);
        if let Some(repo_root) = find_git_repo_root(dir) {
            if !is_npmrc_gitignored(&repo_root, dir) {
                items.push(DiagnosticItem {
                    id: "git-secret-risk".to_string(),
                    severity: "warning".to_string(),
                    code: "git_secret_risk".to_string(),
                    line_number: None,
                    detail: Some(repo_root.to_string_lossy().to_string()),
                    fix: Some(DiagnosticFix {
                        kind: "add_to_gitignore".to_string(),
                        label_key: "diagnostics.fixAddGitignore".to_string(),
                        line_number: None,
                        new_key: None,
                        target_path: Some(repo_root.to_string_lossy().to_string()),
                    }),
                });
            }
        }
    }

    items
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scanner::load_npmrc_file_info;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn test_diagnostics_detects_protocol_slash_deprecated_and_git_risk() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("npmrc_diag_test_{}", nanos));
        fs::create_dir_all(root.join(".git")).unwrap();

        let npmrc_path = root.join(".npmrc");
        let content = concat!(
            "@myorg:registry=https://npm.pkg.github.com/\n",
            "//npm.pkg.github.com:_authToken=dummy_hardcoded_token\n",
            "//https://registry.npmjs.org/:_authToken=dummy2\n",
            "always-auth=true\n",
        );
        fs::write(&npmrc_path, content).unwrap();

        let file_info = load_npmrc_file_info(&npmrc_path, NpmrcLayerKind::Project, vec![]);
        let diags = analyze_file(&file_info, None);

        assert!(diags.iter().any(|d| d.code == "trailing_slash_mismatch"));
        assert!(diags.iter().any(|d| d.code == "malformed_protocol"));
        assert!(diags.iter().any(|d| d.code == "deprecated_key"));
        assert!(diags.iter().any(|d| d.code == "git_secret_risk"));

        let _ = fs::remove_dir_all(&root);
    }
}
