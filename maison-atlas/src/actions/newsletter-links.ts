"use server";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, subscribers } from "@/db";
// Un clic explicite, pas un simple GET : les antivirus de messagerie ouvrent les liens à la place des gens.
export async function confirmSubscription(fd: FormData) {
  const t = String(fd.get("cle") ?? "");
  const r = t.length > 20 ? await db.update(subscribers).set({ status: "confirmed", confirmedAt: new Date() }).where(eq(subscribers.token, t)).returning({ id: subscribers.id }) : [];
  redirect(`/newsletter/confirmer?etat=${r.length ? "ok" : "ko"}`);
}
export async function unsubscribe(fd: FormData) {
  const t = String(fd.get("cle") ?? "");
  const r = t.length > 20 ? await db.update(subscribers).set({ status: "unsubscribed" }).where(eq(subscribers.token, t)).returning({ id: subscribers.id }) : [];
  redirect(`/newsletter/desinscription?etat=${r.length ? "ok" : "ko"}`);
}
