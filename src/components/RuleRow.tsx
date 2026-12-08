import {
  AlertTriangle,
  ArrowUpRight,
  Binary,
  Check,
  Eye,
  EyeOff,
  GripVertical,
  Power,
  Trash2,
  Wrench,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DiagnosticItem, NpmrcEntry, OverriddenRule } from "../types";
import { getFolderName, maskValue } from "../utils/npmrcHelpers";

interface RuleRowProps {
  entry: NpmrcEntry;
  isChild: boolean;
  registryKey?: string;
  isRevealed: boolean;
  isEditing: boolean;
  editValue: string;
  encodeEditB64: boolean;
  updateAllMatching: boolean;
  matchingOtherCount: number;
  decodedValue?: string;
  overriddenList: OverriddenRule[];
  diagnostics: DiagnosticItem[];
  saving: boolean;
  isDragged: boolean;
  showBeforeLine: boolean;
  showAfterLine: boolean;
  setContainerRef: (el: HTMLDivElement | null) => void;
  onStartDrag: () => void;
  onEditChange: (val: string) => void;
  onEncodeB64Change: (checked: boolean) => void;
  onUpdateAllMatchingChange: (checked: boolean) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onStartEdit: () => void;
  onToggleReveal: () => void;
  onDecodeInline: () => void;
  onToggleDisabled: () => void;
  onDelete: () => void;
  onApplyFix: (diag: DiagnosticItem) => void;
  onOpenOverriddenFile: (sourcePath: string) => void;
}

export function RuleRow({
  entry,
  isChild,
  isRevealed,
  isEditing,
  editValue,
  encodeEditB64,
  updateAllMatching,
  matchingOtherCount,
  decodedValue,
  overriddenList,
  diagnostics,
  saving,
  isDragged,
  showBeforeLine,
  showAfterLine,
  setContainerRef,
  onStartDrag,
  onEditChange,
  onEncodeB64Change,
  onUpdateAllMatchingChange,
  onSaveEdit,
  onCancelEdit,
  onStartEdit,
  onToggleReveal,
  onDecodeInline,
  onToggleDisabled,
  onDelete,
  onApplyFix,
  onOpenOverriddenFile,
}: RuleRowProps) {
  const { t } = useTranslation();

  const displayVal =
    entry.isSecret && !isRevealed
      ? maskValue(entry.value ?? "")
      : (entry.value ?? "");
  const labelText = isChild
    ? `:${entry.subKey ?? entry.key}`
    : (entry.key ?? "");

  return (
    <div ref={setContainerRef} className="relative">
      {showBeforeLine && (
        <div className="pointer-events-none absolute -top-1 left-5 right-0 z-20 h-0.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
      )}
      <div
        className={`group flex items-center gap-1 transition ${
          isDragged ? "opacity-45 scale-[0.99]" : ""
        } ${entry.disabled ? "opacity-55" : ""}`}
      >
        <div
          role="presentation"
          title={t("files.dragToReorder")}
          onPointerDown={(e) => {
            if (isEditing) return;
            e.preventDefault();
            e.stopPropagation();
            onStartDrag();
          }}
          className="drag-handle flex items-center justify-center rounded-md py-1.5 text-faint-theme opacity-40 group-hover:opacity-100 hover:bg-white/10 hover:text-emerald-300 transition shrink-0"
        >
          <GripVertical className="h-4 w-4" />
        </div>

        <div
          className={`flex flex-1 items-start justify-between gap-3 min-w-0 transition ${
            isChild
              ? "rounded-xl border border-[var(--glass-border)] bg-white/[0.025] hover:bg-white/[0.05] px-3 py-2.5"
              : "glass-card glass-card-interactive rounded-xl p-3.5"
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`selectable-text font-mono-code text-xs font-semibold text-amber-300 break-all ${
                  entry.disabled ? "line-through opacity-70" : ""
                }`}
              >
                {labelText}
              </span>
              {entry.disabled && (
                <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-muted-theme">
                  {t("files.disabledBadge")}
                </span>
              )}
              {entry.isBase64Candidate && (
                <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 border border-emerald-400/25">
                  {t("files.base64Badge")}
                </span>
              )}
              {entry.envVarStatuses.map((ev) => (
                <span
                  key={ev.name}
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium border ${
                    ev.isSet
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                      : "bg-rose-500/15 text-rose-300 border-rose-400/30"
                  }`}
                  title={
                    ev.isSet
                      ? t("files.envVarSetTooltip", { name: ev.name })
                      : t("files.envVarMissingTooltip", { name: ev.name })
                  }
                >
                  ENV: {ev.name} {ev.isSet ? "✓" : "✕"}
                </span>
              ))}
            </div>

            {isEditing ? (
              <div className="mt-2.5 space-y-2">
                <div className="flex gap-2">
                  <input
                    value={editValue}
                    onChange={(e) => onEditChange(e.target.value)}
                    className="glass-input font-mono-code flex-1 rounded-xl px-3 py-1.5 text-xs"
                    autoFocus
                  />
                  <button
                    onClick={onSaveEdit}
                    disabled={saving}
                    className="glass-button-primary flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{t("app.save")}</span>
                  </button>
                  <button
                    onClick={onCancelEdit}
                    className="glass-button-subtle rounded-xl px-3 py-1.5 text-xs"
                  >
                    {t("app.cancel")}
                  </button>
                </div>
                {entry.isSecret && (
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 text-[11px] text-muted-theme">
                      <input
                        type="checkbox"
                        checked={encodeEditB64}
                        onChange={(e) => onEncodeB64Change(e.target.checked)}
                      />
                      <span>{t("files.encodeBase64Inline")}</span>
                    </label>
                    {matchingOtherCount > 0 && (
                      <label className="flex items-center gap-2 text-[11px] text-emerald-300">
                        <input
                          type="checkbox"
                          checked={updateAllMatching}
                          onChange={(e) =>
                            onUpdateAllMatchingChange(e.target.checked)
                          }
                        />
                        <span>
                          {t("files.updateMatchingSecrets", {
                            count: matchingOtherCount,
                          })}
                        </span>
                      </label>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="selectable-text mt-1 font-mono-code text-xs text-[var(--text-primary)] break-all">
                {displayVal || (
                  <span className="text-faint-theme italic">(empty)</span>
                )}
              </div>
            )}

            {decodedValue && isRevealed && (
              <div className="selectable-text mt-2 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-mono-code text-emerald-200 break-all">
                Decoded: {decodedValue}
              </div>
            )}

            {diagnostics.length > 0 && (
              <div className="mt-2 space-y-1">
                {diagnostics.map((diag) => (
                  <div
                    key={diag.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                      diag.severity === "error"
                        ? "border-rose-400/35 bg-rose-500/10 text-rose-300"
                        : diag.severity === "warning"
                          ? "border-amber-400/35 bg-amber-500/10 text-amber-300"
                          : "border-[var(--glass-border)] bg-white/5 text-muted-theme"
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                      <span>
                        {t(`diagnostics.${diag.code}`, {
                          detail: diag.detail ?? "",
                        })}
                      </span>
                    </span>
                    {diag.fix && (
                      <button
                        onClick={() => onApplyFix(diag)}
                        disabled={saving}
                        className="inline-flex items-center gap-1 rounded-md border border-current/30 bg-white/10 px-2 py-0.5 text-[10px] font-semibold hover:bg-white/20 transition shrink-0"
                      >
                        <Wrench className="h-2.5 w-2.5" />
                        <span>{t(diag.fix.labelKey)}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {overriddenList.length > 0 && (
              <div className="mt-2 space-y-1 border-l-2 border-amber-400/40 pl-2.5">
                {overriddenList.map((ov, idx) => {
                  const ovVal =
                    entry.isSecret && !isRevealed
                      ? maskValue(ov.value)
                      : ov.value;
                  const ovParentDir = ov.sourcePath.replace(
                    /[\\/]\.npmrc$/i,
                    ""
                  );
                  const ovFolder = getFolderName(ovParentDir, ov.sourcePath);
                  const isEnv = ov.sourcePath.startsWith("ENV:");

                  return (
                    <div
                      key={`${ov.sourcePath}-${idx}`}
                      className="flex flex-wrap items-center gap-2 text-[11px] text-muted-theme"
                    >
                      <span className="text-[10px] font-medium uppercase tracking-wide text-amber-300/90">
                        {t("files.overridesLabel")}:
                      </span>
                      <span className="selectable-text font-mono-code line-through opacity-65 break-all">
                        {ovVal || "(empty)"}
                      </span>
                      {isEnv ? (
                        <span className="selectable-text font-mono-code text-[10px] text-faint-theme">
                          {ov.sourcePath}
                        </span>
                      ) : (
                        <button
                          onClick={() => onOpenOverriddenFile(ov.sourcePath)}
                          title={t("files.openFileTooltip", {
                            path: ov.sourcePath,
                          })}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-400/25 bg-amber-500/10 px-1.5 py-0.5 font-mono-code text-[10px] text-amber-200 hover:bg-amber-500/20 hover:border-amber-400/50 transition"
                        >
                          <span>{ovFolder}/.npmrc</span>
                          <ArrowUpRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {!isEditing && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={onToggleDisabled}
                disabled={saving}
                className={`rounded-lg p-1.5 border transition ${
                  entry.disabled
                    ? "border-[var(--glass-border)] bg-white/5 text-faint-theme hover:text-emerald-300"
                    : "glass-button-subtle text-emerald-400"
                }`}
                title={
                  entry.disabled
                    ? t("files.enableRule")
                    : t("files.disableRule")
                }
              >
                <Power className="h-3.5 w-3.5" />
              </button>
              {entry.isSecret && (
                <button
                  onClick={onToggleReveal}
                  className="glass-button-subtle rounded-lg p-1.5"
                  title={t("app.reveal")}
                >
                  {isRevealed ? (
                    <EyeOff className="h-3.5 w-3.5 text-amber-300" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
              {entry.isBase64Candidate && (
                <button
                  onClick={onDecodeInline}
                  className="glass-button-subtle rounded-lg p-1.5"
                  title={t("files.decodeBase64Inline")}
                >
                  <Binary className="h-3.5 w-3.5 text-emerald-400" />
                </button>
              )}
              <button
                onClick={onStartEdit}
                className="glass-button-subtle rounded-lg px-2.5 py-1 text-xs"
              >
                {t("app.edit")}
              </button>
              <button
                onClick={onDelete}
                className="glass-button-subtle rounded-lg p-1.5 hover:border-rose-400/50 hover:text-rose-300"
                title={t("app.delete")}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
      {showAfterLine && (
        <div className="pointer-events-none absolute -bottom-1 left-5 right-0 z-20 h-0.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
      )}
    </div>
  );
}
