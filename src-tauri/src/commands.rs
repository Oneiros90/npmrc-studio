use crate::config_store::{get_default_os_ignores, load_settings, save_settings as store_save_settings};
use crate::diagnostics::analyze_file;
use crate::fake_data::FakeDataStore;
use crate::inheritance::resolve_inheritance as compute_inheritance;
use crate::models::{
    AppSettings, BackupMetadata, DiagnosticItem, DiffLine, InheritanceReport, NpmrcFileInfo,
    NpmrcLayerKind, PatRotationResult, PatRotationTarget, RegistryTestResult, ScanResult,
    SystemNodeInfo, VaultStatus,
};
use crate::npmrc_parser::{
    decode_base64_utf8, delete_entry, encode_base64_utf8, rename_entry_key, reorder_entries,
    stamp_managed_header, toggle_entries_disabled, upsert_entry,
};
use crate::scanner::{
    detect_global_npmrc_path, get_user_npmrc_path, load_npmrc_file_info, normalize_path_key,
    scan_workspaces as run_scan,
};
use crate::vault::{compute_line_diff, VaultManager};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::State;

pub struct AppState {
    pub vault: VaultManager,
    pub fake_store: Option<Mutex<FakeDataStore>>,
}

fn infer_layer_for_path(path: &Path) -> NpmrcLayerKind {
    let key = normalize_path_key(path);
    let user_key = normalize_path_key(&get_user_npmrc_path());
    if key == user_key {
        return NpmrcLayerKind::User;
    }
    if let Some(global) = detect_global_npmrc_path() {
        if normalize_path_key(&global) == key {
            return NpmrcLayerKind::Global;
        }
    }
    NpmrcLayerKind::Project
}

fn backup_existing_file(
    vault: &VaultManager,
    settings: &AppSettings,
    path: &Path,
    note: &str,
) -> Result<(), String> {
    if path.exists() && path.is_file() {
        let existing = fs::read_to_string(path)
            .map_err(|e| format!("Failed to read existing file before backup: {}", e))?;
        let display_path = path.to_string_lossy().to_string();
        vault.create_backup(&settings.vault_mode, &display_path, &existing, note)?;
    }
    Ok(())
}

fn mutate_real_file<F>(
    vault: &VaultManager,
    path: &str,
    backup_note: &str,
    allow_create: bool,
    transform: F,
) -> Result<NpmrcFileInfo, String>
where
    F: FnOnce(&str) -> String,
{
    let settings = load_settings()?;
    let p = PathBuf::from(path);
    let existing = if p.exists() {
        backup_existing_file(vault, &settings, &p, backup_note)?;
        fs::read_to_string(&p).map_err(|e| format!("Failed to read .npmrc file: {}", e))?
    } else if allow_create {
        if let Some(parent) = p.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create parent directory: {}", e))?;
        }
        String::new()
    } else {
        return Err("Target .npmrc file does not exist".to_string());
    };

    let updated = transform(&existing);
    fs::write(&p, updated).map_err(|e| format!("Failed to write .npmrc file: {}", e))?;
    let layer = infer_layer_for_path(&p);
    Ok(load_npmrc_file_info(&p, layer, vec![]))
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    if let Some(ref fake) = state.fake_store {
        return Ok(fake.lock().map_err(|e| e.to_string())?.get_settings());
    }
    load_settings()
}

#[tauri::command]
pub fn save_settings(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    if let Some(ref fake) = state.fake_store {
        return Ok(fake.lock().map_err(|e| e.to_string())?.save_settings(settings));
    }
    store_save_settings(&settings)?;
    Ok(settings)
}

#[tauri::command]
pub fn get_default_ignores(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    if let Some(ref fake) = state.fake_store {
        return Ok(fake.lock().map_err(|e| e.to_string())?.default_ignores());
    }
    Ok(get_default_os_ignores())
}

#[tauri::command]
pub fn scan_workspaces(state: State<'_, AppState>) -> Result<ScanResult, String> {
    if let Some(ref fake) = state.fake_store {
        return Ok(fake.lock().map_err(|e| e.to_string())?.scan_workspaces());
    }
    let settings = load_settings()?;
    Ok(run_scan(&settings))
}

#[tauri::command]
pub fn read_npmrc_file(state: State<'_, AppState>, path: String) -> Result<NpmrcFileInfo, String> {
    if let Some(ref fake) = state.fake_store {
        return fake.lock().map_err(|e| e.to_string())?.read_file(&path);
    }
    let p = PathBuf::from(&path);
    let layer = infer_layer_for_path(&p);
    Ok(load_npmrc_file_info(&p, layer, vec![]))
}

#[tauri::command]
pub fn create_npmrc_file(
    state: State<'_, AppState>,
    path: String,
    initial_content: Option<String>,
) -> Result<NpmrcFileInfo, String> {
    if let Some(ref fake) = state.fake_store {
        return fake
            .lock()
            .map_err(|e| e.to_string())?
            .create_file(&path, initial_content.as_deref());
    }
    let p = PathBuf::from(&path);
    if p.exists() {
        return Err("File already exists at that path".to_string());
    }
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create directory: {}", e))?;
    }
    let stamped = stamp_managed_header(initial_content.as_deref().unwrap_or(""));
    fs::write(&p, stamped).map_err(|e| format!("Failed to create .npmrc file: {}", e))?;
    let layer = infer_layer_for_path(&p);
    Ok(load_npmrc_file_info(&p, layer, vec![]))
}

#[tauri::command]
pub fn save_npmrc_raw(
    state: State<'_, AppState>,
    path: String,
    content: String,
    note: Option<String>,
) -> Result<NpmrcFileInfo, String> {
    let backup_note = note.unwrap_or_else(|| "Before raw edit".to_string());
    if let Some(ref fake) = state.fake_store {
        return fake
            .lock()
            .map_err(|e| e.to_string())?
            .save_raw(&path, &content, &backup_note);
    }
    mutate_real_file(&state.vault, &path, &backup_note, true, |_| {
        stamp_managed_header(&content)
    })
}

#[tauri::command]
pub fn upsert_npmrc_rule(
    state: State<'_, AppState>,
    path: String,
    key: String,
    value: String,
    line_number_hint: Option<usize>,
) -> Result<NpmrcFileInfo, String> {
    if let Some(ref fake) = state.fake_store {
        return fake
            .lock()
            .map_err(|e| e.to_string())?
            .upsert_rule(&path, &key, &value, line_number_hint);
    }
    mutate_real_file(
        &state.vault,
        &path,
        &format!("Before updating rule '{}'", key),
        true,
        |existing| upsert_entry(existing, &key, &value, line_number_hint),
    )
}

#[tauri::command]
pub fn delete_npmrc_rule(
    state: State<'_, AppState>,
    path: String,
    key: String,
    line_number_hint: Option<usize>,
) -> Result<NpmrcFileInfo, String> {
    if let Some(ref fake) = state.fake_store {
        return fake
            .lock()
            .map_err(|e| e.to_string())?
            .delete_rule(&path, &key, line_number_hint);
    }
    mutate_real_file(
        &state.vault,
        &path,
        &format!("Before removing rule '{}'", key),
        false,
        |existing| delete_entry(existing, &key, line_number_hint),
    )
}

#[tauri::command]
pub fn reorder_npmrc_rules(
    state: State<'_, AppState>,
    path: String,
    ordered_line_numbers: Vec<usize>,
) -> Result<NpmrcFileInfo, String> {
    if let Some(ref fake) = state.fake_store {
        return fake
            .lock()
            .map_err(|e| e.to_string())?
            .reorder_rules(&path, &ordered_line_numbers);
    }
    mutate_real_file(
        &state.vault,
        &path,
        "Before reordering rules",
        false,
        |existing| reorder_entries(existing, &ordered_line_numbers),
    )
}

#[tauri::command]
pub fn toggle_npmrc_rules(
    state: State<'_, AppState>,
    path: String,
    line_numbers: Vec<usize>,
    disable: bool,
) -> Result<NpmrcFileInfo, String> {
    if let Some(ref fake) = state.fake_store {
        return fake
            .lock()
            .map_err(|e| e.to_string())?
            .toggle_rules(&path, &line_numbers, disable);
    }
    let note = if disable {
        "Before disabling rules"
    } else {
        "Before enabling rules"
    };
    mutate_real_file(&state.vault, &path, note, false, |existing| {
        toggle_entries_disabled(existing, &line_numbers, disable)
    })
}

#[tauri::command]
pub fn rename_npmrc_rule_key(
    state: State<'_, AppState>,
    path: String,
    line_number: usize,
    new_key: String,
) -> Result<NpmrcFileInfo, String> {
    if let Some(ref fake) = state.fake_store {
        return fake
            .lock()
            .map_err(|e| e.to_string())?
            .rename_rule_key(&path, line_number, &new_key);
    }
    mutate_real_file(
        &state.vault,
        &path,
        "Before diagnostic quick-fix",
        false,
        |existing| rename_entry_key(existing, line_number, &new_key),
    )
}

#[tauri::command]
pub fn resolve_inheritance(
    state: State<'_, AppState>,
    target_dir: String,
) -> Result<InheritanceReport, String> {
    if let Some(ref fake) = state.fake_store {
        return Ok(fake
            .lock()
            .map_err(|e| e.to_string())?
            .resolve_inheritance(&target_dir));
    }
    let p = PathBuf::from(&target_dir);
    if !p.exists() {
        return Err(format!("Directory does not exist: {}", target_dir));
    }
    Ok(compute_inheritance(&p))
}

#[tauri::command]
pub fn rotate_pat_bulk(
    state: State<'_, AppState>,
    targets: Vec<PatRotationTarget>,
    new_plain_secret: String,
    encode_as_base64: bool,
    note: Option<String>,
) -> Result<PatRotationResult, String> {
    if targets.is_empty() {
        return Err("No target entries selected".to_string());
    }
    if new_plain_secret.is_empty() {
        return Err("New secret/PAT cannot be empty".to_string());
    }

    if let Some(ref fake) = state.fake_store {
        return fake.lock().map_err(|e| e.to_string())?.rotate_pat_bulk(
            targets,
            &new_plain_secret,
            encode_as_base64,
            note.as_deref(),
        );
    }

    let settings = load_settings()?;
    let final_value = if encode_as_base64 {
        encode_base64_utf8(&new_plain_secret)
    } else {
        new_plain_secret
    };

    let mut by_file: HashMap<String, Vec<String>> = HashMap::new();
    for t in targets {
        by_file.entry(t.file_path).or_default().push(t.key);
    }

    let mut updated_files = Vec::new();
    let mut backup_ids = Vec::new();
    let backup_note = note.unwrap_or_else(|| "Before PAT/secret rotation".to_string());

    for (file_path, keys) in by_file {
        let p = PathBuf::from(&file_path);
        if !p.exists() {
            return Err(format!("File no longer exists: {}", file_path));
        }
        let existing =
            fs::read_to_string(&p).map_err(|e| format!("Failed to read {}: {}", file_path, e))?;
        let meta = state
            .vault
            .create_backup(&settings.vault_mode, &file_path, &existing, &backup_note)?;
        backup_ids.push(meta.id);

        let mut content = existing;
        for k in keys {
            content = upsert_entry(&content, &k, &final_value, None);
        }
        fs::write(&p, content).map_err(|e| format!("Failed to write {}: {}", file_path, e))?;
        updated_files.push(file_path);
    }

    Ok(PatRotationResult {
        updated_files,
        backup_ids,
        encoded_value: final_value,
    })
}

#[tauri::command]
pub fn encode_base64(plain: String) -> String {
    encode_base64_utf8(&plain)
}

#[tauri::command]
pub fn decode_base64(encoded: String) -> Result<String, String> {
    decode_base64_utf8(&encoded)
}

#[tauri::command]
pub fn get_vault_status(state: State<'_, AppState>) -> Result<VaultStatus, String> {
    if let Some(ref fake) = state.fake_store {
        return Ok(fake.lock().map_err(|e| e.to_string())?.get_vault_status());
    }
    let settings = load_settings()?;
    Ok(state.vault.status(&settings.vault_mode))
}

#[tauri::command]
pub fn unlock_vault_with_passphrase(
    state: State<'_, AppState>,
    passphrase: String,
) -> Result<VaultStatus, String> {
    if let Some(ref fake) = state.fake_store {
        return Ok(fake.lock().map_err(|e| e.to_string())?.get_vault_status());
    }
    state.vault.unlock_with_passphrase(&passphrase)?;
    let mut settings = load_settings()?;
    settings.vault_mode = crate::models::VaultMode::Passphrase;
    store_save_settings(&settings)?;
    Ok(state.vault.status(&settings.vault_mode))
}

#[tauri::command]
pub fn list_backups(
    state: State<'_, AppState>,
    file_path_filter: Option<String>,
) -> Result<Vec<BackupMetadata>, String> {
    if let Some(ref fake) = state.fake_store {
        return Ok(fake
            .lock()
            .map_err(|e| e.to_string())?
            .list_backups(file_path_filter.as_deref()));
    }
    state.vault.list_backups(file_path_filter.as_deref())
}

#[tauri::command]
pub fn get_backup_content(state: State<'_, AppState>, id: String) -> Result<String, String> {
    if let Some(ref fake) = state.fake_store {
        return fake.lock().map_err(|e| e.to_string())?.get_backup_content(&id);
    }
    let settings = load_settings()?;
    state.vault.decrypt_backup(&settings.vault_mode, &id)
}

#[tauri::command]
pub fn diff_backup_with_current(
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<DiffLine>, String> {
    if let Some(ref fake) = state.fake_store {
        return fake
            .lock()
            .map_err(|e| e.to_string())?
            .diff_backup_with_current(&id);
    }
    let settings = load_settings()?;
    let meta = state.vault.get_metadata(&id)?;
    let backup_content = state.vault.decrypt_backup(&settings.vault_mode, &id)?;
    let current_path = PathBuf::from(&meta.file_path);
    let current_content = if current_path.exists() {
        fs::read_to_string(&current_path).unwrap_or_default()
    } else {
        String::new()
    };
    Ok(compute_line_diff(&current_content, &backup_content))
}

#[tauri::command]
pub fn restore_backup(state: State<'_, AppState>, id: String) -> Result<NpmrcFileInfo, String> {
    if let Some(ref fake) = state.fake_store {
        return fake.lock().map_err(|e| e.to_string())?.restore_backup(&id);
    }
    let settings = load_settings()?;
    let meta = state.vault.get_metadata(&id)?;
    let restored_content = state.vault.decrypt_backup(&settings.vault_mode, &id)?;
    let p = PathBuf::from(&meta.file_path);

    if p.exists() {
        backup_existing_file(
            &state.vault,
            &settings,
            &p,
            &format!(
                "Auto-backup before restoring snapshot {}",
                &id[..8.min(id.len())]
            ),
        )?;
    } else if let Some(parent) = p.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create parent directory: {}", e))?;
    }

    let stamped = stamp_managed_header(&restored_content);
    fs::write(&p, stamped).map_err(|e| format!("Failed to restore file: {}", e))?;
    let layer = infer_layer_for_path(&p);
    Ok(load_npmrc_file_info(&p, layer, vec![]))
}

#[tauri::command]
pub fn delete_backup(state: State<'_, AppState>, id: String) -> Result<(), String> {
    if let Some(ref fake) = state.fake_store {
        return fake.lock().map_err(|e| e.to_string())?.delete_backup(&id);
    }
    state.vault.delete_backup(&id)
}

#[tauri::command]
pub fn open_containing_folder(state: State<'_, AppState>, path: String) -> Result<(), String> {
    if state.fake_store.is_some() {
        return Ok(());
    }
    let p = PathBuf::from(&path);
    let target_dir = if p.is_dir() {
        p.clone()
    } else if let Some(parent) = p.parent() {
        parent.to_path_buf()
    } else {
        p.clone()
    };

    #[cfg(target_os = "windows")]
    {
        if p.exists() && p.is_file() {
            std::process::Command::new("explorer")
                .arg(format!("/select,{}", p.to_string_lossy()))
                .spawn()
                .map_err(|e| format!("Failed to open Explorer: {}", e))?;
        } else {
            let dir_to_open = if target_dir.exists() {
                target_dir
            } else {
                dirs::home_dir().unwrap_or_else(|| PathBuf::from("."))
            };
            std::process::Command::new("explorer")
                .arg(dir_to_open)
                .spawn()
                .map_err(|e| format!("Failed to open Explorer: {}", e))?;
        }
    }

    #[cfg(target_os = "macos")]
    {
        if p.exists() && p.is_file() {
            std::process::Command::new("open")
                .args(["-R", &p.to_string_lossy()])
                .spawn()
                .map_err(|e| format!("Failed to open Finder: {}", e))?;
        } else {
            let dir_to_open = if target_dir.exists() {
                target_dir
            } else {
                dirs::home_dir().unwrap_or_else(|| PathBuf::from("."))
            };
            std::process::Command::new("open")
                .arg(dir_to_open)
                .spawn()
                .map_err(|e| format!("Failed to open Finder: {}", e))?;
        }
    }

    #[cfg(target_os = "linux")]
    {
        let dir_to_open = if target_dir.exists() {
            target_dir
        } else {
            dirs::home_dir().unwrap_or_else(|| PathBuf::from("."))
        };
        std::process::Command::new("xdg-open")
            .arg(dir_to_open)
            .spawn()
            .map_err(|e| format!("Failed to open file manager: {}", e))?;
    }

    Ok(())
}

#[tauri::command]
pub fn analyze_npmrc_file(
    state: State<'_, AppState>,
    path: String,
) -> Result<Vec<DiagnosticItem>, String> {
    if let Some(ref fake) = state.fake_store {
        return fake.lock().map_err(|e| e.to_string())?.analyze_file(&path);
    }
    let p = PathBuf::from(&path);
    let layer = infer_layer_for_path(&p);
    let file_info = load_npmrc_file_info(&p, layer, vec![]);
    let inh = p.parent().filter(|d| d.exists()).map(compute_inheritance);
    Ok(analyze_file(&file_info, inh.as_ref()))
}

#[tauri::command]
pub fn add_npmrc_to_gitignore(
    state: State<'_, AppState>,
    repo_dir: String,
) -> Result<(), String> {
    if let Some(ref fake) = state.fake_store {
        fake.lock().map_err(|e| e.to_string())?.add_to_gitignore(&repo_dir);
        return Ok(());
    }
    let p = PathBuf::from(&repo_dir).join(".gitignore");
    let mut content = if p.exists() {
        fs::read_to_string(&p).map_err(|e| format!("Failed to read .gitignore: {}", e))?
    } else {
        String::new()
    };

    let already = content.lines().any(|l| {
        let t = l.trim().trim_start_matches("./").trim_start_matches('/');
        t == ".npmrc"
    });
    if already {
        return Ok(());
    }

    if !content.is_empty() && !content.ends_with('\n') {
        content.push('\n');
    }
    content.push_str(".npmrc\n");
    fs::write(&p, content).map_err(|e| format!("Failed to write .gitignore: {}", e))
}

#[tauri::command]
pub fn test_registry_auth(
    state: State<'_, AppState>,
    file_path: String,
    registry_prefix: String,
) -> Result<RegistryTestResult, String> {
    if let Some(ref fake) = state.fake_store {
        return Ok(fake
            .lock()
            .map_err(|e| e.to_string())?
            .test_registry_auth(&registry_prefix));
    }
    let mut reg_url = registry_prefix.trim().to_string();
    if reg_url.starts_with("//") {
        reg_url = format!("https:{}", reg_url);
    } else if !reg_url.starts_with("http://") && !reg_url.starts_with("https://") {
        reg_url = format!("https://{}", reg_url);
    }

    let file_p = PathBuf::from(&file_path);
    let work_dir = file_p
        .parent()
        .filter(|d| d.exists())
        .map(|d| d.to_path_buf())
        .unwrap_or_else(|| PathBuf::from("."));

    #[cfg(target_os = "windows")]
    let (npm_bin, pnpm_bin) = ("npm.cmd", "pnpm.cmd");
    #[cfg(not(target_os = "windows"))]
    let (npm_bin, pnpm_bin) = ("npm", "pnpm");

    let output = crate::nvm::hidden_cmd(npm_bin)
        .args(["whoami", "--registry", &reg_url])
        .current_dir(&work_dir)
        .output()
        .or_else(|_| {
            crate::nvm::hidden_cmd(pnpm_bin)
                .args(["whoami", "--registry", &reg_url])
                .current_dir(&work_dir)
                .output()
        })
        .map_err(|e| format!("Could not execute npm/pnpm CLI: {}", e))?;

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let combined = format!("{}\n{}", stdout, stderr);

    if output.status.success() {
        let username = stdout
            .lines()
            .last()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        return Ok(RegistryTestResult {
            status: "ok".to_string(),
            http_status: Some(200),
            username,
            message: if stdout.is_empty() {
                "Authenticated".to_string()
            } else {
                stdout
            },
        });
    }

    let lower = combined.to_lowercase();
    let (status, http_status) = if lower.contains("401")
        || lower.contains("e401")
        || lower.contains("eneedauth")
        || lower.contains("unauthorized")
    {
        ("unauthorized".to_string(), Some(401))
    } else if lower.contains("404") || lower.contains("e404") {
        ("not_found".to_string(), Some(404))
    } else {
        ("error".to_string(), None)
    };

    let summary_line = stderr
        .lines()
        .find(|l| {
            let t = l.trim();
            !t.is_empty() && !t.starts_with("npm warn")
        })
        .or_else(|| stderr.lines().find(|l| !l.trim().is_empty()))
        .unwrap_or("Authentication check failed")
        .to_string();

    Ok(RegistryTestResult {
        status,
        http_status,
        username: None,
        message: summary_line,
    })
}

#[tauri::command]
pub async fn get_system_node_info(state: State<'_, AppState>) -> Result<SystemNodeInfo, String> {
    if let Some(ref fake) = state.fake_store {
        return Ok(fake
            .lock()
            .map_err(|e| e.to_string())?
            .get_system_node_info());
    }
    tauri::async_runtime::spawn_blocking(crate::nvm::get_system_node_info)
        .await
        .map_err(|e| format!("Task join error: {}", e))
}

#[tauri::command]
pub async fn switch_nvm_version(
    state: State<'_, AppState>,
    version: String,
) -> Result<SystemNodeInfo, String> {
    if let Some(ref fake) = state.fake_store {
        return Ok(fake
            .lock()
            .map_err(|e| e.to_string())?
            .switch_nvm_version(&version));
    }
    tauri::async_runtime::spawn_blocking(move || crate::nvm::switch_nvm_version(&version))
        .await
        .map_err(|e| format!("Task join error: {}", e))?
}
