use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceConfig {
    pub id: String,
    pub path: String,
    pub label: String,
    pub enabled: bool,
    pub max_depth: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum VaultMode {
    Keychain,
    Passphrase,
}

impl Default for VaultMode {
    fn default() -> Self {
        Self::Keychain
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub workspaces: Vec<WorkspaceConfig>,
    pub custom_ignores: Vec<String>,
    pub use_default_os_ignores: bool,
    pub language: String,
    pub theme: String,
    pub vault_mode: VaultMode,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "camelCase")]
pub enum NpmrcLayerKind {
    Builtin,
    Global,
    User,
    Parent,
    Project,
    Env,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum NpmrcEntryKind {
    Standard,
    ScopedRegistry,
    RegistryAuth,
    ArrayItem,
    Comment,
    Blank,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvVarStatus {
    pub name: String,
    pub is_set: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NpmrcEntry {
    pub id: String,
    pub line_number: usize,
    pub raw_line: String,
    pub kind: NpmrcEntryKind,
    pub disabled: bool,
    pub key: Option<String>,
    pub value: Option<String>,
    pub registry_prefix: Option<String>,
    pub scope: Option<String>,
    pub sub_key: Option<String>,
    pub is_secret: bool,
    pub is_base64_candidate: bool,
    pub env_vars: Vec<String>,
    pub env_var_statuses: Vec<EnvVarStatus>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NpmrcFileInfo {
    pub path: String,
    pub directory: String,
    pub layer: NpmrcLayerKind,
    pub workspace_ids: Vec<String>,
    pub exists: bool,
    pub readonly: bool,
    pub managed_by_app: bool,
    pub last_managed_at: Option<String>,
    pub size_bytes: u64,
    pub modified_at: Option<String>,
    pub entry_count: usize,
    pub secret_count: usize,
    pub raw_content: String,
    pub entries: Vec<NpmrcEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    pub files: Vec<NpmrcFileInfo>,
    pub scanned_directories: usize,
    pub ignored_directories: usize,
    pub user_home: String,
    pub os_name: String,
    pub global_npmrc_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverriddenRule {
    pub value: String,
    pub source_path: String,
    pub source_layer: NpmrcLayerKind,
    pub line_number: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectiveRule {
    pub key: String,
    pub display_key: String,
    pub value: String,
    pub source_path: String,
    pub source_layer: NpmrcLayerKind,
    pub line_number: Option<usize>,
    pub is_secret: bool,
    pub is_array: bool,
    pub array_values: Vec<String>,
    pub overrides: Vec<OverriddenRule>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayerSummary {
    pub layer: NpmrcLayerKind,
    pub path: String,
    pub exists: bool,
    pub rule_count: usize,
    pub precedence_rank: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InheritanceReport {
    pub target_dir: String,
    pub layers: Vec<LayerSummary>,
    pub effective_rules: Vec<EffectiveRule>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupMetadata {
    pub id: String,
    pub file_path: String,
    pub file_path_hash: String,
    pub created_at: String,
    pub size_bytes: usize,
    pub sha256: String,
    pub managed_by_app: bool,
    pub note: String,
    pub encryption_scheme: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatus {
    pub unlocked: bool,
    pub mode: VaultMode,
    pub has_keychain_key: bool,
    pub has_passphrase_verifier: bool,
    pub backup_count: usize,
    pub vault_dir: String,
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatRotationTarget {
    pub file_path: String,
    pub key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatRotationResult {
    pub updated_files: Vec<String>,
    pub backup_ids: Vec<String>,
    pub encoded_value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffLine {
    pub kind: String,
    pub old_line: Option<usize>,
    pub new_line: Option<usize>,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticFix {
    pub kind: String,
    pub label_key: String,
    pub line_number: Option<usize>,
    pub new_key: Option<String>,
    pub target_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticItem {
    pub id: String,
    pub severity: String,
    pub code: String,
    pub line_number: Option<usize>,
    pub detail: Option<String>,
    pub fix: Option<DiagnosticFix>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegistryTestResult {
    pub status: String,
    pub http_status: Option<u16>,
    pub username: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemNodeInfo {
    pub npm_version: Option<String>,
    pub node_version: Option<String>,
    pub nvm_available: bool,
    pub nvm_kind: Option<String>,
    pub active_nvm_version: Option<String>,
    pub available_versions: Vec<String>,
}
