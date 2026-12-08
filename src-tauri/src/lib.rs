pub mod commands;
pub mod config_store;
pub mod diagnostics;
pub mod fake_data;
pub mod inheritance;
pub mod models;
pub mod npmrc_parser;
pub mod nvm;
pub mod scanner;
pub mod vault;

use commands::AppState;
use fake_data::FakeDataStore;
use std::sync::Mutex;
use vault::VaultManager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let use_fake_data = std::env::args().any(|a| a == "--fake-data")
        || std::env::var("NPMRC_STUDIO_FAKE_DATA")
            .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
            .unwrap_or(false);

    let state = AppState {
        vault: VaultManager::default_instance(),
        fake_store: if use_fake_data {
            Some(Mutex::new(FakeDataStore::new()))
        } else {
            None
        },
    };

    tauri::Builder::default()
        .manage(state)
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::save_settings,
            commands::get_default_ignores,
            commands::scan_workspaces,
            commands::read_npmrc_file,
            commands::create_npmrc_file,
            commands::save_npmrc_raw,
            commands::upsert_npmrc_rule,
            commands::delete_npmrc_rule,
            commands::reorder_npmrc_rules,
            commands::resolve_inheritance,
            commands::rotate_pat_bulk,
            commands::encode_base64,
            commands::decode_base64,
            commands::get_vault_status,
            commands::unlock_vault_with_passphrase,
            commands::list_backups,
            commands::get_backup_content,
            commands::diff_backup_with_current,
            commands::restore_backup,
            commands::delete_backup,
            commands::open_containing_folder,
            commands::analyze_npmrc_file,
            commands::toggle_npmrc_rules,
            commands::rename_npmrc_rule_key,
            commands::add_npmrc_to_gitignore,
            commands::test_registry_auth,
            commands::get_system_node_info,
            commands::switch_nvm_version,
        ])
        .run(tauri::generate_context!())
        .expect("error while running npmrc Studio");
}
