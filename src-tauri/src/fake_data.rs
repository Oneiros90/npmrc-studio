use crate::config_store::get_default_os_ignores;
use crate::diagnostics::analyze_file;
use crate::models::{
    AppSettings, BackupMetadata, DiagnosticItem, DiffLine, EffectiveRule, InheritanceReport,
    LayerSummary, NpmrcEntryKind, NpmrcFileInfo, NpmrcLayerKind, OverriddenRule, PatRotationResult,
    PatRotationTarget, RegistryTestResult, ScanResult, SystemNodeInfo, VaultMode, VaultStatus,
    WorkspaceConfig,
};
use crate::npmrc_parser::{
    delete_entry, encode_base64_utf8, parse_npmrc, rename_entry_key, reorder_entries,
    stamp_managed_header, toggle_entries_disabled, upsert_entry,
};
use crate::vault::compute_line_diff;
use chrono::Utc;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

#[derive(Clone)]
struct FakeBackupRecord {
    meta: BackupMetadata,
    content: String,
}

#[derive(Clone)]
struct FakeFileRecord {
    path: String,
    directory: String,
    layer: NpmrcLayerKind,
    workspace_ids: Vec<String>,
    content: String,
}

pub struct FakeDataStore {
    settings: AppSettings,
    files: Vec<FakeFileRecord>,
    backups: Vec<FakeBackupRecord>,
    node_info: SystemNodeInfo,
    gitignored_paths: HashSet<String>,
}

impl FakeDataStore {
    pub fn new() -> Self {
        let user_home = r"C:\Users\alex".to_string();
        let ws_home_id = "fake-ws-home".to_string();
        let ws_work_id = "fake-ws-work".to_string();

        let settings = AppSettings {
            workspaces: vec![
                WorkspaceConfig {
                    id: ws_home_id.clone(),
                    path: user_home.clone(),
                    label: "User Home (alex)".to_string(),
                    enabled: true,
                    max_depth: 5,
                },
                WorkspaceConfig {
                    id: ws_work_id.clone(),
                    path: r"C:\Users\alex\Projects".to_string(),
                    label: "Projects".to_string(),
                    enabled: true,
                    max_depth: 5,
                },
            ],
            custom_ignores: vec!["temp".to_string()],
            use_default_os_ignores: true,
            language: "en".to_string(),
            theme: "dark".to_string(),
            vault_mode: VaultMode::Keychain,
        };

        let shared_pat_b64 = encode_base64_utf8("demo_pat_token_2026_weekly_reset");

        let user_npmrc_content = format!(
            "; [npmrc-studio] Managed by npmrc Studio | updated: 2026-12-08T10:15:00Z\n\
             //registry.npmjs.org/:_authToken=npm_demo_Token9x8y7z6w5v4u3t2s\n\
             //pkgs.dev.azure.com/acme-corp/platform/_packaging/ui-kit/npm/registry/:username=VssSessionToken\n\
             //pkgs.dev.azure.com/acme-corp/platform/_packaging/ui-kit/npm/registry/:_password={}\n\
             //pkgs.dev.azure.com/acme-corp/platform/_packaging/ui-kit/npm/registry/:email=dev@acme.example\n\
             //pkgs.dev.azure.com/acme-corp/design/_packaging/tokens/npm/registry/:username=VssSessionToken\n\
             //pkgs.dev.azure.com/acme-corp/design/_packaging/tokens/npm/registry/:_password={}\n\
             //pkgs.dev.azure.com/acme-corp/design/_packaging/tokens/npm/registry/:email=dev@acme.example\n\
             //npm.pkg.github.com/:_authToken=${{GITHUB_NPM_TOKEN}}\n\
             @acme:registry=https://pkgs.dev.azure.com/acme-corp/platform/_packaging/ui-kit/npm/registry/\n\
             save-exact=true\n\
             loglevel=warn\n\
             ; proxy=http://proxy.acme.internal:8080\n",
            shared_pat_b64, shared_pat_b64
        );

        let user_old_snapshot = user_npmrc_content
            .replace("save-exact=true", "save-exact=false")
            .replace("loglevel=warn", "loglevel=notice");

        let acme_root_content = concat!(
            "@acme:registry=https://pkgs.dev.azure.com/acme-corp/platform/_packaging/ui-kit/npm/registry/\n",
            "strict-ssl=true\n",
            "engine-strict=true\n",
            "fund=false\n",
        )
        .to_string();

        let web_app_content = concat!(
            "; Overrides user-level save-exact and parent fund rules\n",
            "save-exact=false\n",
            "legacy-peer-deps=true\n",
            "loglevel=notice\n",
        )
        .to_string();

        let oss_kit_content = concat!(
            "registry=https://registry.npmjs.org/\n",
            "access=public\n",
            "provenance=true\n",
            "ignore-scripts=true\n",
        )
        .to_string();

        let client_portal_content = concat!(
            "@client:registry=https://packages.acme.example:4873/\n",
            "//packages.acme.example:4873:_authToken=verdaccio_demo_token_4419\n",
            "always-auth=true\n",
        )
        .to_string();

        let files = vec![
            FakeFileRecord {
                path: r"C:\Users\alex\.npmrc".to_string(),
                directory: user_home,
                layer: NpmrcLayerKind::User,
                workspace_ids: vec![ws_home_id.clone()],
                content: user_npmrc_content,
            },
            FakeFileRecord {
                path: r"C:\Users\alex\Projects\acme-platform\.npmrc".to_string(),
                directory: r"C:\Users\alex\Projects\acme-platform".to_string(),
                layer: NpmrcLayerKind::Parent,
                workspace_ids: vec![ws_work_id.clone()],
                content: acme_root_content,
            },
            FakeFileRecord {
                path: r"C:\Users\alex\Projects\acme-platform\packages\web-app\.npmrc".to_string(),
                directory: r"C:\Users\alex\Projects\acme-platform\packages\web-app".to_string(),
                layer: NpmrcLayerKind::Project,
                workspace_ids: vec![ws_work_id.clone()],
                content: web_app_content,
            },
            FakeFileRecord {
                path: r"C:\Users\alex\Projects\open-source-kit\.npmrc".to_string(),
                directory: r"C:\Users\alex\Projects\open-source-kit".to_string(),
                layer: NpmrcLayerKind::Project,
                workspace_ids: vec![ws_work_id.clone()],
                content: oss_kit_content,
            },
            FakeFileRecord {
                path: r"C:\Users\alex\Projects\client-portal\.npmrc".to_string(),
                directory: r"C:\Users\alex\Projects\client-portal".to_string(),
                layer: NpmrcLayerKind::Project,
                workspace_ids: vec![ws_work_id],
                content: client_portal_content,
            },
        ];

        let backups = vec![FakeBackupRecord {
            meta: make_backup_meta(
                r"C:\Users\alex\.npmrc",
                &user_old_snapshot,
                "Before weekly Azure PAT rotation",
                "2026-12-07T09:30:00Z",
            ),
            content: user_old_snapshot,
        }];

        let node_info = SystemNodeInfo {
            npm_version: Some("11.19.0".to_string()),
            node_version: Some("24.21.0".to_string()),
            nvm_available: true,
            nvm_kind: Some("nvm-windows".to_string()),
            active_nvm_version: Some("24.21.0".to_string()),
            available_versions: vec![
                "24.21.0".to_string(),
                "22.14.0".to_string(),
                "20.18.1".to_string(),
                "18.20.4".to_string(),
            ],
        };

        Self {
            settings,
            files,
            backups,
            node_info,
            gitignored_paths: HashSet::new(),
        }
    }

    pub fn get_settings(&self) -> AppSettings {
        self.settings.clone()
    }

    pub fn save_settings(&mut self, settings: AppSettings) -> AppSettings {
        self.settings = settings.clone();
        settings
    }

    pub fn scan_workspaces(&self) -> ScanResult {
        let files = self.files.iter().map(build_file_info).collect();
        ScanResult {
            files,
            scanned_directories: 42,
            ignored_directories: 18,
            user_home: r"C:\Users\alex".to_string(),
            os_name: std::env::consts::OS.to_string(),
            global_npmrc_path: None,
        }
    }

    pub fn read_file(&self, path: &str) -> Result<NpmrcFileInfo, String> {
        self.find_file(path)
            .map(build_file_info)
            .ok_or_else(|| format!("Demo file not found: {}", path))
    }

    pub fn create_file(
        &mut self,
        path: &str,
        initial_content: Option<&str>,
    ) -> Result<NpmrcFileInfo, String> {
        if self.find_file(path).is_some() {
            return Err("File already exists at that path".to_string());
        }
        let stamped = stamp_managed_header(initial_content.unwrap_or(""));
        let directory = path
            .rsplit_once(['\\', '/'])
            .map(|(d, _)| d.to_string())
            .unwrap_or_else(|| r"C:\Users\alex\Projects".to_string());
        let rec = FakeFileRecord {
            path: path.to_string(),
            directory,
            layer: NpmrcLayerKind::Project,
            workspace_ids: vec![],
            content: stamped,
        };
        let info = build_file_info(&rec);
        self.files.push(rec);
        Ok(info)
    }

    pub fn save_raw(
        &mut self,
        path: &str,
        content: &str,
        note: &str,
    ) -> Result<NpmrcFileInfo, String> {
        let idx = self
            .find_file_idx(path)
            .ok_or_else(|| format!("Demo file not found: {}", path))?;
        self.record_backup(idx, note);
        self.files[idx].content = stamp_managed_header(content);
        Ok(build_file_info(&self.files[idx]))
    }

    pub fn upsert_rule(
        &mut self,
        path: &str,
        key: &str,
        value: &str,
        line_hint: Option<usize>,
    ) -> Result<NpmrcFileInfo, String> {
        let idx = self
            .find_file_idx(path)
            .ok_or_else(|| format!("Demo file not found: {}", path))?;
        self.record_backup(idx, &format!("Before updating rule '{}'", key));
        self.files[idx].content = upsert_entry(&self.files[idx].content, key, value, line_hint);
        Ok(build_file_info(&self.files[idx]))
    }

    pub fn delete_rule(
        &mut self,
        path: &str,
        key: &str,
        line_hint: Option<usize>,
    ) -> Result<NpmrcFileInfo, String> {
        let idx = self
            .find_file_idx(path)
            .ok_or_else(|| format!("Demo file not found: {}", path))?;
        self.record_backup(idx, &format!("Before removing rule '{}'", key));
        self.files[idx].content = delete_entry(&self.files[idx].content, key, line_hint);
        Ok(build_file_info(&self.files[idx]))
    }

    pub fn reorder_rules(
        &mut self,
        path: &str,
        ordered_line_numbers: &[usize],
    ) -> Result<NpmrcFileInfo, String> {
        let idx = self
            .find_file_idx(path)
            .ok_or_else(|| format!("Demo file not found: {}", path))?;
        self.record_backup(idx, "Before reordering rules");
        self.files[idx].content = reorder_entries(&self.files[idx].content, ordered_line_numbers);
        Ok(build_file_info(&self.files[idx]))
    }

    pub fn toggle_rules(
        &mut self,
        path: &str,
        line_numbers: &[usize],
        disable: bool,
    ) -> Result<NpmrcFileInfo, String> {
        let idx = self
            .find_file_idx(path)
            .ok_or_else(|| format!("Demo file not found: {}", path))?;
        self.record_backup(
            idx,
            if disable {
                "Before disabling rules"
            } else {
                "Before enabling rules"
            },
        );
        self.files[idx].content =
            toggle_entries_disabled(&self.files[idx].content, line_numbers, disable);
        Ok(build_file_info(&self.files[idx]))
    }

    pub fn rename_rule_key(
        &mut self,
        path: &str,
        line_number: usize,
        new_key: &str,
    ) -> Result<NpmrcFileInfo, String> {
        let idx = self
            .find_file_idx(path)
            .ok_or_else(|| format!("Demo file not found: {}", path))?;
        self.record_backup(idx, "Before diagnostic quick-fix");
        self.files[idx].content =
            rename_entry_key(&self.files[idx].content, line_number, new_key);
        Ok(build_file_info(&self.files[idx]))
    }

    pub fn rotate_pat_bulk(
        &mut self,
        targets: Vec<PatRotationTarget>,
        new_plain_secret: &str,
        encode_as_base64: bool,
        note: Option<&str>,
    ) -> Result<PatRotationResult, String> {
        if targets.is_empty() {
            return Err("No target entries selected".to_string());
        }
        let final_value = if encode_as_base64 {
            encode_base64_utf8(new_plain_secret)
        } else {
            new_plain_secret.to_string()
        };

        let mut by_file: HashMap<String, Vec<String>> = HashMap::new();
        for t in targets {
            by_file.entry(t.file_path).or_default().push(t.key);
        }

        let mut updated_files = Vec::new();
        let mut backup_ids = Vec::new();
        let backup_note = note.unwrap_or("Before PAT/secret rotation");

        for (fp, keys) in by_file {
            if let Some(idx) = self.find_file_idx(&fp) {
                let id = self.record_backup(idx, backup_note);
                backup_ids.push(id);
                let mut next = self.files[idx].content.clone();
                for k in keys {
                    next = upsert_entry(&next, &k, &final_value, None);
                }
                self.files[idx].content = next;
                updated_files.push(self.files[idx].path.clone());
            }
        }

        Ok(PatRotationResult {
            updated_files,
            backup_ids,
            encoded_value: final_value,
        })
    }

    pub fn resolve_inheritance(&self, target_dir: &str) -> InheritanceReport {
        let target_norm = normalize_fake_path(target_dir);
        let mut ordered: Vec<&FakeFileRecord> = Vec::new();

        if let Some(user_file) = self
            .files
            .iter()
            .find(|f| f.layer == NpmrcLayerKind::User)
        {
            ordered.push(user_file);
        }

        let mut ancestors: Vec<&FakeFileRecord> = self
            .files
            .iter()
            .filter(|f| {
                f.layer != NpmrcLayerKind::User && {
                    let d = normalize_fake_path(&f.directory);
                    target_norm != d && target_norm.starts_with(&format!("{}/", d))
                }
            })
            .collect();
        ancestors.sort_by_key(|f| f.directory.len());
        ordered.extend(ancestors);

        if let Some(proj) = self
            .files
            .iter()
            .find(|f| normalize_fake_path(&f.directory) == target_norm)
        {
            ordered.push(proj);
        }

        let mut layers = Vec::new();
        let mut rule_map: HashMap<String, EffectiveRule> = HashMap::new();

        for (rank, rec) in ordered.into_iter().enumerate() {
            let info = build_file_info(rec);
            let mut active_count = 0usize;

            for entry in &info.entries {
                if entry.disabled
                    || matches!(entry.kind, NpmrcEntryKind::Comment | NpmrcEntryKind::Blank)
                {
                    continue;
                }
                let Some(ref raw_key) = entry.key else {
                    continue;
                };
                let val = entry.value.clone().unwrap_or_default();
                active_count += 1;

                if let Some(existing) = rule_map.get_mut(raw_key) {
                    existing.overrides.push(OverriddenRule {
                        value: existing.value.clone(),
                        source_path: existing.source_path.clone(),
                        source_layer: existing.source_layer.clone(),
                        line_number: existing.line_number,
                    });
                    existing.value = val;
                    existing.source_path = info.path.clone();
                    existing.source_layer = rec.layer.clone();
                    existing.line_number = Some(entry.line_number);
                } else {
                    rule_map.insert(
                        raw_key.clone(),
                        EffectiveRule {
                            key: raw_key.clone(),
                            display_key: raw_key.clone(),
                            value: val,
                            source_path: info.path.clone(),
                            source_layer: rec.layer.clone(),
                            line_number: Some(entry.line_number),
                            is_secret: entry.is_secret,
                            is_array: false,
                            array_values: vec![],
                            overrides: vec![],
                        },
                    );
                }
            }

            layers.push(LayerSummary {
                layer: rec.layer.clone(),
                path: info.path,
                exists: true,
                rule_count: active_count,
                precedence_rank: rank + 1,
            });
        }

        let mut effective_rules: Vec<EffectiveRule> = rule_map.into_values().collect();
        effective_rules.sort_by(|a, b| a.key.cmp(&b.key));

        InheritanceReport {
            target_dir: target_dir.to_string(),
            layers,
            effective_rules,
        }
    }

    pub fn analyze_file(&self, path: &str) -> Result<Vec<DiagnosticItem>, String> {
        let rec = self
            .find_file(path)
            .ok_or_else(|| format!("Demo file not found: {}", path))?;
        let info = build_file_info(rec);
        let inh = self.resolve_inheritance(&rec.directory);
        let mut items = analyze_file(&info, Some(&inh));

        // Add synthetic Git secret risk warning for client-portal until dismissed via quick-fix
        if normalize_fake_path(&rec.path).ends_with("client-portal/.npmrc")
            && !self
                .gitignored_paths
                .contains(&normalize_fake_path(&rec.directory))
            && !items.iter().any(|d| d.code == "git_secret_risk")
        {
            items.push(DiagnosticItem {
                id: "fake-git-secret-risk".to_string(),
                severity: "warning".to_string(),
                code: "git_secret_risk".to_string(),
                line_number: None,
                detail: Some(rec.directory.clone()),
                fix: Some(crate::models::DiagnosticFix {
                    kind: "add_to_gitignore".to_string(),
                    label_key: "diagnostics.fixAddGitignore".to_string(),
                    line_number: None,
                    new_key: None,
                    target_path: Some(rec.directory.clone()),
                }),
            });
        }

        Ok(items)
    }

    pub fn add_to_gitignore(&mut self, repo_dir: &str) {
        self.gitignored_paths
            .insert(normalize_fake_path(repo_dir));
    }

    pub fn test_registry_auth(&self, registry_prefix: &str) -> RegistryTestResult {
        let lower = registry_prefix.to_lowercase();
        if lower.contains("design") {
            RegistryTestResult {
                status: "unauthorized".to_string(),
                http_status: Some(401),
                username: None,
                message: "401 Unauthorized - PAT expired or revoked".to_string(),
            }
        } else if lower.contains("packages.acme.example") {
            RegistryTestResult {
                status: "not_found".to_string(),
                http_status: Some(404),
                username: None,
                message: "404 Not Found - check trailing slash alignment".to_string(),
            }
        } else {
            RegistryTestResult {
                status: "ok".to_string(),
                http_status: Some(200),
                username: Some("alex.dev".to_string()),
                message: "alex.dev".to_string(),
            }
        }
    }

    pub fn get_vault_status(&self) -> VaultStatus {
        VaultStatus {
            unlocked: true,
            mode: self.settings.vault_mode.clone(),
            has_keychain_key: true,
            has_passphrase_verifier: false,
            backup_count: self.backups.len(),
            vault_dir: r"C:\Users\alex\AppData\Local\npmrc-studio\vault (demo)".to_string(),
            last_error: None,
        }
    }

    pub fn list_backups(&self, filter: Option<&str>) -> Vec<BackupMetadata> {
        let mut out: Vec<BackupMetadata> = self
            .backups
            .iter()
            .filter(|b| match filter {
                Some(f) if !f.trim().is_empty() => {
                    normalize_fake_path(&b.meta.file_path) == normalize_fake_path(f)
                }
                _ => true,
            })
            .map(|b| b.meta.clone())
            .collect();
        out.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        out
    }

    pub fn get_backup_content(&self, id: &str) -> Result<String, String> {
        self.backups
            .iter()
            .find(|b| b.meta.id == id)
            .map(|b| b.content.clone())
            .ok_or_else(|| format!("Snapshot {} not found", id))
    }

    pub fn diff_backup_with_current(&self, id: &str) -> Result<Vec<DiffLine>, String> {
        let rec = self
            .backups
            .iter()
            .find(|b| b.meta.id == id)
            .ok_or_else(|| format!("Snapshot {} not found", id))?;
        let current = self
            .find_file(&rec.meta.file_path)
            .map(|f| f.content.as_str())
            .unwrap_or("");
        Ok(compute_line_diff(current, &rec.content))
    }

    pub fn restore_backup(&mut self, id: &str) -> Result<NpmrcFileInfo, String> {
        let (file_path, content) = {
            let rec = self
                .backups
                .iter()
                .find(|b| b.meta.id == id)
                .ok_or_else(|| format!("Snapshot {} not found", id))?;
            (rec.meta.file_path.clone(), rec.content.clone())
        };
        let idx = self
            .find_file_idx(&file_path)
            .ok_or_else(|| format!("Demo file not found: {}", file_path))?;
        self.record_backup(
            idx,
            &format!("Auto-backup before restoring snapshot {}", &id[..8.min(id.len())]),
        );
        self.files[idx].content = stamp_managed_header(&content);
        Ok(build_file_info(&self.files[idx]))
    }

    pub fn delete_backup(&mut self, id: &str) -> Result<(), String> {
        let before = self.backups.len();
        self.backups.retain(|b| b.meta.id != id);
        if self.backups.len() == before {
            return Err(format!("Snapshot {} not found", id));
        }
        Ok(())
    }

    pub fn get_system_node_info(&self) -> SystemNodeInfo {
        self.node_info.clone()
    }

    pub fn switch_nvm_version(&mut self, version: &str) -> SystemNodeInfo {
        let clean = version.trim().trim_start_matches(['v', 'V']).to_string();
        self.node_info.node_version = Some(clean.clone());
        self.node_info.active_nvm_version = Some(clean.clone());
        self.node_info.npm_version = Some(match clean.as_str() {
            "24.21.0" => "11.19.0".to_string(),
            "22.14.0" => "10.9.2".to_string(),
            "20.18.1" => "10.8.2".to_string(),
            _ => "10.7.0".to_string(),
        });
        self.node_info.clone()
    }

    pub fn default_ignores(&self) -> Vec<String> {
        get_default_os_ignores()
    }

    fn find_file(&self, path: &str) -> Option<&FakeFileRecord> {
        let norm = normalize_fake_path(path);
        self.files
            .iter()
            .find(|f| normalize_fake_path(&f.path) == norm)
    }

    fn find_file_idx(&self, path: &str) -> Option<usize> {
        let norm = normalize_fake_path(path);
        self.files
            .iter()
            .position(|f| normalize_fake_path(&f.path) == norm)
    }

    fn record_backup(&mut self, file_idx: usize, note: &str) -> String {
        let fp = self.files[file_idx].path.clone();
        let content = self.files[file_idx].content.clone();
        let ts = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
        let meta = make_backup_meta(&fp, &content, note, &ts);
        let id = meta.id.clone();
        self.backups.insert(0, FakeBackupRecord { meta, content });
        id
    }
}

fn normalize_fake_path(p: &str) -> String {
    p.replace('\\', "/").trim_end_matches('/').to_lowercase()
}

fn build_file_info(rec: &FakeFileRecord) -> NpmrcFileInfo {
    let parsed = parse_npmrc(&rec.content);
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
        path: rec.path.clone(),
        directory: rec.directory.clone(),
        layer: rec.layer.clone(),
        workspace_ids: rec.workspace_ids.clone(),
        exists: true,
        readonly: false,
        managed_by_app: parsed.managed_by_app,
        last_managed_at: parsed.last_managed_at,
        size_bytes: rec.content.len() as u64,
        modified_at: Some("2026-12-08T10:15:00Z".to_string()),
        entry_count,
        secret_count,
        raw_content: rec.content.clone(),
        entries: parsed.entries,
    }
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(bytes);
    hex::encode(h.finalize())
}

fn make_backup_meta(file_path: &str, content: &str, note: &str, created_at: &str) -> BackupMetadata {
    let parsed = parse_npmrc(content);
    BackupMetadata {
        id: Uuid::new_v4().to_string(),
        file_path: file_path.to_string(),
        file_path_hash: sha256_hex(file_path.as_bytes()),
        created_at: created_at.to_string(),
        size_bytes: content.len(),
        sha256: sha256_hex(content.as_bytes()),
        managed_by_app: parsed.managed_by_app,
        note: note.to_string(),
        encryption_scheme: "AES-256-GCM".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_fake_data_store_initializes_files_overrides_and_backups() {
        let store = FakeDataStore::new();
        let scan = store.scan_workspaces();
        assert_eq!(scan.files.len(), 5);
        assert_eq!(store.list_backups(None).len(), 1);

        let inh = store.resolve_inheritance(r"C:\Users\alex\Projects\acme-platform\packages\web-app");
        let save_exact = inh
            .effective_rules
            .iter()
            .find(|r| r.key == "save-exact")
            .expect("save-exact should exist");
        assert_eq!(save_exact.value, "false");
        assert!(!save_exact.overrides.is_empty());

        let portal_diags = store
            .analyze_file(r"C:\Users\alex\Projects\client-portal\.npmrc")
            .unwrap();
        assert!(portal_diags.iter().any(|d| d.code == "trailing_slash_mismatch"));
        assert!(portal_diags.iter().any(|d| d.code == "git_secret_risk"));
    }
}
