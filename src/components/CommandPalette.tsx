import { FileCode2, Search, Settings } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppStore } from "../store/useAppStore";
import type { NavTab } from "../types";
import { LayerBadge } from "./LayerBadge";

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { scanResult, selectFile, setActiveTab } = useAppStore();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  const q = query.trim().toLowerCase();

  const views: { id: NavTab; label: string; icon: typeof FileCode2 }[] = [
    { id: "files", label: t("nav.files"), icon: FileCode2 },
    { id: "settings", label: t("nav.settings"), icon: Settings },
  ];

  const filteredViews = useMemo(
    () => views.filter((v) => !q || v.label.toLowerCase().includes(q)),
    [q, views]
  );

  const filteredFiles = useMemo(
    () =>
      (scanResult?.files ?? [])
        .filter((f) => !q || f.path.toLowerCase().includes(q))
        .slice(0, 8),
    [scanResult, q]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 backdrop-blur-sm pt-24 px-4"
      onClick={onClose}
    >
      <div
        className="glass-panel w-full max-w-xl overflow-hidden rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--glass-border)] px-4 py-3">
          <Search className="h-4 w-4 text-emerald-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
            }}
            placeholder={t("palette.placeholder")}
            className="w-full bg-transparent text-sm outline-none placeholder:text-faint-theme"
          />
          <kbd className="rounded-md border border-[var(--glass-border)] px-1.5 py-0.5 text-[10px] text-muted-theme">
            ESC
          </kbd>
        </div>

        <div className="max-h-96 overflow-y-auto p-3 space-y-4">
          {filteredViews.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-faint-theme">
                {t("palette.views")}
              </div>
              <div className="space-y-1">
                {filteredViews.map((v) => {
                  const Icon = v.icon;
                  return (
                    <button
                      key={v.id}
                      onClick={() => {
                        setActiveTab(v.id);
                        onClose();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm hover:bg-emerald-500/15 transition text-left"
                    >
                      <Icon className="h-4 w-4 text-emerald-400" />
                      <span>{v.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {filteredFiles.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-faint-theme">
                {t("palette.files")}
              </div>
              <div className="space-y-1">
                {filteredFiles.map((f) => (
                  <button
                    key={f.path}
                    onClick={() => {
                      selectFile(f.path);
                      setActiveTab("files");
                      onClose();
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs hover:bg-emerald-500/15 transition text-left"
                  >
                    <span className="font-mono-code truncate">{f.path}</span>
                    <LayerBadge layer={f.layer} compact />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
