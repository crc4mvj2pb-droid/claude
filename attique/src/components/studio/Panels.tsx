"use client";
import { useState } from "react";
import { Choice, Icon, Slider, Swatches } from "@/components/ui";
import * as E from "@/engine/edit";
import { area, wallFrame, wallLength } from "@/engine/geom2d";
import { materialsFor } from "@/engine/materials";
import type { BuildingModel, Opening, Room, RoomType } from "@/engine/schema";
import { edit, ui, useStudio } from "./store";

const ids = (u: Parameters<typeof materialsFor>[0]) => materialsFor(u).map((m) => m.id);
const FACADE = ids("facade"), ROOF = ids("roof"), JOINERY = ids("joinery"), FLOOR = ids("floor").filter((i) => i !== "deck"), INTERIOR = ids("interior"), GROUND = ids("ground");
const SHUTTERS = [...JOINERY.filter((j) => j !== "joinery-black"), "fabric-blue"];
export const hourText = (h: number) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;

export function Materials() {
  const model = useStudio((s) => s.model), f = model.finishes;
  const put = (k: keyof typeof f) => (v: string) => edit(`fin-${k}`, (m) => { m.finishes[k] = v; if (k === "facade") m.levels.forEach((l) => l.walls.forEach((w) => delete w.facade)); if (k === "floor") m.levels.forEach((l) => l.rooms.forEach((r) => { if (r.floor && !["bathroom", "wc", "garage"].includes(r.type)) delete r.floor; })); });
  return (
    <div className="panel-body">
      <Swatches label="Façades" ids={FACADE} value={f.facade} onChange={put("facade")} />
      {model.levels.length > 1 && <Swatches label="Façade du dernier étage" ids={FACADE} value={topFacade(model)} onChange={(v) => edit("fin-top", (m) => { m.levels.at(-1)!.walls.forEach((w) => { w.facade = v; }); })} />}
      <Swatches label="Toiture" ids={ROOF} value={f.roof} onChange={put("roof")} />
      <Swatches label="Menuiseries" ids={JOINERY} value={f.joinery} onChange={put("joinery")} />
      <div className="field"><label className="check"><input type="checkbox" checked={!!f.shutters} onChange={(e) => edit("shutters", (m) => { m.finishes.shutters = e.target.checked ? "joinery-sage" : null; })} />Volets battants</label></div>
      {f.shutters && <Swatches label="Volets" ids={SHUTTERS} value={f.shutters} onChange={put("shutters")} />}
      <Swatches label="Sols" ids={FLOOR} value={f.floor} onChange={put("floor")} />
      <Swatches label="Murs intérieurs" ids={INTERIOR} value={f.interior} onChange={put("interior")} />
      <Swatches label="Terrain" ids={GROUND} value={model.site.ground} onChange={(v) => edit("ground", (m) => { m.site.ground = v; })} />
    </div>
  );
}
const topFacade = (m: BuildingModel) => { const s = new Set(m.levels.at(-1)!.walls.map((w) => w.facade ?? m.finishes.facade)); return s.size === 1 ? [...s][0] : null; };

const KINDS: readonly (readonly [Opening["kind"], string])[] = [["window", "Fenêtre"], ["bay", "Baie"], ["entrance", "Entrée"], ["door", "Porte"], ["garage", "Garage"], ["passage", "Passage"]];

function Inspector() {
  const { model, pick } = useStudio(), [msg, setMsg] = useState("");
  const lv = pick && model.levels[pick.level], w = lv?.walls.find((q) => q.id === pick!.wallId), o = w?.openings.find((q) => q.id === pick!.openingId);
  if (!pick || !lv || !w) return <p className="hint">Cliquez sur un mur ou une ouverture dans la vue 3D pour les modifier.</p>;
  const at = pick.level;
  if (o) {
    const set = (k: string, patch: Partial<Opening>) => edit(`${o.id}-${k}`, (m) => E.setOpening(m.levels[at], w.id, o.id, patch));
    return (
      <div className="inspect">
        <h3>{KINDS.find(([k]) => k === o.kind)![1]}</h3>
        <Choice label="Type" value={o.kind} options={KINDS} onChange={(kind) => set("kind", { kind })} />
        <Slider label="Largeur" value={o.width} min={0.4} max={Math.max(1, Math.min(12, wallLength(w) - 0.2))} step={0.05} onChange={(v) => set("w", { width: v })} />
        <Slider label="Hauteur" value={o.height} min={0.3} max={lv.height - o.sill - 0.05} step={0.05} onChange={(v) => set("h", { height: v })} />
        {["window", "bay"].includes(o.kind) && <Slider label="Allège" value={o.sill} min={0} max={lv.height - 0.6} step={0.05} onChange={(v) => set("s", { sill: v })} />}
        <Slider label="Position sur le mur" value={o.offset} min={o.width / 2} max={Math.max(o.width, wallLength(w) - o.width / 2)} step={0.05} onChange={(v) => set("o", { offset: v })} />
        <div className="row"><button type="button" className="btn btn-danger btn-small" onClick={() => { edit("del", (m) => { const q = m.levels[at].walls.find((x) => x.id === w.id)!; q.openings = q.openings.filter((x) => x.id !== o.id); }); ui({ pick: { kind: "wall", level: at, wallId: w.id } }); }}>Supprimer l&apos;ouverture</button><button type="button" className="btn-text" onClick={() => ui({ pick: { kind: "wall", level: at, wallId: w.id } })}>Voir le mur</button></div>
      </div>
    );
  }
  const move = (d: number) => { const ok = edit(`mv-${w.id}`, (m) => E.moveWall(m.levels[at], w.id, d)); setMsg(ok ? "" : "Impossible d'aller plus loin : le mur toucherait une ouverture ou un mur voisin."); };
  const add = (kind: Opening["kind"]) => { let id: string | null = null; edit("add", (m) => { id = E.addOpening(m.levels[at], w.id, kind); return !!id; }); if (id) { setMsg(""); ui({ pick: { kind: "opening", level: at, wallId: w.id, openingId: id } }); } else setMsg("Il n'y a plus la place sur ce mur."); };
  const { u } = wallFrame(w), flat = Math.abs(u[0]) > Math.abs(u[1]), sign = flat ? Math.sign(wallFrame(w).n[1]) : Math.sign(wallFrame(w).n[0]);
  return (
    <div className="inspect">
      <h3>Mur de {wallLength(w).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} m</h3>
      <div className="field"><span>Ajouter</span><div className="choices">{KINDS.filter(([k]) => k !== "garage" && k !== "passage").map(([k, l]) => <button key={k} type="button" onClick={() => add(k)}>{l}</button>)}</div></div>
      <div className="field"><span>Déplacer de 10 cm</span><div className="choices"><button type="button" onClick={() => move(-0.1 * sign)}>{flat ? "Vers l'arrière" : "Vers la gauche"}</button><button type="button" onClick={() => move(0.1 * sign)}>{flat ? "Vers l'avant" : "Vers la droite"}</button></div></div>
      <Slider label="Épaisseur" value={w.thickness} min={0.05} max={0.6} step={0.01} onChange={(v) => edit(`th-${w.id}`, (m) => { m.levels[at].walls.find((q) => q.id === w.id)!.thickness = v; })} />
      <Swatches label="Parement de ce mur" ids={FACADE} value={w.facade ?? model.finishes.facade} onChange={(v) => edit(`f-${w.id}`, (m) => { m.levels[at].walls.find((q) => q.id === w.id)!.facade = v; })} />
      <div className="row"><button type="button" className="btn btn-danger btn-small" onClick={() => { edit("delw", (m) => E.removeWall(m.levels[at], w.id)); ui({ pick: null }); }}>Supprimer le mur</button></div>
      <p role="status" className="hint">{msg}</p>
    </div>
  );
}

export function Architecture() {
  const model = useStudio((s) => s.model), r = model.roof;
  const roof = (k: string, patch: Partial<typeof r>) => edit(`roof-${k}`, (m) => {
    Object.assign(m.roof, patch);
    // Une couverture suit la pente : ni gravier sur un toit incliné, ni tuile sur un toit plat.
    if (patch.type) { const loose = ["roof-gravel", "roof-green"].includes(m.finishes.roof); if (patch.type === "flat" && !loose) m.finishes.roof = "roof-gravel"; if (patch.type !== "flat" && loose) m.finishes.roof = patch.type === "shed" ? "roof-zinc" : "roof-slate"; }
  });
  return (
    <div className="panel-body">
      <Inspector />
      <hr />
      <Choice label="Toiture" value={r.type} options={[["flat", "Plate"], ["gable", "Deux pans"], ["hip", "Quatre pans"], ["shed", "Un pan"]]} onChange={(type) => roof("type", { type, pitch: type === "shed" ? Math.min(r.pitch, 15) : r.type === "shed" ? 30 : r.pitch })} />
      {r.type === "flat" ? <Slider label="Acrotère" value={r.parapet} min={0} max={1.2} step={0.05} onChange={(v) => roof("par", { parapet: v })} /> : <Slider label="Pente" value={r.pitch} min={5} max={60} step={1} unit="°" digits={0} onChange={(v) => roof("pitch", { pitch: v })} />}
      <Slider label="Débord" value={r.overhang} min={0} max={1.5} step={0.05} onChange={(v) => roof("over", { overhang: v })} />
      <hr />
      {model.levels.map((l, i) => <Slider key={l.id} label={`Hauteur, ${l.name.toLowerCase()}`} value={l.height} min={2.2} max={5} step={0.05} onChange={(v) => edit(`lh-${i}`, (m) => E.setLevelHeight(m.levels[i], v))} />)}
      <div className="row"><button type="button" className="btn btn-line btn-small" onClick={() => edit("addl", E.addLevel)}>Ajouter un étage</button>{model.levels.length > 1 && <button type="button" className="btn-text" onClick={() => { edit("dell", E.removeTopLevel); ui({ level: 0, pick: null }); }}>Retirer le dernier</button>}</div>
      <hr />
      <div className="field"><label className="check"><input type="checkbox" checked={!!model.site.pool} onChange={() => edit("pool", E.togglePool)} />Bassin</label><label className="check"><input type="checkbox" checked={model.site.trees.length > 0} onChange={() => edit("trees", E.toggleTrees)} />Arbres</label></div>
    </div>
  );
}

const SCENES = [["Matin", 8.5], ["Midi", 13], ["Fin de journée", 19], ["Heure bleue", 21.25]] as const;
export function LightPanel() {
  const { hour, north, furniture } = useStudio();
  return (
    <div className="panel-body">
      <Slider label="Heure" value={hour} min={6} max={22} step={0.25} text={hourText(hour)} onChange={(v) => ui({ hour: v })} />
      <div className="choices">{SCENES.map(([l, h]) => <button key={l} type="button" aria-pressed={hour === h} onClick={() => ui({ hour: h })}>{l}</button>)}</div>
      <Slider label="Orientation du nord" value={north} min={0} max={355} step={5} unit="°" digits={0} onChange={(v) => ui({ north: v })} />
      <p className="hint">Course du soleil d&apos;un jour d&apos;été en France, à titre indicatif. À 0°, le haut du plan regarde le nord.</p>
      <label className="check"><input type="checkbox" checked={furniture} onChange={(e) => ui({ furniture: e.target.checked })} />Mobilier</label>
    </div>
  );
}

const TYPES: Record<RoomType, string> = { living: "Séjour", kitchen: "Cuisine", dining: "Salle à manger", bedroom: "Chambre", bathroom: "Salle de bains", wc: "WC", office: "Bureau", hall: "Circulation", laundry: "Buanderie", garage: "Garage", storage: "Rangement", other: "Autre" };
export function Survey({ onVisit }: { onVisit: (r: Room, level: number) => void }) {
  const model = useStudio((s) => s.model), b = E.houseBounds(model), [w, setW] = useState("");
  const total = model.levels.reduce((s, l) => s + l.rooms.reduce((q, r) => q + area(r.polygon), 0), 0);
  return (
    <div className="panel-body">
      <dl className="facts"><div><dt>Surface des pièces</dt><dd>{Math.round(total)} m²</dd></div><div><dt>Emprise</dt><dd>{b.w.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} sur {b.h.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} m</dd></div></dl>
      {model.assumptions.length > 0 && <div className="field"><span>Ce qui a été supposé</span><ul className="assume">{model.assumptions.map((a) => <li key={a}>{a}</li>)}</ul></div>}
      <form className="field" onSubmit={(e) => { e.preventDefault(); const v = Number(w.replace(",", ".")); if (v >= 2 && v <= 200) { edit("scale", (m) => E.rescale(m, v)); setW(""); } }}>
        <label htmlFor="largeur">Corriger la largeur du bâtiment</label>
        <div className="row"><input id="largeur" className="input" inputMode="decimal" placeholder={`${b.w.toFixed(2).replace(".", ",")} m`} value={w} onChange={(e) => setW(e.target.value)} /><button className="btn btn-line">Recaler</button></div>
        <small>Toutes les longueurs du plan suivent. Les hauteurs ne changent pas.</small>
      </form>
      {model.levels.map((l, li) => (
        <div className="field" key={l.id}><span>{l.name}</span>
          <ul className="rooms">{l.rooms.map((r) => (
            <li key={r.id}>
              <input aria-label="Nom de la pièce" value={r.name} maxLength={60} onChange={(e) => edit(`rn-${r.id}`, (m) => { m.levels[li].rooms.find((q) => q.id === r.id)!.name = e.target.value; })} />
              <select aria-label={`Type de ${r.name}`} value={r.type} onChange={(e) => edit(`rt-${r.id}`, (m) => { const q = m.levels[li].rooms.find((x) => x.id === r.id)!; const auto = Object.values(TYPES).some((t) => q.name.startsWith(t)) || q.name.startsWith("Pièce"); q.type = e.target.value as RoomType; if (auto) q.name = TYPES[q.type]; delete q.floor; })}>{Object.entries(TYPES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
              <span>{area(r.polygon).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} m²</span>
              <button type="button" className="icon-btn" onClick={() => onVisit(r, li)} aria-label={`Visiter ${r.name}`} title="Visiter"><Icon name="walk" /></button>
            </li>))}</ul></div>
      ))}
    </div>
  );
}
