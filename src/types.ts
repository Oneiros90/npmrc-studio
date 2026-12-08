export type VaultMode = "keychain" | "passphrase";

export interface WorkspaceConfig {
  id: string;
  path: string;
  label: string;
  enabled: boolean;
  maxDepth: number;
}

export interface AppSettings {
  workspaces: WorkspaceConfig[];
  customIgnores: string[];
  useDefaultOsIgnores: boolean;
  language: string;
  theme: "dark" | "light" | string;
  vaultMode: VaultMode;
}

export type NpmrcLayerKind =
  | "builtin"
  | "global"
  | "user"
  | "parent"
  | "project"
  | "env";

export type NpmrcEntryKind =
  | "standard"
  | "scopedRegistry"
  | "registryAuth"
  | "arrayItem"
  | "comment"
  | "blank";

export interface EnvVarStatus {
  name: string;
  isSet: boolean;
}

export interface NpmrcEntry {
  id: string;
  lineNumber: number;
  rawLine: string;
  kind: NpmrcEntryKind;
  disabled: boolean;
  key: string | null;
  value: string | null;
  registryPrefix: string | null;
  scope: string | null;
  subKey: string | null;
  isSecret: boolean;
  isBase64Candidate: boolean;
  envVars: string[];
  envVarStatuses: EnvVarStatus[];
}

export interface NpmrcFileInfo {
  path: string;
  directory: string;
  layer: NpmrcLayerKind;
  workspaceIds: string[];
  exists: boolean;
  readonly: boolean;
  managedByApp: boolean;
  lastManagedAt: string | null;
  sizeBytes: number;
  modifiedAt: string | null;
  entryCount: number;
  secretCount: number;
  rawContent: string;
  entries: NpmrcEntry[];
}

export interface ScanResult {
  files: NpmrcFileInfo[];
  scannedDirectories: number;
  ignoredDirectories: number;
  userHome: string;
  osName: string;
  globalNpmrcPath: string | null;
}

export interface OverriddenRule {
  value: string;
  sourcePath: string;
  sourceLayer: NpmrcLayerKind;
  lineNumber: number | null;
}

export interface EffectiveRule {
  key: string;
  displayKey: string;
  value: string;
  sourcePath: string;
  sourceLayer: NpmrcLayerKind;
  lineNumber: number | null;
  isSecret: boolean;
  isArray: boolean;
  arrayValues: string[];
  overrides: OverriddenRule[];
}

export interface LayerSummary {
  layer: NpmrcLayerKind;
  path: string;
  exists: boolean;
  ruleCount: number;
  precedenceRank: number;
}

export interface InheritanceReport {
  targetDir: string;
  layers: LayerSummary[];
  effectiveRules: EffectiveRule[];
}

export interface BackupMetadata {
  id: string;
  filePath: string;
  filePathHash: string;
  createdAt: string;
  sizeBytes: number;
  sha256: string;
  managedByApp: boolean;
  note: string;
  encryptionScheme: string;
}

export interface VaultStatus {
  unlocked: boolean;
  mode: VaultMode;
  hasKeychainKey: boolean;
  hasPassphraseVerifier: boolean;
  backupCount: number;
  vaultDir: string;
  lastError: string | null;
}

export interface PatRotationTarget {
  filePath: string;
  key: string;
}

export interface PatRotationResult {
  updatedFiles: string[];
  backupIds: string[];
  encodedValue: string;
}

export interface DiffLine {
  kind: "unchanged" | "added" | "removed";
  oldLine: number | null;
  newLine: number | null;
  content: string;
}

export interface DiagnosticFix {
  kind: "replace_key" | "delete_rule" | "add_to_gitignore" | string;
  labelKey: string;
  lineNumber: number | null;
  newKey: string | null;
  targetPath: string | null;
}

export interface DiagnosticItem {
  id: string;
  severity: "error" | "warning" | "info" | string;
  code: string;
  lineNumber: number | null;
  detail: string | null;
  fix: DiagnosticFix | null;
}

export interface RegistryTestResult {
  status: "ok" | "unauthorized" | "not_found" | "error" | string;
  httpStatus: number | null;
  username: string | null;
  message: string;
}

export interface SystemNodeInfo {
  npmVersion: string | null;
  nodeVersion: string | null;
  nvmAvailable: boolean;
  nvmKind: string | null;
  activeNvmVersion: string | null;
  availableVersions: string[];
}

export type NavTab = "files" | "settings";
