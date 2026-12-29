import { desc } from "drizzle-orm";
import { Head, Table } from "@/components/admin";
import { db, emailLog } from "@/db";
import { requirePermission } from "@/lib/auth";
import { emailReady } from "@/lib/email";
export const metadata = { title: "Emails" };
const S: Record<string, string> = { sent: "Envoyé", failed: "Échec", not_configured: "Non envoyé : service non configuré" };
export default async function Emails() {
  await requirePermission("settings"); const es = await db.select({ id: emailLog.id, to: emailLog.to, subject: emailLog.subject, status: emailLog.status, error: emailLog.error, at: emailLog.createdAt }).from(emailLog).orderBy(desc(emailLog.id)).limit(200);
  return <><Head title="Emails" /><p className="mb-8 text-base text-muted">{emailReady() ? "L'envoi est configuré." : "L'envoi n'est pas configuré (SMTP_URL et EMAIL_FROM). Les emails sont consignés ici mais ne partent pas."}</p><Table head={["Date", "Destinataire", "Objet", "État"]} empty="Aucun email." rows={es.map((e) => ({ key: e.id, cells: [e.at.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" }), e.to, e.subject, <span key="s">{S[e.status] ?? e.status}{e.error && <span className="block text-alert">{e.error}</span>}</span>] }))} /></>;
}
