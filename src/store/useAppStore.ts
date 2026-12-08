import { create } from "zustand";
import { api } from "../api/tauri";
import i18n, { detectSystemLanguage } from "../i18n";
import type {
  AppSettings,
  BackupMetadata,
  NavTab,
  NpmrcFileInfo,
  ScanResult,
  SystemNodeInfo,
  VaultStatus,
} from "../types";

interface AppStoreState {
  settings: AppSettings | null;
  scanResult: ScanResult | null;
  selectedFilePath: string | null;
  activeTab: NavTab;
  backups: BackupMetadata[];
  vaultStatus: VaultStatus | null;
  systemNodeInfo: SystemNodeInfo | null;
  defaultIgnores: string[];
  loading: boolean;
  scanning: boolean;
  toast: { kind: "success" | "error" | "info"; text: string } | null;

  initialize: () => Promise<void>;
  refreshScan: () => Promise<void>;
  silentRefreshScan: () => Promise<void>;
  refreshBackups: (fileFilter?: string) => Promise<void>;
  refreshVaultStatus: () => Promise<void>;
  refreshSystemNodeInfo: () => Promise<void>;
  setSystemNodeInfo: (info: SystemNodeInfo) => void;
  selectFile: (path: string) => void;
  setActiveTab: (tab: NavTab) => void;
  updateSettings: (next: AppSettings) => Promise<void>;
  setLanguage: (lang: string) => Promise<void>;
  setTheme: (theme: "dark" | "light") => Promise<void>;
  updateSingleFileInCache: (updated: NpmrcFileInfo) => void;
  showToast: (kind: "success" | "error" | "info", text: string) => void;
  clearToast: () => void;
}

function applyThemeToDocument(theme: string) {
  const root = document.documentElement;
  if (theme === "light") {
    root.classList.remove("dark");
    root.classList.add("light");
  } else {
    root.classList.remove("light");
    root.classList.add("dark");
  }
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  settings: null,
  scanResult: null,
  selectedFilePath: null,
  activeTab: "files",
  backups: [],
  vaultStatus: null,
  systemNodeInfo: null,
  defaultIgnores: [],
  loading: true,
  scanning: false,
  toast: null,

  showToast: (kind, text) => {
    set({ toast: { kind, text } });
    setTimeout(() => {
      if (get().toast?.text === text) {
        set({ toast: null });
      }
    }, 4200);
  },

  clearToast: () => set({ toast: null }),

  initialize: async () => {
    set({ loading: true });
    try {
      const [settings, defaultIgnores, vaultStatus] = await Promise.all([
        api.getSettings(),
        api.getDefaultIgnores(),
        api.getVaultStatus(),
      ]);

      const lang =
        !settings.language || settings.language === "auto"
          ? detectSystemLanguage()
          : settings.language;
      await i18n.changeLanguage(lang);
      applyThemeToDocument(settings.theme);

      const scanResult = await api.scanWorkspaces();
      const firstExisting =
        scanResult.files.find((f) => f.exists)?.path ??
        scanResult.files[0]?.path ??
        null;

      set({
        settings,
        defaultIgnores,
        vaultStatus,
        scanResult,
        selectedFilePath: firstExisting,
        loading: false,
      });

      void get().refreshBackups();
      void get().refreshSystemNodeInfo();
    } catch (err) {
      set({ loading: false });
      get().showToast("error", String(err));
    }
  },

  refreshScan: async () => {
    set({ scanning: true });
    try {
      const scanResult = await api.scanWorkspaces();
      const cur = get().selectedFilePath;
      const stillExists = scanResult.files.some((f) => f.path === cur);
      set({
        scanResult,
        selectedFilePath: stillExists
          ? cur
          : (scanResult.files[0]?.path ?? null),
        scanning: false,
      });
    } catch (err) {
      set({ scanning: false });
      get().showToast("error", String(err));
    }
  },

  silentRefreshScan: async () => {
    if (get().loading) return;
    try {
      const [scanResult, backups] = await Promise.all([
        api.scanWorkspaces(),
        api.listBackups(),
      ]);
      const cur = get().selectedFilePath;
      const stillExists = scanResult.files.some((f) => f.path === cur);
      set({
        scanResult,
        backups,
        selectedFilePath: stillExists
          ? cur
          : (scanResult.files[0]?.path ?? null),
      });
      void get().refreshSystemNodeInfo();
    } catch {
      // silent background refresh
    }
  },

  refreshBackups: async (fileFilter?: string) => {
    try {
      const [backups, vaultStatus] = await Promise.all([
        api.listBackups(fileFilter),
        api.getVaultStatus(),
      ]);
      set({ backups, vaultStatus });
    } catch {
      // ignore
    }
  },

  refreshVaultStatus: async () => {
    try {
      const vaultStatus = await api.getVaultStatus();
      set({ vaultStatus });
    } catch {
      // ignore
    }
  },

  refreshSystemNodeInfo: async () => {
    try {
      const systemNodeInfo = await api.getSystemNodeInfo();
      set({ systemNodeInfo });
    } catch {
      // ignore
    }
  },

  setSystemNodeInfo: (systemNodeInfo) => set({ systemNodeInfo }),

  selectFile: (path) => set({ selectedFilePath: path }),

  setActiveTab: (tab) => set({ activeTab: tab }),

  updateSettings: async (next) => {
    const saved = await api.saveSettings(next);
    set({ settings: saved });
    applyThemeToDocument(saved.theme);
  },

  setLanguage: async (lang) => {
    const resolved = lang === "auto" ? detectSystemLanguage() : lang;
    await i18n.changeLanguage(resolved);
    const cur = get().settings;
    if (cur) {
      const saved = await api.saveSettings({ ...cur, language: lang });
      set({ settings: saved });
    }
  },

  setTheme: async (theme) => {
    applyThemeToDocument(theme);
    const cur = get().settings;
    if (cur) {
      const saved = await api.saveSettings({ ...cur, theme });
      set({ settings: saved });
    }
  },

  updateSingleFileInCache: (updated) => {
    const cur = get().scanResult;
    if (!cur) return;
    const exists = cur.files.some((f) => f.path === updated.path);
    const nextFiles = exists
      ? cur.files.map((f) => (f.path === updated.path ? updated : f))
      : [...cur.files, updated];
    set({
      scanResult: { ...cur, files: nextFiles },
      selectedFilePath: updated.path,
    });
    void get().refreshBackups();
  },
}));
