import Link from "next/link";
import { Footer, Header } from "@/components/site/chrome";
import { Film } from "@/components/site/Film";
import { SmoothScroll } from "@/components/site/parts";

/** L'accueil est une seule prise de vue : tout ce qu'il y a à dire est posé dessus, au bon moment. */
export default function Home() {
  return (
    <>
      <SmoothScroll />
      <Header overlay />
      <main id="contenu" className="home">
        <Film end={<><Link href="/creer" className="btn btn-main">Créer mon projet</Link><Link href="/galerie/horizon" className="btn btn-line">Prendre cette maison en main</Link></>}><Link href="/creer" className="btn btn-main">Créer mon projet</Link></Film>
      </main>
      <Footer />
    </>
  );
}
