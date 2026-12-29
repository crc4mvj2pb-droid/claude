"use client";
import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { Icon, Slider } from "@/components/ui";
import type { ViewerApi } from "@/components/viewer/Viewer";
import { sample } from "@/engine/samples";
import { hourLabel } from "./parts";
const Viewer = dynamic(() => import("@/components/viewer/Viewer").then((m) => m.Viewer), { ssr: false, loading: () => <div className="viewer viewer-off"><span className="spin" aria-label="Chargement de la vue 3D" /></div> });

export function SampleViewer({ slug }: { slug: string }) {
  const model = sample(slug)!.model, [mode, setMode] = useState<"outside" | "cut" | "walk">("outside"), [level, setLevel] = useState(0), [hour, setHour] = useState(16), view = useRef<ViewerApi | null>(null);
  return (
    <div className="sv">
      <Viewer model={model} mode={mode === "walk" ? "walk" : "orbit"} cut={mode === "cut" ? level : null} walkLevel={level} hour={hour} api={view} />
      {mode !== "outside" && model.levels.length > 1 && <div className="st-levels" role="group" aria-label="Niveau">{model.levels.map((l, i) => <button key={l.id} type="button" aria-pressed={i === level} onClick={() => setLevel(i)}>{l.name}</button>).reverse()}</div>}
      <div className="sv-bar"><div className="sv-modes" role="group" aria-label="Modes de vue">{([["outside", "Extérieur", "house"], ["cut", "Coupe", "cut"], ["walk", "Visite", "walk"]] as const).map(([k, l, i]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)}><Icon name={i} />{l}</button>)}</div><Slider label="Heure" value={hour} min={7} max={21.5} step={0.25} text={hourLabel(hour)} onChange={setHour} /></div>
      {mode === "walk" && <p className="st-tip">Glissez pour regarder. Avancez avec les flèches, ou en touchant le sol.</p>}
    </div>
  );
}
