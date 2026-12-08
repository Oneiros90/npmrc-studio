import { useCallback, useEffect, useRef, useState } from "react";
import type { VisualGroup } from "../utils/npmrcHelpers";

export type DragPayload =
  | { scope: "top"; id: string }
  | { scope: "child"; registryKey: string; id: string };

export type DropTarget = {
  scope: "top" | "child";
  registryKey?: string;
  id: string;
  position: "before" | "after";
};

interface UsePointerReorderOptions {
  groupedVisualItems: VisualGroup[];
  onReorderTop: (
    sourceId: string,
    targetId: string,
    position: "before" | "after"
  ) => Promise<void>;
  onReorderChild: (
    registryKey: string,
    sourceId: string,
    targetId: string,
    position: "before" | "after"
  ) => Promise<void>;
}

export function usePointerReorder({
  groupedVisualItems,
  onReorderTop,
  onReorderChild,
}: UsePointerReorderOptions) {
  const itemRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [dragging, setDragging] = useState<DragPayload | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const dropTargetRef = useRef<DropTarget | null>(null);

  const setItemRef = useCallback(
    (key: string) => (el: HTMLDivElement | null) => {
      if (el) itemRefs.current.set(key, el);
      else itemRefs.current.delete(key);
    },
    []
  );

  useEffect(() => {
    if (!dragging) return;

    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = "grabbing";
    document.body.style.userSelect = "none";

    const siblingIds: { id: string; refKey: string }[] =
      dragging.scope === "top"
        ? groupedVisualItems.map((g) => ({ id: g.id, refKey: `top:${g.id}` }))
        : (
            groupedVisualItems.find(
              (g) =>
                g.kind === "registry" && g.registryKey === dragging.registryKey
            ) as Extract<VisualGroup, { kind: "registry" }> | undefined
          )?.entries.map((e) => ({
            id: e.id,
            refKey: `child:${dragging.registryKey}:${e.id}`,
          })) ?? [];

    const updateFromClientY = (clientY: number) => {
      if (siblingIds.length === 0) return;

      const measured: { id: string; rect: DOMRect }[] = [];
      for (const s of siblingIds) {
        const el = itemRefs.current.get(s.refKey);
        if (el) measured.push({ id: s.id, rect: el.getBoundingClientRect() });
      }
      if (measured.length === 0) return;

      let chosen: DropTarget | null = null;
      const registryKey =
        dragging.scope === "child" ? dragging.registryKey : undefined;

      if (clientY <= measured[0].rect.top) {
        chosen = {
          scope: dragging.scope,
          registryKey,
          id: measured[0].id,
          position: "before",
        };
      } else if (clientY >= measured[measured.length - 1].rect.bottom) {
        chosen = {
          scope: dragging.scope,
          registryKey,
          id: measured[measured.length - 1].id,
          position: "after",
        };
      } else {
        for (let i = 0; i < measured.length; i++) {
          const m = measured[i];
          const mid = m.rect.top + m.rect.height / 2;
          if (clientY <= m.rect.bottom || i === measured.length - 1) {
            chosen = {
              scope: dragging.scope,
              registryKey,
              id: m.id,
              position: clientY < mid ? "before" : "after",
            };
            break;
          }
        }
      }

      dropTargetRef.current = chosen;
      setDropTarget(chosen);
    };

    const handlePointerMove = (e: PointerEvent) => {
      updateFromClientY(e.clientY);
    };

    const handlePointerUp = () => {
      const target = dropTargetRef.current;
      if (target && target.id !== dragging.id) {
        if (dragging.scope === "top") {
          void onReorderTop(dragging.id, target.id, target.position);
        } else {
          void onReorderChild(
            dragging.registryKey,
            dragging.id,
            target.id,
            target.position
          );
        }
      }
      dropTargetRef.current = null;
      setDropTarget(null);
      setDragging(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);

    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [dragging, groupedVisualItems, onReorderTop, onReorderChild]);

  return {
    dragging,
    dropTarget,
    setDragging,
    setItemRef,
  };
}
