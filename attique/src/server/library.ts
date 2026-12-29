import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getDb, t } from "./db";

export const listJobs = async (userId: string) => (await getDb()).select({ id: t.jobs.id, type: t.jobs.type, status: t.jobs.status, error: t.jobs.error, cost: t.jobs.cost, createdAt: t.jobs.createdAt, startedAt: t.jobs.startedAt, finishedAt: t.jobs.finishedAt, projectId: t.projects.id, name: t.projects.name }).from(t.jobs).innerJoin(t.projects, eq(t.projects.id, t.jobs.projectId)).where(eq(t.jobs.userId, userId)).orderBy(desc(t.jobs.createdAt)).limit(60);
export const listRenders = async (userId: string) => (await getDb()).select({ id: t.assets.id, meta: t.assets.meta, createdAt: t.assets.createdAt, projectId: t.projects.id, name: t.projects.name }).from(t.assets).innerJoin(t.projects, eq(t.projects.id, t.assets.projectId)).where(and(eq(t.assets.userId, userId), eq(t.assets.kind, "render"))).orderBy(desc(t.assets.createdAt)).limit(120);
export const listDownloads = async (userId: string) => (await getDb()).select({ id: t.downloads.id, format: t.downloads.format, filename: t.downloads.filename, createdAt: t.downloads.createdAt, projectId: t.downloads.projectId }).from(t.downloads).where(eq(t.downloads.userId, userId)).orderBy(desc(t.downloads.createdAt)).limit(100);
export const listLedger = async (userId: string) => (await getDb()).select({ id: t.ledger.id, delta: t.ledger.delta, reason: t.ledger.reason, createdAt: t.ledger.createdAt }).from(t.ledger).where(eq(t.ledger.userId, userId)).orderBy(desc(t.ledger.createdAt)).limit(40);
export const modelAsset = async (projectId: string) => (await (await getDb()).select().from(t.assets).where(and(eq(t.assets.projectId, projectId), eq(t.assets.kind, "model"))).limit(1))[0];
export const lastAnalysis = async (projectId: string) => (await (await getDb()).select({ error: t.jobs.error }).from(t.jobs).where(and(eq(t.jobs.projectId, projectId), eq(t.jobs.type, "analysis"))).orderBy(desc(t.jobs.createdAt)).limit(1))[0];
