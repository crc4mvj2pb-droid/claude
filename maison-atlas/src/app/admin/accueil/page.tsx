import { saveHome } from "@/actions/admin";
import { Head } from "@/components/admin";
import { ActionForm } from "@/components/form";
import { requirePermission } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
export const metadata = { title: "Page d'accueil" };
const L: Record<string, [string, number?]> = { slogan: ["Slogan"], cta: ["Bouton principal"], conceptTitle: ["Concept, titre"], conceptText: ["Concept, texte", 5], philosophyTitle: ["Philosophie, titre"], philosophyText: ["Philosophie, texte", 7], newsletterTitle: ["Newsletter, titre"], newsletterText: ["Newsletter, texte", 3] };
export default async function Accueil() {
  await requirePermission("content"); const { home } = await getSettings();
  return <><Head title="Page d'accueil" /><div className="max-w-3xl"><ActionForm action={saveHome} submit="Enregistrer" fields={Object.entries(home).map(([k, v]) => ({ name: k, label: L[k]?.[0] ?? k, rows: L[k]?.[1], required: true, defaultValue: v }))} /></div></>;
}
