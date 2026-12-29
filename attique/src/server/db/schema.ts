import { sql } from "drizzle-orm";
import { bigint, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { BuildingModel } from "../../engine/schema";

const id = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);
const at = (n: string) => timestamp(n, { withTimezone: true });
const created = () => at("created_at").notNull().defaultNow();

export const users = pgTable("users", {
  id: id(), email: text("email").unique(), name: text("name"), passwordHash: text("password_hash"),
  /** Un visiteur peut importer un plan avant de créer son compte ; ses projets le suivent. */
  guest: boolean("guest").notNull().default(true),
  plan: text("plan").notNull().default("free"), planEndsAt: at("plan_ends_at"), stripeCustomerId: text("stripe_customer_id").unique(), subscriptionId: text("subscription_id"),
  createdAt: created(),
});
export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: at("expires_at").notNull(), createdAt: created(),
}, (t) => [index().on(t.userId)]);
export const resets = pgTable("password_resets", {
  tokenHash: text("token_hash").primaryKey(), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), expiresAt: at("expires_at").notNull(),
});

export type ProjectInput = { style: string; roof?: string; widthMeters?: number; pages: { assetId: string; role: "level" | "view"; level: number }[] };
export const projects = pgTable("projects", {
  id: id(), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(), kind: text("kind", { enum: ["parametric", "import"] }).notNull().default("parametric"),
  status: text("status", { enum: ["analyzing", "ready", "failed"] }).notNull(),
  engine: text("engine"), input: jsonb("input").$type<ProjectInput>(), model: jsonb("model").$type<BuildingModel>(),
  /** Incrémenté à chaque enregistrement : deux onglets ne s'écrasent pas. */
  revision: integer("revision").notNull().default(0),
  thumbId: uuid("thumb_id"), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index().on(t.userId, t.updatedAt)]);

export const assets = pgTable("assets", {
  id: id(), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["source", "page", "model", "render", "thumb", "upload"] }).notNull(),
  filename: text("filename").notNull(), mime: text("mime").notNull(), size: bigint("size", { mode: "number" }).notNull(), key: text("key").notNull(),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}), createdAt: created(),
}, (t) => [index().on(t.projectId), index().on(t.userId, t.kind)]);

export const jobs = pgTable("jobs", {
  id: id(), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  type: text("type", { enum: ["analysis", "cycles"] }).notNull(), status: text("status", { enum: ["queued", "running", "done", "failed"] }).notNull().default("queued"),
  stage: text("stage"), input: jsonb("input").$type<Record<string, unknown>>().notNull().default({}), result: jsonb("result").$type<Record<string, unknown>>(),
  error: text("error"), cost: integer("cost").notNull().default(0), createdAt: created(), startedAt: at("started_at"), heartbeatAt: at("heartbeat_at"), finishedAt: at("finished_at"),
}, (t) => [index().on(t.status, t.createdAt), index().on(t.projectId)]);

/** Grand livre des crédits : le solde est toujours la somme des écritures. */
export const ledger = pgTable("credit_ledger", {
  id: id(), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  delta: integer("delta").notNull(), reason: text("reason").notNull(), ref: text("ref").notNull(), createdAt: created(),
}, (t) => [uniqueIndex().on(t.reason, t.ref), index().on(t.userId)]);

export const downloads = pgTable("downloads", {
  id: id(), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }), format: text("format").notNull(), filename: text("filename").notNull(), createdAt: created(),
}, (t) => [index().on(t.userId)]);
export const billingEvents = pgTable("billing_events", { id: text("id").primaryKey(), createdAt: created() });
export const rateLimits = pgTable("rate_limits", { key: text("key").notNull(), window: bigint("window", { mode: "number" }).notNull(), count: integer("count").notNull().default(0) }, (t) => [primaryKey({ columns: [t.key, t.window] })]);
