import Link from "next/link";
import { Footer, Header } from "@/components/site/chrome";
import { Hero } from "@/components/site/Hero";
import { Compare, LiveDemo, Parallax, SmoothScroll } from "@/components/site/parts";
import { Sequence } from "@/components/site/Sequence";
import { Works } from "@/components/site/Works";
import { capabilities } from "@/server/env";

export default function Home() {
  const { vision } = capabilities();
  return (
    <>
      <SmoothScroll />
      <Header overlay />
      <main id="contenu">
        <Hero>
          <h1>Votre plan devient une maison</h1>
          <div className="hero-side"><p>Importez un plan. Faites le tour du projet en 3D, visitez les pièces et choisissez les matières avant le premier coup de pelle.</p><Link href="/creer" className="btn btn-main">Créer mon projet</Link></div>
        </Hero>
        <Sequence />
        <section className="band band-brume">
          <div className="split">
            <div className="stack"><h2>Le même mur, au même endroit</h2><p className="lede">La maison est reconstruite sur votre plan, pas inspirée de lui. Faites glisser le trait pour vérifier.</p></div>
            <Compare left="/images/plan-cut.webp" right="/images/cut.webp" leftAlt="Plan du rez-de-chaussée de la Villa Horizon" rightAlt="Le même rez-de-chaussée reconstruit en 3D, vu de dessus" />
          </div>
        </section>
        <LiveDemo />
        <section className="band"><div className="stack" style={{ marginBottom: "clamp(2.5rem, 5vw, 5rem)" }}><h2>Six maisons, six écritures</h2><p className="lede muted">Survolez une image pour retrouver son plan. Ouvrez-la pour la visiter.</p></div><Works slugs={["longere", "provence", "grange", "residence"]} /><p style={{ marginTop: "3.5rem" }}><Link href="/galerie" className="btn btn-line">Voir toute la galerie</Link></p></section>
        <Parallax src="/images/interior.webp" alt="Séjour lumineux avec parquet, ouvert sur la terrasse et le bassin"><h2>Entrez</h2><p className="lede">Passez la porte et marchez de pièce en pièce, à hauteur d&apos;œil.</p></Parallax>
        <section className="band">
          <h2 style={{ maxWidth: "16ch" }}>Partez de ce que vous avez</h2>
          <ul className="inputs">
            <li><h3>Un plan</h3><p>PDF, PNG, JPG, WebP ou TIFF. Un fichier par étage ou un seul document : vous choisissez les pages utiles.</p></li>
            <li><h3>Un modèle 3D</h3><p>GLB, OBJ ou STL. Il s&apos;ouvre tel quel, avec la lumière du jour et le rendu photoréaliste.</p></li>
            <li><h3>Un croquis ou une façade</h3><p>{vision ? "L'intelligence artificielle propose un bâtiment compatible avec votre dessin et vous signale tout ce qu'elle a dû supposer." : "La lecture des croquis arrive avec le moteur de vision. En attendant, partez d'une maison de la galerie et adaptez-la."}</p></li>
          </ul>
        </section>
        <section className="closing on-dark"><img src="/images/plans/horizon.svg" alt="" loading="lazy" /><div><h2>À votre plan</h2><p className="lede">Trois crédits offerts pour commencer, sans carte bancaire.</p><Link href="/creer" className="btn btn-main">Créer mon projet</Link></div></section>
      </main>
      <Footer />
    </>
  );
}
