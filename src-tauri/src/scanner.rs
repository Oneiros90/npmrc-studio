use crate::config_store::{get_default_os_ignores, get_user_home_string};
use crate::models::{AppSettings, NpmrcEntryKind, NpmrcFileInfo, NpmrcLayerKind, ScanResult};
use crate::npmrc_parser::parse_npmrc;
use chrono::{DateTime, Utc};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

pub fn normalize_path_key(p: &Path) -> String {
    let canon = fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    let s = canon.to_string_lossy().to_string();
    // Strip Windows extended-length prefix \\?\ if present
    let cleaned = s.strip_prefix(r"\\?\").unwrap_or(&s).to_string();
    #[cfg(any(target_os = "windows", target_os = "macos"))]
    {
        cleaned.to_lowercase()
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        cleaned
    }
}

pub fn clean_display_path(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
}

pub fn build_ignore_set(settings: &AppSettings) -> HashSet<String> {
    let mut set = HashSet::new();
    if settings.use_default_os_ignores {
        for item in get_default_os_ignores() {
            set.insert(normalize_ignore_token(&item));
        }
    }
    for item in &settings.custom_ignores {
        let trimmed = item.trim();
        if !trimmed.is_empty() {
            set.insert(normalize_ignore_token(trimmed));
        }
    }
    set
}

fn normalize_ignore_token(token: &str) -> String {
    #[cfg(any(target_os = "windows", target_os = "macos"))]
    {
        token.to_lowercase()
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        token.to_string()
    }
}

pub fn is_dir_ignored(path: &Path, ignore_set: &HashSet<String>) -> bool {
    if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
        if ignore_set.contains(&normalize_ignore_token(name)) {
            return true;
        }
    }
    false
}

pub fn detect_global_npmrc_path() -> Option<PathBuf> {
    if let Ok(global_cfg) = std::env::var("NPM_CONFIG_GLOBALCONFIG") {
        let p = PathBuf::from(global_cfg);
        if p.exists() {
            return Some(p);
        }
    }

    #[cfg(target_os = "windows")]
    let npm_bin = "npm.cmd";
    #[cfg(not(target_os = "windows"))]
    let npm_bin = "npm";

    if let Ok(output) = crate::nvm::hidden_cmd(npm_bin)
        .args(["config", "get", "prefix"])
        .output()
    {
        if output.status.success() {
            let prefix = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !prefix.is_empty() && prefix != "undefined" {
                let candidate = PathBuf::from(prefix).join("etc").join("npmrc");
                return Some(candidate);
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            let p = PathBuf::from(appdata).join("npm").join("etc").join("npmrc");
            if p.exists() {
                return Some(p);
            }
        }
        let pf = PathBuf::from(r"C:\Program Files\nodejs\etc\npmrc");
        if pf.exists() {
            return Some(pf);
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        for candidate in ["/usr/local/etc/npmrc", "/opt/homebrew/etc/npmrc", "/etc/npmrc"] {
            let p = PathBuf::from(candidate);
            if p.exists() {
                return Some(p);
            }
        }
    }

    None
}

pub fn get_user_npmrc_path() -> PathBuf {
    if let Ok(user_cfg) = std::env::var("NPM_CONFIG_USERCONFIG") {
        if !user_cfg.trim().is_empty() {
            return PathBuf::from(user_cfg);
        }
    }
    dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join(".npmrc")
}

pub fn load_npmrc_file_info(
    path: &Path,
    layer: NpmrcLayerKind,
    workspace_ids: Vec<String>,
) -> NpmrcFileInfo {
    let display_path = clean_display_path(path);
    let directory = path
        .parent()
        .map(clean_display_path)
        .unwrap_or_default();

    if !path.exists() {
        return NpmrcFileInfo {
            path: display_path,
            directory,
            layer,
            workspace_ids,
            exists: false,
            readonly: false,
            managed_by_app: false,
            last_managed_at: None,
            size_bytes: 0,
            modified_at: None,
            entry_count: 0,
            secret_count: 0,
            raw_content: String::new(),
            entries: vec![],
        };
    }

    let meta = fs::metadata(path).ok();
    let readonly = meta
        .as_ref()
        .map(|m| m.permissions().readonly())
        .unwrap_or(false);
    let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
    let modified_at = meta
        .and_then(|m| m.modified().ok())
        .map(|t| {
            let dt: DateTime<Utc> = t.into();
            dt.to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
        });

    let raw_content = fs::read_to_string(path).unwrap_or_default();
    let parsed = parse_npmrc(&raw_content);
    let entry_count = parsed
        .entries
        .iter()
        .filter(|e| !e.disabled && !matches!(e.kind, NpmrcEntryKind::Comment | NpmrcEntryKind::Blank))
        .count();
    let secret_count = parsed
        .entries
        .iter()
        .filter(|e| !e.disabled && e.is_secret)
        .count();

    NpmrcFileInfo {
        path: display_path,
        directory,
        layer,
        workspace_ids,
        exists: true,
        readonly,
        managed_by_app: parsed.managed_by_app,
        last_managed_at: parsed.last_managed_at,
        size_bytes,
        modified_at,
        entry_count,
        secret_count,
        raw_content,
        entries: parsed.entries,
    }
}

pub fn scan_workspaces(settings: &AppSettings) -> ScanResult {
    let ignore_set = build_ignore_set(settings);
    let user_npmrc = get_user_npmrc_path();
    let user_npmrc_key = normalize_path_key(&user_npmrc);
    let global_npmrc = detect_global_npmrc_path();
    let global_npmrc_key = global_npmrc.as_ref().map(|p| normalize_path_key(p));

    // key -> (PathBuf, NpmrcLayerKind, Vec<workspace_id>)
    let mut discovered: HashMap<String, (PathBuf, NpmrcLayerKind, Vec<String>)> = HashMap::new();
    let mut scanned_directories = 0usize;
    let mut ignored_directories = 0usize;

    // Always include User ~/.npmrc (even if not yet created, mark it so user sees it!)
    discovered.insert(
        user_npmrc_key.clone(),
        (user_npmrc.clone(), NpmrcLayerKind::User, vec![]),
    );

    if let Some(ref gp) = global_npmrc {
        if gp.exists() {
            if let Some(ref gk) = global_npmrc_key {
                discovered
                    .entry(gk.clone())
                    .or_insert_with(|| (gp.clone(), NpmrcLayerKind::Global, vec![]));
            }
        }
    }

    for ws in &settings.workspaces {
        if !ws.enabled {
            continue;
        }
        let ws_path = PathBuf::from(&ws.path);
        if !ws_path.exists() {
            continue;
        }

        // 1. Scan direct parent directories of the workspace (excluding user home's .npmrc which is User layer)
        let mut cur_parent = ws_path.parent();
        while let Some(parent_dir) = cur_parent {
            let candidate = parent_dir.join(".npmrc");
            if candidate.exists() && candidate.is_file() {
                let key = normalize_path_key(&candidate);
                let layer = if key == user_npmrc_key {
                    NpmrcLayerKind::User
                } else if Some(&key) == global_npmrc_key.as_ref() {
                    NpmrcLayerKind::Global
                } else {
                    NpmrcLayerKind::Parent
                };
                discovered
                    .entry(key)
                    .and_modify(|e| {
                        if !e.2.contains(&ws.id) {
                            e.2.push(ws.id.clone());
                        }
                    })
                    .or_insert_with(|| (candidate, layer, vec![ws.id.clone()]));
            }
            cur_parent = parent_dir.parent();
        }

        // 2. Scan internally inside the workspace, filtering out OS/package-manager directories
        let walker = WalkDir::new(&ws_path)
            .max_depth(ws.max_depth.max(1))
            .follow_links(false)
            .into_iter()
            .filter_entry(|entry| {
                if entry.depth() == 0 {
                    return true;
                }
                if entry.file_type().is_dir() && is_dir_ignored(entry.path(), &ignore_set) {
                    ignored_directories += 1;
                    return false;
                }
                true
            });

        for entry_res in walker {
            let entry = match entry_res {
                Ok(e) => e,
                Err(_) => continue,
            };
            if entry.file_type().is_dir() {
                scanned_directories += 1;
                continue;
            }
            if entry.file_type().is_file() && entry.file_name() == ".npmrc" {
                let path = entry.path().to_path_buf();
                let key = normalize_path_key(&path);
                let layer = if key == user_npmrc_key {
                    NpmrcLayerKind::User
                } else if Some(&key) == global_npmrc_key.as_ref() {
                    NpmrcLayerKind::Global
                } else {
                    NpmrcLayerKind::Project
                };
                discovered
                    .entry(key)
                    .and_modify(|e| {
                        if !e.2.contains(&ws.id) {
                            e.2.push(ws.id.clone());
                        }
                    })
                    .or_insert_with(|| (path, layer, vec![ws.id.clone()]));
            }
        }
    }

    let mut files: Vec<NpmrcFileInfo> = discovered
        .into_values()
        .map(|(path, layer, ws_ids)| load_npmrc_file_info(&path, layer, ws_ids))
        .collect();

    // Sort: User first, Global second, Parents, then Projects alphabetically
    files.sort_by(|a, b| {
        fn rank(l: &NpmrcLayerKind) -> u8 {
            match l {
                NpmrcLayerKind::User => 0,
                NpmrcLayerKind::Global => 1,
                NpmrcLayerKind::Parent => 2,
                NpmrcLayerKind::Project => 3,
                NpmrcLayerKind::Env => 4,
                NpmrcLayerKind::Builtin => 5,
            }
        }
        rank(&a.layer)
            .cmp(&rank(&b.layer))
            .then_with(|| a.path.cmp(&b.path))
    });

    ScanResult {
        files,
        scanned_directories,
        ignored_directories,
        user_home: get_user_home_string(),
        os_name: std::env::consts::OS.to_string(),
        global_npmrc_path: global_npmrc.map(|p| clean_display_path(&p)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{VaultMode, WorkspaceConfig};
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn test_scanner_finds_project_and_parent_and_ignores_appdata_and_node_modules() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("npmrc_studio_scan_test_{}", nanos));
        let org_dir = root.join("org");
        let project_dir = org_dir.join("app");
        let nm_dir = project_dir.join("node_modules").join("pkg");
        let appdata_dir = org_dir.join("AppData").join("npm");

        fs::create_dir_all(&nm_dir).unwrap();
        fs::create_dir_all(&appdata_dir).unwrap();

        fs::write(root.join(".npmrc"), "save-exact=true\n").unwrap();
        fs::write(org_dir.join(".npmrc"), "loglevel=warn\n").unwrap();
        fs::write(project_dir.join(".npmrc"), "registry=https://registry.npmjs.org/\n").unwrap();
        fs::write(nm_dir.join(".npmrc"), "should-be-ignored=true\n").unwrap();
        fs::write(appdata_dir.join(".npmrc"), "should-also-be-ignored=true\n").unwrap();

        let settings = AppSettings {
            workspaces: vec![WorkspaceConfig {
                id: "ws-1".to_string(),
                path: org_dir.to_string_lossy().to_string(),
                label: "Org".to_string(),
                enabled: true,
                max_depth: 5,
            }],
            custom_ignores: vec!["AppData".to_string()],
            use_default_os_ignores: true,
            language: "en".to_string(),
            theme: "dark".to_string(),
            vault_mode: VaultMode::Keychain,
        };

        let result = scan_workspaces(&settings);
        let paths: Vec<String> = result
            .files
            .iter()
            .map(|f| f.path.replace('\\', "/").to_lowercase())
            .collect();

        assert!(paths.iter().any(|p| p.ends_with("/org/.npmrc")));
        assert!(paths.iter().any(|p| p.ends_with("/org/app/.npmrc")));
        assert!(paths
            .iter()
            .any(|p| p.ends_with(&format!("npmrc_studio_scan_test_{}/.npmrc", nanos))));
        assert!(!paths.iter().any(|p| p.ends_with("/node_modules/pkg/.npmrc")));
        assert!(!paths.iter().any(|p| p.ends_with("/appdata/npm/.npmrc")));

        let _ = fs::remove_dir_all(&root);
    }
}
