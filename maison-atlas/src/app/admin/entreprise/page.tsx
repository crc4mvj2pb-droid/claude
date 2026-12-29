import { saveCompany, saveSocial } from "@/actions/admin";
import { Head, Sec } from "@/components/admin";
import { ActionForm } from "@/components/form";
import { requirePermission } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { COMPANY_FIELDS } from "@/lib/settings-shape";
export const metadata = { title: "Entreprise" };
export default async function Entreprise() {
  await requirePermission("settings"); const s = await getSettings();
  return (<><Head title="Entreprise" /><p className="mb-8 max-w-[68ch] text-base text-muted">Ces informations alimentent les mentions légales, les CGV, la politique de confidentialité et la page Contact. Un champ vide y apparaît surligné « À COMPLÉTER ».</p>
    <div className="max-w-3xl"><ActionForm action={saveCompany} submit="Enregistrer" fields={COMPANY_FIELDS.map((f) => ({ name: f.key, label: f.label, required: f.required, defaultValue: s.company[f.key], rows: /address|host|mediator|Person/i.test(f.key) ? 2 : undefined }))} /></div>
    <Sec title="Réseaux sociaux" intro="Un réseau sans adresse n'est pas affiché."><div className="max-w-3xl"><ActionForm action={saveSocial} submit="Enregistrer" quiet fields={[{ name: "instagram", label: "Instagram", defaultValue: s.social.instagram }, { name: "tiktok", label: "TikTok", defaultValue: s.social.tiktok }, { name: "pinterest", label: "Pinterest", defaultValue: s.social.pinterest }]} /></div></Sec></>);
}
