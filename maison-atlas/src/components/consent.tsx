"use client";
import Link from "next/link";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";

const SRC = process.env.NEXT_PUBLIC_ANALYTICS_SRC;
const KEY = "atlas_consent", SIX_MONTHS = 1000 * 60 * 60 * 24 * 182;
type Choice = { audience: boolean; at: number };
const read = (): Choice | null => { try { const c = JSON.parse(localStorage.getItem(KEY) ?? "null") as Choice | null; return c && Date.now() - c.at < SIX_MONTHS ? c : null; } catch { return null; } };
const EVENT = "atlas:consent";

/** Le bandeau n'apparaît que si un service soumis à consentement est configuré. Refuser est aussi simple qu'accepter. */
export function Consent() {
  const [choice, setChoice] = useState<Choice | null>(null), [banner, setBanner] = useState(false);
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const c = read(); setChoice(c); setBanner(Boolean(SRC) && !c);
    const open = () => dlg.current?.showModal();
    window.addEventListener(EVENT, open);
    return () => window.removeEventListener(EVENT, open);
  }, []);
  const save = (audience: boolean) => {
    const was = choice?.audience, c = { audience, at: Date.now() };
    localStorage.setItem(KEY, JSON.stringify(c)); setChoice(c); setBanner(false); dlg.current?.close();
    if (was && !audience) location.reload(); // décharge réellement le script
  };
  return (<>
    {SRC && choice?.audience && <Script src={SRC} strategy="lazyOnload" />}
    {banner && (
      <section aria-label="Cookies" className="fixed inset-x-4 bottom-4 z-[70] grid gap-4 border border-ink/20 bg-paper p-6 text-ink sm:left-auto sm:max-w-md">
        <p>Avec votre accord, nous mesurons l'audience du site pour l'améliorer. Rien d'autre.</p>
        <div className="grid grid-cols-2 gap-3"><button type="button" className="btn btn-line" onClick={() => save(false)}>Refuser</button><button type="button" className="btn btn-line" onClick={() => save(true)}>Accepter</button></div>
      </section>
    )}
    <dialog ref={dlg} aria-labelledby="cookies-t" onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }} className="m-auto max-w-lg bg-paper p-8 text-ink backdrop:!bg-black/40">
      <div className="grid gap-5">
        <h2 id="cookies-t" className="text-3xl">Gérer les cookies</h2>
        <p><strong className="font-semibold">Indispensables.</strong> Votre panier, votre connexion, ce choix. Ils sont nécessaires au fonctionnement du site et toujours actifs.</p>
        <p><strong className="font-semibold">Mesure d'audience.</strong> {SRC ? (choice?.audience ? "Acceptée." : "Refusée ou non choisie.") : "Aucun outil de mesure n'est utilisé actuellement. Votre choix s'appliquera s'il y en a un à l'avenir."}</p>
        <div className="grid gap-3 sm:grid-cols-2"><button type="button" className="btn btn-line" onClick={() => save(false)}>Refuser</button><button type="button" className="btn btn-line" onClick={() => save(true)}>Accepter</button></div>
        <p><Link href="/confidentialite" className="link" onClick={() => dlg.current?.close()}>Politique de confidentialité</Link></p>
      </div>
    </dialog>
  </>);
}
export const ConsentButton = () => <button type="button" className="link link-quiet" onClick={() => window.dispatchEvent(new Event(EVENT))}>Gérer les cookies</button>;
