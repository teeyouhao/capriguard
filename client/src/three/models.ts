import { useEffect, useState } from "react";

/**
 * Optional Blender-authored GLB models. Drop exported .glb files into
 * client/public/models/ (see blender/export_goat_farm.py) and they are used
 * automatically; otherwise the procedural fallback renders.
 */
export type ModelSlot = "goat" | "owner" | "cloud" | "barn";

const SLOTS: ModelSlot[] = ["goat", "owner", "cloud", "barn"];

export function useAvailableModels(): Partial<Record<ModelSlot, string>> {
  const [available, setAvailable] = useState<Partial<Record<ModelSlot, string>>>({});
  useEffect(() => {
    let alive = true;
    Promise.all(
      SLOTS.map(async (slot) => {
        try {
          const res = await fetch(`/models/${slot}.glb`, { method: "HEAD" });
          return res.ok ? ([slot, `/models/${slot}.glb`] as const) : null;
        } catch {
          return null;
        }
      })
    ).then((entries) => {
      if (!alive) return;
      const map: Partial<Record<ModelSlot, string>> = {};
      for (const e of entries) if (e) map[e[0]] = e[1];
      setAvailable(map);
    });
    return () => { alive = false; };
  }, []);
  return available;
}
