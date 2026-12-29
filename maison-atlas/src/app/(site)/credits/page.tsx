import type { Metadata } from "next";
import { Page } from "@/components/page";
import credits from "@/lib/credits.json";
export const metadata: Metadata = { title: "Crédits photographiques", alternates: { canonical: "/credits" } };
export default function Credits() {
  return <Page title="Crédits" intro="Les flacons sont des images de synthèse réalisées pour MAISON ATLAS. Les photographies ci-dessous sont utilisées sous licence Creative Commons Attribution 2.0. Elles ont été recadrées, agrandies et étalonnées. Elles évoquent une atmosphère : toutes n'ont pas été prises dans la ville du parfum.">
    <ul className="max-w-4xl border-t border-line">{credits.map((c) => <li key={c.file} className="grid gap-1 border-b border-line py-4 sm:grid-cols-[1.2fr_1fr_auto] sm:gap-6"><a href={c.url} rel="noopener nofollow" target="_blank" className="underline underline-offset-4">{c.title}</a><span>{c.author}</span><a href={c.license} rel="license noopener" target="_blank" className="underline underline-offset-4">CC BY 2.0</a></li>)}</ul></Page>;
}
