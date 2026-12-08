import { Globe, GripVertical, Loader2, Power, Wifi } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { RegistryTestResult } from "../types";
import type { VisualGroup } from "../utils/npmrcHelpers";

type RegistryGroup = Extract<VisualGroup, { kind: "registry" }>;

interface RegistryGroupCardProps {
  group: RegistryGroup;
  isDragged: boolean;
  showBeforeLine: boolean;
  showAfterLine: boolean;
  isTesting: boolean;
  testResult?: RegistryTestResult;
  saving: boolean;
  setContainerRef: (el: HTMLDivElement | null) => void;
  onStartDrag: () => void;
  onTestRegistry: () => void;
  onToggleGroup: (disable: boolean) => void;
  children: ReactNode;
}

export function RegistryGroupCard({
  group,
  isDragged,
  showBeforeLine,
  showAfterLine,
  isTesting,
  testResult,
  saving,
  setContainerRef,
  onStartDrag,
  onTestRegistry,
  onToggleGroup,
  children,
}: RegistryGroupCardProps) {
  const { t } = useTranslation();
  const allDisabled = group.entries.every((e) => e.disabled);

  return (
    <div ref={setContainerRef} className="relative">
      {showBeforeLine && (
        <div className="pointer-events-none absolute -top-1.5 left-5 right-0 z-20 h-0.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
      )}
      <div
        className={`group flex items-center gap-1 transition ${
          isDragged ? "opacity-45 scale-[0.99]" : ""
        }`}
      >
        <div
          role="presentation"
          title={t("files.dragToReorder")}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onStartDrag();
          }}
          className="drag-handle flex items-center justify-center rounded-md py-1.5 text-faint-theme opacity-40 group-hover:opacity-100 hover:bg-white/10 hover:text-emerald-300 transition shrink-0"
        >
          <GripVertical className="h-4 w-4" />
        </div>

        <div className="glass-card flex-1 min-w-0 rounded-2xl p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--glass-border)]">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Globe className="h-3.5 w-3.5 shrink-0 text-teal-400" />
              <span
                className={`selectable-text font-mono-code text-xs font-semibold text-teal-300 truncate ${
                  allDisabled ? "line-through opacity-60" : ""
                }`}
              >
                {group.displayUrl}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {testResult && (
                <span
                  title={testResult.message}
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    testResult.status === "ok"
                      ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                      : testResult.status === "not_found"
                        ? "border-amber-400/35 bg-amber-500/15 text-amber-300"
                        : "border-rose-400/35 bg-rose-500/15 text-rose-300"
                  }`}
                >
                  {testResult.status === "ok"
                    ? `✓ ${testResult.username ?? "OK"}`
                    : testResult.httpStatus
                      ? `${testResult.httpStatus}`
                      : "Err"}
                </span>
              )}

              <button
                onClick={onTestRegistry}
                disabled={isTesting || allDisabled}
                className="glass-button-subtle flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-medium"
                title={t("files.testAuthTooltip")}
              >
                {isTesting ? (
                  <Loader2 className="h-3 w-3 animate-spin text-emerald-400" />
                ) : (
                  <Wifi className="h-3 w-3 text-emerald-400" />
                )}
                <span>{t("files.testAuth")}</span>
              </button>

              <button
                onClick={() => onToggleGroup(!allDisabled)}
                disabled={saving}
                className={`rounded-lg p-1 border transition ${
                  allDisabled
                    ? "border-[var(--glass-border)] bg-white/5 text-faint-theme hover:text-emerald-300"
                    : "glass-button-subtle text-emerald-400"
                }`}
                title={
                  allDisabled
                    ? t("files.enableGroup")
                    : t("files.disableGroup")
                }
              >
                <Power className="h-3 w-3" />
              </button>

              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-muted-theme">
                {t("files.registryRulesCount", {
                  count: group.entries.length,
                })}
              </span>
            </div>
          </div>

          <div className="space-y-2">{children}</div>
        </div>
      </div>
      {showAfterLine && (
        <div className="pointer-events-none absolute -bottom-1.5 left-5 right-0 z-20 h-0.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
      )}
    </div>
  );
}
