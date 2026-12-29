"use client";
import { useEffect, useRef, useState } from "react";
import { material } from "@/engine/materials";

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} className={`modal ${wide ? "modal-wide" : ""}`} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && <div className="modal-body"><div className="modal-head"><h2>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer"><Icon name="close" /></button></div>{children}</div>}
    </dialog>
  );
}

const PATHS = {
  close: "M5 5l14 14M19 5 5 19", undo: "M9 7H15a5 5 0 0 1 0 10H8M9 7l3.5-3.5M9 7l3.5 3.5", redo: "M15 7H9a5 5 0 0 0 0 10h7M15 7l-3.5-3.5M15 7l-3.5 3.5",
  house: "M4 20V10l8-6 8 6v10zM10 20v-6h4v6", cut: "M4 20V9h16v11zM4 14h7M11 9v5M14 20v-5h6", walk: "M12 5.2a1.6 1.6 0 1 0 0-.01M9 21l2-6-1.5-3L10 9h3l1.5 3H17M11 15l3 2.5V21", compare: "M4 5h16v14H4zM12 3v18M6.5 9h3M6.5 12h3", panel: "M4 6h16M4 12h16M4 18h10", trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
} as const;
export const Icon = ({ name }: { name: keyof typeof PATHS }) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;

const urls = new Map<string, string>();
/** Pastille montrant la vraie texture de la matière. */
export function Swatches({ ids, value, onChange, label }: { ids: string[]; value: string | null; onChange: (id: string) => void; label: string }) {
  const [, force] = useState(0), key = ids.join();
  useEffect(() => {
    let dead = false;
    void import("@/components/viewer/textures").then(async ({ swatchUrl }) => {
      for (const id of ids) { if (dead) return; if (urls.has(id)) continue; urls.set(id, swatchUrl(id) ?? ""); await new Promise((r) => setTimeout(r)); force((n) => n + 1); }
    });
    return () => { dead = true; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="field"><div className="label-row"><span>{label}</span><span>{value ? material(value).label : ""}</span></div>
      <div className="swatches" role="group" aria-label={label}>{ids.map((id) => <button key={id} type="button" className="swatch" title={material(id).label} aria-label={material(id).label} aria-pressed={value === id} onClick={() => onChange(id)} style={{ backgroundColor: material(id).color, backgroundImage: urls.get(id) ? `url(${urls.get(id)})` : undefined }} />)}</div>
    </div>
  );
}

export function Slider({ label, value, min, max, step, unit = "m", digits = 2, onChange, text }: { label: string; value: number; min: number; max: number; step: number; unit?: string; digits?: number; onChange: (v: number) => void; text?: string }) {
  const shown = text ?? `${value.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${unit}`;
  return <label className="slider"><span className="label-row"><span>{label}</span><span>{shown}</span></span><input type="range" min={min} max={max} step={step} value={value} aria-valuetext={shown} onChange={(e) => onChange(Number(e.target.value))} /></label>;
}
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return <div className="field"><span>{label}</span><div className="choices" role="group" aria-label={label}>{options.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div></div>;
}
