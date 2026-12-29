"use client";
/** Dernier recours, si la mise en page elle-même échoue : aucun style ni donnée partagés. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="fr"><body style={{ margin: 0, minHeight: "100vh", display: "grid", placeContent: "center", gap: 20, padding: 24, background: "#f4efe8", color: "#14120f", fontFamily: "Optima, Candara, sans-serif" }}>
      <title>Page indisponible, MAISON ATLAS</title>
      <h1 style={{ fontWeight: 300, fontSize: 40, margin: 0 }}>La page ne s'affiche pas.</h1>
      <p style={{ margin: 0 }}>Le problème vient de nous. Votre panier est conservé.</p>
      <button onClick={reset} style={{ justifySelf: "start", padding: "14px 28px", background: "#14120f", color: "#f4efe8", border: 0, font: "inherit", cursor: "pointer" }}>Réessayer</button>
    </body></html>
  );
}
