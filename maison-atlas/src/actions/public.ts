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
