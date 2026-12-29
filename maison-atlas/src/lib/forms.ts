import { z } from "zod";
export type FormState = { ok?: boolean; message?: string; errors?: Record<string, string>; values?: Record<string, string> } | undefined;

const text = (label: string, max: number, min = 1) => z.string().trim().min(min, min > 1 ? `${label} : ${min} caractères au minimum.` : `${label} : ce champ est nécessaire.`).max(max, `${label} : ${max} caractères au maximum.`);
export const email = z.string().trim().toLowerCase().max(200).pipe(z.email("Saisissez une adresse email valide, par exemple nom@exemple.fr."));
export const password = z.string().min(10, "10 caractères au minimum.").max(200);
export const COUNTRIES: Record<string, string> = { FR: "France", DE: "Allemagne", AT: "Autriche", BE: "Belgique", BG: "Bulgarie", CY: "Chypre", HR: "Croatie", DK: "Danemark", ES: "Espagne", EE: "Estonie", FI: "Finlande", GR: "Grèce", HU: "Hongrie", IE: "Irlande", IT: "Italie", LV: "Lettonie", LT: "Lituanie", LU: "Luxembourg", MT: "Malte", NL: "Pays-Bas", PL: "Pologne", PT: "Portugal", CZ: "République tchèque", RO: "Roumanie", SK: "Slovaquie", SI: "Slovénie", SE: "Suède" };

export const addressSchema = z.object({
  firstName: text("Prénom", 80), lastName: text("Nom", 80), line1: text("Adresse", 160), line2: z.string().trim().max(160).optional(),
  postalCode: text("Code postal", 12).regex(/^[0-9A-Za-z -]{3,12}$/, "Code postal non reconnu."), city: text("Ville", 100),
  country: z.string().refine((c) => c in COUNTRIES, "Choisissez un pays de livraison."), phone: z.string().trim().max(30).regex(/^[+0-9 ().-]*$/, "Numéro non reconnu.").optional(),
});
export const checkoutSchema = addressSchema.extend({
  email, terms: z.literal("on", "Acceptez les conditions générales de vente pour continuer."), total: z.coerce.number().int(),
});
export const contactSchema = z.object({ name: text("Nom", 120), email, subject: text("Sujet", 160), body: text("Message", 5000, 10) });
export const registerSchema = z.object({ firstName: text("Prénom", 80), lastName: text("Nom", 80), email, password });

/** Valide un FormData. En cas d'erreur, renvoie les messages par champ et la saisie (jamais les mots de passe). */
export function parse<T extends z.ZodType>(schema: T, fd: FormData): { data: z.infer<T>; state?: never } | { data?: never; state: NonNullable<FormState> } {
  const raw = Object.fromEntries([...fd.entries()].filter((e): e is [string, string] => typeof e[1] === "string"));
  const r = schema.safeParse(raw);
  if (r.success) return { data: r.data };
  const errors: Record<string, string> = {};
  for (const i of r.error.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
  const values = Object.fromEntries(Object.entries(raw).filter(([k]) => !/password/i.test(k) && !k.startsWith("$")));
  return { state: { ok: false, message: "Certains champs sont à corriger.", errors, values } };
}
/** Champ piège : invisible pour une personne, rempli par les robots. */
export const isBot = (fd: FormData) => Boolean(fd.get("website"));
