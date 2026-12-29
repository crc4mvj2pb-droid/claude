import "server-only";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { buildMeshes, siteCenter } from "../engine/build";
import { toGLB } from "../engine/export";
import { Mesher } from "../engine/mesh";
import { daylight, materialTable, roomLights, type CameraJob } from "../engine/render-job";
import { growTree } from "../engine/trees";
import { analyze, type PageData } from "./analysis";
import { AnalysisError } from "./analysis/assemble";
import { grant } from "./credits";
import { getDb, t } from "./db";
import { env } from "./env";
import { get, saveAsset } from "./storage";

type Job = typeof t.jobs.$inferSelect;
export type CyclesInput = { camera: CameraJob; hour: number; width: number; height: number };

/** Réserve un job. SKIP LOCKED : plusieurs workers peuvent tourner sans se marcher dessus. */
export async function claim(id?: string): Promise<Job | null> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [j] = await tx.select().from(t.jobs).where(and(eq(t.jobs.status, "queued"), id ? eq(t.jobs.id, id) : undefined)).orderBy(t.jobs.createdAt).limit(1).for("update", { skipLocked: true });
    if (!j) return null;
    const [r] = await tx.update(t.jobs).set({ status: "running", startedAt: new Date(), heartbeatAt: new Date() }).where(eq(t.jobs.id, j.id)).returning();
    return r;
  });
}

export async function runJob(id?: string): Promise<boolean> {
  const job = await claim(id);
  if (!job) return false;
  const db = await getDb();
  const stage = async (s: string) => { await db.update(t.jobs).set({ stage: s, heartbeatAt: new Date() }).where(eq(t.jobs.id, job.id)); };
  const beat = setInterval(() => { db.update(t.jobs).set({ heartbeatAt: new Date() }).where(eq(t.jobs.id, job.id)).catch(() => {}); }, 20_000);
  try {
    const result = job.type === "analysis" ? await runAnalysis(job, stage) : await runCycles(job, stage);
    await db.update(t.jobs).set({ status: "done", result, finishedAt: new Date() }).where(and(eq(t.jobs.id, job.id), eq(t.jobs.status, "running")));
  } catch (e) {
    const known = e instanceof AnalysisError;
    if (!known) console.error("[job]", job.id, e);
    await fail(job, known ? e.message : "Le traitement a échoué de notre côté.");
  } finally { clearInterval(beat); }
  return true;
}

/** Échec : le crédit est toujours rendu, une seule fois. */
async function fail(job: Job, message: string) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [r] = await tx.update(t.jobs).set({ status: "failed", error: message, finishedAt: new Date() }).where(and(eq(t.jobs.id, job.id), inArray(t.jobs.status, ["queued", "running"]))).returning();
    if (!r) return;
    if (job.cost) await grant(tx, job.userId, job.cost, "refund", job.id);
    if (job.type === "analysis") await tx.update(t.projects).set({ status: "failed" }).where(eq(t.projects.id, job.projectId));
  });
}

/** Un serveur arrêté en plein traitement ne doit laisser ni projet bloqué, ni crédit perdu. */
export async function reapStale() {
  const db = await getDb();
  const stale = await db.select().from(t.jobs).where(and(eq(t.jobs.status, "running"), lt(t.jobs.heartbeatAt, sql`now() - interval '2 minutes'`))).limit(20);
  for (const j of stale) await fail(j, "Le traitement a été interrompu. Votre crédit a été rendu.");
}

async function runAnalysis(job: Job, stage: (s: string) => Promise<void>) {
  const db = await getDb();
  const [p] = await db.select().from(t.projects).where(eq(t.projects.id, job.projectId)).limit(1);
  if (!p?.input) throw new AnalysisError("Le document source est introuvable.");
  const ids = p.input.pages.map((q) => q.assetId);
  const rows = await db.select().from(t.assets).where(and(inArray(t.assets.id, ids), eq(t.assets.userId, job.userId)));
  const pages: PageData[] = await Promise.all(p.input.pages.map(async (q) => {
    const a = rows.find((r) => r.id === q.assetId);
    if (!a) throw new AnalysisError("Une page du document est introuvable.");
    return { ...q, data: await get(a.key) };
  }));
  const { model, engine } = await analyze(p.name, p.input, pages, stage);
  await db.update(t.projects).set({ model, engine, status: "ready", updatedAt: new Date(), revision: sql`${t.projects.revision} + 1` }).where(eq(t.projects.id, p.id));
  return { engine };
}

async function runCycles(job: Job, stage: (s: string) => Promise<void>) {
  const python = env.renderPython;
  if (!python) throw new Error("RENDER_PYTHON n'est pas configuré");
  const db = await getDb(), input = job.input as unknown as CyclesInput;
  const [p] = await db.select().from(t.projects).where(eq(t.projects.id, job.projectId)).limit(1);
  if (!p?.model) throw new Error("Projet sans modèle");
  const model = p.model, dir = await mkdtemp(path.join(tmpdir(), "attique-"));
  try {
    await stage("scene");
    const c = siteCenter(model), d = daylight(input.hour);
    const far = (["round", "birch", "pine"] as const).flatMap((kind, i) => { const m = new Mesher(); growTree(m, { x: 0, y: 0, h: 9, kind }, 0, 40 + i, 1.4); return m.list().map((q) => ({ ...q, key: `far|${kind}|${q.material}` })); });
    // Le terrain passe derrière l'appareil, pour que son bord ne soit jamais dans le cadre.
    const out = path.join(dir, "out.png"), cam = input.camera, near = c.radius * 2.1, groundSize = Math.min(c.radius * 5, Math.max(near, Math.hypot(cam.pos[0] - c.x, cam.pos[2] - c.y) + 3));
    await writeFile(path.join(dir, "scene.glb"), toGLB([...buildMeshes(model, { leaves: 2.4, groundSize }), ...far]));
    await writeFile(path.join(dir, "job.json"), JSON.stringify({
      glb: path.join(dir, "scene.glb"), out, width: input.width, height: input.height, samples: 64, materials: materialTable(), camera: cam, sun: d.sun, exposure: d.exposure,
      lights: d.lights ? roomLights(model, d.lights) : [], grass: model.site.ground === "grass" ? { count: Math.round(Math.min(75000, 30000 * (groundSize / near) ** 2)), children: 40 } : null,
      backdrop: { x: c.x, y: c.y, radius: Math.max(c.radius * 1.9, Math.hypot(cam.pos[0] - c.x, cam.pos[2] - c.y) + 4), trees: 180, clear: (Math.atan2(-(cam.pos[2] - c.y), cam.pos[0] - c.x) * 180) / Math.PI },
    }));
    await stage("render");
    await new Promise<void>((ok, ko) => {
      const child = spawn(python, [path.join(process.cwd(), "worker", "render.py"), path.join(dir, "job.json")], { stdio: ["ignore", "ignore", "pipe"] });
      let err = "";
      child.stderr.on("data", (b) => { err = (err + b).slice(-2000); });
      const timer = setTimeout(() => child.kill("SIGKILL"), 20 * 60_000);
      child.on("error", ko);
      child.on("exit", (code) => { clearTimeout(timer); if (code === 0) ok(); else ko(new Error(`Cycles a quitté avec le code ${code} : ${err}`)); });
    });
    await stage("save");
    const a = await saveAsset({ userId: job.userId, projectId: job.projectId, kind: "render", filename: `${p.name}.png`, mime: "image/png", data: await readFile(out), meta: { engine: "cycles", width: input.width, height: input.height } });
    return { assetId: a.id };
  } finally { await rm(dir, { recursive: true, force: true }); }
}
