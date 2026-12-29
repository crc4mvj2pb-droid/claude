import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.ts";

type DB = PostgresJsDatabase<typeof schema>;
const g = globalThis as unknown as { __atlasDb?: DB };

function connect(): DB {
  const url = process.env.DATABASE_URL || process.env.NETLIFY_DB_URL;
  if (!url) throw new Error("DATABASE_URL n'est pas défini : voir .env.example.");
  // prepare:false — compatible avec les poolers transactionnels (Supabase, Neon, PgBouncer).
  return drizzle(postgres(url, { max: Number(process.env.DATABASE_POOL ?? 8), prepare: false, idle_timeout: 20 }), { schema });
}

/** Connexion paresseuse : importer ce module n'ouvre rien. */
export const db: DB = new Proxy({} as DB, {
  get(_, key) {
    const real = (g.__atlasDb ??= connect());
    const v = Reflect.get(real, key);
    return typeof v === "function" ? v.bind(real) : v;
  },
});
/**
 * Netlify crée les tables juste avant la mise en ligne, donc après le tout premier build : les pages se génèrent alors vides,
 * puis se remplissent (docs/DEPLOIEMENT.md). Partout ailleurs, une base absente fait échouer le build.
 */
export async function orEmpty<T>(q: () => PromiseLike<T[]>): Promise<T[]> {
  if (!process.env.NETLIFY || process.env.NEXT_PHASE !== "phase-production-build") return q();
  if (!process.env.DATABASE_URL && !process.env.NETLIFY_DB_URL) return [];
  try { return await q(); } catch (e) {
    const x = e as { code?: string; cause?: { code?: string } };
    if ((x.code ?? x.cause?.code) === "42P01") return [];
    throw e;
  }
}
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export * from "./schema.ts";
