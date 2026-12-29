import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb, t } from "./db";
import { AppError } from "./http";
import { grant } from "./credits";
import { plan } from "../lib/plans";

const COOKIE = "attique_session", DAYS = 30;
const derive = promisify(scrypt) as (p: string, s: Buffer, n: number, o: object) => Promise<Buffer>;
const PARAMS = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${(await derive(pw, salt, 32, PARAMS)).toString("base64")}`;
}
export async function verifyPassword(pw: string, stored: string | null) {
  // Même durée de calcul quand le compte n'existe pas.
  const [, s, h] = (stored ?? `scrypt$${"A".repeat(24)}$${"A".repeat(44)}`).split("$");
  const want = Buffer.from(h, "base64"), got = await derive(pw, Buffer.from(s, "base64"), 32, PARAMS);
  return !!stored && want.length === got.length && timingSafeEqual(want, got);
}

export type User = typeof t.users.$inferSelect;

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const [r] = await db.select({ user: t.users }).from(t.sessions).innerJoin(t.users, eq(t.users.id, t.sessions.userId))
    .where(and(eq(t.sessions.tokenHash, sha(token)), gt(t.sessions.expiresAt, new Date()))).limit(1);
  return r?.user ?? null;
}
export async function requireUser() {
  const u = await currentUser();
  if (!u) throw new AppError(401, "Connectez-vous pour continuer.", "auth");
  return u;
}
/** Droits effectifs : un abonnement échu retombe sur la formule gratuite. */
export const userPlan = (u: Pick<User, "plan" | "planEndsAt">) => plan(u.planEndsAt && u.planEndsAt < new Date() ? "free" : u.plan);

export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url"), expiresAt = new Date(Date.now() + DAYS * 864e5);
  await (await getDb()).insert(t.sessions).values({ tokenHash: sha(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIES, path: "/", expires: expiresAt });
}
export async function endSession() {
  const jar = await cookies(), token = jar.get(COOKIE)?.value;
  if (token) await (await getDb()).delete(t.sessions).where(eq(t.sessions.tokenHash, sha(token)));
  jar.delete(COOKIE);
}

export async function ensureUser(): Promise<User> {
  const u = await currentUser();
  if (u) return u;
  const db = await getDb();
  const [g] = await db.insert(t.users).values({ guest: true }).returning();
  await grant(db, g.id, plan("free").credits, "welcome", g.id);
  await startSession(g.id);
  return g;
}

export async function signUp(email: string, password: string, name: string) {
  const db = await getDb();
  const [taken] = await db.select({ id: t.users.id }).from(t.users).where(eq(t.users.email, email)).limit(1);
  if (taken) throw new AppError(409, "Un compte existe déjà avec cette adresse. Connectez-vous.", "exists");
  const passwordHash = await hashPassword(password), cur = await currentUser();
  if (cur?.guest) {
    const [u] = await db.update(t.users).set({ email, passwordHash, name, guest: false }).where(eq(t.users.id, cur.id)).returning();
    // Nouvelle session : le jeton anonyme n'est pas réutilisé pour un compte identifié.
    await endSession(); await startSession(u.id);
    return u;
  }
  const [u] = await db.insert(t.users).values({ email, passwordHash, name, guest: false }).returning();
  await grant(db, u.id, plan("free").credits, "welcome", u.id);
  await startSession(u.id);
  return u;
}

export async function signIn(email: string, password: string) {
  const db = await getDb();
  const [u] = await db.select().from(t.users).where(eq(t.users.email, email)).limit(1);
  if (!(await verifyPassword(password, u?.passwordHash ?? null))) throw new AppError(401, "Adresse ou mot de passe incorrect.", "credentials");
  const cur = await currentUser();
  await db.transaction(async (tx) => {
    if (!cur?.guest) return;
    // Les projets créés en visiteur rejoignent le compte ; les crédits d'essai, non.
    for (const table of [t.projects, t.assets, t.jobs, t.downloads]) await tx.update(table).set({ userId: u.id }).where(eq(table.userId, cur.id));
    await tx.delete(t.users).where(eq(t.users.id, cur.id));
  });
  await startSession(u.id);
  return u;
}
