"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type * as THREE from "three";
import { Icon } from "@/components/ui";
import type { ViewerApi } from "@/components/viewer/Viewer";
import type { BuildingModel } from "@/engine/schema";
import { api } from "@/lib/api";
import type { Plan } from "@/lib/plans";
import { ComparePlan } from "./ComparePlan";
import { ExportDialog } from "./ExportDialog";
import { Architecture, LightPanel, Materials, Survey } from "./Panels";
import { RenderDialog } from "./RenderDialog";
import { flush, init, redo, rename, ui, undo, useStudio, type Mode } from "./store";

const Viewer = dynamic(() => import("@/components/viewer/Viewer").then((m) => m.Viewer), { ssr: false, loading: () => <div className="viewer viewer-off"><span className="spin" aria-label="Chargement de la vue 3D" /></div> });
const MODES = [["outside", "Extérieur", "house"], ["cut", "Coupe", "cut"], ["walk", "Visite", "walk"], ["compare", "Plan et 3D", "compare"]] as const;
const TABS = [["mat", "Matières"], ["arch", "Architecture"], ["light", "Lumière"], ["survey", "Relevé"]] as const;
const VIEWS = [["corner", "Angle"], ["front", "Face"], ["back", "Arrière"], ["top", "Dessus"]] as const;
export type StudioProps = { project: { id: string; name: string; revision: number; thumb: boolean }; model: BuildingModel | null; file: { id: string; format: string } | null; plan: Plan; cycles: boolean; guest: boolean };
type Job = { id: string; type: string; status: string; stage: string | null; error: string | null; result: { assetId?: string } | null };

export function Studio(p: StudioProps) {
  const ready = useRef(false);
  if (!ready.current) { ready.current = true; init({ id: p.project.id, name: p.project.name, model: p.model as BuildingModel, revision: p.project.revision }); }
  const s = useStudio(), view = useRef<ViewerApi | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>(p.model ? "mat" : "light"), [panel, setPanel] = useState(false), [render, setRender] = useState(false), [exp, setExp] = useState(false);
  const [shot, setShot] = useState<ReturnType<ViewerApi["camera"]> | null>(null), [job, setJob] = useState<string | null>(null), [note, setNote] = useState<{ text: string; bad?: boolean; href?: string } | null>(null);
  const [zUp, setZUp] = useState(p.file?.format !== "glb"), [imported, setImported] = useState<THREE.Group | null>(null), [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!p.file) return;
    let dead = false; setLoadError("");
    import("@/components/viewer/import-model").then((m) => m.loadModel(`/api/assets/${p.file!.id}`, p.file!.format, zUp)).then((r) => { if (!dead) { setImported(r.group); if (r.note) setNote({ text: r.note }); } }).catch(() => { if (!dead) setLoadError("Ce fichier n'a pas pu être lu. Réexportez-le en GLB non compressé, puis importez-le de nouveau."); });
    return () => { dead = true; };
  }, [p.file, zUp]);

  // Vignette du projet : à l'ouverture, puis après une série de modifications.
  const thumb = useCallback(async () => { if (useStudio.getState().mode !== "outside" || useStudio.getState().pick || document.hidden) return; const b = await view.current?.snapshot(); if (b) await api(`/api/projects/${p.project.id}/renders?thumb`, { body: b }).catch(() => {}); }, [p.project.id]);
  const steps = s.past.length;
  useEffect(() => { if (p.project.thumb && !steps) return; if (!p.model && !imported) return; const id = setTimeout(thumb, 5000); return () => clearTimeout(id); }, [steps, imported, s.pick, s.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && (e.target as HTMLInputElement).type !== "range") return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); } else if (e.key === "Escape") ui({ pick: null });
    };
    const leave = (e: BeforeUnloadEvent) => { if (["dirty", "saving", "error"].includes(useStudio.getState().save)) { void flush(); e.preventDefault(); } };
    addEventListener("keydown", key); addEventListener("beforeunload", leave);
    return () => { removeEventListener("keydown", key); removeEventListener("beforeunload", leave); void flush(); };
  }, []);

  useEffect(() => {
    if (!job) return;
    const id = setInterval(async () => {
      try {
        const j = (await api<{ jobs: Job[] }>(`/api/projects/${p.project.id}`)).jobs.find((q) => q.id === job);
        if (j?.status === "done") { setJob(null); setNote({ text: "Le rendu Cycles est prêt.", href: `/api/assets/${j.result?.assetId}?download` }); } else if (j?.status === "failed") { setJob(null); setNote({ text: `${j.error} Votre crédit a été rendu.`, bad: true }); }
      } catch { /* nouvelle tentative au prochain passage */ }
    }, 4000);
    return () => clearInterval(id);
  }, [job, p.project.id]);

  const setMode = (m: Mode) => ui({ mode: m, pick: null });
  const cut = s.mode === "cut" || s.mode === "compare" ? s.level : null, m = p.model ? s.model : null;
  const status = { saved: "Enregistré", dirty: "Modifié", saving: "Enregistrement", conflict: "Conflit", error: "Non enregistré" }[s.save];

  return (
    <div className="studio">
      <header className="st-bar">
        <Link href={p.guest ? "/" : "/espace"} className="st-home" aria-label={p.guest ? "Retour à l'accueil" : "Retour à mes projets"}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M2 22V11.5h20V22M7 11.5V3h10v8.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M9.6 6h4.8v5.5H9.6z" fill="#ffc27a" /></svg></Link>
        <h1 className="sr">{s.name}</h1>
        <input key={s.name} className="st-name" defaultValue={s.name} maxLength={120} aria-label="Nom du projet" onBlur={(e) => { if (!e.target.value.trim()) e.target.value = s.name; else void rename(e.target.value); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
        {m && <><span className={`st-save st-${s.save}`} role="status">{status}</span><button type="button" className="icon-btn" disabled={!s.past.length} onClick={undo} aria-label="Annuler" title="Annuler"><Icon name="undo" /></button><button type="button" className="icon-btn" disabled={!s.future.length} onClick={redo} aria-label="Rétablir" title="Rétablir"><Icon name="redo" /></button></>}
        <div className="st-actions"><button type="button" className="btn btn-line btn-small" onClick={() => setExp(true)}>Exporter</button><button type="button" className="btn btn-dark btn-small" disabled={!m && !imported} onClick={() => { setShot(view.current?.camera() ?? null); setRender(true); }}>Rendu</button></div>
      </header>

      <main className={`st-main ${s.mode === "compare" ? "st-split" : ""}`} id="contenu">
        {m && s.mode === "compare" && <ComparePlan model={m} level={s.level} />}
        <div className="st-view">
          {loadError ? <div className="viewer viewer-off"><p>{loadError}</p></div> : (m || imported) ? <Viewer key={s.mode === "compare" ? "c" : "v"} model={m ?? undefined} imported={imported ?? undefined} mode={s.mode === "walk" ? "walk" : "orbit"} cut={cut} walkLevel={s.level} hour={s.hour} north={s.north} furniture={s.furniture} selection={s.pick} paused={render} api={view}
            onPick={m ? (k) => { ui({ pick: k }); if (k) { setTab("arch"); if (innerWidth > 900) setPanel(true); } } : undefined} /> : <div className="viewer viewer-off"><span className="spin" aria-label="Lecture du modèle" /></div>}
          {s.mode === "outside" && (m || imported) && <div className="st-views" role="group" aria-label="Points de vue">{VIEWS.map(([v, l]) => <button key={v} type="button" onClick={() => view.current?.frame(v)}>{l}</button>)}</div>}
          {s.mode === "walk" && <p className="st-tip">Glissez pour regarder. Avancez avec les flèches, ou en touchant le sol.</p>}
          {m && s.mode !== "outside" && m.levels.length > 1 && <div className="st-levels" role="group" aria-label="Niveau">{m.levels.map((l, i) => <button key={l.id} type="button" aria-pressed={i === s.level} onClick={() => ui({ level: i, pick: null })}>{l.name}</button>).reverse()}</div>}
          {s.pick && !panel && <button type="button" className="btn btn-dark st-pick" onClick={() => { setTab("arch"); setPanel(true); }}>Modifier {s.pick.kind === "wall" ? "ce mur" : "cette ouverture"}</button>}
        </div>
        {(note || s.save === "conflict" || s.saveError || job) && <div className={`st-note ${note?.bad || s.saveError ? "bad" : ""}`} role="status">
          {s.save === "conflict" ? <>{s.saveError}<button type="button" className="btn-text" onClick={() => { ui({ saveError: null }); useStudio.setState({ save: "saved" }); location.reload(); }}>Recharger</button></> : s.saveError ? <>{s.saveError}</> : job ? <><span className="spin" />Rendu Cycles en cours</> : <>{note!.text}{note!.href && <a href={note!.href}>Télécharger</a>}<button type="button" className="icon-btn" aria-label="Fermer" onClick={() => setNote(null)}><Icon name="close" /></button></>}
        </div>}
      </main>

      <aside className={`st-panel ${panel ? "open" : ""}`} aria-label="Réglages">
        <button type="button" className="st-close icon-btn" onClick={() => setPanel(false)} aria-label="Fermer les réglages"><Icon name="close" /></button>
        {m && <div className="tabs" role="tablist">{TABS.map(([k, l]) => <button key={k} type="button" role="tab" id={`tab-${k}`} aria-controls="panneau" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>}
        <div className="st-scroll" id="panneau" role={m ? "tabpanel" : undefined} aria-labelledby={m ? `tab-${tab}` : undefined}>
          {m && tab === "mat" && <Materials />}{m && tab === "arch" && <Architecture />}{(!m || tab === "light") && <LightPanel />}
          {!m && <div className="panel-body"><label className="check"><input type="checkbox" checked={zUp} onChange={(e) => setZUp(e.target.checked)} />Redresser le modèle (axe Z vers le haut)</label><p className="hint">Un modèle importé se regarde, s&apos;éclaire et se rend. Ses murs et ses matières ne sont pas modifiables : pour cela, partez d&apos;un plan.</p></div>}
          {m && tab === "survey" && <Survey onVisit={(r, l) => { ui({ mode: "walk", level: l, pick: null }); setPanel(false); setTimeout(() => view.current?.goTo(r, l), 120); }} />}
        </div>
      </aside>

      <nav className="st-modes" aria-label="Modes de vue">
        {m && MODES.map(([k, l, i]) => <button key={k} type="button" aria-pressed={s.mode === k} onClick={() => setMode(k)}><Icon name={i} />{l}</button>)}
        <button type="button" className="st-toggle" aria-expanded={panel} onClick={() => setPanel(!panel)}><Icon name="panel" />Réglages</button>
      </nav>

      <RenderDialog open={render} onClose={() => setRender(false)} projectId={p.project.id} shot={shot} model={m ?? undefined} imported={imported ?? undefined} hour={s.hour} north={s.north} cut={cut} furniture={s.furniture} plan={p.plan} cycles={p.cycles} onJob={setJob} />
      <ExportDialog open={exp} onClose={() => setExp(false)} id={p.project.id} model={m ?? undefined} plan={p.plan} original={p.file?.id} />
    </div>
  );
}
