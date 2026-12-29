import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { changePassword, deleteAccount, logout, updateProfile } from "@/actions/account";
import { ActionForm } from "@/components/form";
import { Page } from "@/components/page";
import { db, orders } from "@/db";
import { requireUser } from "@/lib/auth";
import { euro } from "@/lib/money";
import { dateFr, STATUS } from "@/lib/order-labels";
import { isStaff } from "@/lib/permissions";
export const metadata: Metadata = { title: "Compte", robots: { index: false } };
export default async function Compte() {
  const u = await requireUser();
  const os = await db.select().from(orders).where(eq(orders.userId, u.id)).orderBy(desc(orders.createdAt));
  const pw = { name: "current", label: "Mot de passe actuel", type: "password", autoComplete: "current-password", required: true };
  return (
    <Page title={u.firstName ? `Bonjour ${u.firstName}` : "Votre compte"} intro={<div className="flex flex-wrap gap-6">{isStaff(u.role) && <Link href="/admin" className="link">Administration</Link>}<form action={logout}><button className="link">Se déconnecter</button></form></div>}>
      <div className="grid gap-20">
        <section><h2 className="mb-6 text-3xl">Vos commandes</h2>
          {os.length ? <ul className="border-t border-line">{os.map((o) => <li key={o.id} className="border-b border-line"><Link href={`/commande/${o.number}`} prefetch={false} className="grid grid-cols-2 gap-2 py-5 transition-[padding] duration-500 hover:pl-3 sm:grid-cols-4"><span className="num">{o.number}</span><span>{dateFr(o.createdAt)}</span><span>{STATUS[o.status]}</span><span className="num sm:text-right">{euro(o.totalCents)}</span></Link></li>)}</ul>
            : <p>Aucune commande pour l'instant. <Link href="/collection" className="link">Voir la collection</Link></p>}</section>
        <div className="grid gap-16 lg:grid-cols-2">
          <section><h2 className="mb-6 text-3xl">Vos informations</h2><p className="mb-5">{u.email}</p><ActionForm action={updateProfile} submit="Enregistrer" fields={[{ name: "firstName", label: "Prénom", defaultValue: u.firstName, required: true, half: true, autoComplete: "given-name" }, { name: "lastName", label: "Nom", defaultValue: u.lastName, required: true, half: true, autoComplete: "family-name" }]} /></section>
          <section><h2 className="mb-6 text-3xl">Mot de passe</h2><ActionForm action={changePassword} submit="Modifier" fields={[{ ...pw, half: true }, { name: "password", label: "Nouveau mot de passe", type: "password", autoComplete: "new-password", required: true, half: true, hint: "10 caractères au minimum." }]} /></section>
        </div>
        <section className="grid gap-6 border-t border-line pt-10"><h2 className="text-3xl">Vos données</h2><p className="max-w-[60ch]">Vous pouvez télécharger tout ce que nous conservons à votre sujet, ou supprimer votre compte. Les commandes payées restent archivées le temps imposé par la loi, détachées de votre compte.</p>
          <p><a href="/compte/export" className="link" download>Télécharger mes données</a></p>
          <details><summary className="link cursor-pointer list-none">Supprimer mon compte</summary><div className="mt-6 max-w-md"><ActionForm action={deleteAccount} submit="Supprimer définitivement" fields={[pw]} /></div></details></section>
      </div>
    </Page>);
}
