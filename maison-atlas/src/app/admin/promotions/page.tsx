import { desc } from "drizzle-orm";
import { savePromo } from "@/actions/admin";
import { Head, Sec } from "@/components/admin";
import { ActionForm, type FieldDef } from "@/components/form";
import { db, promoCodes, type Promo } from "@/db";
import { requirePermission } from "@/lib/auth";
import { euro, promoError } from "@/lib/money";
export const metadata = { title: "Codes promo" };
const day = (d: Date | null) => d?.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }) ?? "", num = (c: number) => String(c / 100).replace(".", ",");
const fields = (p?: Promo): FieldDef[] => [{ name: "code", label: "Code", required: true, half: true, defaultValue: p?.code }, { name: "type", label: "Avantage", required: true, half: true, defaultValue: p?.type ?? "percent", options: [["percent", "Pourcentage"], ["fixed", "Montant en euros"], ["shipping", "Livraison offerte"]] }, { name: "value", label: "Valeur", half: true, inputMode: "decimal", defaultValue: p && p.type !== "shipping" ? (p.type === "fixed" ? num(p.value) : String(p.value)) : "", hint: "10 pour 10 % ou 10 €." }, { name: "min", label: "Minimum d'achat (€)", half: true, inputMode: "decimal", defaultValue: p?.minSubtotalCents ? num(p.minSubtotalCents) : "" }, { name: "startsAt", label: "Début", type: "date", half: true, defaultValue: day(p?.startsAt ?? null) }, { name: "endsAt", label: "Fin incluse", type: "date", half: true, defaultValue: day(p?.endsAt ?? null) }, { name: "maxUses", label: "Nombre d'utilisations", half: true, inputMode: "numeric", defaultValue: p?.maxUses ? String(p.maxUses) : "" }, { name: "active", label: "Actif", type: "checkbox", half: true, checked: p?.active ?? true }];
export default async function Promotions() {
  await requirePermission("promos"); const ps = await db.select().from(promoCodes).orderBy(desc(promoCodes.createdAt));
  return (<><Head title="Codes promo" /><div className="border-t border-line">{ps.map((p) => <details key={p.id} className="border-b border-line py-4"><summary className="flex cursor-pointer flex-wrap gap-x-8 gap-y-1"><strong className="font-semibold">{p.code}</strong><span>{p.type === "percent" ? `−${p.value} %` : p.type === "fixed" ? `−${euro(p.value)}` : "Livraison offerte"}</span><span className="num">{p.uses}{p.maxUses ? ` / ${p.maxUses}` : ""} utilisation{p.uses > 1 ? "s" : ""}</span><span className="text-muted">{promoError(p, Infinity) ?? "Utilisable"}</span></summary><div className="mt-6 max-w-2xl"><ActionForm action={savePromo} submit="Enregistrer" hidden={{ id: String(p.id) }} fields={fields(p)} /></div></details>)}</div>{!ps.length && <p className="text-muted">Aucun code pour l'instant.</p>}
    <Sec title="Nouveau code"><div className="max-w-2xl"><ActionForm action={savePromo} submit="Créer le code" hidden={{ id: "" }} fields={fields()} /></div></Sec></>);
}
