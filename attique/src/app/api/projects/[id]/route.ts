import { and, desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { BuildingModel } from "@/engine/schema";
import { requireUser } from "@/server/auth";
import { getDb, t } from "@/server/db";
import { AppError, route } from "@/server/http";
import { reapStale } from "@/server/jobs";
import { deleteProject, ownProject } from "@/server/projects";

type Ctx = { params: Promise<{ id: string }> };

/** État du projet et de ses traitements en cours. */
export const GET = route(async (_req, { params }: Ctx) => {
  const u = await requireUser(), p = await ownProject((await params).id, u.id);
  await reapStale();
  const jobs = await (await getDb()).select({ id: t.jobs.id, type: t.jobs.type, status: t.jobs.status, stage: t.jobs.stage, error: t.jobs.error, result: t.jobs.result, createdAt: t.jobs.createdAt }).from(t.jobs).where(eq(t.jobs.projectId, p.id)).orderBy(desc(t.jobs.createdAt)).limit(10);
  return NextResponse.json({ id: p.id, status: p.status, engine: p.engine, jobs });
});

export const PATCH = route(async (req, { params }: Ctx) => {
  const u = await requireUser(), p = await ownProject((await params).id, u.id);
  const b = z.object({ name: z.string().trim().min(1).max(120).optional(), model: BuildingModel.optional(), revision: z.number().int().optional() }).parse(await req.json());
  const db = await getDb();
  if (b.model) {
    if (p.kind !== "parametric") throw new AppError(400, "Ce projet n'est pas modifiable.");
    const [r] = await db.update(t.projects).set({ model: b.model, name: b.name ?? p.name, updatedAt: new Date(), revision: sql`${t.projects.revision} + 1` })
      .where(and(eq(t.projects.id, p.id), eq(t.projects.revision, b.revision ?? -1))).returning({ revision: t.projects.revision });
    if (!r) throw new AppError(409, "Ce projet a été modifié dans un autre onglet. Rechargez la page pour récupérer la dernière version.", "conflict");
    return NextResponse.json(r);
  }
  if (b.name) await db.update(t.projects).set({ name: b.name, updatedAt: new Date() }).where(eq(t.projects.id, p.id));
  return NextResponse.json({ revision: p.revision });
});
export const DELETE = route(async (_req, { params }: Ctx) => { await deleteProject((await params).id, (await requireUser()).id); return NextResponse.json({ ok: true }); });
