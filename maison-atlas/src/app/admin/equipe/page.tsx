import { desc, eq, ne } from "drizzle-orm";
import { setRole } from "@/actions/admin";
import { Head, Sec, Table } from "@/components/admin";
import { ActionForm } from "@/components/form";
import { auditLog, db, users } from "@/db";
import { requirePermission } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/permissions";
export const metadata = { title: "Équipe" };
export default async function Equipe() {
  await requirePermission("team");
  const [team, log] = await Promise.all([db.select().from(users).where(ne(users.role, "customer")), db.select({ id: auditLog.id, action: auditLog.action, target: auditLog.target, at: auditLog.createdAt, email: users.email }).from(auditLog).leftJoin(users, eq(users.id, auditLog.userId)).orderBy(desc(auditLog.id)).limit(100)]);
  return (<><Head title="Équipe et activité" /><Table head={["Personne", "Email", "Rôle"]} empty="Aucun membre." rows={team.map((t) => ({ key: t.id, cells: [`${t.firstName} ${t.lastName}`.trim() || "Sans nom", t.email, ROLE_LABEL[t.role]] }))} />
    <Sec title="Donner ou retirer un accès" intro="La personne crée d'abord un compte sur le site. Service client : commandes, clients, messages. Éditorial : parfums, contenus, journal, newsletter. Administration : tout."><div className="max-w-2xl"><ActionForm action={setRole} submit="Enregistrer le rôle" fields={[{ name: "email", label: "Email du compte", type: "email", required: true, half: true, autoComplete: "off" }, { name: "role", label: "Rôle", required: true, half: true, defaultValue: "support", options: Object.entries(ROLE_LABEL) }]} /></div></Sec>
    <Sec title="Activité récente"><Table head={["Date", "Qui", "Action", "Objet"]} empty="Aucune activité." rows={log.map((l) => ({ key: l.id, cells: [l.at.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" }), l.email ?? "Compte supprimé", l.action, l.target] }))} /></Sec></>);
}
