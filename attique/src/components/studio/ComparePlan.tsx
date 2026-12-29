"use client";
import { useMemo, useState } from "react";
import { wallQuad } from "@/engine/geom2d";
import { PAPER, planSvg } from "@/engine/plan-svg";
import type { BuildingModel } from "@/engine/schema";

/** Le document d'origine, avec les murs reconstruits superposés à l'échelle. */
export function ComparePlan({ model, level }: { model: BuildingModel; level: number }) {
  const l = model.levels[level], src = model.sources.find((s) => s.levelId === l.id), [on, setOn] = useState(true);
  const fallback = useMemo(() => (src ? "" : planSvg(model, level, PAPER).svg), [model, level, src]);
  if (!src) return <div className="cmp"><div className="cmp-svg" dangerouslySetInnerHTML={{ __html: fallback }} /><p className="cmp-cap">Ce niveau n&apos;a pas de document d&apos;origine : voici son plan, tracé depuis le modèle.</p></div>;
  const px = (p: readonly number[]) => `${((p[0] - src.origin[0]) / src.scale).toFixed(1)},${((p[1] - src.origin[1]) / src.scale).toFixed(1)}`;
  return (
    <div className="cmp">
      <svg viewBox={`0 0 ${src.width} ${src.height}`} role="img" aria-label="Votre plan, murs reconstruits en surimpression">
        <image href={`/api/assets/${src.assetId}`} width={src.width} height={src.height} preserveAspectRatio="none" />
        {on && <g>{l.walls.map((w) => <polygon key={w.id} points={wallQuad(w, l.walls).map(px).join(" ")} fill="#0a78c2" fillOpacity=".5" />)}
          {l.walls.flatMap((w) => w.openings.map((o) => { const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), at = (t: number) => [w.a[0] + ((w.b[0] - w.a[0]) * t) / L, w.a[1] + ((w.b[1] - w.a[1]) * t) / L]; const [a, b] = [px(at(o.offset - o.width / 2)).split(","), px(at(o.offset + o.width / 2)).split(",")]; return <line key={o.id} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#ff9d2e" strokeWidth={Math.max(3, w.thickness / src.scale)} strokeOpacity=".85" />; }))}</g>}
      </svg>
      <p className="cmp-cap"><label className="check"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />Superposer les murs (bleu) et les ouvertures (orange) reconstruits</label></p>
    </div>
  );
}
