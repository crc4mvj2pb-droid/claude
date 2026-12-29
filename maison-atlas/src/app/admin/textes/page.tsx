import { savePage } from "@/actions/admin";
import { Head } from "@/components/admin";
import { ActionForm } from "@/components/form";
import { requirePermission } from "@/lib/auth";
import { LEGAL } from "@/lib/legal";
import { getSettings } from "@/lib/settings";
export const metadata = { title: "Textes légaux" };
export default async function Textes() {
  await requirePermission("settings"); const { pages } = await getSettings();
  return (<><Head title="Textes légaux" /><p className="mb-8 max-w-[68ch] text-base text-muted">Trames de départ à faire valider par un professionnel du droit. Les codes entre doubles accolades, comme {"{{legalName}}"}, reprennent les informations de l'entreprise. Un texte vidé retrouve sa version d'origine.</p>
    <div className="border-t border-line">{Object.entries(LEGAL).map(([k, l]) => <details key={k} className="border-b border-line py-4"><summary className="cursor-pointer text-xl">{l.title}{pages[k] && <span className="text-base text-muted"> (personnalisé)</span>}</summary><div className="mt-5 max-w-4xl"><ActionForm action={savePage} submit="Enregistrer" hidden={{ page: k }} fields={[{ name: "body", label: "Texte", rows: 24, defaultValue: pages[k] || l.body }]} /></div></details>)}</div></>);
}
