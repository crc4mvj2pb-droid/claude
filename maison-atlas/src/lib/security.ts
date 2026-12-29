import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { sql } from "drizzle-orm";
import { db, rateLimits } from "@/db";
export { hashPassword, verifyPassword } from "./password";

export const token = () => randomBytes(32).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const sameString = (a: string, b: string) => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));

export async function clientIp() {
  const h = await headers();
  return h.get("x-nf-client-connection-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

/** Compteur atomique en base : fonctionne aussi sur un hébergement sans état. Renvoie false si la limite est dépassée. */
export async function allow(name: string, max: number, windowSec: number, id?: string) {
  const key = `${name}:${sha256(id ?? (await clientIp())).slice(0, 24)}`;
  const reset = new Date(Date.now() + windowSec * 1000).toISOString();
  const [r] = await db.insert(rateLimits).values({ key, count: 1, resetAt: new Date(reset) }).onConflictDoUpdate({
    target: rateLimits.key,
    set: {
      count: sql`case when ${rateLimits.resetAt} < now() then 1 else ${rateLimits.count} + 1 end`,
      resetAt: sql`case when ${rateLimits.resetAt} < now() then ${reset}::timestamptz else ${rateLimits.resetAt} end`,
    },
  }).returning({ count: rateLimits.count });
  return r!.count <= max;
}
export const TOO_MANY = "Trop de tentatives. Patientez quelques minutes avant de réessayer.";
