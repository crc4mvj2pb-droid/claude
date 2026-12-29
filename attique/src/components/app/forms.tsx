"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Modal } from "@/components/ui";
import { api, errorText } from "@/lib/api";

type F = Record<string, string>;
const read = (e: React.FormEvent<HTMLFormElement>) => Object.fromEntries(new FormData(e.currentTarget)) as F;
function useSend() {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [ok, setOk] = useState("");
  const send = async (fn: () => Promise<void>) => { setBusy(true); setError(""); setOk(""); try { await fn(); return true; } catch (e) { setError(errorText(e)); return false; } finally { setBusy(false); } };
  return { busy, error, ok, setOk, send };
}
const Text = ({ label, hint, ...p }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) => <label className="field"><span>{label}</span><input className="input" required {...p} />{hint && <small>{hint}</small>}</label>;
const Msg = ({ error, ok }: { error: string; ok?: string }) => <>{error && <p className="notice notice-bad" role="alert">{error}</p>}{ok && <p className="notice notice-ok" role="status">{ok}</p>}</>;

export function AuthForm({ mode, next }: { mode: "in" | "up"; next: string }) {
  const router = useRouter(), { busy, error, send } = useSend(), q = next === "/espace" ? "" : `?suite=${encodeURIComponent(next)}`;
  return (
    <form className="auth-form" onSubmit={(e) => { e.preventDefault(); const b = read(e); void send(async () => { await api(`/api/auth/${mode === "in" ? "sign-in" : "sign-up"}`, { json: b }); router.push(next); router.refresh(); }); }}>
      <h1>{mode === "in" ? "Connexion" : "Créer un compte"}</h1>
      <p className="muted">{mode === "in" ? <>Pas encore de compte ? <Link href={`/inscription${q}`}>Créez-le</Link>.</> : <>Déjà inscrit ? <Link href={`/connexion${q}`}>Connectez-vous</Link>. Les projets commencés sur cet appareil vous suivent.</>}</p>
      {mode === "up" && <Text label="Nom" name="name" autoComplete="name" maxLength={80} />}
      <Text label="Adresse e-mail" name="email" type="email" autoComplete="email" />
      <Text label="Mot de passe" name="password" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} minLength={mode === "up" ? 10 : undefined} hint={mode === "up" ? "Dix caractères au minimum." : undefined} />
      <Msg error={error} />
      <button className="btn btn-dark" disabled={busy}>{busy && <span className="spin" />}{mode === "in" ? "Se connecter" : "Créer mon compte"}</button>
      {mode === "in" && <Link href="/mot-de-passe">Mot de passe oublié</Link>}
      {mode === "up" && <small className="muted">Vos plans restent privés. <Link href="/confidentialite">Ce que nous faisons de vos données</Link></small>}
    </form>
  );
}
export function ResetForm({ token }: { token?: string }) {
  const router = useRouter(), { busy, error, ok, setOk, send } = useSend();
  return (
    <form className="auth-form" onSubmit={(e) => { e.preventDefault(); const b = read(e); void send(async () => { if (token) { await api("/api/auth/reset", { json: { token, password: b.password } }); router.push("/espace"); router.refresh(); } else { await api("/api/auth/forgot", { json: b }); setOk("Si un compte existe avec cette adresse, un lien vient de partir. Il est valable une heure."); } }); }}>
      <h1>{token ? "Nouveau mot de passe" : "Mot de passe oublié"}</h1>
      {token ? <Text label="Nouveau mot de passe" name="password" type="password" minLength={10} autoComplete="new-password" hint="Dix caractères au minimum." /> : <Text label="Adresse e-mail" name="email" type="email" autoComplete="email" />}
      <Msg error={error} ok={ok} />
      <button className="btn btn-dark" disabled={busy}>{token ? "Enregistrer le mot de passe" : "Recevoir le lien"}</button>
      <Link href="/connexion">Revenir à la connexion</Link>
    </form>
  );
}

export function StartSample({ slug, className = "btn btn-main" }: { slug: string; className?: string }) {
  const router = useRouter(), { busy, error, send } = useSend();
  return <><button type="button" className={className} disabled={busy} onClick={() => send(async () => { const r = await api<{ id: string }>("/api/projects", { json: { sample: slug } }); router.push(`/projet/${r.id}`); })}>{busy && <span className="spin" />}Personnaliser cette maison</button>{error && <p className="notice notice-bad" role="alert">{error}</p>}</>;
}

export function BuyButton({ item, label, className, open, signed }: { item: { plan: string; yearly: boolean } | { pack: string }; label: string; className?: string; open: boolean; signed: boolean }) {
  const { busy, error, send } = useSend(), [info, setInfo] = useState(false);
  if (!open) return <><button type="button" className={className} onClick={() => setInfo(true)}>{label}</button><Modal open={info} onClose={() => setInfo(false)} title="Bientôt disponible"><p>Le paiement en ligne n&apos;est pas encore ouvert. En attendant, la formule Découverte est accessible sans carte bancaire.</p><Link href="/creer" className="btn btn-dark">Créer mon projet</Link></Modal></>;
  if (!signed) return <Link href="/inscription?suite=/tarifs" className={className}>{label}</Link>;
  return <><button type="button" className={className} disabled={busy} onClick={() => send(async () => { location.href = (await api<{ url: string }>("/api/billing/checkout", { json: item })).url; })}>{busy && <span className="spin" />}{label}</button>{error && <p className="notice notice-bad" role="alert">{error}</p>}</>;
}
export function PortalButton() {
  const { busy, error, send } = useSend();
  return <><button type="button" className="btn btn-line" disabled={busy} onClick={() => send(async () => { location.href = (await api<{ url: string }>("/api/billing/portal", { json: {} })).url; })}>Gérer l&apos;abonnement et les factures</button>{error && <p className="notice notice-bad" role="alert">{error}</p>}</>;
}
export function SignOut() { const router = useRouter(); return <button type="button" className="btn-text" onClick={async () => { await api("/api/auth/sign-out", { method: "POST" }).catch(() => {}); router.push("/"); router.refresh(); }}>Se déconnecter</button>; }

export function DeleteButton({ url, title, text, label = "Supprimer" }: { url: string; title: string; text: string; label?: string }) {
  const router = useRouter(), [open, setOpen] = useState(false), { busy, error, send } = useSend();
  return <><button type="button" className="btn-text quiet" onClick={() => setOpen(true)} aria-label={`${label}, ${title}`}>{label}</button>
    <Modal open={open} onClose={() => setOpen(false)} title={`Supprimer « ${title} » ?`}><p>{text}</p><Msg error={error} /><div className="row"><button type="button" className="btn btn-danger" disabled={busy} onClick={() => send(async () => { await api(url, { method: "DELETE" }); setOpen(false); router.refresh(); })}>Supprimer définitivement</button><button type="button" className="btn-text" onClick={() => setOpen(false)}>Garder</button></div></Modal></>;
}

export function Settings({ name, email }: { name: string; email: string }) {
  const router = useRouter(), a = useSend(), b = useSend(), c = useSend(), [open, setOpen] = useState(false);
  return (
    <div className="settings">
      <form onSubmit={(e) => { e.preventDefault(); const f = read(e); void a.send(async () => { await api("/api/auth/profile", { json: f }); a.setOk("Nom enregistré."); router.refresh(); }); }}><h2>Profil</h2><Text label="Nom" name="name" defaultValue={name} maxLength={80} autoComplete="name" /><label className="field"><span>Adresse e-mail</span><input className="input" value={email} readOnly /></label><Msg {...a} /><button className="btn btn-dark" disabled={a.busy}>Enregistrer le nom</button></form>
      <form onSubmit={(e) => { e.preventDefault(); const f = read(e), el = e.currentTarget; void b.send(async () => { await api("/api/auth/password", { json: f }); el.reset(); b.setOk("Mot de passe changé. Vos autres appareils ont été déconnectés."); }); }}><h2>Mot de passe</h2><Text label="Mot de passe actuel" name="current" type="password" autoComplete="current-password" /><Text label="Nouveau mot de passe" name="password" type="password" minLength={10} autoComplete="new-password" hint="Dix caractères au minimum." /><Msg {...b} /><button className="btn btn-dark" disabled={b.busy}>Changer le mot de passe</button></form>
      <div><h2>Supprimer le compte</h2><p className="muted">Vos plans, modèles et rendus sont effacés immédiatement et sans retour possible.</p><button type="button" className="btn btn-danger" onClick={() => setOpen(true)}>Supprimer mon compte</button></div>
      <Modal open={open} onClose={() => setOpen(false)} title="Supprimer votre compte ?"><form className="stack-s" onSubmit={(e) => { e.preventDefault(); const f = read(e); void c.send(async () => { await api("/api/auth/delete-account", { json: f }); location.href = "/"; }); }}><p>Tous vos projets seront effacés. Confirmez avec votre mot de passe.</p><Text label="Mot de passe" name="current" type="password" autoComplete="current-password" /><Msg {...c} /><button className="btn btn-danger" disabled={c.busy}>Supprimer définitivement</button></form></Modal>
    </div>
  );
}
