import { after, NextResponse } from "next/server";
import { z } from "zod";
import { sample } from "@/engine/samples";
import { currentUser, ensureUser } from "@/server/auth";
import { env } from "@/server/env";
import { AppError, clientIp, limit, route } from "@/server/http";
import { runJob } from "@/server/jobs";
import { createFromModel, createFromPlan, createFromSample } from "@/server/projects";
import { whole } from "@/server/uploads";

export const maxDuration = 300;
const Meta = z.object({
  name: z.string().trim().min(1).max(120), style: z.string().max(40).default("contemporain"), roof: z.enum(["flat", "gable", "hip", "shed"]).optional(), widthMeters: z.number().min(2).max(200).optional(),
  pages: z.array(z.object({ role: z.enum(["level", "view"]), level: z.number().int().min(0).max(11) })).max(6).default([]),
});

export const POST = route(async (req) => {
  await limit(`create:${clientIp(req)}`, 30, 3600);
  // Les crédits d'essai ne se renouvellent pas en effaçant ses cookies.
  if (!(await currentUser())) await limit(`guest:${clientIp(req)}`, 8, 86400);
  if (req.headers.get("content-type")?.includes("application/json")) {
    const s = sample(z.object({ sample: z.string() }).parse(await req.json()).sample);
    if (!s) throw new AppError(404, "Modèle introuvable.");
    return NextResponse.json({ id: (await createFromSample(await ensureUser(), s.model)).id });
  }
  if (Number(req.headers.get("content-length") ?? 0) > env.maxFile * 2) throw new AppError(413, `Le fichier dépasse ${env.maxFile / 1048576} Mo.`);
  const f = await (await whole(req, await currentUser(), env.maxFile * 2)).formData(), source = f.get("source"), meta = Meta.parse(JSON.parse(String(f.get("meta"))));
  if (!(source instanceof File)) throw new AppError(400, "Aucun fichier reçu.");
  if (source.size > env.maxFile) throw new AppError(413, `Le fichier dépasse ${env.maxFile / 1048576} Mo.`);
  const user = await ensureUser();
  if (f.get("kind") === "model") return NextResponse.json({ id: (await createFromModel(user, source, meta.name)).id });
  const files = f.getAll("page").filter((p): p is File => p instanceof File);
  if (files.length !== meta.pages.length) throw new AppError(400, "Pages incomplètes.");
  const { projectId, jobId } = await createFromPlan(user, { ...meta, source, pages: files.map((file, i) => ({ file, ...meta.pages[i] })) });
  if (env.jobRunner === "inline") after(() => runJob(jobId));
  return NextResponse.json({ id: projectId });
});
