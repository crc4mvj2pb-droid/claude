"use server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, messages, subscribers } from "@/db";
import { confirmMail, esc, sendMail } from "@/lib/email";
import { contactSchema, email, isBot, parse, type FormState } from "@/lib/forms";
import { allow, token, TOO_MANY } from "@/lib/security";
import { getSettings } from "@/lib/settings";

export async function subscribe(_: FormState, fd: FormData): Promise<FormState> {
  const ok = { ok: true, message: "Merci. Un email de confirmation vous attend : votre inscription prendra effet après validation." };
  if (isBot(fd)) return ok;
  const p = parse(z.object({ email }), fd);
  if (p.state) return p.state;
  if (!(await allow("newsletter", 6, 3600))) return { message: TOO_MANY };
  const [cur] = await db.select().from(subscribers).where(eq(subscribers.email, p.data.email));
  if (cur?.status === "confirmed") return ok; // réponse identique : on ne révèle pas qui est inscrit
  const t = token();
  await db.insert(subscribers).values({ email: p.data.email, token: t }).onConflictDoUpdate({ target: subscribers.email, set: { status: "pending", token: t, consentAt: new Date() } });
  const sent = await confirmMail(p.data.email, t);
  return sent ? ok : { ok: true, message: "Votre adresse est enregistrée. L'email de confirmation partira dès que l'envoi sera activé." };
}

export async function contact(_: FormState, fd: FormData): Promise<FormState> {
  const ok = { ok: true, message: "Votre message est bien arrivé. Nous vous répondrons par email." };
  if (isBot(fd)) return ok;
  const p = parse(contactSchema, fd);
  if (p.state) return p.state;
  if (!(await allow("contact", 5, 3600))) return { message: TOO_MANY };
  await db.insert(messages).values(p.data);
  const to = (await getSettings()).company.email;
  if (to) await sendMail({ to, subject: `Contact : ${p.data.subject}`, title: esc(p.data.subject), body: `<p>${esc(p.data.name)}, ${esc(p.data.email)}</p><p>${esc(p.data.body).replace(/\n/g, "<br>")}</p>` });
  return ok;
}

const withdrawal = z.object({ name: z.string().trim().min(1, "Indiquez votre nom.").max(120), email, number: z.string().trim().toUpperCase().regex(/^MA-[A-Z0-9]{8}$/, "Numéro attendu, par exemple MA-7K2PXR4T. Il figure dans votre email de confirmation."), scope: z.string().trim().max(400).default("") });
/** Droit de rétractation en ligne : une étape de saisie, une étape de confirmation, un accusé de réception daté. */
export async function withdraw(_: FormState, fd: FormData): Promise<FormState> {
  const p = parse(withdrawal, fd);
  if (p.state) return p.state;
  const d = p.data;
  if (fd.get("step") !== "confirm") return { values: { ...d, ready: "1" } };
  if (!(await allow("withdraw", 5, 3600))) return { message: TOO_MANY };
  const when = new Date().toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "medium", timeZone: "Europe/Paris" }), what = d.scope || "toute la commande";
  await db.insert(messages).values({ name: d.name, email: d.email, subject: `RÉTRACTATION ${d.number}`, body: `Déclaration de rétractation reçue le ${when} (heure de Paris).\nCommande : ${d.number}\nPorte sur : ${what}` });
  const sent = await sendMail({ to: d.email, subject: `Rétractation reçue, commande ${d.number}`, title: "Votre rétractation est enregistrée.", body: `<p>Nous avons reçu votre déclaration le <strong>${when}</strong> (heure de Paris).</p><p>Commande : <strong>${esc(d.number)}</strong><br>Nom : ${esc(d.name)}<br>Porte sur : ${esc(what)}</p><p>Nous vous indiquons la suite par email. Conservez ce message.</p>` });
  const to = (await getSettings()).company.email;
  if (to) await sendMail({ to, subject: `Rétractation ${d.number}`, title: `Rétractation ${esc(d.number)}`, body: `<p>${esc(d.name)}, ${esc(d.email)}, le ${when}. Porte sur : ${esc(what)}</p>` });
  return { ok: true, message: `Votre rétractation pour la commande ${d.number} est enregistrée, le ${when}. ${sent ? "Un accusé de réception vous est envoyé par email." : "L'accusé de réception par email n'a pas pu partir : conservez une copie de cette page."}` };
}
