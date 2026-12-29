import type { Metadata } from "next";
import { ResetForm } from "@/components/app/forms";
import { AuthShell } from "@/components/site/AuthShell";
export const metadata: Metadata = { title: "Mot de passe", referrer: "no-referrer", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ jeton?: string }> }) { return <AuthShell><ResetForm token={(await searchParams).jeton} /></AuthShell>; }
