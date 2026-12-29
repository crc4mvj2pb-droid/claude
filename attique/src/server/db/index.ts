import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { env } from "../env";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
const store = globalThis as unknown as { __db?: Promise<Db> };

/** PostgreSQL si DATABASE_URL est défini, sinon PGlite (PostgreSQL embarqué, sans installation) dans .data/. */
async function open(): Promise<Db> {
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  if (env.databaseUrl) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    if (env.netlify) return drizzle(postgres(env.databaseUrl, { max: 3, prepare: false, idle_timeout: 20 }), { schema }) as unknown as Db;
    // Verrou : plusieurs serveurs et workers peuvent démarrer ensemble sans appliquer deux fois une migration.
    const setup = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
    try { await setup`select pg_advisory_lock(724301)`; await migrate(drizzle(setup), { migrationsFolder }); } finally { await setup.end(); }
    const db = drizzle(postgres(env.databaseUrl, { max: 10 }), { schema });
    return db as unknown as Db;
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dir = path.join(env.dataDir, "db");
  if (env.dataDir !== "memory") mkdirSync(dir, { recursive: true });
  const db = drizzle(env.dataDir === "memory" ? new PGlite() : new PGlite(dir), { schema });
  await migrate(db, { migrationsFolder });
  return db as unknown as Db;
}
export const getDb = () => (store.__db ??= open().catch((e) => { store.__db = undefined; throw e; }));
export * as t from "./schema";
