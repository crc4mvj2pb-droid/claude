import "server-only";
import { eq, sql } from "drizzle-orm";
import { t, type Db } from "./db";
import { AppError } from "./http";

type Tx = Pick<Db, "select" | "insert">;
export async function balance(db: Tx, userId: string) {
  const [r] = await db.select({ n: sql<number>`coalesce(sum(${t.ledger.delta}), 0)::int` }).from(t.ledger).where(eq(t.ledger.userId, userId));
  return Number(r.n);
}
/** Écriture idempotente : (motif, référence) est unique. */
export async function grant(db: Tx, userId: string, delta: number, reason: string, ref: string) {
  await db.insert(t.ledger).values({ userId, delta, reason, ref }).onConflictDoNothing();
}
/** À appeler dans une transaction : le verrou sur l'utilisateur empêche une double dépense. */
export async function spend(tx: Tx, userId: string, cost: number, reason: string, ref: string) {
  await tx.select({ id: t.users.id }).from(t.users).where(eq(t.users.id, userId)).for("update");
  if ((await balance(tx, userId)) < cost) throw new AppError(402, "Vous n'avez plus de crédits. Rechargez votre compte ou choisissez une formule.", "credits");
  await grant(tx, userId, -cost, reason, ref);
}
