import { notFound } from "next/navigation";
import { and, count, eq, gt } from "drizzle-orm";
import { saveCampaign, testCampaign } from "@/actions/admin";
import { Head, Sec } from "@/components/admin";
import { ActionForm } from "@/components/form";
import { SendCampaign } from "@/components/send-campaign";
import { campaigns, db, subscribers } from "@/db";
import { requirePermission } from "@/lib/auth";
import { emailReady } from "@/lib/email";
import { markdown } from "@/lib/markdown";
export const metadata = { title: "Lettre" };
export default async function Lettre({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("newsletter"); const { id } = await params, fresh = id === "nouveau";
  const [c] = fresh || !/^\d{1,9}$/.test(id) ? [] : await db.select().from(campaigns).where(eq(campaigns.id, Number(id))); if (!c && !fresh) notFound();
  const [n] = await db.select({ n: count() }).from(subscribers).where(and(eq(subscribers.status, "confirmed"), gt(subscribers.id, c?.cursor ?? 0)));
  return (<><Head title={c?.subject ?? "Nouvelle lettre"} />
    {!c || c.status === "draft" ? <div className="max-w-3xl"><ActionForm action={saveCampaign} submit="Enregistrer le brouillon" hidden={{ id: c ? String(c.id) : "" }} fields={[{ name: "subject", label: "Objet", required: true, defaultValue: c?.subject }, { name: "body", label: "Texte", required: true, rows: 16, defaultValue: c?.body, hint: "Même mise en forme que le Journal." }]} /></div> : <p>{c.sent} envoyés, {c.failed} en échec.</p>}
    {c && <Sec title="Aperçu"><div className="prose-atlas" dangerouslySetInnerHTML={{ __html: markdown(c.body) }} /></Sec>}
    {c && c.status !== "sent" && <Sec title="Envoyer">{emailReady() ? <div className="grid gap-10"><ActionForm action={testCampaign} submit="M'envoyer un test" quiet hidden={{ id: String(c.id) }} fields={[]} /><SendCampaign id={c.id} count={n?.n ?? 0} resume={c.status === "sending"} /></div> : <p>L'envoi d'emails n'est pas configuré. Renseignez SMTP_URL et EMAIL_FROM.</p>}</Sec>}</>);
}
