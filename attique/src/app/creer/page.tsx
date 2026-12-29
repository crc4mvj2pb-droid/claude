import type { Metadata } from "next";
import { Wizard } from "@/components/app/Wizard";
import { Header } from "@/components/site/chrome";
import { plan } from "@/lib/plans";
import { currentUser } from "@/server/auth";
import { balance } from "@/server/credits";
import { getDb } from "@/server/db";
import { capabilities, env } from "@/server/env";
export const metadata: Metadata = { title: "Créer mon projet" };
export default async function Page() {
  const u = await currentUser(), credits = u ? await balance(await getDb(), u.id) : plan("free").credits;
  return <div className="create"><Header /><main id="contenu"><Wizard max={env.maxFile / 1048576} vision={capabilities().vision} credits={credits} guest={!u || u.guest} /></main></div>;
}
