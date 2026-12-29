"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type * as THREE from "three";
import { Choice, Modal } from "@/components/ui";
import type { ViewerApi } from "@/components/viewer/Viewer";
import type { BuildingModel } from "@/engine/schema";
import { api, errorText } from "@/lib/api";
import type { Plan } from "@/lib/plans";

type Shot = ReturnType<ViewerApi["camera"]>;
type Props = { open: boolean; onClose: () => void; projectId: string; shot: Shot | null; model?: BuildingModel; imported?: THREE.Group; hour: number; north: number; cut: number | null; furniture: boolean; plan: Plan; cycles: boolean; onJob: (id: string) => void };
const QUALITY = [["80", "Rapide"], ["250", "Soignée"], ["700", "Finale"]] as const;
const RATIOS = { "16:9": 16 / 9, "3:2": 1.5, "1:1": 1, "4:5": 0.8 } as const;

export function RenderDialog(p: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), stop = useRef<AbortController | null>(null);
  const [q, setQ] = useState<(typeof QUALITY)[number][0]>("80"), [ratio, setRatio] = useState<keyof typeof RATIOS>("3:2"), [state, setState] = useState<"idle" | "run" | "done" | "saving" | "saved">("idle");
  const [n, setN] = useState(0), [error, setError] = useState(""), [asset, setAsset] = useState(""), [key, setKey] = useState(0);
  useEffect(() => { if (!p.open) { stop.current?.abort(); setState("idle"); setN(0); setError(""); setAsset(""); setKey((k) => k + 1); } }, [p.open]);
  const max = Math.min(1920, p.plan.maxRender), r = RATIOS[ratio], width = r >= 1 ? max : Math.round(max * r), height = Math.round(width / r), goal = Number(q);

  async function start() {
    if (!p.shot) return;
    setKey((k) => k + 1); setState("run"); setN(0); setError(""); setAsset("");
    await new Promise((ok) => setTimeout(ok, 60));
    const ac = (stop.current = new AbortController());
    try {
      const { pathTrace } = await import("@/components/viewer/pathtrace");
      const fov = (2 * Math.atan(18 / (p.shot.lens ?? 28) / Math.max(1, p.shot.ratio)) * 180) / Math.PI;
      await pathTrace(canvas.current!, { model: p.model, imported: p.imported, camera: p.shot, fov, hour: p.hour, north: p.north, cut: p.cut, furniture: p.furniture, width, height, samples: goal }, ac.signal, setN);
      if (ac === stop.current && p.open) setState("done");
    } catch (e) { console.error(e); setError("Votre carte graphique n'a pas pu terminer ce rendu. Essayez une qualité plus rapide ou un autre appareil."); setState("idle"); }
  }
  async function save() {
    setState("saving"); setError("");
    try {
      const blob = await new Promise<Blob | null>((ok) => canvas.current!.toBlob(ok, "image/png"));
      const a = await api<{ id: string }>(`/api/projects/${p.projectId}/renders`, { body: blob! }); setAsset(a.id); setState("saved");
    } catch (e) { setError(errorText(e)); setState("done"); }
  }
  async function cycles() {
    setError("");
    try { const { pos, target, lens } = p.shot!; const j = await api<{ jobId: string }>(`/api/projects/${p.projectId}/renders`, { json: { camera: { pos, target, lens: Math.min(120, Math.max(10, lens ?? 28)), level: false }, hour: p.hour, ratio: r } }); p.onJob(j.jobId); p.onClose(); }
    catch (e) { setError(errorText(e)); }
  }
  const shown = state !== "idle";
  return (
    <Modal open={p.open} onClose={p.onClose} title="Rendu photoréaliste" wide>
      <div className="render">
        <div className="render-stage" style={{ aspectRatio: r }}>
          {shown ? <canvas key={key} ref={canvas} /> : <p>La vue actuelle sera calculée par lancer de rayons, directement sur votre appareil.</p>}
          {state === "run" && <progress max={goal} value={n} aria-label="Avancement du rendu" />}
        </div>
        <div className="render-side">
          {(state === "idle" || state === "run") && <>
            <fieldset disabled={state === "run"} className="stack-s"><Choice label="Qualité" value={q} options={QUALITY} onChange={setQ} /><Choice label="Format" value={ratio} options={(Object.keys(RATIOS) as (keyof typeof RATIOS)[]).map((k) => [k, k] as const)} onChange={setRatio} /></fieldset>
            <p className="hint">{width} sur {height} pixels. {p.plan.watermark && <>Le nom Attique apparaît sur l&apos;image avec la formule Découverte. <Link href="/tarifs">Voir les formules</Link></>}</p>
          </>}
          {state === "idle" && <button type="button" className="btn btn-dark" onClick={start}>Calculer le rendu</button>}
          {state === "run" && <><p role="status">{n < 1 ? "Préparation de la scène" : `Passe ${n} sur ${goal}`}</p><button type="button" className="btn btn-line" disabled={n < 2} onClick={() => stop.current?.abort()}>Arrêter et garder l&apos;image</button></>}
          {(state === "done" || state === "saving") && <><p>Rendu terminé après {n} passes.</p><button type="button" className="btn btn-dark" disabled={state === "saving"} onClick={save}>{state === "saving" ? "Enregistrement" : "Enregistrer dans le projet"}</button><button type="button" className="btn-text" onClick={() => setState("idle")}>Changer les réglages</button></>}
          {state === "saved" && <><p className="notice notice-ok" role="status">Rendu enregistré dans votre espace.</p><a className="btn btn-dark" href={`/api/assets/${asset}?download`}>Télécharger le PNG</a><Link className="btn-text" href="/espace/rendus">Voir mes rendus</Link></>}
          {error && <p className="notice notice-bad" role="alert">{error}</p>}
          {p.cycles && p.model && p.cut === null && state === "idle" && <div className="render-alt"><h3>Rendu Cycles sur nos serveurs</h3><p className="hint">Herbe, arbres et ciel détaillés. Un crédit, quelques minutes, sans bloquer votre appareil.</p>{p.plan.cycles ? <button type="button" className="btn btn-line" onClick={cycles}>Lancer pour un crédit</button> : <Link href="/tarifs" className="btn btn-line">Compris dès la formule Maison</Link>}</div>}
        </div>
      </div>
    </Modal>
  );
}
