use crate::models::SystemNodeInfo;
#[cfg(target_os = "windows")]
use std::os::windows::fs::MetadataExt;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

pub fn hidden_cmd(bin: &str) -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(bin);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

fn run_version_cmd(bin: &str, arg: &str) -> Option<String> {
    let out = hidden_cmd(bin).arg(arg).output().ok()?;
    if !out.status.success() {
        return None;
    }
    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if s.is_empty() {
        None
    } else {
        Some(s)
    }
}

pub fn parse_nvm_windows_list(stdout: &str) -> (Option<String>, Vec<String>) {
    let mut active: Option<String> = None;
    let mut versions: Vec<String> = Vec::new();

    for raw_line in stdout.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        let (is_active, rest) = if let Some(after) = line.strip_prefix('*') {
            (true, after.trim())
        } else {
            (false, line)
        };

        let token = rest.split_whitespace().next().unwrap_or("");
        let clean = token.trim_start_matches(['v', 'V']);
        if is_semver_like(clean) {
            if is_active {
                active = Some(clean.to_string());
            }
            if !versions.contains(&clean.to_string()) {
                versions.push(clean.to_string());
            }
        }
    }

    (active, versions)
}

fn is_semver_like(s: &str) -> bool {
    let mut parts = s.split('.');
    let Some(a) = parts.next() else { return false };
    let Some(b) = parts.next() else { return false };
    let Some(c) = parts.next() else { return false };
    if parts.next().is_some() {
        return false;
    }
    [a, b, c]
        .iter()
        .all(|p| !p.is_empty() && p.chars().all(|ch| ch.is_ascii_digit()))
}

fn read_semver_subdirs_sorted(dir: &Path) -> Vec<String> {
    let mut versions = Vec::new();
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            if !entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                continue;
            }
            if let Some(name) = entry.file_name().to_str() {
                let clean = name.trim_start_matches(['v', 'V']);
                if is_semver_like(clean) && !versions.contains(&clean.to_string()) {
                    versions.push(clean.to_string());
                }
            }
        }
    }
    versions.sort_by(|a, b| {
        let parse = |s: &str| -> (u64, u64, u64) {
            let mut it = s.split('.').filter_map(|p| p.parse::<u64>().ok());
            (
                it.next().unwrap_or(0),
                it.next().unwrap_or(0),
                it.next().unwrap_or(0),
            )
        };
        parse(b).cmp(&parse(a))
    });
    versions
}

#[cfg(target_os = "windows")]
fn resolve_nvm_windows_home() -> Option<PathBuf> {
    if let Ok(home) = std::env::var("NVM_HOME") {
        let p = PathBuf::from(home);
        if p.exists() {
            return Some(p);
        }
    }
    if let Ok(appdata) = std::env::var("APPDATA") {
        let p = PathBuf::from(appdata).join("nvm");
        if p.exists() {
            return Some(p);
        }
    }
    None
}

#[cfg(target_os = "windows")]
fn resolve_nvm_windows_symlink(nvm_home: &Path) -> PathBuf {
    if let Ok(sym) = std::env::var("NVM_SYMLINK") {
        let trimmed = sym.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    if let Ok(settings_txt) = std::fs::read_to_string(nvm_home.join("settings.txt")) {
        for line in settings_txt.lines() {
            if let Some(rest) = line.trim().strip_prefix("path:") {
                let val = rest.trim();
                if !val.is_empty() {
                    return PathBuf::from(val);
                }
            }
        }
    }
    PathBuf::from(r"C:\Program Files\nodejs")
}

#[cfg(target_os = "windows")]
fn read_nvm_windows_symlink_version(nvm_symlink: &Path) -> Option<String> {
    let target = std::fs::read_link(nvm_symlink).ok()?;
    let name = target.file_name()?.to_str()?;
    let clean = name.trim_start_matches(['v', 'V']);
    if is_semver_like(clean) {
        Some(clean.to_string())
    } else {
        None
    }
}

#[cfg(target_os = "windows")]
fn is_reparse_point(path: &Path) -> Result<bool, String> {
    let meta = std::fs::symlink_metadata(path)
        .map_err(|e| format!("Failed to inspect {}: {}", path.display(), e))?;
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;
    Ok(meta.file_type().is_symlink() || (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0)
}

#[cfg(not(target_os = "windows"))]
fn resolve_nvm_unix_dir() -> Option<PathBuf> {
    if let Ok(dir) = std::env::var("NVM_DIR") {
        let p = PathBuf::from(dir);
        if p.exists() {
            return Some(p);
        }
    }
    let home_nvm = dirs::home_dir()?.join(".nvm");
    if home_nvm.exists() {
        Some(home_nvm)
    } else {
        None
    }
}

pub fn get_system_node_info() -> SystemNodeInfo {
    #[cfg(target_os = "windows")]
    let npm_bin = "npm.cmd";
    #[cfg(not(target_os = "windows"))]
    let npm_bin = "npm";

    let npm_version = run_version_cmd(npm_bin, "--version")
        .map(|s| s.trim_start_matches(['v', 'V']).to_string());
    let node_version = run_version_cmd("node", "--version")
        .map(|s| s.trim_start_matches(['v', 'V']).to_string());

    #[cfg(target_os = "windows")]
    {
        if let Some(nvm_home) = resolve_nvm_windows_home() {
            let versions = read_semver_subdirs_sorted(&nvm_home);
            if !versions.is_empty() {
                let sym = resolve_nvm_windows_symlink(&nvm_home);
                let active = read_nvm_windows_symlink_version(&sym).or_else(|| node_version.clone());
                return SystemNodeInfo {
                    npm_version,
                    node_version,
                    nvm_available: true,
                    nvm_kind: Some("nvm-windows".to_string()),
                    active_nvm_version: active,
                    available_versions: versions,
                };
            }
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        if let Some(nvm_dir) = resolve_nvm_unix_dir() {
            let versions = read_semver_subdirs_sorted(&nvm_dir.join("versions").join("node"));
            if !versions.is_empty() {
                let default_alias = std::fs::read_to_string(nvm_dir.join("alias").join("default"))
                    .ok()
                    .map(|s| s.trim().trim_start_matches(['v', 'V']).to_string())
                    .filter(|s| is_semver_like(s));
                return SystemNodeInfo {
                    npm_version,
                    node_version: node_version.clone(),
                    nvm_available: true,
                    nvm_kind: Some("nvm-sh".to_string()),
                    active_nvm_version: node_version.or(default_alias),
                    available_versions: versions,
                };
            }
        }
    }

    SystemNodeInfo {
        npm_version,
        node_version,
        nvm_available: false,
        nvm_kind: None,
        active_nvm_version: None,
        available_versions: vec![],
    }
}

pub fn switch_nvm_version(version: &str) -> Result<SystemNodeInfo, String> {
    let clean = version.trim().trim_start_matches(['v', 'V']);
    if !is_semver_like(clean) {
        return Err(format!("Invalid Node version format: {}", version));
    }

    #[cfg(target_os = "windows")]
    {
        let nvm_home = resolve_nvm_windows_home()
            .ok_or_else(|| "NVM_HOME directory not found".to_string())?;
        let target_dir = [nvm_home.join(format!("v{}", clean)), nvm_home.join(clean)]
            .into_iter()
            .find(|p| p.is_dir() && p.join("node.exe").exists())
            .ok_or_else(|| format!("Node v{} not found in {}", clean, nvm_home.display()))?;

        let symlink_path = resolve_nvm_windows_symlink(&nvm_home);

        if std::fs::symlink_metadata(&symlink_path).is_ok() && !is_reparse_point(&symlink_path)? {
            return Err(format!(
                "Refusing to modify {} because it is a regular folder, not an nvm symlink",
                symlink_path.display()
            ));
        }

        // Try direct symlink swap first (works silently without UAC if Developer Mode is enabled)
        let mut need_elevation = false;
        if std::fs::symlink_metadata(&symlink_path).is_ok() {
            if let Err(e) = std::fs::remove_dir(&symlink_path) {
                if e.kind() == std::io::ErrorKind::PermissionDenied {
                    need_elevation = true;
                } else {
                    return Err(format!("Failed to remove existing nvm symlink: {}", e));
                }
            }
        }

        if !need_elevation {
            if let Err(e) = std::os::windows::fs::symlink_dir(&target_dir, &symlink_path) {
                if e.kind() == std::io::ErrorKind::PermissionDenied {
                    need_elevation = true;
                } else {
                    return Err(format!("Failed to create nvm symlink: {}", e));
                }
            }
        }

        if need_elevation {
            let sym_str = symlink_path.to_string_lossy().replace('\'', "''");
            let tgt_str = target_dir.to_string_lossy().replace('\'', "''");
            let cmd_args = format!(
                "/c if exist \"{}\" rmdir \"{}\" & mklink /D \"{}\" \"{}\"",
                sym_str, sym_str, sym_str, tgt_str
            );
            let ps_script = format!(
                "Start-Process -FilePath 'cmd.exe' -ArgumentList '{}' -Verb RunAs -WindowStyle Hidden -Wait",
                cmd_args.replace('\'', "''")
            );
            let out = hidden_cmd("powershell.exe")
                .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps_script])
                .output()
                .map_err(|e| format!("Failed to elevate symlink update: {}", e))?;
            if !out.status.success() {
                let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
                return Err(if stderr.is_empty() {
                    "Administrator permission cancelled or failed".to_string()
                } else {
                    stderr
                });
            }
        }

        let switched = read_nvm_windows_symlink_version(&symlink_path);
        if switched.as_deref() != Some(clean) {
            return Err(format!(
                "Could not verify symlink switch to Node v{}",
                clean
            ));
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        let nvm_dir = resolve_nvm_unix_dir()
            .ok_or_else(|| "nvm directory not found".to_string())?;
        let nvm_sh = nvm_dir.join("nvm.sh");
        if !nvm_sh.exists() {
            return Err(format!("nvm.sh not found at {}", nvm_sh.display()));
        }
        let script = format!(
            ". \"{}\" && nvm alias default {} && nvm use {}",
            nvm_sh.display(),
            clean,
            clean
        );
        let out = Command::new("sh")
            .args(["-c", &script])
            .output()
            .map_err(|e| format!("Failed to invoke nvm.sh: {}", e))?;
        if !out.status.success() {
            let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if stderr.is_empty() {
                "nvm switch failed".to_string()
            } else {
                stderr
            });
        }
    }

    Ok(get_system_node_info())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_nvm_windows_list() {
        let sample = "\n  * 24.21.0 (Currently using 64-bit executable)\n    22.14.0\n    20.18.1\n";
        let (active, list) = parse_nvm_windows_list(sample);
        assert_eq!(active.as_deref(), Some("24.21.0"));
        assert_eq!(list, vec!["24.21.0", "22.14.0", "20.18.1"]);
    }
}
