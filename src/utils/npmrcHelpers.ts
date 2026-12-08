import type { NpmrcEntry } from "../types";

export type VisualGroup =
  | { kind: "single"; id: string; entry: NpmrcEntry }
  | {
      kind: "registry";
      id: string;
      registryKey: string;
      rawPrefix: string;
      displayUrl: string;
      entries: NpmrcEntry[];
    };

export function maskValue(val: string): string {
  if (!val) return "";
  if (val.length <= 8) return "••••••••";
  return `${val.slice(0, 4)}••••••••${val.slice(-4)}`;
}

export function normalizePath(p: string): string {
  return p.replace(/^\\\\\?\\/, "").replace(/\\/g, "/").toLowerCase();
}

export function getFolderName(directory: string, fullPath: string): string {
  const cleaned = directory.replace(/[\\/]+$/, "");
  if (!cleaned) return fullPath;
  const parts = cleaned.split(/[\\/]/).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : cleaned;
}

export function formatRegistryUrl(prefix: string): string {
  return prefix.replace(/\/+$/, "");
}

export function reorderArray<T>(list: T[], fromIdx: number, toIdx: number): T[] {
  const copy = [...list];
  const [moved] = copy.splice(fromIdx, 1);
  copy.splice(toIdx, 0, moved);
  return copy;
}

export function groupEntriesForVisual(entries: NpmrcEntry[]): VisualGroup[] {
  const groups: VisualGroup[] = [];
  const registryIndexMap = new Map<string, number>();

  for (const entry of entries) {
    if (entry.kind === "registryAuth" && entry.registryPrefix) {
      const normKey = formatRegistryUrl(entry.registryPrefix).toLowerCase();
      const existingIdx = registryIndexMap.get(normKey);
      if (existingIdx !== undefined) {
        const group = groups[existingIdx];
        if (group.kind === "registry") {
          group.entries.push(entry);
        }
      } else {
        registryIndexMap.set(normKey, groups.length);
        groups.push({
          kind: "registry",
          id: `reg:${normKey}`,
          registryKey: normKey,
          rawPrefix: entry.registryPrefix,
          displayUrl: formatRegistryUrl(entry.registryPrefix),
          entries: [entry],
        });
      }
    } else {
      groups.push({ kind: "single", id: entry.id, entry });
    }
  }

  return groups;
}
