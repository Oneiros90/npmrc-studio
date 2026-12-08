import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  FilePlus2,
  FolderOpen,
  KeyRound,
  Loader2,
  Search,
  Settings,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api/tauri";
import { useAppStore } from "../store/useAppStore";
import { getFolderName } from "../utils/npmrcHelpers";

interface SidebarProps {
  onOpenPalette: () => void;
}

export function Sidebar({ onOpenPalette }: SidebarProps) {
  const { t } = useTranslation();
  const {
    activeTab,
    setActiveTab,
    scanResult,
    selectedFilePath,
    selectFile,
    updateSingleFileInCache,
    refreshScan,
    systemNodeInfo,
    setSystemNodeInfo,
    showToast,
  } = useAppStore();

  const [fileFilter, setFileFilter] = useState("");
  const [switchingNvm, setSwitchingNvm] = useState(false);

  const selectedPath = useMemo(
    () =>
      scanResult?.files.find((f) => f.path === selectedFilePath)?.path ??
      scanResult?.files[0]?.path ??
      null,
    [scanResult, selectedFilePath]
  );

  const filteredFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    return (scanResult?.files ?? []).filter((f) => {
      if (!q) return true;
      const folder = getFolderName(f.directory, f.path).toLowerCase();
      return folder.includes(q) || f.path.toLowerCase().includes(q);
    });
  }, [scanResult, fileFilter]);

  const handleCreateFileInFolder = async () => {
    try {
      const dir = await openDialog({
        directory: true,
        multiple: false,
        title: t("files.createAt"),
      });
      if (!dir || typeof dir !== "string") return;
      const sep = dir.includes("\\") ? "\\" : "/";
      const target = `${dir.replace(/[\\/]+$/, "")}${sep}.npmrc`;
      const created = await api.createNpmrcFile(target, "");
      updateSingleFileInCache(created);
      await refreshScan();
      selectFile(created.path);
      setActiveTab("files");
      showToast("success", `Created ${created.path}`);
    } catch (err) {
      showToast("error", String(err));
    }
  };

  const handleSwitchNvm = async (ver: string) => {
    if (!ver) return;
    setSwitchingNvm(true);
    try {
      const updated = await api.switchNvmVersion(ver);
      setSystemNodeInfo(updated);
      await refreshScan();
      showToast(
        "success",
        t("app.nvmSwitched", {
          node: updated.activeNvmVersion ?? ver,
          npm: updated.npmVersion ?? "?",
        })
      );
    } catch (err) {
      showToast("error", String(err));
    } finally {
      setSwitchingNvm(false);
    }
  };

  const activeNvm =
    systemNodeInfo?.activeNvmVersion ?? systemNodeInfo?.nodeVersion ?? "";

  return (
    <aside className="glass-panel flex h-full w-72 shrink-0 flex-col rounded-2xl p-3.5 overflow-hidden">
      {/* Header: Brand + New + Settings icon buttons */}
      <div className="flex items-center justify-between gap-2 pb-3">
        <button
          onClick={() => setActiveTab("files")}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 via-teal-500 to-amber-400 text-xs font-bold text-zinc-950 shadow-md shadow-emerald-500/20">
            N
          </div>
          <h1 className="text-sm font-semibold tracking-tight leading-none">
            {t("app.name")}
          </h1>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => void handleCreateFileInFolder()}
            className="glass-button-subtle rounded-lg p-1.5 text-emerald-400"
            title={t("files.createAt")}
            aria-label={t("files.createAt")}
          >
            <FilePlus2 className="h-4 w-4" />
          </button>

          <button
            onClick={() =>
              setActiveTab(activeTab === "settings" ? "files" : "settings")
            }
            className={`rounded-lg p-1.5 transition border ${
              activeTab === "settings"
                ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-300"
                : "glass-button-subtle text-muted-theme hover:text-[var(--text-primary)]"
            }`}
            title={t("nav.settings")}
            aria-label={t("nav.settings")}
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Search input + Ctrl+K button */}
      <div className="flex items-center gap-1.5 mb-3">
        <div className="relative flex-1">
          <Search className="search-icon pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 z-10" />
          <input
            value={fileFilter}
            onChange={(e) => setFileFilter(e.target.value)}
            placeholder={t("files.filterPlaceholder")}
            className="glass-input w-full rounded-xl pl-8 pr-2.5 py-2 text-xs"
          />
        </div>
        <button
          onClick={onOpenPalette}
          className="glass-button-subtle shrink-0 rounded-xl px-2 py-2 font-mono-code text-[10px] font-medium text-muted-theme hover:border-emerald-400/50"
          title={t("app.searchPlaceholder")}
        >
          Ctrl+K
        </button>
      </div>

      {/* Full-height file list */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5">
        {filteredFiles.map((f) => {
          const active = activeTab === "files" && selectedPath === f.path;
          const folderName = getFolderName(f.directory, f.path);

          return (
            <button
              key={f.path}
              onClick={() => {
                selectFile(f.path);
                setActiveTab("files");
              }}
              title={f.path}
              className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                active
                  ? "border-emerald-400/50 bg-emerald-500/15 shadow-sm"
                  : "border-[var(--glass-border)] bg-white/[0.02] hover:bg-white/[0.06]"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <FolderOpen
                  className={`h-3.5 w-3.5 shrink-0 ${
                    active ? "text-emerald-300" : "text-muted-theme"
                  }`}
                />
                <span className="truncate text-xs font-medium">
                  {folderName}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 text-[11px] text-muted-theme">
                {f.exists ? (
                  <>
                    <span
                      className="rounded-md bg-white/10 px-1.5 py-0.5 font-medium tabular-nums"
                      title={t("files.rulesCount", { count: f.entryCount })}
                    >
                      {f.entryCount}
                    </span>
                    {f.secretCount > 0 && (
                      <span
                        className="flex items-center gap-0.5 rounded-md bg-amber-500/15 px-1.5 py-0.5 font-medium text-amber-300 tabular-nums"
                        title={t("files.secretsCount", {
                          count: f.secretCount,
                        })}
                      >
                        <KeyRound className="h-2.5 w-2.5" />
                        {f.secretCount}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-[10px] text-faint-theme italic">—</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Compact bottom status bar (scoped strictly to the left sidebar width) */}
      <div className="mt-2.5 pt-2.5 border-t border-[var(--glass-border)] flex items-center justify-between gap-2 text-[11px] text-muted-theme">
        <div
          className="flex items-center gap-1.5 min-w-0"
          title={
            systemNodeInfo?.nodeVersion
              ? `Node v${systemNodeInfo.nodeVersion}`
              : undefined
          }
        >
          <span
            className={`h-1.5 w-1.5 rounded-full shrink-0 ${
              systemNodeInfo?.npmVersion ? "bg-emerald-400" : "bg-zinc-500"
            }`}
          />
          <span className="font-mono-code truncate">
            {systemNodeInfo?.npmVersion
              ? `npm v${systemNodeInfo.npmVersion}`
              : "npm —"}
          </span>
        </div>

        {systemNodeInfo?.nvmAvailable &&
          systemNodeInfo.availableVersions.length > 0 && (
            <div className="flex items-center gap-1 shrink-0">
              {switchingNvm && (
                <Loader2 className="h-3 w-3 animate-spin text-emerald-400" />
              )}
              <select
                value={activeNvm}
                disabled={switchingNvm}
                onChange={(e) => void handleSwitchNvm(e.target.value)}
                title={t("app.nvmSwitchTooltip")}
                className="glass-input rounded-lg px-1.5 py-0.5 font-mono-code text-[10px]"
              >
                {systemNodeInfo.availableVersions.map((ver) => (
                  <option key={ver} value={ver}>
                    nvm v{ver}
                  </option>
                ))}
              </select>
            </div>
          )}
      </div>
    </aside>
  );
}
