import { and, eq, gt } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { endSession, hashPassword, requireUser, sha, signIn, signUp, startSession, verifyPassword } from "@/server/auth";
import { getDb, t } from "@/server/db";
import { env } from "@/server/env";
import { AppError, clientIp, limit, route } from "@/server/http";
import { BRAND } from "@/lib/brand";
import { deleteUser } from "@/server/projects";

const Email = z.string().trim().toLowerCase().pipe(z.email());
const Password = z.string().min(10).max(200);

export const POST = route(async (req, { params }: { params: Promise<{ action: string }> }) => {
  const { action } = await params;
  const body = action === "sign-out" ? {} : await req.json();
  const db = await getDb();
  if (action === "sign-up") {
    await limit(`signup:${clientIp(req)}`, 10, 3600);
    const b = z.object({ email: Email, password: Password, name: z.string().trim().min(1).max(80) }).parse(body);
    await signUp(b.email, b.password, b.name);
  } else if (action === "sign-in") {
    const b = z.object({ email: Email, password: z.string().max(200) }).parse(body);
    await limit(`signin:${clientIp(req)}`, 30, 900); await limit(`signin:${b.email}`, 10, 900);
    await signIn(b.email, b.password);
  } else if (action === "sign-out") await endSession();
  else if (action === "forgot") {
    if (!env.resend) throw new AppError(503, "L'envoi d'e-mails n'est pas encore configuré.");
    const { email } = z.object({ email: Email }).parse(body);
    await limit(`forgot:${clientIp(req)}`, 5, 3600);
    const [u] = await db.select().from(t.users).where(eq(t.users.email, email)).limit(1);
    if (u) {
      const token = randomBytes(32).toString("base64url");
      await db.insert(t.resets).values({ tokenHash: sha(token), userId: u.id, expiresAt: new Date(Date.now() + 3600e3) });
      const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: `Bearer ${env.resend.key}`, "content-type": "application/json" }, body: JSON.stringify({ from: env.resend.from, to: email, subject: `${BRAND.name} : nouveau mot de passe`, text: `Choisissez un nouveau mot de passe (lien valable une heure) :\n${env.appUrl}/mot-de-passe?jeton=${token}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.` }) });
      if (!r.ok) console.error("[email]", r.status);
    }
  } else if (action === "reset") {
    const b = z.object({ token: z.string().max(100), password: Password }).parse(body);
    const [r] = await db.delete(t.resets).where(and(eq(t.resets.tokenHash, sha(b.token)), gt(t.resets.expiresAt, new Date()))).returning();
    if (!r) throw new AppError(400, "Ce lien a expiré. Demandez-en un nouveau.");
    await db.update(t.users).set({ passwordHash: await hashPassword(b.password) }).where(eq(t.users.id, r.userId));
    await db.delete(t.sessions).where(eq(t.sessions.userId, r.userId));
    await startSession(r.userId);
  } else if (action === "profile") {
    const u = await requireUser(), b = z.object({ name: z.string().trim().min(1).max(80) }).parse(body);
    await db.update(t.users).set({ name: b.name }).where(eq(t.users.id, u.id));
  } else if (action === "password") {
    const u = await requireUser(), b = z.object({ current: z.string().max(200), password: Password }).parse(body);
    await limit(`password:${u.id}`, 10, 900);
    if (!(await verifyPassword(b.current, u.passwordHash))) throw new AppError(400, "Le mot de passe actuel est incorrect.");
    await db.update(t.users).set({ passwordHash: await hashPassword(b.password) }).where(eq(t.users.id, u.id));
    await db.delete(t.sessions).where(eq(t.sessions.userId, u.id));
    await startSession(u.id);
  } else if (action === "delete-account") {
    const u = await requireUser();
    if (u.subscriptionId) throw new AppError(409, "Résiliez d'abord votre abonnement, puis supprimez le compte.");
    if (!u.guest && !(await verifyPassword(z.object({ current: z.string().max(200) }).parse(body).current, u.passwordHash))) throw new AppError(400, "Le mot de passe est incorrect.");
    await deleteUser(u.id); await endSession();
  } else throw new AppError(404, "Action inconnue.");
  return NextResponse.json({ ok: true });
});
