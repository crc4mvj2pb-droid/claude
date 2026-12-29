"use client";
export default function ErrorPage({ reset }: { reset: () => void }) { return <main id="contenu" className="page"><div className="page-head"><h1>La page n&apos;a pas pu s&apos;afficher</h1><p className="lede muted">Vos projets enregistrés ne sont pas touchés.</p><p><button type="button" className="btn btn-dark" onClick={reset}>Réessayer</button></p></div></main>; }
