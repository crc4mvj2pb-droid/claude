"use client";
import { useEffect } from "react";
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <main className="wrap grid min-h-dvh content-center justify-items-start gap-7"><h1 className="max-w-[16ch] text-[clamp(2.4rem,6vw,6rem)] font-[210]">La page n'a pas pu s'afficher.</h1><p>Votre panier est conservé.{error.digest && ` Référence : ${error.digest}`}</p><button className="btn" onClick={reset}>Réessayer</button></main>;
}
