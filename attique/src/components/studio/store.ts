"use client";
import { create } from "zustand";
import type { Pick } from "@/components/viewer/Viewer";
import type { BuildingModel } from "@/engine/schema";
import { api, ApiError, errorText } from "@/lib/api";

export type Mode = "outside" | "cut" | "walk" | "compare";
export type Save = "saved" | "dirty" | "saving" | "conflict" | "error";
type State = {
  id: string; name: string; model: BuildingModel; revision: number; past: BuildingModel[]; future: BuildingModel[]; save: Save; saveError: string | null;
  mode: Mode; level: number; hour: number; north: number; furniture: boolean; pick: Pick;
};
const useStudio = create<State>(() => ({ id: "", name: "", model: null as unknown as BuildingModel, revision: 0, past: [], future: [], save: "saved", saveError: null, mode: "outside", level: 0, hour: 15, north: 0, furniture: true, pick: null }));
export { useStudio };
const { setState: set, getState: get } = useStudio;

let timer = 0, last = { key: "", at: 0 }, busy = false;
export function init(p: { id: string; name: string; model: BuildingModel; revision: number }) { clearTimeout(timer); busy = false; last = { key: "", at: 0 }; set({ ...p, past: [], future: [], save: "saved", saveError: null, mode: "outside", level: 0, pick: null, hour: 15, north: 0, furniture: true }); }
export const ui = (patch: Partial<Pick2>) => set(patch);
type Pick2 = Omit<State, "id" | "model" | "past" | "future" | "revision" | "save">;

/** Modifie un brouillon. Les gestes continus (même `key`) ne font qu'une étape d'annulation. */
export function edit(key: string, fn: (m: BuildingModel) => void | boolean) {
  const { model, past } = get(), next = structuredClone(model);
  if (fn(next) === false) return false;
  const now = Date.now(), merge = key === last.key && now - last.at < 900 && past.length > 0;
  last = { key, at: now };
  set({ model: next, past: merge ? past : [...past.slice(-79), model], future: [] });
  queue(); return true;
}
function valid(m: BuildingModel) { const { pick, level } = get(); const w = pick && m.levels[pick.level]?.walls.find((q) => q.id === pick.wallId), ok = w && (!pick.openingId || w.openings.some((o) => o.id === pick.openingId)); return { pick: ok ? pick : null, level: Math.min(level, m.levels.length - 1) }; }
export function undo() { const { past, model, future } = get(), m = past.at(-1); if (!m) return; last.key = ""; set({ model: m, past: past.slice(0, -1), future: [model, ...future], ...valid(m) }); queue(); }
export function redo() { const { past, model, future } = get(), m = future[0]; if (!m) return; last.key = ""; set({ model: m, past: [...past, model], future: future.slice(1), ...valid(m) }); queue(); }

function queue() { if (get().save === "conflict") return; set({ save: "dirty" }); clearTimeout(timer); timer = window.setTimeout(flush, 900); }
export async function flush(): Promise<boolean> {
  clearTimeout(timer);
  if (busy) { await new Promise((r) => setTimeout(r, 150)); return flush(); }
  const { save, id, model, revision } = get();
  if (save === "saved") return true;
  if (save === "conflict") return false;
  busy = true; set({ save: "saving", saveError: null });
  try {
    const r = await api<{ revision: number }>(`/api/projects/${id}`, { method: "PATCH", json: { model, revision } });
    if (get().id !== id) return true;
    const same = get().model === model; set({ revision: r.revision, save: same ? "saved" : "dirty" }); if (!same) timer = window.setTimeout(flush, 500);
    return true;
  } catch (e) {
    const conflict = e instanceof ApiError && e.code === "conflict"; set({ save: conflict ? "conflict" : "error", saveError: errorText(e) });
    if (!conflict) timer = window.setTimeout(flush, 6000);
    return false;
  } finally { busy = false; }
}
export async function rename(name: string) { const n = name.trim(); if (!n || n === get().name) return; const old = get().name; set({ name: n }); try { await api(`/api/projects/${get().id}`, { method: "PATCH", json: { name: n } }); } catch (e) { set({ name: old, saveError: errorText(e) }); } }
