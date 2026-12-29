import Link from "next/link";
import { saveShop } from "@/actions/admin";
import { Head } from "@/components/admin";
import { ActionForm } from "@/components/form";
import { requirePermission } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
export const metadata = { title: "Ouverture" };
export default async function Boutique() {
  await requirePermission("settings"); const { shop: s } = await getSettings(), c = (name: keyof typeof s, label: string, hint?: string) => ({ name, label, hint, type: "checkbox", checked: Boolean(s[name]) });
  return (<><Head title="Ouverture de la boutique" /><p className="mb-8 max-w-[68ch] text-base text-muted">Les paiements réels restent bloqués tant que chaque point n'est pas confirmé et que <Link href="/admin/entreprise" className="underline underline-offset-4">l'entreprise</Link> n'est pas complète. Les paiements de test ne sont pas concernés.</p>
    <div className="max-w-2xl"><ActionForm action={saveShop} submit="Enregistrer" fields={[c("pricesConfirmed", "Les prix de vente sont définitifs", "Les prix livrés avec le site (95 € et 145 €) sont provisoires."), c("stockConfirmed", "Les stocks correspondent aux flacons disponibles", "Les stocks livrés avec le site sont fictifs."), c("shippingConfirmed", "Tarifs et délais de livraison sont validés avec le transporteur"), c("legalValidated", "Les textes légaux ont été validés par un professionnel du droit"), c("photosOfficial", "Les photographies officielles sont en place", "Facultatif."), { name: "vatRate", label: "Taux de TVA (%)", inputMode: "decimal", defaultValue: s.vatRate === null ? "" : String(s.vatRate).replace(".", ","), hint: "Vide : les prix s'affichent simplement TTC. À définir avec votre expert-comptable." }, c("open", "Ouvrir la boutique aux paiements réels")]} /></div></>);
}
