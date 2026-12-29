import "server-only";
import { and, eq, lt } from "drizzle-orm";
import { getDb, t } from "./db";
import { AppError } from "./http";
import { get, ownAsset, remove, saveAsset } from "./storage";

/** Les hébergeurs serverless plafonnent le corps d'une requête : les gros envois arrivent en morceaux puis sont recollés ici. */
export const PART = 4 * 1024 * 1024;
const drop = async (rows: { id: string; key: string }[]) => { const db = await getDb(); for (const r of rows) { await remove(r.key).catch(() => {}); await db.delete(t.assets).where(eq(t.assets.id, r.id)); } };

export async function savePart(user: { id: string }, data: Uint8Array) {
  // Les envois abandonnés sont effacés au suivant.
  await drop(await (await getDb()).select({ id: t.assets.id, key: t.assets.key }).from(t.assets).where(and(eq(t.assets.userId, user.id), eq(t.assets.kind, "upload"), lt(t.assets.createdAt, new Date(Date.now() - 3600e3)))));
  return (await saveAsset({ userId: user.id, projectId: null, kind: "upload", filename: "part", mime: "application/octet-stream", data })).id;
}
/** Rend la requête d'origine, recomposée si elle est arrivée en morceaux. */
export async function whole(req: Request, user: { id: string } | null, max: number): Promise<Request> {
  const ids = req.headers.get("x-upload-parts")?.split(",");
  if (!ids) return req;
  if (!user) throw new AppError(401, "Votre session a expiré. Rechargez la page.");
  if (ids.length > 40) throw new AppError(413, "Fichier trop lourd.");
  const rows = await Promise.all(ids.map((id) => ownAsset(id, user.id)));
  if (rows.some((r) => r.kind !== "upload")) throw new AppError(400, "Envoi incomplet.");
  try {
    if (rows.reduce((s, r) => s + r.size, 0) > max) throw new AppError(413, "Fichier trop lourd.");
    const body = Buffer.concat(await Promise.all(rows.map((r) => get(r.key))));
    return new Request(req.url, { method: "POST", body, headers: { "content-type": req.headers.get("x-upload-type") ?? "application/octet-stream" } });
  } finally { await drop(rows); }
}
