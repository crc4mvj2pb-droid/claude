import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DeleteButton, PortalButton, Settings, SignOut } from "@/components/app/forms";
import { Mark } from "@/components/site/chrome";
import { FORMAT_LABEL } from "@/lib/plans";
import { currentUser, userPlan, type User } from "@/server/auth";
import { balance } from "@/server/credits";
import { getDb } from "@/server/db";
import { capabilities } from "@/server/env";
import { reapStale } from "@/server/jobs";
import { listDownloads, listJobs, listLedger, listRenders } from "@/server/library";
import { listProjects } from "@/server/projects";

const SECTIONS = [["", "Mes projets"], ["generations", "Générations"], ["modeles", "Modèles 3D"], ["rendus", "Rendus"], ["telechargements", "Téléchargements"], ["abonnement", "Abonnement"], ["parametres", "Paramètres"]] as const;
type Ctx = { params: Promise<{ section?: string[] }>; searchParams: Promise<Record<string, string | undefined>> };
const find = async (c: Pick<Ctx, "params">) => { const s = (await c.params).section; return s && s.length > 1 ? undefined : SECTIONS.find(([k]) => k === (s?.[0] ?? "")); };
export async function generateMetadata(c: Ctx): Promise<Metadata> { return { title: (await find(c))?.[1] ?? "Espace", robots: { index: false } }; }

const day = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
const time = (d: Date) => d.toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
const Empty = ({ title, text, href = "/creer", action = "Créer mon projet" }: { title: string; text: string; href?: string; action?: string }) => <div className="empty"><h2>{title}</h2><p>{text}</p><Link href={href} className="btn btn-dark">{action}</Link></div>;

export default async function Space(c: Ctx) {
  const at = await find(c);
  if (!at) notFound();
  const u = await currentUser();
  if (!u) redirect(`/connexion?suite=/espace${at[0] ? `/${at[0]}` : ""}`);
  await reapStale();
  const credits = await balance(await getDb(), u.id), plan = userPlan(u), paid = (await c.searchParams).paiement === "ok";
  return (
    <div className="space">
      <aside className="space-nav on-dark">
        <Mark />
        <nav aria-label="Mon espace">{SECTIONS.map(([k, l]) => <Link key={k} href={`/espace${k ? `/${k}` : ""}`} aria-current={k === at[0] ? "page" : undefined}>{l}</Link>)}</nav>
        <div className="space-me"><p><strong>{credits}</strong> crédit{credits > 1 ? "s" : ""}</p><p>Formule {plan.name}</p>{u.guest ? <Link href="/inscription">Créer un compte</Link> : <SignOut />}</div>
      </aside>
      <main id="contenu" className="space-main">
        <div className="space-head"><h1>{at[1]}</h1>{["", "modeles"].includes(at[0]) && <Link href="/creer" className="btn btn-dark">Nouveau projet</Link>}</div>
        {u.guest && <p className="notice">Vous travaillez sans compte : ces projets ne sont accessibles que depuis ce navigateur. <Link href="/inscription">Créez un compte</Link> pour les garder.</p>}
        {at[0] === "" && <Projects u={u} />}{at[0] === "generations" && <Jobs u={u} />}{at[0] === "modeles" && <Models u={u} />}{at[0] === "rendus" && <Renders u={u} />}{at[0] === "telechargements" && <Downloads u={u} />}
        {at[0] === "abonnement" && <Billing u={u} credits={credits} paid={paid} />}
        {at[0] === "parametres" && (u.guest ? <Empty title="Aucun compte à régler" text="Créez un compte pour choisir votre nom et votre mot de passe." href="/inscription" action="Créer un compte" /> : <Settings name={u.name ?? ""} email={u.email ?? ""} />)}
      </main>
    </div>
  );
}

const STATUS = { analyzing: "Analyse en cours", ready: "", failed: "Analyse échouée" } as const;
async function Projects({ u }: { u: User }) {
  const list = await listProjects(u.id);
  if (!list.length) return <Empty title="Votre premier projet commence par un plan" text="Importez un PDF ou une image : la maison apparaît en 3D en quelques secondes." />;
  const max = userPlan(u).projects;
  return <><ul className="projects">{list.map((p, i) => (
    <li key={p.id} className={i === 0 ? "lead" : ""}>
      <Link href={`/projet/${p.id}`} className="proj-img" aria-hidden="true" tabIndex={-1}>{p.thumbId ? <img src={`/api/assets/${p.thumbId}`} alt="" /> : <span>{STATUS[p.status] || "Aperçu à la première ouverture"}</span>}</Link>
      <div className="proj-cap"><h2><Link href={`/projet/${p.id}`}>{p.name}</Link></h2><p>{STATUS[p.status] || `Modifié le ${day(p.updatedAt)}`}</p><DeleteButton url={`/api/projects/${p.id}`} title={p.name} text="Le plan, le modèle 3D et les rendus de ce projet seront effacés." /></div>
    </li>))}</ul>{max !== null && <p className="muted">{list.filter((p) => p.status !== "failed").length} projet(s) sur {max} avec votre formule. <Link href="/tarifs">Voir les formules</Link></p>}</>;
}
async function Jobs({ u }: { u: User }) {
  const list = await listJobs(u.id);
  if (!list.length) return <Empty title="Aucune génération pour l'instant" text="Chaque analyse de plan et chaque rendu serveur apparaîtra ici, avec son résultat." />;
  const S = { queued: "En attente", running: "En cours", done: "Terminée", failed: "Échouée" };
  return <div className="table-wrap"><table className="table"><thead><tr><th>Projet</th><th>Traitement</th><th>État</th><th>Durée</th><th>Crédits</th><th>Date</th></tr></thead><tbody>{list.map((j) => <tr key={j.id}><td><Link href={`/projet/${j.projectId}`}>{j.name}</Link></td><td>{j.type === "analysis" ? "Reconstruction 3D" : "Rendu Cycles"}</td><td>{S[j.status]}{j.error && <small className="block">{j.error}</small>}</td><td>{j.finishedAt && j.startedAt ? `${Math.max(1, Math.round((+j.finishedAt - +j.startedAt) / 1000))} s` : ""}</td><td>{j.status === "failed" ? "Rendu" : j.cost}</td><td>{time(j.createdAt)}</td></tr>)}</tbody></table></div>;
}
async function Models({ u }: { u: User }) {
  const list = (await listProjects(u.id)).filter((p) => p.status === "ready"), plan = userPlan(u);
  if (!list.length) return <Empty title="Aucun modèle 3D" text="Vos maisons reconstruites et vos modèles importés se rangent ici." />;
  const from = { geometry: "Relevé sur plan", vision: "Interprété par l'IA", sample: "Depuis la galerie" } as Record<string, string>, f = (["glb", "obj", "stl", "dxf"] as const).filter((x) => plan.exports.includes(x));
  return <div className="table-wrap"><table className="table"><thead><tr><th>Modèle</th><th>Origine</th><th>Modifié</th><th>Télécharger</th></tr></thead><tbody>{list.map((p) => <tr key={p.id}><td><Link href={`/projet/${p.id}`}>{p.name}</Link></td><td>{p.kind === "import" ? `Importé en ${p.engine?.toUpperCase()}` : from[p.engine ?? ""] ?? ""}</td><td>{day(p.updatedAt)}</td><td>{p.kind === "import" ? <Link href={`/projet/${p.id}`}>Depuis le projet</Link> : f.length ? <span className="links">{f.map((x) => <a key={x} href={`/api/projects/${p.id}/export?format=${x}`} download>{FORMAT_LABEL[x].name}</a>)}</span> : <Link href="/tarifs">Dès la formule Maison</Link>}</td></tr>)}</tbody></table></div>;
}
async function Renders({ u }: { u: User }) {
  const list = await listRenders(u.id);
  if (!list.length) return <Empty title="Aucun rendu enregistré" text="Ouvrez un projet, choisissez votre angle et lancez un rendu photoréaliste." href="/espace" action="Ouvrir un projet" />;
  return <ul className="renders">{list.map((r) => { const m = r.meta as { width?: number; height?: number; engine?: string }; return <li key={r.id}><a href={`/api/assets/${r.id}`} target="_blank" rel="noreferrer"><img src={`/api/assets/${r.id}`} alt={`Rendu de ${r.name}`} loading="lazy" width={m.width} height={m.height} /></a><div className="proj-cap"><h2><Link href={`/projet/${r.projectId}`}>{r.name}</Link></h2><p>{m.width} sur {m.height}, {m.engine === "cycles" ? "Cycles, " : ""}{time(r.createdAt)}</p><span className="links"><a href={`/api/assets/${r.id}?download`}>Télécharger</a><DeleteButton url={`/api/assets/${r.id}`} title={`Rendu de ${r.name}`} text="L'image sera effacée. Le projet n'est pas touché." /></span></div></li>; })}</ul>;
}
async function Downloads({ u }: { u: User }) {
  const list = await listDownloads(u.id);
  if (!list.length) return <Empty title="Aucun téléchargement" text="Les rendus, plans et modèles que vous exportez sont listés ici." href="/espace" action="Ouvrir un projet" />;
  return <div className="table-wrap"><table className="table"><thead><tr><th>Fichier</th><th>Format</th><th>Date</th><th>Projet</th></tr></thead><tbody>{list.map((d) => <tr key={d.id}><td>{d.filename}</td><td>{d.format.toUpperCase()}</td><td>{time(d.createdAt)}</td><td>{d.projectId && <Link href={`/projet/${d.projectId}`}>Ouvrir</Link>}</td></tr>)}</tbody></table></div>;
}
async function Billing({ u, credits, paid }: { u: User; credits: number; paid: boolean }) {
  const p = userPlan(u), list = await listLedger(u.id), R: Record<string, string> = { welcome: "Crédits offerts", analysis: "Reconstruction 3D", cycles: "Rendu Cycles", refund: "Crédit rendu", subscription: "Crédits de la formule", pack: "Crédits achetés" };
  return <div className="settings">
    {paid && <p className="notice notice-ok" role="status">Paiement reçu. Vos crédits apparaissent dès la confirmation de la banque, en général sous une minute.</p>}
    <section className="plan-now on-dark"><div><h2>Formule {p.name}</h2><p>{p.pitch}</p>{u.planEndsAt && u.planEndsAt > new Date() && <p>Prend fin le {day(u.planEndsAt)}.</p>}</div><p className="price">{credits}<small>crédit{credits > 1 ? "s" : ""}</small></p></section>
    <div className="row"><Link href="/tarifs" className="btn btn-dark">{p.id === "free" ? "Choisir une formule" : "Changer de formule"}</Link><Link href="/tarifs#credits" className="btn btn-line">Ajouter des crédits</Link>{u.stripeCustomerId && capabilities().payments && <PortalButton />}</div>
    <div><h2>Mouvements de crédits</h2><div className="table-wrap"><table className="table"><thead><tr><th>Date</th><th>Motif</th><th>Crédits</th></tr></thead><tbody>{list.map((l) => <tr key={l.id}><td>{time(l.createdAt)}</td><td>{R[l.reason] ?? l.reason}</td><td>{l.delta > 0 ? `+${l.delta}` : l.delta}</td></tr>)}</tbody></table></div></div>
  </div>;
}
