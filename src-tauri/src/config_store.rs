use crate::models::{AppSettings, VaultMode, WorkspaceConfig};
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub fn get_app_data_dir() -> PathBuf {
    let base = dirs::data_local_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("npmrc-studio")
}

pub fn get_settings_path() -> PathBuf {
    get_app_data_dir().join("settings.json")
}

pub fn get_user_home_string() -> String {
    dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .to_string_lossy()
        .to_string()
}

/// Returns directories that are automatically managed by the OS or package managers
/// and should be skipped during workspace scanning to avoid noise.
pub fn get_default_os_ignores() -> Vec<String> {
    let mut ignores: Vec<String> = vec![
        "node_modules",
        ".git",
        ".hg",
        ".svn",
        ".pnpm-store",
        ".yarn",
        ".npm",
        ".cache",
        ".cargo",
        ".rustup",
        ".gradle",
        ".m2",
        ".nuget",
        ".vscode",
        ".idea",
        "target",
        "dist",
        "build",
        ".next",
        ".nuxt",
        "vendor",
        "__pycache__",
        ".venv",
        "venv",
        "bower_components",
        ".Trash",
        "$RECYCLE.BIN",
        "System Volume Information",
        ".nvm",
        ".fnm",
        ".volta",
        ".asdf",
        ".bun",
        ".deno",
        ".docker",
        ".kube",
        ".android",
        ".expo",
        ".node-gyp",
        ".cypress",
        ".playwright",
    ]
    .into_iter()
    .map(String::from)
    .collect();

    #[cfg(target_os = "windows")]
    {
        ignores.extend(
            [
                "AppData",
                "Application Data",
                "Local Settings",
                "Cookies",
                "NetHood",
                "PrintHood",
                "Recent",
                "SendTo",
                "Start Menu",
                "Templates",
                "scoop",
                ".dotnet",
                ".azure",
                "IntelGraphicsProfiles",
                "Saved Games",
                "Searches",
                "Links",
                "Contacts",
                "Favorites",
                "3D Objects",
            ]
            .into_iter()
            .map(String::from),
        );
    }

    #[cfg(target_os = "macos")]
    {
        ignores.extend(
            [
                "Library",
                "Applications",
                ".cocoapods",
                ".swiftpm",
                ".orbstack",
                ".colima",
                ".rbenv",
                ".pyenv",
                ".sdkman",
            ]
            .into_iter()
            .map(String::from),
        );
    }

    #[cfg(target_os = "linux")]
    {
        ignores.extend(
            [
                ".local",
                ".config",
                ".snap",
                ".var",
                ".mozilla",
                ".thunderbird",
                ".steam",
                ".wine",
                "snap",
            ]
            .into_iter()
            .map(String::from),
        );
    }

    ignores
}

pub fn default_settings() -> AppSettings {
    let home = get_user_home_string();
    let home_label = Path::new(&home)
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Home".to_string());

    AppSettings {
        workspaces: vec![WorkspaceConfig {
            id: Uuid::new_v4().to_string(),
            path: home,
            label: format!("User Home ({})", home_label),
            enabled: true,
            max_depth: 5,
        }],
        custom_ignores: vec![],
        use_default_os_ignores: true,
        language: "auto".to_string(),
        theme: "dark".to_string(),
        vault_mode: VaultMode::Keychain,
    }
}

pub fn load_settings() -> Result<AppSettings, String> {
    let path = get_settings_path();
    if !path.exists() {
        let defaults = default_settings();
        save_settings(&defaults)?;
        return Ok(defaults);
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Failed to read settings: {}", e))?;
    let mut parsed: AppSettings =
        serde_json::from_str(&raw).map_err(|e| format!("Failed to parse settings: {}", e))?;

    if parsed.workspaces.is_empty() {
        let def = default_settings();
        parsed.workspaces = def.workspaces;
        save_settings(&parsed)?;
    }

    Ok(parsed)
}

pub fn save_settings(settings: &AppSettings) -> Result<(), String> {
    let path = get_settings_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create app data dir: {}", e))?;
    }
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Failed to serialize settings: {}", e))?;
    fs::write(&path, json).map_err(|e| format!("Failed to write settings: {}", e))?;
    Ok(())
}
