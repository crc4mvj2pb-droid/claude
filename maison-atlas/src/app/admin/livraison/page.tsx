import { asc } from "drizzle-orm";
import { saveRate } from "@/actions/admin";
import { Head, Sec } from "@/components/admin";
import { ActionForm, type FieldDef } from "@/components/form";
import { db, shippingRates, type ShippingRate } from "@/db";
import { requirePermission } from "@/lib/auth";
import { COUNTRIES } from "@/lib/forms";
export const metadata = { title: "Livraison" };
const num = (c: number) => String(c / 100).replace(".", ",");
const f = (r?: ShippingRate): FieldDef[] => [{ name: "name", label: "Nom affiché", required: true, half: true, defaultValue: r?.name }, { name: "countries", label: "Pays", required: true, half: true, defaultValue: r?.countries.join(", "), hint: "Codes séparés par des virgules." }, { name: "price", label: "Tarif (€)", required: true, half: true, inputMode: "decimal", defaultValue: r && num(r.priceCents) }, { name: "free", label: "Offerte dès (€)", half: true, inputMode: "decimal", defaultValue: r && r.freeFromCents !== null ? num(r.freeFromCents) : "" }, { name: "delay", label: "Délai affiché", half: true, defaultValue: r?.delay, hint: "Par exemple : 2 à 4 jours ouvrés." }, { name: "position", label: "Priorité", required: true, half: true, inputMode: "numeric", defaultValue: String(r?.position ?? 0) }, { name: "active", label: "Actif", type: "checkbox", checked: r?.active ?? true }];
export default async function Livraison() {
  await requirePermission("settings"); const rs = await db.select().from(shippingRates).orderBy(asc(shippingRates.position));
  return (<><Head title="Livraison" /><p className="mb-8 max-w-[68ch] text-base text-muted">Pays possibles : {Object.entries(COUNTRIES).map(([k, v]) => `${k} (${v})`).join(", ")}. Si un pays figure dans deux tarifs, le premier par ordre de priorité s'applique.</p>
    <div className="grid gap-8 xl:grid-cols-2">{rs.map((r) => <ActionForm key={r.id} action={saveRate} submit="Enregistrer" hidden={{ id: String(r.id) }} fields={f(r)} className="border border-line p-6" />)}</div><Sec title="Nouveau tarif"><div className="max-w-2xl"><ActionForm action={saveRate} submit="Ajouter" quiet hidden={{ id: "" }} fields={f()} /></div></Sec></>);
}
