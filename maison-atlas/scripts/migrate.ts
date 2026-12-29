import "./env.ts";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL manquant"); process.exit(1); }
const c = postgres(url, { max: 1, onnotice: () => {} });
await migrate(drizzle(c), { migrationsFolder: "./drizzle" });
await c.end();
console.log("Migrations appliquées.");
