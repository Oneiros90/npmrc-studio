import {
  Eye,
  EyeOff,
  History,
  Lock,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api/tauri";
import { useAppStore } from "../store/useAppStore";
import type { BackupMetadata, DiffLine, NpmrcFileInfo } from "../types";
import { normalizePath } from "../utils/npmrcHelpers";

function maskSecretLine(line: string): string {
  const eq = line.indexOf("=");
  if (eq === -1) return line;
  const key = line.slice(0, eq).toLowerCase();
  if (
    key.includes("_password") ||
    key.includes("_authtoken") ||
    key.includes("_auth") ||
    key.endsWith("password") ||
    key.endsWith("otp")
  ) {
    return `${line.slice(0, eq + 1)}••••••••••••`;
  }
  return line;
}

interface FileHistoryModalProps {
  open: boolean;
  file: NpmrcFileInfo;
  onClose: () => void;
}

export function FileHistoryModal({
  open,
  file,
  onClose,
}: FileHistoryModalProps) {
  const { t } = useTranslation();
  const {
    backups,
    vaultStatus,
    refreshBackups,
    updateSingleFileInCache,
    showToast,
  } = useAppStore();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [diffLines, setDiffLines] = useState<DiffLine[]>([]);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [maskSecrets, setMaskSecrets] = useState(true);
  const [passphrase, setPassphrase] = useState("");
  const [unlocking, setUnlocking] = useState(false);

  const fileBackups = useMemo(() => {
    const target = normalizePath(file.path);
    return backups.filter((b) => normalizePath(b.filePath) === target);
  }, [backups, file.path]);

  const selectedMeta: BackupMetadata | null = useMemo(
    () => fileBackups.find((b) => b.id === selectedId) ?? null,
    [fileBackups, selectedId]
  );

  useEffect(() => {
    if (!open) return;
    if (
      fileBackups.length > 0 &&
      (!selectedId || !fileBackups.some((b) => b.id === selectedId))
    ) {
      setSelectedId(fileBackups[0].id);
    } else if (fileBackups.length === 0) {
      setSelectedId(null);
    }
  }, [open, fileBackups, selectedId]);

  useEffect(() => {
    if (!open || !selectedId || !vaultStatus?.unlocked) {
      setDiffLines([]);
      return;
    }
    let active = true;
    setLoadingDiff(true);
    void api
      .diffBackupWithCurrent(selectedId)
      .then((lines) => {
        if (active) setDiffLines(lines);
      })
      .catch((err) => {
        if (active) showToast("error", String(err));
      })
      .finally(() => {
        if (active) setLoadingDiff(false);
      });
    return () => {
      active = false;
    };
  }, [open, selectedId, vaultStatus?.unlocked, file.rawContent, showToast]);

  if (!open) return null;

  const handleUnlock = async () => {
    if (!passphrase) return;
    setUnlocking(true);
    try {
      await api.unlockVaultWithPassphrase(passphrase);
      setPassphrase("");
      await refreshBackups();
      showToast("success", t("backups.vaultUnlocked"));
    } catch (err) {
      showToast("error", String(err));
    } finally {
      setUnlocking(false);
    }
  };

  const handleRestore = async () => {
    if (!selectedMeta) return;
    try {
      const updated = await api.restoreBackup(selectedMeta.id);
      updateSingleFileInCache(updated);
      await refreshBackups();
      showToast("success", `Restored ${selectedMeta.filePath}`);
    } catch (err) {
      showToast("error", String(err));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteBackup(id);
      if (selectedId === id) setSelectedId(null);
      await refreshBackups();
      showToast("info", "Snapshot deleted");
    } catch (err) {
      showToast("error", String(err));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="glass-panel flex h-[84vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--glass-border)] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>{t("files.history")}</span>
            </h2>
            <p className="selectable-text font-mono-code mt-0.5 truncate text-xs text-muted-theme">
              {file.path}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                vaultStatus?.unlocked
                  ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                  : "border-amber-400/35 bg-amber-500/15 text-amber-300"
              }`}
            >
              {vaultStatus?.unlocked ? (
                <Unlock className="h-3.5 w-3.5" />
              ) : (
                <Lock className="h-3.5 w-3.5" />
              )}
              <span>
                {vaultStatus?.mode === "keychain"
                  ? t("backups.keychainMode")
                  : t("backups.passphraseMode")}
              </span>
              <span className="opacity-70">• {t("backups.encryptionLabel")}</span>
            </span>

            <button
              onClick={onClose}
              className="glass-button-subtle rounded-lg p-1.5"
              title={t("app.close")}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {!vaultStatus?.unlocked ? (
          <div className="flex flex-1 items-center justify-center p-8">
            <div className="glass-card w-full max-w-md rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <Lock className="h-5 w-5 text-amber-400" />
                <h3 className="text-sm font-semibold">
                  {t("backups.unlockTitle")}
                </h3>
              </div>
              <p className="text-xs text-muted-theme">
                {t("backups.unlockDesc")}
              </p>
              {vaultStatus?.lastError && (
                <p className="rounded-xl bg-rose-500/15 border border-rose-400/30 p-2.5 text-xs text-rose-300">
                  {vaultStatus.lastError}
                </p>
              )}
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder={t("backups.passphrasePlaceholder")}
                className="glass-input w-full rounded-xl px-3.5 py-2.5 text-xs"
              />
              <button
                onClick={() => void handleUnlock()}
                disabled={unlocking || passphrase.length < 4}
                className="glass-button-primary w-full rounded-xl px-4 py-2.5 text-xs font-semibold"
              >
                {t("backups.unlockBtn")}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 gap-4 overflow-hidden p-4">
            {/* Left: File Snapshot Timeline */}
            <div className="glass-card flex w-72 shrink-0 flex-col rounded-xl p-3">
              <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
                {fileBackups.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-theme">
                    {t("backups.noBackups")}
                  </div>
                ) : (
                  fileBackups.map((b) => {
                    const active = b.id === selectedId;
                    return (
                      <div
                        key={b.id}
                        role="button"
                        onClick={() => setSelectedId(b.id)}
                        className={`rounded-xl border p-3 transition ${
                          active
                            ? "border-emerald-400/50 bg-emerald-500/15"
                            : "border-[var(--glass-border)] bg-white/[0.02] hover:bg-white/[0.05]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[11px] font-semibold">
                            <History className="h-3 w-3 text-emerald-400" />
                            {new Date(b.createdAt).toLocaleString()}
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDelete(b.id);
                            }}
                            className="rounded-md p-1 text-faint-theme hover:text-rose-300"
                            title={t("app.delete")}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>

                        {b.note && (
                          <div className="mt-1.5 text-[11px] text-emerald-200/90">
                            {b.note}
                          </div>
                        )}
                        <div className="mt-1 text-[10px] text-faint-theme font-mono-code">
                          {b.sizeBytes} bytes
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Diff Viewer */}
            <div className="glass-card flex flex-1 flex-col overflow-hidden rounded-xl">
              {!selectedMeta ? (
                <div className="flex flex-1 items-center justify-center p-8 text-xs text-muted-theme">
                  {t("backups.selectSnapshot")}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--glass-border)] px-4 py-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold">
                        {t("backups.diffTitle")}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-muted-theme">
                        {new Date(selectedMeta.createdAt).toLocaleString()} •{" "}
                        {selectedMeta.sizeBytes} bytes
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setMaskSecrets((v) => !v)}
                        className="glass-button-subtle flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs"
                      >
                        {maskSecrets ? (
                          <Eye className="h-3.5 w-3.5" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5 text-amber-300" />
                        )}
                        <span>{t("backups.maskSecrets")}</span>
                      </button>

                      <button
                        onClick={() => void handleRestore()}
                        className="glass-button-primary flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{t("backups.restoreBtn")}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 font-mono-code text-xs leading-6">
                    {loadingDiff ? (
                      <div className="p-6 text-center text-muted-theme">
                        {t("app.loading")}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-[var(--glass-border)] bg-black/25 overflow-hidden">
                        {diffLines.map((line, idx) => {
                          const displayContent = maskSecrets
                            ? maskSecretLine(line.content)
                            : line.content;
                          const rowCls =
                            line.kind === "added"
                              ? "bg-emerald-500/15 text-emerald-200"
                              : line.kind === "removed"
                                ? "bg-rose-500/15 text-rose-200"
                                : "text-muted-theme";
                          const prefix =
                            line.kind === "added"
                              ? "+"
                              : line.kind === "removed"
                                ? "-"
                                : " ";

                          return (
                            <div
                              key={idx}
                              className={`flex items-start gap-3 px-3 py-0.5 ${rowCls}`}
                            >
                              <span className="w-8 shrink-0 text-right opacity-50 select-none">
                                {line.oldLine ?? ""}
                              </span>
                              <span className="w-8 shrink-0 text-right opacity-50 select-none">
                                {line.newLine ?? ""}
                              </span>
                              <span className="w-3 shrink-0 select-none font-bold">
                                {prefix}
                              </span>
                              <span className="selectable-text break-all whitespace-pre-wrap">
                                {displayContent}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
