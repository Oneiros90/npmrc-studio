import { useTranslation } from "react-i18next";
import type { NpmrcLayerKind } from "../types";

const LAYER_STYLES: Record<NpmrcLayerKind, string> = {
  env: "bg-rose-500/15 text-rose-300 border-rose-400/30",
  project: "bg-teal-500/15 text-teal-300 border-teal-400/30",
  parent: "bg-amber-500/15 text-amber-300 border-amber-400/30",
  user: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
  global: "bg-zinc-500/20 text-zinc-300 border-zinc-400/30",
  builtin: "bg-zinc-500/15 text-zinc-300 border-zinc-400/30",
};

const LIGHT_LAYER_STYLES: Record<NpmrcLayerKind, string> = {
  env: "light:text-rose-700",
  project: "light:text-teal-700",
  parent: "light:text-amber-700",
  user: "light:text-emerald-700",
  global: "light:text-zinc-700",
  builtin: "light:text-zinc-700",
};

export function LayerBadge({
  layer,
  compact = false,
}: {
  layer: NpmrcLayerKind;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tracking-tight ${LAYER_STYLES[layer]} ${LIGHT_LAYER_STYLES[layer]}`}
    >
      {compact ? layer.toUpperCase() : t(`layers.${layer}`)}
    </span>
  );
}
