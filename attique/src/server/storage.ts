import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";
import { and, eq } from "drizzle-orm";
import { getDb, t } from "./db";
import { env } from "./env";
import { AppError } from "./http";

/** Le conteneur Blobs fourni par Netlify ; lecture immédiate après écriture. */
const blobs = async () => (await import("@netlify/blobs")).getStore({ name: "fichiers", consistency: "strong" });

/** Fichiers : disque local par défaut, ou tout stockage compatible S3 (R2, Scaleway, OVH, AWS). */
const s3 = () => { const c = env.s3!; return { c, aws: new AwsClient({ accessKeyId: c.key, secretAccessKey: c.secret, region: c.region, service: "s3" }) }; };
const local = (key: string) => path.join(env.dataDir === "memory" ? "/tmp/attique-test" : env.dataDir, "files", key);
const url = (key: string) => `${env.s3!.endpoint.replace(/\/$/, "")}/${env.s3!.bucket}/${key}`;

export async function put(key: string, data: Uint8Array, mime: string) {
  if (env.s3) {
    const r = await s3().aws.fetch(url(key), { method: "PUT", body: data as BodyInit, headers: { "content-type": mime } });
    if (!r.ok) throw new Error(`Stockage : écriture refusée (${r.status})`);
    return;
  }
  if (env.netlify) { await (await blobs()).set(key, new Uint8Array(data).buffer); return; }
  await mkdir(path.dirname(local(key)), { recursive: true });
  await writeFile(local(key), data);
}
export async function get(key: string): Promise<Buffer> {
  if (env.s3) {
    const r = await s3().aws.fetch(url(key));
    if (!r.ok) throw new Error(`Stockage : lecture refusée (${r.status})`);
    return Buffer.from(await r.arrayBuffer());
  }
  if (env.netlify) { const b = await (await blobs()).get(key, { type: "arrayBuffer" }); if (!b) throw new Error("Stockage : fichier absent"); return Buffer.from(b); }
  return readFile(local(key));
}
export async function remove(key: string) {
  if (env.s3) { await s3().aws.fetch(url(key), { method: "DELETE" }); return; }
  if (env.netlify) { await (await blobs()).delete(key); return; }
  await rm(local(key), { force: true });
}

type NewAsset = { userId: string; projectId: string | null; kind: typeof t.assets.$inferInsert["kind"]; filename: string; mime: string; data: Uint8Array; meta?: Record<string, unknown> };
export async function saveAsset(a: NewAsset) {
  const id = crypto.randomUUID(), key = `${a.userId}/${id}`;
  await put(key, a.data, a.mime);
  const [row] = await (await getDb()).insert(t.assets).values({ id, key, userId: a.userId, projectId: a.projectId, kind: a.kind, filename: a.filename.slice(0, 180), mime: a.mime, size: a.data.byteLength, meta: a.meta ?? {} }).returning();
  return row;
}
export async function ownAsset(id: string, userId: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new AppError(404, "Fichier introuvable.");
  const [a] = await (await getDb()).select().from(t.assets).where(and(eq(t.assets.id, id), eq(t.assets.userId, userId))).limit(1);
  if (!a) throw new AppError(404, "Fichier introuvable.");
  return a;
}
