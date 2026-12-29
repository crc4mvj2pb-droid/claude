import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { SITE_URL } from "@/lib/env";
import { indexable } from "@/lib/settings";

const ysabeau = localFont({ src: [{ path: "../fonts/ysabeau-latin-wght-normal.woff2", style: "normal", weight: "1 1000" }], variable: "--font-ysabeau", display: "swap" });
export async function generateMetadata(): Promise<Metadata> { return {
  metadataBase: new URL(SITE_URL),
  title: { default: "MAISON ATLAS, parfums unisexes inspirés de six villes", template: "%s | MAISON ATLAS" },
  description: "Six fragrances unisexes. Chacune retient une ville, une heure et une lumière : Paris, London, Rome, Tokyo, Mexico, New York.",
  openGraph: { type: "website", locale: "fr_FR", siteName: "MAISON ATLAS", images: [{ url: "/images/og.jpg", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image" },
  robots: (await indexable()) ? undefined : { index: false, follow: false },
}; }
export const viewport: Viewport = { themeColor: "#f4f0e7", width: "device-width", initialScale: 1 };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="fr" className={ysabeau.variable} data-scroll-behavior="smooth"><body className="flex min-h-dvh flex-col">{children}</body></html>;
}
