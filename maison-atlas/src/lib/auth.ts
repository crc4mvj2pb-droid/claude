import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt, lt } from "drizzle-orm";
import { auditLog, db, sessions, users, type User } from "@/db";
import { can, isStaff, type Permission } from "./permissions";
import { SITE_URL } from "./env";
import { sha256, token } from "./security";

const COOKIE = "atlas_session";
export const cookieBase = { httpOnly: true, sameSite: "lax", secure: SITE_URL.startsWith("https"), path: "/" } as const;

export async function openSession(user: Pick<User, "id" | "role">) {
  const t = token();
  const seconds = isStaff(user.role) ? 60 * 60 * 12 : 60 * 60 * 24 * 30;
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await db.insert(sessions).values({ tokenHash: sha256(t), userId: user.id, expiresAt: new Date(Date.now() + seconds * 1000) });
  (await cookies()).set(COOKIE, t, { ...cookieBase, maxAge: seconds });
}
export async function closeSession() {
  const jar = await cookies(), t = jar.get(COOKIE)?.value;
  if (t) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(t)));
  jar.delete(COOKIE);
}
export const currentUser = cache(async (): Promise<User | null> => {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  const [r] = await db.select({ user: users }).from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(t)), gt(sessions.expiresAt, new Date())));
  return r?.user ?? null;
});
export async function requireUser() {
  return (await currentUser()) ?? redirect("/compte/connexion");
}
/** À appeler dans CHAQUE page et action d'administration : le contrôle n'est jamais délégué à l'interface. */
export async function requirePermission(p: Permission) {
  const u = await currentUser();
  if (!u) redirect("/compte/connexion?suite=/admin");
  if (!can(u.role, p)) redirect(isStaff(u.role) ? "/admin?refus=1" : "/compte");
  return u;
}
export const audit = (userId: string, action: string, target = "") => db.insert(auditLog).values({ userId, action, target });
