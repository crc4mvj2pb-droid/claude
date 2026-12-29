import Link from "next/link";
import { Footer, Header } from "@/components/site/chrome";
import { Film } from "@/components/site/Film";
import { LiveDemo, SmoothScroll } from "@/components/site/parts";
import { Opening, Reel, Reveal } from "@/components/site/scroll";
import { SAMPLES } from "@/engine/samples";
import { capabilities } from "@/server/env";

export default function Home() {
  const { vision } = capabilities();
  return (
    <>
      <SmoothScroll />
      <Header overlay />
      <main id="contenu" className="home">
        <Film><Link href="/creer" className="btn btn-main">Créer mon projet</Link></Film>
        <Reveal left="/images/plan-cut.webp" right="/images/cut.webp" leftAlt="Plan du rez-de-chaussée de la Villa Horizon" rightAlt="Le même rez-de-chaussée reconstruit en 3D, vu de dessus"><h2>Le même mur, <em>au même endroit</em></h2><p>La maison est reconstruite sur votre plan, pas inspirée de lui.</p></Reveal>
        <LiveDemo />
        <Reel items={SAMPLES.filter((q) => q.slug !== "horizon").map((q) => ({ slug: q.slug, type: q.type, note: q.note, name: q.model.name }))}><h2>Du trait <em>à la matière</em></h2><Link href="/galerie">Toute la galerie</Link></Reel>
        <Opening src="/images/interior.webp" alt="Séjour ouvert sur la terrasse et le bassin, en fin de journée"><h2>Marchez <em>dans vos plans</em></h2><p>De pièce en pièce, à hauteur d&apos;œil, avant le premier coup de pelle.</p></Opening>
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
