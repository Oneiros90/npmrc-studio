import { KeyRound, Plus, Search, Sparkles, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api/tauri";
import {
  AUTH_PRESETS,
  CATALOG_CATEGORIES,
  NPMRC_CATALOG,
  type NpmrcCatalogRule,
} from "../data/npmrcCatalog";
import { useAppStore } from "../store/useAppStore";
import type { NpmrcFileInfo } from "../types";

interface AddRuleModalProps {
  open: boolean;
  file: NpmrcFileInfo;
  onClose: () => void;
}

export function AddRuleModal({ open, file, onClose }: AddRuleModalProps) {
  const { t } = useTranslation();
  const { updateSingleFileInCache, showToast } = useAppStore();

  const [tab, setTab] = useState<"catalog" | "auth" | "custom">("catalog");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [selectedRule, setSelectedRule] = useState<NpmrcCatalogRule | null>(
    NPMRC_CATALOG[0]
  );
  const [catalogKey, setCatalogKey] = useState(NPMRC_CATALOG[0].key);
  const [catalogVal, setCatalogVal] = useState(
    NPMRC_CATALOG[0].defaultValue ?? ""
  );

  // Auth Wizard state
  const [presetId, setPresetId] = useState(AUTH_PRESETS[0].id);
  const [hostPath, setHostPath] = useState(AUTH_PRESETS[0].hostPlaceholder);
  const [username, setUsername] = useState(AUTH_PRESETS[0].defaultUsername);
  const [email, setEmail] = useState(AUTH_PRESETS[0].defaultEmail);
  const [plainSecret, setPlainSecret] = useState("");
  const [encodeB64, setEncodeB64] = useState(
    AUTH_PRESETS[0].usesBase64Password
  );
  const [alwaysAuth, setAlwaysAuth] = useState(false);

  // Custom tab state
  const [customKey, setCustomKey] = useState("");
  const [customValue, setCustomValue] = useState("");
  const [customEncodeB64, setCustomEncodeB64] = useState(false);
  const [saving, setSaving] = useState(false);

  const existingKeys = useMemo(
    () => new Set(file.entries.map((e) => e.key).filter(Boolean) as string[]),
    [file]
  );

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return NPMRC_CATALOG.filter((r) => {
      if (category !== "all" && r.category !== category) return false;
      if (!q) return true;
      return (
        r.key.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
      );
    });
  }, [search, category]);

  if (!open) return null;

  const activePreset =
    AUTH_PRESETS.find((p) => p.id === presetId) ?? AUTH_PRESETS[0];

  const handleSelectPreset = (id: string) => {
    const p = AUTH_PRESETS.find((x) => x.id === id) ?? AUTH_PRESETS[0];
    setPresetId(id);
    setHostPath(p.hostPlaceholder);
    setUsername(p.defaultUsername);
    setEmail(p.defaultEmail);
    setEncodeB64(p.usesBase64Password);
  };

  const handleApplyCatalog = async () => {
    if (!catalogKey.trim()) return;
    setSaving(true);
    try {
      const updated = await api.upsertNpmrcRule(
        file.path,
        catalogKey.trim(),
        catalogVal
      );
      updateSingleFileInCache(updated);
      showToast("success", `${catalogKey.trim()} saved`);
      onClose();
    } catch (err) {
      showToast("error", String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleApplyAuth = async () => {
    let prefix = hostPath.trim();
    if (!prefix) return;
    if (prefix.startsWith("https://")) prefix = prefix.replace("https:", "");
    if (prefix.startsWith("http://")) prefix = prefix.replace("http:", "");
    if (!prefix.startsWith("//")) prefix = `//${prefix.replace(/^\/+/, "")}`;
    if (!prefix.endsWith("/")) prefix = `${prefix}/`;

    if (!plainSecret.trim()) {
      showToast("error", "Secret / PAT is required");
      return;
    }

    setSaving(true);
    try {
      let current = file;
      const secretSubKey = activePreset.usesBase64Password
        ? "_password"
        : "_authToken";
      const secretVal = encodeB64
        ? await api.encodeBase64(plainSecret.trim())
        : plainSecret.trim();

      if (username.trim()) {
        current = await api.upsertNpmrcRule(
          current.path,
          `${prefix}:username`,
          username.trim()
        );
      }
      current = await api.upsertNpmrcRule(
        current.path,
        `${prefix}:${secretSubKey}`,
        secretVal
      );
      if (email.trim()) {
        current = await api.upsertNpmrcRule(
          current.path,
          `${prefix}:email`,
          email.trim()
        );
      }
      if (alwaysAuth) {
        current = await api.upsertNpmrcRule(
          current.path,
          `${prefix}:always-auth`,
          "true"
        );
      }

      updateSingleFileInCache(current);
      showToast("success", `Registry auth added for ${prefix}`);
      setPlainSecret("");
      onClose();
    } catch (err) {
      showToast("error", String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleApplyCustom = async () => {
    if (!customKey.trim()) return;
    setSaving(true);
    try {
      const val = customEncodeB64
        ? await api.encodeBase64(customValue)
        : customValue;
      const updated = await api.upsertNpmrcRule(
        file.path,
        customKey.trim(),
        val
      );
      updateSingleFileInCache(updated);
      showToast("success", `${customKey.trim()} saved`);
      onClose();
    } catch (err) {
      showToast("error", String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="glass-panel flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--glass-border)] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">{t("addRule.title")}</h2>
            <p className="font-mono-code mt-0.5 text-xs text-muted-theme">
              {file.path}
            </p>
          </div>
          <button
            onClick={onClose}
            className="glass-button-subtle rounded-lg p-1.5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode tabs */}
        <div className="flex gap-2 border-b border-[var(--glass-border)] px-5 py-2.5">
          <button
            onClick={() => setTab("catalog")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-medium transition ${
              tab === "catalog"
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/35"
                : "text-muted-theme hover:bg-white/5"
            }`}
          >
            {t("addRule.tabCatalog")}
          </button>
          <button
            onClick={() => setTab("auth")}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition ${
              tab === "auth"
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/35"
                : "text-muted-theme hover:bg-white/5"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            {t("addRule.tabAuth")}
          </button>
          <button
            onClick={() => setTab("custom")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-medium transition ${
              tab === "custom"
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/35"
                : "text-muted-theme hover:bg-white/5"
            }`}
          >
            {t("addRule.tabCustom")}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === "catalog" && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 h-full">
              <div className="md:col-span-7 flex flex-col gap-3">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="search-icon pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 z-10" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={t("addRule.searchCatalog")}
                      className="glass-input w-full rounded-xl pl-8 pr-3 py-2 text-xs"
                    />
                  </div>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="glass-input rounded-xl px-2.5 py-2 text-xs"
                  >
                    <option value="all">{t("addRule.allCategories")}</option>
                    {CATALOG_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="max-h-[380px] overflow-y-auto space-y-1.5 pr-1">
                  {filteredCatalog.map((rule) => {
                    const active = selectedRule?.key === rule.key;
                    const exists = existingKeys.has(rule.key);
                    return (
                      <button
                        key={rule.key}
                        onClick={() => {
                          setSelectedRule(rule);
                          setCatalogKey(rule.key);
                          setCatalogVal(
                            rule.defaultValue ?? rule.example ?? ""
                          );
                        }}
                        className={`w-full rounded-xl border p-2.5 text-left transition ${
                          active
                            ? "border-emerald-400/45 bg-emerald-500/15"
                            : "border-[var(--glass-border)] bg-white/[0.02] hover:bg-white/[0.05]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-code text-xs font-semibold text-amber-300">
                            {rule.key}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {exists && (
                              <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                                {t("addRule.alreadyDefined")}
                              </span>
                            )}
                            <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] text-muted-theme">
                              {rule.category}
                            </span>
                          </div>
                        </div>
                        <p className="mt-1 text-[11px] text-muted-theme line-clamp-2">
                          {rule.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="md:col-span-5 glass-card rounded-2xl p-4 flex flex-col justify-between">
                {selectedRule && (
                  <div className="space-y-3">
                    <div>
                      <span className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold">
                        {selectedRule.category}
                      </span>
                      <h3 className="font-mono-code text-sm font-bold mt-0.5">
                        {selectedRule.key}
                      </h3>
                      <p className="mt-1.5 text-xs text-muted-theme leading-relaxed">
                        {selectedRule.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <span className="rounded-lg bg-white/5 px-2 py-1 border border-[var(--glass-border)]">
                        {t("addRule.typeLabel")}: <b>{selectedRule.type}</b>
                      </span>
                      {selectedRule.defaultValue !== undefined && (
                        <span className="rounded-lg bg-white/5 px-2 py-1 border border-[var(--glass-border)]">
                          {t("addRule.defaultLabel")}:{" "}
                          <b className="font-mono-code">
                            {selectedRule.defaultValue}
                          </b>
                        </span>
                      )}
                    </div>

                    <div className="space-y-2 pt-2 border-t border-[var(--glass-border)]">
                      <label className="block text-xs font-medium">
                        {t("files.keyLabel")}
                      </label>
                      <input
                        value={catalogKey}
                        onChange={(e) => setCatalogKey(e.target.value)}
                        className="glass-input font-mono-code w-full rounded-xl px-3 py-2 text-xs"
                      />

                      <label className="block text-xs font-medium mt-2">
                        {t("files.valueLabel")}
                      </label>
                      {selectedRule.type === "boolean" ? (
                        <select
                          value={catalogVal || "true"}
                          onChange={(e) => setCatalogVal(e.target.value)}
                          className="glass-input font-mono-code w-full rounded-xl px-3 py-2 text-xs"
                        >
                          <option value="true">true</option>
                          <option value="false">false</option>
                        </select>
                      ) : selectedRule.type === "enum" &&
                        selectedRule.enumValues ? (
                        <select
                          value={catalogVal || selectedRule.enumValues[0]}
                          onChange={(e) => setCatalogVal(e.target.value)}
                          className="glass-input font-mono-code w-full rounded-xl px-3 py-2 text-xs"
                        >
                          {selectedRule.enumValues.map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          value={catalogVal}
                          onChange={(e) => setCatalogVal(e.target.value)}
                          placeholder={selectedRule.example ?? ""}
                          className="glass-input font-mono-code w-full rounded-xl px-3 py-2 text-xs"
                        />
                      )}
                    </div>
                  </div>
                )}

                <button
                  onClick={() => void handleApplyCatalog()}
                  disabled={saving || !catalogKey.trim()}
                  className="glass-button-primary mt-4 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
                >
                  <Plus className="h-4 w-4" />
                  <span>{t("files.addRule")}</span>
                </button>
              </div>
            </div>
          )}

          {tab === "auth" && (
            <div className="space-y-4 max-w-2xl mx-auto">
              <div>
                <label className="block text-xs font-medium mb-1.5">
                  {t("addRule.presetLabel")}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {AUTH_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => handleSelectPreset(p.id)}
                      className={`rounded-xl border p-3 text-left transition ${
                        presetId === p.id
                          ? "border-emerald-400/50 bg-emerald-500/15"
                          : "border-[var(--glass-border)] bg-white/[0.02] hover:bg-white/[0.05]"
                      }`}
                    >
                      <div className="text-xs font-semibold">{p.name}</div>
                      <div className="mt-1 text-[11px] text-muted-theme">
                        {p.hint}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  {t("addRule.registryHostLabel")}
                </label>
                <input
                  value={hostPath}
                  onChange={(e) => setHostPath(e.target.value)}
                  placeholder={t("addRule.registryHostHint")}
                  className="glass-input font-mono-code w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    {t("addRule.usernameLabel")}
                  </label>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="VssSessionToken"
                    className="glass-input font-mono-code w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    {t("addRule.emailLabel")}
                  </label>
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="not-used@example.com"
                    className="glass-input font-mono-code w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  {t("addRule.secretLabel")}
                </label>
                <input
                  type="password"
                  value={plainSecret}
                  onChange={(e) => setPlainSecret(e.target.value)}
                  placeholder="••••••••••••••••••••"
                  className="glass-input font-mono-code w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={encodeB64}
                    onChange={(e) => setEncodeB64(e.target.checked)}
                    className="rounded border-white/20"
                  />
                  <span>{t("addRule.encodeBase64Toggle")}</span>
                </label>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alwaysAuth}
                    onChange={(e) => setAlwaysAuth(e.target.checked)}
                    className="rounded border-white/20"
                  />
                  <span>{t("addRule.alwaysAuthToggle")}</span>
                </label>
              </div>

              <button
                onClick={() => void handleApplyAuth()}
                disabled={saving || !plainSecret.trim()}
                className="glass-button-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
              >
                <Sparkles className="h-4 w-4" />
                <span>{t("addRule.applyAuth")}</span>
              </button>
            </div>
          )}

          {tab === "custom" && (
            <div className="space-y-4 max-w-xl mx-auto">
              <div>
                <label className="block text-xs font-medium mb-1">
                  {t("addRule.customKey")}
                </label>
                <input
                  value={customKey}
                  onChange={(e) => setCustomKey(e.target.value)}
                  placeholder="@scope:registry or //host/:_password or save-exact"
                  className="glass-input font-mono-code w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {t("addRule.customValue")}
                </label>
                <input
                  value={customValue}
                  onChange={(e) => setCustomValue(e.target.value)}
                  placeholder="Value..."
                  className="glass-input font-mono-code w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={customEncodeB64}
                  onChange={(e) => setCustomEncodeB64(e.target.checked)}
                />
                <span>{t("addRule.customIsBase64")}</span>
              </label>

              <button
                onClick={() => void handleApplyCustom()}
                disabled={saving || !customKey.trim()}
                className="glass-button-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                <span>{t("files.addRule")}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
