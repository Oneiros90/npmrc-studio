import { invoke } from "@tauri-apps/api/core";
import type {
  AppSettings,
  BackupMetadata,
  DiagnosticItem,
  DiffLine,
  InheritanceReport,
  NpmrcFileInfo,
  PatRotationResult,
  PatRotationTarget,
  RegistryTestResult,
  ScanResult,
  SystemNodeInfo,
  VaultStatus,
} from "../types";

export const api = {
  getSettings: () => invoke<AppSettings>("get_settings"),
  saveSettings: (settings: AppSettings) =>
    invoke<AppSettings>("save_settings", { settings }),
  getDefaultIgnores: () => invoke<string[]>("get_default_ignores"),
  scanWorkspaces: () => invoke<ScanResult>("scan_workspaces"),
  readNpmrcFile: (path: string) =>
    invoke<NpmrcFileInfo>("read_npmrc_file", { path }),
  createNpmrcFile: (path: string, initialContent?: string) =>
    invoke<NpmrcFileInfo>("create_npmrc_file", { path, initialContent }),
  saveNpmrcRaw: (path: string, content: string, note?: string) =>
    invoke<NpmrcFileInfo>("save_npmrc_raw", { path, content, note }),
  upsertNpmrcRule: (
    path: string,
    key: string,
    value: string,
    lineNumberHint?: number | null
  ) =>
    invoke<NpmrcFileInfo>("upsert_npmrc_rule", {
      path,
      key,
      value,
      lineNumberHint: lineNumberHint ?? null,
    }),
  deleteNpmrcRule: (
    path: string,
    key: string,
    lineNumberHint?: number | null
  ) =>
    invoke<NpmrcFileInfo>("delete_npmrc_rule", {
      path,
      key,
      lineNumberHint: lineNumberHint ?? null,
    }),
  reorderNpmrcRules: (path: string, orderedLineNumbers: number[]) =>
    invoke<NpmrcFileInfo>("reorder_npmrc_rules", {
      path,
      orderedLineNumbers,
    }),
  resolveInheritance: (targetDir: string) =>
    invoke<InheritanceReport>("resolve_inheritance", { targetDir }),
  rotatePatBulk: (
    targets: PatRotationTarget[],
    newPlainSecret: string,
    encodeAsBase64: boolean,
    note?: string
  ) =>
    invoke<PatRotationResult>("rotate_pat_bulk", {
      targets,
      newPlainSecret,
      encodeAsBase64,
      note,
    }),
  encodeBase64: (plain: string) => invoke<string>("encode_base64", { plain }),
  decodeBase64: (encoded: string) =>
    invoke<string>("decode_base64", { encoded }),
  getVaultStatus: () => invoke<VaultStatus>("get_vault_status"),
  unlockVaultWithPassphrase: (passphrase: string) =>
    invoke<VaultStatus>("unlock_vault_with_passphrase", { passphrase }),
  listBackups: (filePathFilter?: string) =>
    invoke<BackupMetadata[]>("list_backups", {
      filePathFilter: filePathFilter ?? null,
    }),
  getBackupContent: (id: string) =>
    invoke<string>("get_backup_content", { id }),
  diffBackupWithCurrent: (id: string) =>
    invoke<DiffLine[]>("diff_backup_with_current", { id }),
  restoreBackup: (id: string) => invoke<NpmrcFileInfo>("restore_backup", { id }),
  deleteBackup: (id: string) => invoke<void>("delete_backup", { id }),
  openContainingFolder: (path: string) =>
    invoke<void>("open_containing_folder", { path }),
  analyzeNpmrcFile: (path: string) =>
    invoke<DiagnosticItem[]>("analyze_npmrc_file", { path }),
  toggleNpmrcRules: (path: string, lineNumbers: number[], disable: boolean) =>
    invoke<NpmrcFileInfo>("toggle_npmrc_rules", {
      path,
      lineNumbers,
      disable,
    }),
  renameNpmrcRuleKey: (path: string, lineNumber: number, newKey: string) =>
    invoke<NpmrcFileInfo>("rename_npmrc_rule_key", {
      path,
      lineNumber,
      newKey,
    }),
  addNpmrcToGitignore: (repoDir: string) =>
    invoke<void>("add_npmrc_to_gitignore", { repoDir }),
  testRegistryAuth: (filePath: string, registryPrefix: string) =>
    invoke<RegistryTestResult>("test_registry_auth", {
      filePath,
      registryPrefix,
    }),
  getSystemNodeInfo: () => invoke<SystemNodeInfo>("get_system_node_info"),
  switchNvmVersion: (version: string) =>
    invoke<SystemNodeInfo>("switch_nvm_version", { version }),
};
