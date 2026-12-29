import "server-only";
import { cache } from "react";
import { db, orEmpty, settings } from "@/db";
import { IS_PRODUCTION } from "./env";
import { COMPANY_FIELDS, DEFAULTS, type SettingsMap } from "./settings-shape";

export const getSettings = cache(async (): Promise<SettingsMap> => {
  const rows = await orEmpty(() => db.select().from(settings));
  const out = structuredClone(DEFAULTS) as Record<string, object>;
  for (const r of rows) if (r.key in out) out[r.key] = { ...out[r.key], ...(r.value as object) };
  return out as SettingsMap;
});

export async function saveSetting<K extends keyof SettingsMap>(key: K, value: SettingsMap[K]) {
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}

/** Les moteurs de recherche ne sont invités que si le site est en production ET que les mentions obligatoires sont complètes. */
export async function indexable() {
  if (!IS_PRODUCTION) return false;
  const { company } = await getSettings();
  return COMPANY_FIELDS.every((f) => !f.required || company[f.key].trim());
}

/** Ce qui manque encore pour encaisser de vraies commandes. */
export function launchBlockers(s: SettingsMap): string[] {
  const out = COMPANY_FIELDS.filter((f) => f.required && !s.company[f.key].trim()).map((f) => `Information d'entreprise manquante : ${f.label}`);
  if (!s.shop.pricesConfirmed) out.push("Prix de vente non confirmés");
  if (!s.shop.stockConfirmed) out.push("Stocks réels non confirmés");
  if (!s.shop.shippingConfirmed) out.push("Tarifs et délais de livraison non confirmés");
  if (!s.shop.legalValidated) out.push("Textes juridiques non validés par un professionnel");
  if (!s.shop.open) out.push("Boutique non ouverte");
  return out;
}
