import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/bodoni-moda/standard.css";
import "@fontsource-variable/bodoni-moda/standard-italic.css";
import "@/styles/base.css";
import "@/styles/site.css";
import "@/styles/app.css";
import "@/styles/studio.css";
import type { Metadata, Viewport } from "next";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  title: { default: `${BRAND.name}, votre plan devient une maison en 3D`, template: `%s, ${BRAND.name}` },
  description: "Importez un plan de maison en PDF ou en image : Attique le reconstruit en 3D. Faites le tour, visitez les pièces, changez les matières et exportez vos rendus.",
  openGraph: { type: "website", locale: "fr_FR", siteName: BRAND.name, images: [{ url: "/images/hero-dusk.webp", width: 2240, height: 1260 }] },
};
export const viewport: Viewport = { themeColor: "#01385c", width: "device-width", initialScale: 1 };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="fr"><body><a href="#contenu" className="skip">Aller au contenu</a>{children}</body></html>;
}
