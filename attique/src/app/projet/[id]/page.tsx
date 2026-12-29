import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Header } from "@/components/site/chrome";
import { Progress } from "@/components/studio/Progress";
import { Studio } from "@/components/studio/Studio";
import { currentUser, userPlan } from "@/server/auth";
import { capabilities } from "@/server/env";
import { lastAnalysis, modelAsset } from "@/server/library";
import { ownProject } from "@/server/projects";

export const metadata: Metadata = { title: "Projet", robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, u = await currentUser();
  if (!u) redirect(`/connexion?suite=/projet/${id}`);
  const p = await ownProject(id, u.id).catch(() => null);
  if (!p) notFound();
  const cap = capabilities();
  if (p.status !== "ready") {
    const first = p.input?.pages[0], failed = p.status === "failed" ? (await lastAnalysis(p.id))?.error ?? "L'analyse n'a pas abouti." : null;
    return <><Header overlay /><Progress id={p.id} name={p.name} pageUrl={first ? `/api/assets/${first.assetId}` : null} vision={cap.vision} failed={failed} canWait={!u.guest} /></>;
  }
  const file = p.kind === "import" ? await modelAsset(p.id) : null;
  return <Studio key={p.id} project={{ id: p.id, name: p.name, revision: p.revision, thumb: !!p.thumbId }} model={p.model} file={file ? { id: file.id, format: String(file.meta.format) } : null} plan={userPlan(u)} cycles={cap.cycles} guest={u.guest} />;
}
