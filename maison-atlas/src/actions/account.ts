"use server";
import { redirect } from "next/navigation";
import { and, eq, gt, ne } from "drizzle-orm";
import { z } from "zod";
import { db, orders, passwordResets, sessions, subscribers, users } from "@/db";
import { closeSession, openSession, requireUser } from "@/lib/auth";
import { resetMail } from "@/lib/email";
import { email, isBot, parse, password, registerSchema, type FormState } from "@/lib/forms";
import { isStaff } from "@/lib/permissions";
import { allow, hashPassword, sha256, token, TOO_MANY, verifyPassword } from "@/lib/security";

const DUMMY = "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const p = parse(z.object({ email, password: z.string().min(1, "Saisissez votre mot de passe.").max(200), next: z.string().optional() }), fd);
  if (p.state) return p.state;
  const d = p.data;
  if (!(await allow("login", 20, 900)) || !(await allow("login-mail", 8, 900, d.email))) return { message: TOO_MANY, values: { email: d.email } };
  const [u] = await db.select().from(users).where(eq(users.email, d.email));
  const ok = await verifyPassword(d.password, u?.passwordHash ?? DUMMY);
  if (!u || !ok) return { message: "Email ou mot de passe incorrect.", values: { email: d.email } };
  await openSession(u);
  const next = d.next && /^\/(?![/\\])[\w\-/]*$/.test(d.next) ? d.next : null;
  redirect(next ?? (isStaff(u.role) ? "/admin" : "/compte"));
}

export async function register(_: FormState, fd: FormData): Promise<FormState> {
  if (isBot(fd)) return { message: "Inscription impossible." };
  const p = parse(registerSchema, fd);
  if (p.state) return p.state;
  if (!(await allow("register", 6, 3600))) return { message: TOO_MANY };
  const { password: pw, ...d } = p.data;
  const [u] = await db.insert(users).values({ ...d, passwordHash: await hashPassword(pw) }).onConflictDoNothing().returning();
  if (!u) return { message: "Un compte existe déjà avec cet email. Connectez-vous ou choisissez un nouveau mot de passe.", values: { ...d } };
  await openSession(u);
  redirect("/compte");
}

export async function logout() { await closeSession(); redirect("/"); }

export async function forgot(_: FormState, fd: FormData): Promise<FormState> {
  const p = parse(z.object({ email }), fd);
  if (p.state) return p.state;
  if (!(await allow("forgot", 5, 3600))) return { message: TOO_MANY };
  const [u] = await db.select().from(users).where(eq(users.email, p.data.email));
  if (u) {
    const t = token();
    await db.delete(passwordResets).where(eq(passwordResets.userId, u.id));
    await db.insert(passwordResets).values({ tokenHash: sha256(t), userId: u.id, expiresAt: new Date(Date.now() + 3600_000) });
    await resetMail(u.email, t);
  }
  return { ok: true, message: "Si un compte existe avec cette adresse, un lien vient d'y être envoyé." };
}

export async function resetPassword(_: FormState, fd: FormData): Promise<FormState> {
  const p = parse(z.object({ key: z.string().min(20), password }), fd);
  if (p.state) return p.state;
  if (!(await allow("reset", 10, 3600))) return { message: TOO_MANY };
  const [r] = await db.delete(passwordResets).where(and(eq(passwordResets.tokenHash, sha256(p.data.key)), gt(passwordResets.expiresAt, new Date()))).returning();
  if (!r) return { message: "Ce lien a expiré ou a déjà servi. Demandez-en un nouveau." };
  const [u] = await db.update(users).set({ passwordHash: await hashPassword(p.data.password) }).where(eq(users.id, r.userId)).returning();
  await db.delete(sessions).where(eq(sessions.userId, r.userId));
  await openSession(u!);
  redirect("/compte");
}

export async function updateProfile(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const p = parse(registerSchema.pick({ firstName: true, lastName: true }), fd);
  if (p.state) return p.state;
  await db.update(users).set(p.data).where(eq(users.id, u.id));
  return { ok: true, message: "Vos informations sont enregistrées.", values: p.data };
}

export async function changePassword(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const p = parse(z.object({ current: z.string().min(1, "Saisissez votre mot de passe actuel."), password }), fd);
  if (p.state) return { ...p.state, values: {} };
  if (!(await allow("pw", 8, 900, u.id))) return { message: TOO_MANY };
  if (!(await verifyPassword(p.data.current, u.passwordHash))) return { errors: { current: "Mot de passe actuel incorrect." } };
  await db.update(users).set({ passwordHash: await hashPassword(p.data.password) }).where(eq(users.id, u.id));
  await db.delete(sessions).where(eq(sessions.userId, u.id));
  await openSession(u);
  return { ok: true, message: "Mot de passe modifié. Vos autres appareils ont été déconnectés." };
}

/** Droit à l'effacement : le compte disparaît ; les commandes payées sont conservées (obligation comptable) mais détachées du compte. */
export async function deleteAccount(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (isStaff(u.role)) return { message: "Un compte de l'équipe se supprime depuis l'administration." };
  if (!(await allow("pw", 8, 900, u.id))) return { message: TOO_MANY };
  if (!(await verifyPassword(String(fd.get("current") ?? ""), u.passwordHash))) return { errors: { current: "Mot de passe incorrect." } };
  await db.delete(subscribers).where(eq(subscribers.email, u.email));
  await db.update(orders).set({ userId: null }).where(and(eq(orders.userId, u.id), ne(orders.status, "pending")));
  await closeSession();
  await db.delete(users).where(eq(users.id, u.id));
  redirect("/?compte=supprime");
}
