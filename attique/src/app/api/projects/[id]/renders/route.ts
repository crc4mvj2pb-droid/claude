import { eq } from "drizzle-orm";
import { after, NextResponse } from "next/server";
import sharp from "sharp";
import { z } from "zod";
import { COST } from "@/lib/plans";
import { BRAND } from "@/lib/brand";
import { requireUser, userPlan } from "@/server/auth";
import { spend } from "@/server/credits";
import { getDb, t } from "@/server/db";
import { capabilities, env } from "@/server/env";
import { AppError, route } from "@/server/http";
import { runJob } from "@/server/jobs";
import { ownProject } from "@/server/projects";
import { whole } from "@/server/uploads";
import { remove, saveAsset } from "@/server/storage";

export const maxDuration = 300;
const n3 = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
const Cycles = z.object({ camera: z.object({ pos: n3, target: n3, lens: z.number().min(10).max(120), level: z.boolean() }), hour: z.number().min(6).max(22), ratio: z.number().min(0.4).max(2.5) });

/** image/png : image du studio enregistrée. JSON : demande de rendu Cycles côté serveur. */
export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const u = await requireUser(), p = await ownProject((await params).id, u.id), plan = userPlan(u);
  if ((req.headers.get("x-upload-type") ?? req.headers.get("content-type"))?.startsWith("image/")) {
    const thumb = new URL(req.url).searchParams.has("thumb"), raw = Buffer.from(await (await whole(req, u, 40e6)).arrayBuffer());
    if (raw.length > 40e6) throw new AppError(413, "Image trop lourde.");
    const max = thumb ? 960 : plan.maxRender;
    let img = sharp(raw, { limitInputPixels: 40e6 }).resize(max, max, { fit: "inside", withoutEnlargement: true });
    if (thumb) {
      const data = await img.webp({ quality: 80 }).toBuffer();
      const a = await saveAsset({ userId: u.id, projectId: p.id, kind: "thumb", filename: "vignette.webp", mime: "image/webp", data });
      const db = await getDb();
      await db.update(t.projects).set({ thumbId: a.id }).where(eq(t.projects.id, p.id));
      if (p.thumbId) { const [old] = await db.delete(t.assets).where(eq(t.assets.id, p.thumbId)).returning({ key: t.assets.key }); if (old) await remove(old.key).catch(() => {}); }
      return NextResponse.json({ id: a.id });
    }
    let png = await img.png().toBuffer({ resolveWithObject: true });
    if (plan.watermark) {
      const s = Math.round(png.info.width / 32);
      img = sharp(png.data).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${png.info.width}" height="${png.info.height}"><text x="${png.info.width - s}" y="${png.info.height - s}" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="${s}" fill="#fff" fill-opacity=".85">${BRAND.name}</text></svg>`) }]);
      png = await img.png().toBuffer({ resolveWithObject: true });
    }
    const a = await saveAsset({ userId: u.id, projectId: p.id, kind: "render", filename: `${p.name}.png`, mime: "image/png", data: png.data, meta: { engine: "studio", width: png.info.width, height: png.info.height } });
    return NextResponse.json({ id: a.id, width: png.info.width, height: png.info.height });
  }
  const b = Cycles.parse(await req.json());
  if (!capabilities().cycles) throw new AppError(503, "Le rendu serveur n'est pas activé sur cette installation.");
  if (!plan.cycles) throw new AppError(402, "Le rendu Cycles est compris à partir de la formule Maison.", "plan");
  if (!p.model) throw new AppError(400, "Le rendu Cycles demande un projet issu d'un plan.");
  const W = Math.min(1920, plan.maxRender), width = b.ratio >= 1 ? W : Math.round(W * b.ratio), height = Math.round(width / b.ratio), id = crypto.randomUUID();
  await (await getDb()).transaction(async (tx) => {
    await spend(tx, u.id, COST.cycles, "cycles", id);
    await tx.insert(t.jobs).values({ id, userId: u.id, projectId: p.id, type: "cycles", cost: COST.cycles, input: { camera: b.camera, hour: b.hour, width, height } });
  });
  if (env.jobRunner === "inline") after(() => runJob(id));
  return NextResponse.json({ jobId: id });
});
