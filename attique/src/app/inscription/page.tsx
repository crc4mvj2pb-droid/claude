import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/app/forms";
import { AuthShell } from "@/components/site/AuthShell";
import { nextPath } from "@/lib/next-path";
import { currentUser } from "@/server/auth";
export const metadata: Metadata = { title: "Créer un compte" };
export default async function Page({ searchParams }: { searchParams: Promise<{ suite?: string }> }) {
  const next = nextPath((await searchParams).suite), u = await currentUser();
  if (u && !u.guest) redirect(next);
  return <AuthShell><AuthForm mode="up" next={next} /></AuthShell>;
}
