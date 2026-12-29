import { eq } from "drizzle-orm";
import { db, subscribers } from "@/db";
import { audit, requirePermission } from "@/lib/auth";
export async function GET() {
  const u = await requirePermission("newsletter");
  const rows = await db.select().from(subscribers).where(eq(subscribers.status, "confirmed"));
  await audit(u.id, "Export des abonnés", String(rows.length));
  // Une adresse commençant par = + - @ serait lue comme une formule par un tableur.
  const cell = (s: string) => `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  return new Response(`\uFEFFemail;confirmation\n${rows.map((r) => `${cell(r.email)};${r.confirmedAt?.toISOString() ?? ""}`).join("\n")}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="abonnes-atlas.csv"' } });
}
