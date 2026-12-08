import {
  Code2,
  FilePlus2,
  FolderOpen,
  History,
  Layers,
  Lock,
  Plus,
  Save,
  ShieldAlert,
  WrapText,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api/tauri";
import { usePointerReorder } from "../hooks/usePointerReorder";
import { useAppStore } from "../store/useAppStore";
import type {
  DiagnosticItem,
  InheritanceReport,
  NpmrcEntry,
  OverriddenRule,
  RegistryTestResult,
} from "../types";
import {
  groupEntriesForVisual,
  normalizePath,
  reorderArray,
} from "../utils/npmrcHelpers";
import { AddRuleModal } from "./AddRuleModal";
import { FileHistoryModal } from "./FileHistoryModal";
import { RawNpmrcEditor } from "./RawNpmrcEditor";
import { RegistryGroupCard } from "./RegistryGroupCard";
import { RuleRow } from "./RuleRow";

export function FilesView() {
  const { t } = useTranslation();
  const {
    scanResult,
    selectedFilePath,
    selectFile,
    updateSingleFileInCache,
    refreshScan,
    backups,
    showToast,
  } = useAppStore();

  const [editorMode, setEditorMode] = useState<"visual" | "raw">("visual");
  const [wordWrap, setWordWrap] = useState(false);
  const [rawDraft, setRawDraft] = useState("");
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [encodeEditB64, setEncodeEditB64] = useState(false);
  const [updateAllMatching, setUpdateAllMatching] = useState(true);
  const [decodedPreview, setDecodedPreview] = useState<Record<string, string>>(
    {}
  );
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [inheritanceReport, setInheritanceReport] =
    useState<InheritanceReport | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticItem[]>([]);
  const [testingRegistry, setTestingRegistry] = useState<string | null>(null);
  const [registryTestResults, setRegistryTestResults] = useState<
    Record<string, RegistryTestResult>
  >({});

  const selectedFile = useMemo(
    () =>
      scanResult?.files.find((f) => f.path === selectedFilePath) ??
      scanResult?.files[0] ??
      null,
    [scanResult, selectedFilePath]
  );

  const selectedFileBackupCount = useMemo(() => {
    if (!selectedFile) return 0;
    const target = normalizePath(selectedFile.path);
    return backups.filter((b) => normalizePath(b.filePath) === target).length;
  }, [backups, selectedFile]);

  useEffect(() => {
    if (selectedFile) {
      setRawDraft(selectedFile.rawContent);
      setEditingEntryId(null);
      setDecodedPreview({});
      setRegistryTestResults({});
    }
  }, [selectedFile?.path, selectedFile?.rawContent]);

  const reloadAnalysis = useCallback(
    (filePath: string, directory: string, exists: boolean) => {
      if (!exists || !directory) {
        setInheritanceReport(null);
        setDiagnostics([]);
        return () => {};
      }
      let active = true;
      void Promise.all([
        api.resolveInheritance(directory).catch(() => null),
        api.analyzeNpmrcFile(filePath).catch(() => [] as DiagnosticItem[]),
      ]).then(([inh, diags]) => {
        if (!active) return;
        setInheritanceReport(inh);
        setDiagnostics(diags);
      });
      return () => {
        active = false;
      };
    },
    []
  );

  useEffect(() => {
    if (!selectedFile) return;
    return reloadAnalysis(
      selectedFile.path,
      selectedFile.directory,
      selectedFile.exists
    );
  }, [
    selectedFile?.path,
    selectedFile?.exists,
    selectedFile?.rawContent,
    reloadAnalysis,
  ]);

  const overridesByKey = useMemo(() => {
    const map = new Map<string, OverriddenRule[]>();
    if (!inheritanceReport || !selectedFile) return map;
    const selectedNorm = normalizePath(selectedFile.path);

    for (const rule of inheritanceReport.effectiveRules) {
      if (
        rule.overrides.length > 0 &&
        normalizePath(rule.sourcePath) === selectedNorm
      ) {
        map.set(rule.key, rule.overrides);
      }
    }
    return map;
  }, [inheritanceReport, selectedFile]);

  const diagnosticsByLine = useMemo(() => {
    const map = new Map<number, DiagnosticItem[]>();
    for (const d of diagnostics) {
      if (d.lineNumber !== null) {
        const list = map.get(d.lineNumber) ?? [];
        list.push(d);
        map.set(d.lineNumber, list);
      }
    }
    return map;
  }, [diagnostics]);

  const fileLevelDiagnostics = useMemo(
    () => diagnostics.filter((d) => d.lineNumber === null),
    [diagnostics]
  );

  const activeEntries = useMemo(
    () =>
      (selectedFile?.entries ?? []).filter(
        (e) => e.kind !== "blank" && e.kind !== "comment"
      ),
    [selectedFile]
  );

  const groupedVisualItems = useMemo(
    () => groupEntriesForVisual(activeEntries),
    [activeEntries]
  );

  const commitTopReorder = useCallback(
    async (sourceId: string, targetId: string, position: "before" | "after") => {
      if (!selectedFile || sourceId === targetId) return;
      const fromIdx = groupedVisualItems.findIndex((g) => g.id === sourceId);
      const rawTargetIdx = groupedVisualItems.findIndex(
        (g) => g.id === targetId
      );
      if (fromIdx === -1 || rawTargetIdx === -1) return;

      let toIdx = position === "after" ? rawTargetIdx + 1 : rawTargetIdx;
      if (fromIdx < toIdx) toIdx -= 1;
      if (fromIdx === toIdx) return;

      const nextGroups = reorderArray(groupedVisualItems, fromIdx, toIdx);
      const orderedLineNumbers = nextGroups.flatMap((g) =>
        g.kind === "single"
          ? [g.entry.lineNumber]
          : g.entries.map((e) => e.lineNumber)
      );

      try {
        const updated = await api.reorderNpmrcRules(
          selectedFile.path,
          orderedLineNumbers
        );
        updateSingleFileInCache(updated);
      } catch (err) {
        showToast("error", String(err));
      }
    },
    [selectedFile, groupedVisualItems, updateSingleFileInCache, showToast]
  );

  const commitChildReorder = useCallback(
    async (
      registryKey: string,
      sourceId: string,
      targetId: string,
      position: "before" | "after"
    ) => {
      if (!selectedFile || sourceId === targetId) return;
      const groupIdx = groupedVisualItems.findIndex(
        (g) => g.kind === "registry" && g.registryKey === registryKey
      );
      if (groupIdx === -1) return;
      const group = groupedVisualItems[groupIdx];
      if (group.kind !== "registry") return;

      const fromIdx = group.entries.findIndex((e) => e.id === sourceId);
      const rawTargetIdx = group.entries.findIndex((e) => e.id === targetId);
      if (fromIdx === -1 || rawTargetIdx === -1) return;

      let toIdx = position === "after" ? rawTargetIdx + 1 : rawTargetIdx;
      if (fromIdx < toIdx) toIdx -= 1;
      if (fromIdx === toIdx) return;

      const nextEntries = reorderArray(group.entries, fromIdx, toIdx);
      const orderedLineNumbers = groupedVisualItems.flatMap((g, idx) => {
        if (idx === groupIdx) return nextEntries.map((e) => e.lineNumber);
        return g.kind === "single"
          ? [g.entry.lineNumber]
          : g.entries.map((e) => e.lineNumber);
      });

      try {
        const updated = await api.reorderNpmrcRules(
          selectedFile.path,
          orderedLineNumbers
        );
        updateSingleFileInCache(updated);
      } catch (err) {
        showToast("error", String(err));
      }
    },
    [selectedFile, groupedVisualItems, updateSingleFileInCache, showToast]
  );

  const { dragging, dropTarget, setDragging, setItemRef } = usePointerReorder({
    groupedVisualItems,
    onReorderTop: commitTopReorder,
    onReorderChild: commitChildReorder,
  });

  const getMatchingSecretTargets = useCallback(
    (entry: NpmrcEntry) => {
      if (!selectedFile || !entry.isSecret || !entry.value) return [];
      const val = entry.value;
      const targets: { filePath: string; key: string }[] = [];
      for (const f of scanResult?.files ?? []) {
        if (!f.exists) continue;
        for (const e of f.entries) {
          if (e.disabled || !e.isSecret || !e.key) continue;
          if (e.value === val) {
            if (
              normalizePath(f.path) === normalizePath(selectedFile.path) &&
              e.lineNumber === entry.lineNumber
            ) {
              continue;
            }
            targets.push({ filePath: f.path, key: e.key });
          }
        }
      }
      return targets;
    },
    [scanResult, selectedFile]
  );

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleStartEdit = (entry: NpmrcEntry) => {
    setEditingEntryId(entry.id);
    setEditValue(entry.value ?? "");
    setEncodeEditB64(false);
    setUpdateAllMatching(true);
  };

  const handleSaveEntry = async (entry: NpmrcEntry) => {
    if (!selectedFile || !entry.key) return;
    setSaving(true);
    try {
      const otherMatches = getMatchingSecretTargets(entry);
      if (otherMatches.length > 0 && updateAllMatching) {
        const allTargets = [
          { filePath: selectedFile.path, key: entry.key },
          ...otherMatches,
        ];
        const res = await api.rotatePatBulk(
          allTargets,
          editValue,
          encodeEditB64,
          `Update ${entry.key} across ${allTargets.length} entries`
        );
        await refreshScan();
        setEditingEntryId(null);
        showToast("success", `Updated ${res.updatedFiles.length} file(s)`);
      } else {
        const nextVal = encodeEditB64
          ? await api.encodeBase64(editValue)
          : editValue;
        const updated = await api.upsertNpmrcRule(
          selectedFile.path,
          entry.key,
          nextVal,
          entry.lineNumber
        );
        updateSingleFileInCache(updated);
        setEditingEntryId(null);
        showToast("success", `Updated ${entry.key}`);
      }
    } catch (err) {
      showToast("error", String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (entry: NpmrcEntry) => {
    if (!selectedFile || !entry.key) return;
    setSaving(true);
    try {
      const updated = await api.deleteNpmrcRule(
        selectedFile.path,
        entry.key,
        entry.lineNumber
      );
      updateSingleFileInCache(updated);
      showToast("info", `Removed ${entry.key}`);
    } catch (err) {
      showToast("error", String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEntries = async (
    lineNumbers: number[],
    disable: boolean
  ) => {
    if (!selectedFile || lineNumbers.length === 0) return;
    setSaving(true);
    try {
      const updated = await api.toggleNpmrcRules(
        selectedFile.path,
        lineNumbers,
        disable
      );
      updateSingleFileInCache(updated);
    } catch (err) {
      showToast("error", String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleApplyFix = async (diag: DiagnosticItem) => {
    if (!selectedFile || !diag.fix) return;
    setSaving(true);
    try {
      if (
        diag.fix.kind === "replace_key" &&
        diag.fix.lineNumber !== null &&
        diag.fix.newKey
      ) {
        const updated = await api.renameNpmrcRuleKey(
          selectedFile.path,
          diag.fix.lineNumber,
          diag.fix.newKey
        );
        updateSingleFileInCache(updated);
        showToast("success", t("diagnostics.fixApplied"));
      } else if (
        diag.fix.kind === "delete_rule" &&
        diag.fix.lineNumber !== null
      ) {
        const targetEntry = selectedFile.entries.find(
          (e) => e.lineNumber === diag.fix?.lineNumber
        );
        if (targetEntry?.key) {
          const updated = await api.deleteNpmrcRule(
            selectedFile.path,
            targetEntry.key,
            targetEntry.lineNumber
          );
          updateSingleFileInCache(updated);
          showToast("success", t("diagnostics.fixApplied"));
        }
      } else if (diag.fix.kind === "add_to_gitignore" && diag.fix.targetPath) {
        await api.addNpmrcToGitignore(diag.fix.targetPath);
        reloadAnalysis(
          selectedFile.path,
          selectedFile.directory,
          selectedFile.exists
        );
        showToast("success", t("diagnostics.fixApplied"));
      }
    } catch (err) {
      showToast("error", String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleTestRegistry = async (registryKey: string, rawPrefix: string) => {
    if (!selectedFile) return;
    setTestingRegistry(registryKey);
    try {
      const res = await api.testRegistryAuth(selectedFile.path, rawPrefix);
      setRegistryTestResults((prev) => ({ ...prev, [registryKey]: res }));
    } catch (err) {
      setRegistryTestResults((prev) => ({
        ...prev,
        [registryKey]: {
          status: "error",
          httpStatus: null,
          username: null,
          message: String(err),
        },
      }));
    } finally {
      setTestingRegistry(null);
    }
  };

  const handleDecodeInline = async (entry: NpmrcEntry) => {
    if (!entry.value) return;
    try {
      const plain = await api.decodeBase64(entry.value);
      setDecodedPreview((prev) => ({ ...prev, [entry.id]: plain }));
      setRevealedIds((prev) => new Set(prev).add(entry.id));
    } catch (err) {
      showToast("error", String(err));
    }
  };

  const handleSaveRaw = async () => {
    if (!selectedFile) return;
    setSaving(true);
    try {
      const updated = await api.saveNpmrcRaw(
        selectedFile.path,
        rawDraft,
        "Raw editor update"
      );
      updateSingleFileInCache(updated);
      showToast("success", "Saved & backed up");
    } catch (err) {
      showToast("error", String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateMissingSelected = async () => {
    if (!selectedFile || selectedFile.exists) return;
    try {
      const created = await api.createNpmrcFile(selectedFile.path, "");
      updateSingleFileInCache(created);
      showToast("success", `Created ${created.path}`);
    } catch (err) {
      showToast("error", String(err));
    }
  };

  const handleOpenOverriddenFile = async (sourcePath: string) => {
    if (sourcePath.startsWith("ENV:")) return;
    const normTarget = normalizePath(sourcePath);
    const match = scanResult?.files.find(
      (f) => normalizePath(f.path) === normTarget
    );
    if (match) {
      selectFile(match.path);
      return;
    }
    try {
      const loaded = await api.readNpmrcFile(sourcePath);
      updateSingleFileInCache(loaded);
      selectFile(loaded.path);
    } catch (err) {
      showToast("error", String(err));
    }
  };

  const buildRowProps = (
    entry: NpmrcEntry,
    isChild: boolean,
    registryKey?: string
  ) => {
    const isEditing = editingEntryId === entry.id;
    const dragScope = isChild ? "child" : "top";
    const dragId = entry.id;
    const refKey =
      isChild && registryKey
        ? `child:${registryKey}:${dragId}`
        : `top:${dragId}`;
    const isDropTarget =
      dropTarget?.scope === dragScope &&
      dropTarget.id === dragId &&
      (!isChild || dropTarget.registryKey === registryKey);

    return {
      entry,
      isChild,
      registryKey,
      isRevealed: revealedIds.has(entry.id),
      isEditing,
      editValue,
      encodeEditB64,
      updateAllMatching,
      matchingOtherCount: isEditing
        ? getMatchingSecretTargets(entry).length
        : 0,
      decodedValue: decodedPreview[entry.id],
      overriddenList:
        !entry.disabled && entry.key
          ? (overridesByKey.get(entry.key) ?? [])
          : [],
      diagnostics: diagnosticsByLine.get(entry.lineNumber) ?? [],
      saving,
      isDragged: dragging?.scope === dragScope && dragging.id === dragId,
      showBeforeLine: Boolean(
        isDropTarget && dropTarget?.position === "before"
      ),
      showAfterLine: Boolean(isDropTarget && dropTarget?.position === "after"),
      setContainerRef: setItemRef(refKey),
      onStartDrag: () =>
        setDragging(
          isChild && registryKey
            ? { scope: "child", registryKey, id: dragId }
            : { scope: "top", id: dragId }
        ),
      onEditChange: setEditValue,
      onEncodeB64Change: setEncodeEditB64,
      onUpdateAllMatchingChange: setUpdateAllMatching,
      onSaveEdit: () => void handleSaveEntry(entry),
      onCancelEdit: () => setEditingEntryId(null),
      onStartEdit: () => handleStartEdit(entry),
      onToggleReveal: () => toggleReveal(entry.id),
      onDecodeInline: () => void handleDecodeInline(entry),
      onToggleDisabled: () =>
        void handleToggleEntries([entry.lineNumber], !entry.disabled),
      onDelete: () => void handleDeleteEntry(entry),
      onApplyFix: (diag: DiagnosticItem) => void handleApplyFix(diag),
      onOpenOverriddenFile: (p: string) => void handleOpenOverriddenFile(p),
    };
  };

  return (
    <div className="glass-panel flex h-full flex-col overflow-hidden rounded-2xl">
      {!selectedFile ? (
        <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-theme">
          {t("files.selectFilePrompt")}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--glass-border)] px-5 py-3.5">
            <div className="min-w-0 flex items-center gap-2">
              <button
                onClick={() =>
                  void api.openContainingFolder(selectedFile.path).catch((err) =>
                    showToast("error", String(err))
                  )
                }
                className="glass-button-subtle rounded-lg p-1.5 text-emerald-400 hover:border-emerald-400/50 shrink-0"
                title={t("files.openFolder")}
                aria-label={t("files.openFolder")}
              >
                <FolderOpen className="h-4 w-4" />
              </button>
              <span className="selectable-text font-mono-code text-xs text-muted-theme truncate">
                {selectedFile.path}
              </span>
              {selectedFile.readonly && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] text-rose-300 border border-rose-400/30 shrink-0">
                  <Lock className="h-3 w-3" />
                  {t("files.readonlyBadge")}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {selectedFile.exists && (
                <>
                  <div className="flex rounded-xl border border-[var(--glass-border)] bg-black/20 p-0.5">
                    <button
                      onClick={() => setEditorMode("visual")}
                      className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        editorMode === "visual"
                          ? "bg-emerald-500/25 text-emerald-200"
                          : "text-muted-theme"
                      }`}
                    >
                      <Layers className="h-3.5 w-3.5" />
                      <span>{t("files.visualMode")}</span>
                    </button>
                    <button
                      onClick={() => setEditorMode("raw")}
                      className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        editorMode === "raw"
                          ? "bg-emerald-500/25 text-emerald-200"
                          : "text-muted-theme"
                      }`}
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      <span>{t("files.rawMode")}</span>
                    </button>
                  </div>

                  <button
                    onClick={() => setHistoryModalOpen(true)}
                    className="glass-button-subtle flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium"
                  >
                    <History className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{t("files.history")}</span>
                    {selectedFileBackupCount > 0 && (
                      <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 tabular-nums">
                        {selectedFileBackupCount}
                      </span>
                    )}
                  </button>

                  <button
                    onClick={() => setAddModalOpen(true)}
                    className="glass-button-primary flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t("files.addRule")}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {fileLevelDiagnostics.length > 0 && (
            <div className="px-5 pt-3 space-y-2">
              {fileLevelDiagnostics.map((diag) => (
                <div
                  key={diag.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-300"
                >
                  <span className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>{t(`diagnostics.${diag.code}`)}</span>
                  </span>
                  {diag.fix && (
                    <button
                      onClick={() => void handleApplyFix(diag)}
                      disabled={saving}
                      className="rounded-lg border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold hover:bg-amber-500/30 transition"
                    >
                      {t(diag.fix.labelKey)}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {!selectedFile.exists ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
              <div className="glass-card rounded-2xl p-6 max-w-md space-y-3">
                <p className="text-sm font-medium">{t("files.notCreatedYet")}</p>
                <p className="selectable-text font-mono-code text-xs text-muted-theme break-all">
                  {selectedFile.path}
                </p>
                <button
                  onClick={() => void handleCreateMissingSelected()}
                  className="glass-button-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  <FilePlus2 className="h-4 w-4" />
                  <span>{t("files.createNow")}</span>
                </button>
              </div>
            </div>
          ) : editorMode === "visual" ? (
            <div className="flex-1 overflow-y-auto py-4 pl-2 pr-5 space-y-3">
              {groupedVisualItems.length === 0 ? (
                <div className="glass-card rounded-2xl p-8 text-center space-y-3 ml-3">
                  <p className="text-sm text-muted-theme">
                    {t("files.emptyFile")}
                  </p>
                  <button
                    onClick={() => setAddModalOpen(true)}
                    className="glass-button-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{t("files.addFirstRule")}</span>
                  </button>
                </div>
              ) : (
                groupedVisualItems.map((item) => {
                  if (item.kind === "single") {
                    return (
                      <RuleRow
                        key={item.entry.id}
                        {...buildRowProps(item.entry, false)}
                      />
                    );
                  }

                  const isTopDrop =
                    dropTarget?.scope === "top" && dropTarget.id === item.id;

                  return (
                    <RegistryGroupCard
                      key={item.registryKey}
                      group={item}
                      isDragged={
                        dragging?.scope === "top" && dragging.id === item.id
                      }
                      showBeforeLine={Boolean(
                        isTopDrop && dropTarget?.position === "before"
                      )}
                      showAfterLine={Boolean(
                        isTopDrop && dropTarget?.position === "after"
                      )}
                      isTesting={testingRegistry === item.registryKey}
                      testResult={registryTestResults[item.registryKey]}
                      saving={saving}
                      setContainerRef={setItemRef(`top:${item.id}`)}
                      onStartDrag={() =>
                        setDragging({ scope: "top", id: item.id })
                      }
                      onTestRegistry={() =>
                        void handleTestRegistry(
                          item.registryKey,
                          item.rawPrefix
                        )
                      }
                      onToggleGroup={(disable) =>
                        void handleToggleEntries(
                          item.entries.map((e) => e.lineNumber),
                          disable
                        )
                      }
                    >
                      {item.entries.map((child) => (
                        <RuleRow
                          key={child.id}
                          {...buildRowProps(child, true, item.registryKey)}
                        />
                      ))}
                    </RegistryGroupCard>
                  );
                })
              )}
            </div>
          ) : (
            <div className="flex flex-1 flex-col gap-3 p-5 overflow-hidden">
              <div className="flex items-center justify-between gap-2 text-xs text-muted-theme">
                <span className="truncate">{t("files.rawHint")}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => setWordWrap((w) => !w)}
                    className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition border ${
                      wordWrap
                        ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-300"
                        : "glass-button-subtle text-muted-theme"
                    }`}
                  >
                    <WrapText className="h-3.5 w-3.5" />
                    <span>{t("files.wordWrap")}</span>
                  </button>
                  <button
                    onClick={() => void handleSaveRaw()}
                    disabled={saving}
                    className="glass-button-primary flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{t("files.saveRaw")}</span>
                  </button>
                </div>
              </div>
              <RawNpmrcEditor
                value={rawDraft}
                onChange={setRawDraft}
                wordWrap={wordWrap}
              />
            </div>
          )}
        </>
      )}

      {selectedFile && (
        <>
          <AddRuleModal
            open={addModalOpen}
            file={selectedFile}
            onClose={() => setAddModalOpen(false)}
          />
          <FileHistoryModal
            open={historyModalOpen}
            file={selectedFile}
            onClose={() => setHistoryModalOpen(false)}
          />
        </>
      )}
    </div>
  );
}
