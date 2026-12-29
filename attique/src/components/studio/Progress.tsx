"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

const STAGES = [["prepare", "Préparation du document"], ["read", "Lecture des murs et des ouvertures"], ["interpret", "Interprétation des pièces et des façades"], ["build", "Reconstruction en 3D"], ["check", "Vérification du modèle"]] as const;
type P = { id: string; name: string; pageUrl: string | null; vision: boolean; failed: string | null; canWait: boolean };

/** Suit les étapes réelles du serveur ; aucune progression simulée. */
export function Progress(p: P) {
  const router = useRouter(), [stage, setStage] = useState<string | null>(null), [error, setError] = useState(p.failed), [lost, setLost] = useState(false);
  useEffect(() => {
    if (error) return;
    let dead = false, t = 0;
    const tick = async () => {
      try {
        const d = await api<{ status: string; jobs: { type: string; stage: string | null; error: string | null }[] }>(`/api/projects/${p.id}`);
        if (dead) return; setLost(false);
        const j = d.jobs.find((q) => q.type === "analysis");
        if (d.status === "ready") { setStage("ready"); t = window.setTimeout(() => router.refresh(), 900); return; }
        if (d.status === "failed") { setError(j?.error ?? "L'analyse n'a pas abouti."); return; }
        if (j?.stage) setStage(j.stage);
      } catch { if (!dead) setLost(true); }
      if (!dead) t = window.setTimeout(tick, 900);
    };
    void tick();
    return () => { dead = true; clearTimeout(t); };
  }, [p.id, error, router]);
  const list = STAGES.filter(([k]) => k !== "interpret" || p.vision), at = stage === "ready" ? list.length : Math.max(0, list.findIndex(([k]) => k === stage));
  return (
    <main className="wait on-dark" id="contenu">
      <div className={`wait-plan ${error ? "still" : ""}`} style={{ "--done": `${(at / list.length) * 100}%` } as React.CSSProperties}>{p.pageUrl && <img src={p.pageUrl} alt="Votre plan" />}{!error && <i aria-hidden="true" />}</div>
      <div className="wait-text">
        {error ? <>
          <h1>Ce plan n&apos;a pas pu être reconstruit</h1><p className="lede" role="alert">{error}</p><p>Votre crédit a été rendu. Un plan net, vu de dessus, avec des murs pleins et foncés donne les meilleurs résultats.</p>
          <div className="row"><Link href="/creer" className="btn btn-main">Essayer un autre fichier</Link><Link href="/galerie" className="btn btn-line">Partir d&apos;un modèle</Link></div>
        </> : <>
          <h1>{p.name}</h1>
          <ol className="stages">{list.map(([k, l], i) => <li key={k} className={i < at ? "done" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>{l}</li>)}</ol>
          <p role="status" className="hint">{lost ? "Connexion perdue. Nouvelle tentative en cours." : stage === "ready" ? "Votre maison est prête." : p.canWait ? "Vous pouvez quitter cette page : le projet vous attend dans votre espace." : "Gardez cette page ouverte quelques instants."}</p>
        </>}
      </div>
    </main>
  );
}
