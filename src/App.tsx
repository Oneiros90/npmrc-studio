import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AmbientBackground } from "./components/AmbientBackground";
import { CommandPalette } from "./components/CommandPalette";
import { FilesView } from "./components/FilesView";
import { SettingsView } from "./components/SettingsView";
import { Sidebar } from "./components/Sidebar";
import { useAppStore } from "./store/useAppStore";

export function App() {
  const { t } = useTranslation();
  const {
    activeTab,
    loading,
    toast,
    clearToast,
    initialize,
    silentRefreshScan,
  } = useAppStore();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const lastFocusScanRef = useRef<number>(0);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  // Silent automatic rescan whenever the app window regains focus
  useEffect(() => {
    const onFocus = () => {
      const now = Date.now();
      if (now - lastFocusScanRef.current < 2000) return;
      lastFocusScanRef.current = now;
      void silentRefreshScan();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [silentRefreshScan]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="relative flex h-screen w-screen overflow-hidden p-4 gap-4">
      <AmbientBackground />

      {/* Unified Left Sidebar */}
      <Sidebar onOpenPalette={() => setPaletteOpen(true)} />

      {/* Right Main Panel */}
      <main className="flex-1 min-w-0 overflow-hidden">
        {loading ? (
          <div className="glass-panel flex h-full items-center justify-center rounded-2xl">
            <div className="flex flex-col items-center gap-3">
              <div className="h-9 w-9 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
              <p className="text-xs text-muted-theme">{t("app.loading")}</p>
            </div>
          </div>
        ) : (
          <>
            {activeTab === "files" && <FilesView />}
            {activeTab === "settings" && <SettingsView />}
          </>
        )}
      </main>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50">
          <div
            className={`glass-panel flex items-center gap-2.5 rounded-xl px-4 py-3 text-xs font-medium shadow-2xl border ${
              toast.kind === "success"
                ? "border-emerald-400/40 text-emerald-200"
                : toast.kind === "error"
                  ? "border-rose-400/40 text-rose-200"
                  : "border-emerald-400/40 text-emerald-200"
            }`}
          >
            {toast.kind === "success" && (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            )}
            {toast.kind === "error" && (
              <XCircle className="h-4 w-4 text-rose-400 shrink-0" />
            )}
            {toast.kind === "info" && (
              <Info className="h-4 w-4 text-amber-400 shrink-0" />
            )}
            <span>{toast.text}</span>
            <button
              onClick={clearToast}
              className="ml-2 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
