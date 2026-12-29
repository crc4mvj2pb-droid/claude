import { asc, desc } from "drizzle-orm";
import { handleMessage } from "@/actions/admin";
import { Head } from "@/components/admin";
import { ActionForm } from "@/components/form";
import { db, messages } from "@/db";
import { requirePermission } from "@/lib/auth";
import { dateFr } from "@/lib/order-labels";
export const metadata = { title: "Messages" };
export default async function Messages() {
  await requirePermission("customers");
  const ms = await db.select().from(messages).orderBy(asc(messages.handled), desc(messages.createdAt)).limit(200);
  return (<><Head title="Messages" />{!ms.length && <p className="text-muted">Aucun message reçu.</p>}<ul className="grid gap-px">{ms.map((m) => <li key={m.id} className="border-t border-line py-6"><h2 className="text-2xl">{m.subject}</h2><p className="mt-1 text-base text-muted">{m.name}, <a className="underline underline-offset-4" href={`mailto:${m.email}?subject=${encodeURIComponent(`Re : ${m.subject}`)}`}>{m.email}</a>, {dateFr(m.createdAt)}{m.handled && ". Traité"}</p><p className="my-4 max-w-[70ch] whitespace-pre-line">{m.body}</p><ActionForm action={handleMessage} submit={m.handled ? "Rouvrir" : "Marquer comme traité"} quiet hidden={{ id: String(m.id), handled: m.handled ? "0" : "1" }} fields={[]} /></li>)}</ul></>);
}
