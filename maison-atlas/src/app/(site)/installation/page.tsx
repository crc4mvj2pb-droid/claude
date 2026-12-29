import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { install } from "@/actions/account";
import { ActionForm } from "@/components/form";
import { Page } from "@/components/page";
import { db, users } from "@/db";
export const metadata: Metadata = { title: "Installation", robots: { index: false } };
export const dynamic = "force-dynamic";
export default async function Installation() {
  if ((process.env.SETUP_CODE ?? "").length < 20 || (await db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1)).length) notFound();
  return <Page title="Installation" narrow intro="Créez le compte qui administrera le site. Cette page disparaît ensuite."><ActionForm action={install} submit="Créer le compte administrateur" fields={[{ name: "code", label: "Code d'installation", autoComplete: "off", required: true }, { name: "email", label: "Email", type: "email", autoComplete: "email", required: true }, { name: "password", label: "Mot de passe", type: "password", autoComplete: "new-password", required: true, hint: "12 caractères au minimum." }]} /></Page>;
}
