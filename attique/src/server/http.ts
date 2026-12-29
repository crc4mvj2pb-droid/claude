import "server-only";
import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getDb, t } from "./db";
import { env } from "./env";

export class AppError extends Error {
  constructor(public status: number, message: string, public code = "error") { super(message); }
}

/** Enveloppe commune : contrôle d'origine sur les mutations, erreurs lisibles, rien d'interne n'est exposé. */
export function route<C>(fn: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") {
        const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
        if (origin && new URL(origin).host !== host && origin !== env.appUrl) throw new AppError(403, "Requête refusée : origine inconnue.");
      }
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof AppError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
      if (e instanceof ZodError || e instanceof SyntaxError) return NextResponse.json({ error: "Certaines informations sont invalides.", code: "invalid" }, { status: 400 });
      console.error("[api]", e);
      return NextResponse.json({ error: "Le serveur a rencontré une erreur. Réessayez dans un instant.", code: "internal" }, { status: 500 });
    }
  };
}

/** Limiteur à fenêtre fixe en base : valable avec plusieurs instances. */
export async function limit(key: string, max: number, seconds: number) {
  const db = await getDb(), window = Math.floor(Date.now() / 1000 / seconds) * seconds;
  const [r] = await db.insert(t.rateLimits).values({ key, window, count: 1 })
    .onConflictDoUpdate({ target: [t.rateLimits.key, t.rateLimits.window], set: { count: sql`${t.rateLimits.count} + 1` } }).returning();
  if (r.count === 1) await db.delete(t.rateLimits).where(sql`${t.rateLimits.window} < ${window - 86400}`);
  if (r.count > max) throw new AppError(429, "Trop de tentatives. Patientez quelques minutes avant de recommencer.", "rate");
}
/** Derrière un proxy de confiance, la dernière adresse ajoutée est la seule fiable. */
export const clientIp = (req: Request) => (process.env.NETLIFY_DB_URL && req.headers.get("x-nf-client-connection-ip")) || req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";
