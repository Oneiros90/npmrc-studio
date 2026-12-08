import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  FolderPlus,
  Languages,
  Lock,
  Moon,
  Plus,
  Shield,
  ShieldAlert,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api/tauri";
import { SUPPORTED_LANGUAGES } from "../i18n";
import { useAppStore } from "../store/useAppStore";

export function SettingsView() {
  const { t } = useTranslation();
  const {
    settings,
    defaultIgnores,
    scanResult,
    vaultStatus,
    updateSettings,
    refreshScan,
    refreshVaultStatus,
    setLanguage,
    setTheme,
    showToast,
  } = useAppStore();

  const [ignoreInput, setIgnoreInput] = useState("");
  const [newPassphrase, setNewPassphrase] = useState("");
  const [savingPass, setSavingPass] = useState(false);

  if (!settings) return null;

  const handleAddWorkspace = async () => {
    const dir = await openDialog({
      directory: true,
      multiple: false,
      title: t("settings.addWorkspace"),
    });
    if (!dir || typeof dir !== "string") return;
    if (settings.workspaces.some((w) => w.path === dir)) {
      showToast("info", "Workspace already configured");
      return;
    }
    const label =
      dir.split(/[\\/]/).filter(Boolean).pop() ?? "Workspace";
    const next = {
      ...settings,
      workspaces: [
        ...settings.workspaces,
        {
          id: crypto.randomUUID(),
          path: dir,
          label,
          enabled: true,
          maxDepth: 5,
        },
      ],
    };
    await updateSettings(next);
    await refreshScan();
    showToast("success", `Added workspace ${label}`);
  };

  const handleToggleWorkspace = async (id: string) => {
    const next = {
      ...settings,
      workspaces: settings.workspaces.map((w) =>
        w.id === id ? { ...w, enabled: !w.enabled } : w
      ),
    };
    await updateSettings(next);
    await refreshScan();
  };

  const handleDepthChange = async (id: string, depth: number) => {
    const clamped = Math.max(1, Math.min(12, depth || 1));
    const next = {
      ...settings,
      workspaces: settings.workspaces.map((w) =>
        w.id === id ? { ...w, maxDepth: clamped } : w
      ),
    };
    await updateSettings(next);
    await refreshScan();
  };

  const handleRemoveWorkspace = async (id: string) => {
    const next = {
      ...settings,
      workspaces: settings.workspaces.filter((w) => w.id !== id),
    };
    await updateSettings(next);
    await refreshScan();
  };

  const handleToggleOsIgnores = async () => {
    const next = {
      ...settings,
      useDefaultOsIgnores: !settings.useDefaultOsIgnores,
    };
    await updateSettings(next);
    await refreshScan();
  };

  const handleAddCustomIgnore = async () => {
    const token = ignoreInput.trim();
    if (!token) return;
    if (settings.customIgnores.includes(token)) {
      setIgnoreInput("");
      return;
    }
    const next = {
      ...settings,
      customIgnores: [...settings.customIgnores, token],
    };
    setIgnoreInput("");
    await updateSettings(next);
    await refreshScan();
  };

  const handleRemoveCustomIgnore = async (token: string) => {
    const next = {
      ...settings,
      customIgnores: settings.customIgnores.filter((i) => i !== token),
    };
    await updateSettings(next);
    await refreshScan();
  };

  const handleSetPassphrase = async () => {
    if (newPassphrase.trim().length < 4) return;
    setSavingPass(true);
    try {
      await api.unlockVaultWithPassphrase(newPassphrase.trim());
      setNewPassphrase("");
      await refreshVaultStatus();
      showToast("success", "Vault passphrase configured");
    } catch (err) {
      showToast("error", String(err));
    } finally {
      setSavingPass(false);
    }
  };

  const selectedLangSetting = settings.language || "auto";

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto pr-1">
      {/* Workspaces */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">
              {t("settings.workspacesTitle")}
            </h2>
            <p className="mt-0.5 text-xs text-muted-theme">
              {t("settings.workspacesDesc")}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void handleAddWorkspace()}
              className="glass-button-primary flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>{t("settings.addWorkspace")}</span>
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {settings.workspaces.map((ws) => (
            <div
              key={ws.id}
              className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-xl p-3.5"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <input
                  type="checkbox"
                  checked={ws.enabled}
                  onChange={() => void handleToggleWorkspace(ws.id)}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold">{ws.label}</div>
                  <div className="font-mono-code text-[11px] text-muted-theme truncate">
                    {ws.path}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs text-muted-theme">
                  <span>{t("settings.maxDepth")}:</span>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={ws.maxDepth}
                    onChange={(e) =>
                      void handleDepthChange(ws.id, Number(e.target.value))
                    }
                    className="glass-input w-14 rounded-lg px-2 py-1 text-center text-xs"
                  />
                </label>

                <button
                  onClick={() => void handleRemoveWorkspace(ws.id)}
                  className="glass-button-subtle rounded-lg p-1.5 hover:text-rose-300"
                  title={t("app.delete")}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {scanResult && (
          <div className="text-[11px] text-faint-theme">
            {t("settings.scanStats", {
              dirs: scanResult.scannedDirectories,
              ignored: scanResult.ignoredDirectories,
            })}
          </div>
        )}
      </div>

      {/* Ignores */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-300" />
            <span>{t("settings.ignoresTitle")}</span>
          </h3>
          <p className="mt-0.5 text-xs text-muted-theme">
            {t("settings.ignoresDesc")}
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={settings.useDefaultOsIgnores}
            onChange={() => void handleToggleOsIgnores()}
          />
          <span>{t("settings.useOsIgnores")}</span>
        </label>

        {settings.useDefaultOsIgnores && (
          <div className="space-y-2">
            <div className="text-[11px] text-muted-theme">
              {t("settings.defaultIgnoresList", {
                os: scanResult?.osName ?? "OS",
              })}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {defaultIgnores.map((name) => (
                <span
                  key={name}
                  className="rounded-lg border border-[var(--glass-border)] bg-white/5 px-2 py-0.5 font-mono-code text-[11px] text-muted-theme"
                >
                  {name}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-2 pt-2 border-t border-[var(--glass-border)]">
          <label className="block text-xs font-medium">
            {t("settings.customIgnoresLabel")}
          </label>
          <div className="flex gap-2">
            <input
              value={ignoreInput}
              onChange={(e) => setIgnoreInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleAddCustomIgnore();
              }}
              placeholder={t("settings.addIgnorePlaceholder")}
              className="glass-input font-mono-code flex-1 rounded-xl px-3 py-2 text-xs"
            />
            <button
              onClick={() => void handleAddCustomIgnore()}
              className="glass-button-subtle flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-medium"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t("app.add")}</span>
            </button>
          </div>
          {settings.customIgnores.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {settings.customIgnores.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 font-mono-code text-[11px] text-emerald-200"
                >
                  <span>{name}</span>
                  <button
                    onClick={() => void handleRemoveCustomIgnore(name)}
                    className="hover:text-rose-300"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Vault Security & Appearance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-panel rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-400" />
            <span>{t("settings.securityTitle")}</span>
          </h3>
          <p className="text-xs text-muted-theme">
            {t("settings.securityDesc")}
          </p>
          {vaultStatus && (
            <div className="glass-card rounded-xl p-3 text-[11px] space-y-1 font-mono-code text-muted-theme">
              <div>Mode: {vaultStatus.mode}</div>
              <div>
                Keychain key: {vaultStatus.hasKeychainKey ? "present" : "n/a"}
              </div>
              <div className="truncate">Dir: {vaultStatus.vaultDir}</div>
            </div>
          )}
          <div className="pt-1 space-y-2">
            <label className="block text-xs font-medium">
              {t("settings.switchPassphrase")}
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={newPassphrase}
                onChange={(e) => setNewPassphrase(e.target.value)}
                placeholder={t("backups.passphrasePlaceholder")}
                className="glass-input flex-1 rounded-xl px-3 py-2 text-xs"
              />
              <button
                onClick={() => void handleSetPassphrase()}
                disabled={savingPass || newPassphrase.trim().length < 4}
                className="glass-button-subtle flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{t("app.save")}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">
            {t("settings.appearanceTitle")}
          </h3>

          <div className="space-y-2">
            <div className="text-xs text-muted-theme">Theme</div>
            <div className="flex gap-2">
              <button
                onClick={() => void setTheme("dark")}
                className={`flex flex-1 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                  settings.theme !== "light"
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                    : "border-[var(--glass-border)] bg-white/5 text-muted-theme"
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                <span>{t("app.themeDark")}</span>
              </button>
              <button
                onClick={() => void setTheme("light")}
                className={`flex flex-1 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                  settings.theme === "light"
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-700"
                    : "border-[var(--glass-border)] bg-white/5 text-muted-theme"
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                <span>{t("app.themeLight")}</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs text-muted-theme flex items-center gap-1.5">
              <Languages className="h-3.5 w-3.5 text-emerald-400" />
              <span>{t("app.language")}</span>
            </div>
            <select
              value={selectedLangSetting}
              onChange={(e) => void setLanguage(e.target.value)}
              className="glass-input w-full rounded-xl px-3 py-2.5 text-xs font-medium"
            >
              <option value="auto">{t("app.autoLanguage")}</option>
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeName} ({l.code.toUpperCase()})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
