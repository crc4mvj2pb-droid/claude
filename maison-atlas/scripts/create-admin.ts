import "./env.ts";
import { eq } from "drizzle-orm";
import { createInterface } from "node:readline/promises";
import { db, users } from "../src/db/index.ts";
import { hashPassword } from "../src/lib/password.ts";
// npm run admin:create -- adresse@exemple.fr   (mot de passe demandé, ou variable ADMIN_PASSWORD)
const email = process.argv[2]?.trim().toLowerCase();
if (!email?.includes("@")) { console.error("Usage : npm run admin:create -- adresse@exemple.fr"); process.exit(1); }
let pw = process.env.ADMIN_PASSWORD;
if (!pw) { const rl = createInterface({ input: process.stdin, output: process.stdout }); pw = await rl.question("Mot de passe (12 caractères minimum) : "); rl.close(); }
if (pw.length < 12) { console.error("12 caractères au minimum."); process.exit(1); }
const passwordHash = await hashPassword(pw);
const [cur] = await db.select().from(users).where(eq(users.email, email));
if (cur) await db.update(users).set({ role: "admin", passwordHash }).where(eq(users.id, cur.id));
else await db.insert(users).values({ email, passwordHash, role: "admin" });
console.log(`${email} est administrateur.`);
process.exit(0);
