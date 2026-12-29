"use client";
import Link from "next/link";
import { useState } from "react";
import { Modal } from "@/components/ui";
import type { BuildingModel } from "@/engine/schema";
import { FORMAT_LABEL, PLANS, type ExportFormat, type Plan } from "@/lib/plans";
import { flush } from "./store";

export function ExportDialog({ open, onClose, id, model, plan, original }: { open: boolean; onClose: () => void; id: string; model?: BuildingModel; plan: Plan; original?: string }) {
  const [level, setLevel] = useState(0), [error, setError] = useState(""), [busy, setBusy] = useState("");
  async function get(f: ExportFormat) {
    setBusy(f); setError("");
    try {
      // Le fichier part toujours de la dernière version enregistrée.
      if (!(await flush())) throw new Error("Vos dernières modifications ne sont pas enregistrées. Réessayez dans un instant.");
      const r = await fetch(`/api/projects/${id}/export?format=${f}&level=${level}`);
      if (!r.ok) throw new Error(((await r.json()) as { error: string }).error);
      const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? `projet.${f}`, a = document.createElement("a"), url = URL.createObjectURL(await r.blob());
      a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Exporter">
      {original && <p><a className="btn btn-dark" href={`/api/assets/${original}?download`}>Télécharger le modèle d&apos;origine</a></p>}
      {model && <ul className="exports">{(["glb", "obj", "stl", "dxf", "svg"] as const).map((f) => {
        const ok = plan.exports.includes(f), from = PLANS.find((x) => x.exports.includes(f))!;
        return <li key={f}><div><h3>{FORMAT_LABEL[f].name}</h3><p>{FORMAT_LABEL[f].use}</p>{f === "svg" && model.levels.length > 1 && <select className="input" aria-label="Niveau du plan" value={level} onChange={(e) => setLevel(Number(e.target.value))}>{model.levels.map((l, i) => <option key={l.id} value={i}>{l.name}</option>)}</select>}</div>
          {ok ? <button type="button" className="btn btn-line btn-small" disabled={!!busy} onClick={() => get(f)}>{busy === f ? <span className="spin" /> : null}Télécharger</button> : <Link href="/tarifs" className="btn-text">Formule {from.name}</Link>}</li>;
      })}</ul>}
      {error && <p className="notice notice-bad" role="alert">{error}</p>}
      <p className="hint">Les images se créent depuis « Rendu ».</p>
    </Modal>
  );
}
