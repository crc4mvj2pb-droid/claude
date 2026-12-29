import type { Metadata } from "next";
import { Footer, Header } from "@/components/site/chrome";
import { SmoothScroll } from "@/components/site/parts";
import { Works } from "@/components/site/Works";
export const metadata: Metadata = { title: "Galerie", description: "Villa, longère, mas, maison bois, immeuble : six bâtiments à visiter en 3D et à personnaliser." };
export default function Page() { return <><SmoothScroll /><Header current="/galerie" /><main id="contenu" className="page"><div className="page-head"><h1>Galerie</h1><p className="lede muted">Six bâtiments entièrement modélisés. Visitez-les, puis servez-vous-en comme point de départ.</p></div><Works /></main><Footer /></>; }
