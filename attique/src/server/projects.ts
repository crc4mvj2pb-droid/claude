import "server-only";
import { and, count, desc, eq, ne } from "drizzle-orm";
import sharp from "sharp";
import { BuildingModel } from "../engine/schema";
import { COST } from "../lib/plans";
import { STYLES } from "../lib/styles";
import { userPlan, type User } from "./auth";
import { spend } from "./credits";
import { getDb, t } from "./db";
import type { ProjectInput } from "./db/schema";
import { AppError } from "./http";
import { ownAsset, remove, saveAsset } from "./storage";

export const MAX_FILE = 40 * 1024 * 1024;

export async function ownProject(id: string, userId: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new AppError(404, "Projet introuvable.");
  const [p] = await (await getDb()).select().from(t.projects).where(and(eq(t.projects.id, id), eq(t.projects.userId, userId))).limit(1);
  if (!p) throw new AppError(404, "Projet introuvable.");
  return p;
}
export async function checkRoom(user: User) {
  const max = userPlan(user).projects;
  if (max === null) return;
  const [{ n }] = await (await getDb()).select({ n: count() }).from(t.projects).where(and(eq(t.projects.userId, user.id), ne(t.projects.status, "failed")));
  if (n >= max) throw new AppError(402, `Votre formule comprend ${max} projets. Supprimez-en un ou changez de formule.`, "projects");
}

/** Signature réelle du fichier : l'extension et le type annoncés ne suffisent pas. */
export function sniff(b: Uint8Array): "pdf" | "image" | "glb" | "stl" | "obj" | null {
  const s = Buffer.from(b.subarray(0, 512)).toString("latin1");
  if (s.startsWith("%PDF-")) return "pdf";
  if (s.startsWith("\x89PNG") || s.startsWith("\xff\xd8\xff") || (s.startsWith("RIFF") && s.slice(8, 12) === "WEBP") || /^(II\*\0|MM\0\*)/.test(s)) return "image";
  if (s.startsWith("glTF")) return "glb";
  if (b.byteLength > 84 && new DataView(b.buffer, b.byteOffset).getUint32(80, true) * 50 + 84 === b.byteLength) return "stl";
  if (/^solid[\s\S]*facet/.test(s)) return "stl";
  if (/^(#|v |o |g |mtllib|vn |vt )/m.test(s) && Buffer.from(b.subarray(0, 200000)).toString("latin1").match(/^v\s+-?[\d.]/m)) return "obj";
  return null;
}

export type Upload = { source: File; pages: { file: File; role: "level" | "view"; level: number }[]; name: string; style: string; roof?: string; widthMeters?: number };

export async function createFromPlan(user: User, u: Upload) {
  await checkRoom(user);
  if (!STYLES[u.style]) throw new AppError(400, "Style inconnu.");
  if (!u.pages.length || u.pages.length > 6) throw new AppError(400, "Choisissez entre une et six pages.");
  const src = new Uint8Array(await u.source.arrayBuffer()), kind = sniff(src);
  if (kind !== "pdf" && kind !== "image") throw new AppError(415, "Format non pris en charge. Importez un PDF, un PNG, un JPG, un WebP ou un TIFF.");
  const bufs = await Promise.all(u.pages.map(async (p) => {
    const data = new Uint8Array(await p.file.arrayBuffer());
    if (sniff(data) !== "image") throw new AppError(415, "Une des pages n'est pas une image lisible.");
    return { ...p, data: new Uint8Array(await sharp(data, { limitInputPixels: 80e6 }).rotate().resize(3000, 3000, { fit: "inside", withoutEnlargement: true }).png().toBuffer().catch(() => { throw new AppError(415, "Une des images est illisible ou trop grande."); })) };
  }));
  const db = await getDb();
  const projectId = crypto.randomUUID(), jobId = crypto.randomUUID();
  await db.transaction(async (tx) => {
    await spend(tx, user.id, COST.analysis, "analysis", jobId);
    await tx.insert(t.projects).values({ id: projectId, userId: user.id, name: u.name, status: "analyzing" });
    // Le job n'est créé qu'une fois les fichiers enregistrés (ci-dessous).
  });
  try {
    await saveAsset({ userId: user.id, projectId, kind: "source", filename: u.source.name, mime: kind === "pdf" ? "application/pdf" : "image/*", data: src });
    const pages: ProjectInput["pages"] = [];
    for (const [i, p] of bufs.entries()) { const a = await saveAsset({ userId: user.id, projectId, kind: "page", filename: `page-${i + 1}.png`, mime: "image/png", data: p.data }); pages.push({ assetId: a.id, role: p.role, level: p.level }); }
    await db.update(t.projects).set({ input: { style: u.style, roof: u.roof, widthMeters: u.widthMeters, pages } }).where(eq(t.projects.id, projectId));
    await db.insert(t.jobs).values({ id: jobId, userId: user.id, projectId, type: "analysis", cost: COST.analysis });
  } catch (e) {
    await db.delete(t.ledger).where(and(eq(t.ledger.reason, "analysis"), eq(t.ledger.ref, jobId)));
    await db.delete(t.projects).where(eq(t.projects.id, projectId));
    throw e;
  }
  return { projectId, jobId };
}

/** Modèle 3D existant : visualisation directe, sans crédit ni analyse. */
export async function createFromModel(user: User, file: File, name: string) {
  await checkRoom(user);
  const data = new Uint8Array(await file.arrayBuffer()), kind = sniff(data);
  if (!kind || kind === "pdf" || kind === "image") throw new AppError(415, "Modèle non reconnu. Formats lus : GLB, OBJ et STL.");
  const [p] = await (await getDb()).insert(t.projects).values({ userId: user.id, name, status: "ready", kind: "import", engine: kind }).returning();
  await saveAsset({ userId: user.id, projectId: p.id, kind: "model", filename: file.name, mime: kind === "glb" ? "model/gltf-binary" : kind === "obj" ? "model/obj" : "model/stl", data, meta: { format: kind } });
  return p;
}
export async function createFromSample(user: User, model: BuildingModel) {
  await checkRoom(user);
  const [p] = await (await getDb()).insert(t.projects).values({ userId: user.id, name: model.name, status: "ready", engine: "sample", model: { ...model, sources: [] } }).returning();
  return p;
}

export async function listProjects(userId: string) {
  return (await getDb()).select({ id: t.projects.id, name: t.projects.name, status: t.projects.status, kind: t.projects.kind, engine: t.projects.engine, thumbId: t.projects.thumbId, updatedAt: t.projects.updatedAt }).from(t.projects).where(eq(t.projects.userId, userId)).orderBy(desc(t.projects.updatedAt));
}

async function dropFiles(where: ReturnType<typeof eq>) {
  const files = await (await getDb()).select({ key: t.assets.key }).from(t.assets).where(where);
  for (const f of files) await remove(f.key).catch((e) => console.error("[storage]", e));
}
export async function deleteProject(id: string, userId: string) {
  await ownProject(id, userId);
  await dropFiles(eq(t.assets.projectId, id));
  await (await getDb()).delete(t.projects).where(eq(t.projects.id, id));
}
export async function deleteUser(id: string) {
  await dropFiles(eq(t.assets.userId, id));
  await (await getDb()).delete(t.users).where(eq(t.users.id, id));
}
export async function deleteAsset(id: string, userId: string) {
  const a = await ownAsset(id, userId);
  if (a.kind !== "render") throw new AppError(400, "Seuls les rendus se suppriment séparément.");
  await remove(a.key);
  await (await getDb()).delete(t.assets).where(eq(t.assets.id, id));
}
