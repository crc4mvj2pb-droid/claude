import { sql } from "drizzle-orm";
import { boolean, check, customType, index, integer, jsonb, pgEnum, pgTable, primaryKey, serial, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
const at = (name: string) => timestamp(name, { withTimezone: true });
const created = () => at("created_at").notNull().defaultNow();
const updated = () => at("updated_at").notNull().defaultNow().$onUpdate(() => new Date());

export const roleEnum = pgEnum("role", ["customer", "support", "editor", "admin"]);
export const orderStatus = pgEnum("order_status", ["pending", "paid", "preparing", "shipped", "delivered", "cancelled", "refunded"]);
export const promoType = pgEnum("promo_type", ["percent", "fixed", "shipping"]);
export const publishStatus = pgEnum("publish_status", ["draft", "published"]);
export const subStatus = pgEnum("subscriber_status", ["pending", "confirmed", "unsubscribed"]);

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  ref: text("ref").notNull(),
  name: text("name").notNull(),
  place: text("place").notNull(),
  time: text("time").notNull(),
  timezone: text("timezone").notNull().default("Europe/Paris"),
  latitude: text("latitude").notNull().default(""),
  longitude: text("longitude").notNull().default(""),
  tagline: text("tagline").notNull(),
  atmosphere: text("atmosphere").notNull(),
  identity: text("identity").notNull(),
  narrative: jsonb("narrative").$type<string[]>().notNull(),
  topNotes: jsonb("top_notes").$type<string[]>().notNull(),
  heartNotes: jsonb("heart_notes").$type<string[]>().notNull(),
  baseNotes: jsonb("base_notes").$type<string[]>().notNull(),
  signature: text("signature").notNull(),
  signatureText: text("signature_text").notNull(),
  imagePlace: text("image_place").notNull(),
  imageMoment: text("image_moment").notNull(),
  imageDetail: text("image_detail").notNull(),
  imageCampaign: text("image_campaign").notNull(),
  imageAlt: text("image_alt").notNull(),
  seoTitle: text("seo_title").notNull().default(""),
  seoDescription: text("seo_description").notNull().default(""),
  status: publishStatus("status").notNull().default("published"),
  position: integer("position").notNull().default(0),
  createdAt: created(), updatedAt: updated(),
});

export const variants = pgTable("variants", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  volumeMl: integer("volume_ml").notNull(),
  sku: text("sku").notNull().unique(),
  priceCents: integer("price_cents").notNull(),
  stock: integer("stock").notNull().default(0),
  active: boolean("active").notNull().default(true),
  updatedAt: updated(),
}, (t) => [index("variants_product_idx").on(t.productId), check("variants_stock_positive", sql`${t.stock} >= 0`), check("variants_price_positive", sql`${t.priceCents} > 0`)]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  firstName: text("first_name").notNull().default(""),
  lastName: text("last_name").notNull().default(""),
  role: roleEnum("role").notNull().default("customer"),
  createdAt: created(), updatedAt: updated(),
});

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: at("expires_at").notNull(),
  createdAt: created(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const passwordResets = pgTable("password_resets", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: at("expires_at").notNull(),
});

export const carts = pgTable("carts", {
  id: uuid("id").primaryKey().defaultRandom(),
  promoCode: text("promo_code"),
  updatedAt: updated(),
});
export const cartItems = pgTable("cart_items", {
  cartId: uuid("cart_id").notNull().references(() => carts.id, { onDelete: "cascade" }),
  variantId: integer("variant_id").notNull().references(() => variants.id, { onDelete: "cascade" }),
  quantity: integer("quantity").notNull(),
}, (t) => [primaryKey({ columns: [t.cartId, t.variantId] }), check("cart_items_qty", sql`${t.quantity} between 1 and 10`)]);

export const promoCodes = pgTable("promo_codes", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  type: promoType("type").notNull(),
  value: integer("value").notNull().default(0),
  minSubtotalCents: integer("min_subtotal_cents").notNull().default(0),
  startsAt: at("starts_at"), endsAt: at("ends_at"),
  maxUses: integer("max_uses"),
  uses: integer("uses").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: created(),
});

export const shippingRates = pgTable("shipping_rates", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  countries: jsonb("countries").$type<string[]>().notNull(),
  priceCents: integer("price_cents").notNull(),
  freeFromCents: integer("free_from_cents"),
  delay: text("delay").notNull().default(""),
  active: boolean("active").notNull().default(true),
  position: integer("position").notNull().default(0),
});

export type Address = { firstName: string; lastName: string; line1: string; line2?: string; postalCode: string; city: string; country: string; phone?: string };

export const orders = pgTable("orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  number: text("number").notNull().unique(),
  accessToken: text("access_token").notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  cartId: uuid("cart_id"),
  email: text("email").notNull(),
  status: orderStatus("status").notNull().default("pending"),
  address: jsonb("address").$type<Address>().notNull(),
  subtotalCents: integer("subtotal_cents").notNull(),
  discountCents: integer("discount_cents").notNull().default(0),
  shippingCents: integer("shipping_cents").notNull(),
  totalCents: integer("total_cents").notNull(),
  currency: text("currency").notNull().default("eur"),
  promoCode: text("promo_code"),
  shippingName: text("shipping_name").notNull(),
  stockHeld: boolean("stock_held").notNull().default(true),
  livemode: boolean("livemode").notNull().default(false),
  stripeSessionId: text("stripe_session_id"),
  stripePaymentIntent: text("stripe_payment_intent"),
  tracking: text("tracking"),
  note: text("note"),
  createdAt: created(), paidAt: at("paid_at"), shippedAt: at("shipped_at"), updatedAt: updated(),
}, (t) => [index("orders_user_idx").on(t.userId), index("orders_created_idx").on(t.createdAt), uniqueIndex("orders_stripe_idx").on(t.stripeSessionId)]);

export const orderItems = pgTable("order_items", {
  id: serial("id").primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  variantId: integer("variant_id").references(() => variants.id, { onDelete: "set null" }),
  productSlug: text("product_slug").notNull(),
  name: text("name").notNull(),
  variantLabel: text("variant_label").notNull(),
  sku: text("sku").notNull(),
  unitCents: integer("unit_cents").notNull(),
  quantity: integer("quantity").notNull(),
}, (t) => [index("order_items_order_idx").on(t.orderId)]);

export const stripeEvents = pgTable("stripe_events", { id: text("id").primaryKey(), type: text("type").notNull(), createdAt: created() });

export const articles = pgTable("articles", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  category: text("category").notNull(),
  excerpt: text("excerpt").notNull(),
  body: text("body").notNull(),
  cover: text("cover").notNull(),
  coverAlt: text("cover_alt").notNull().default(""),
  productSlug: text("product_slug"),
  status: publishStatus("status").notNull().default("draft"),
  publishedAt: at("published_at"),
  createdAt: created(), updatedAt: updated(),
});

export const subscribers = pgTable("subscribers", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  status: subStatus("status").notNull().default("pending"),
  token: text("token").notNull().unique(),
  consentAt: at("consent_at").notNull().defaultNow(),
  confirmedAt: at("confirmed_at"),
});

export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(), email: text("email").notNull(), subject: text("subject").notNull(), body: text("body").notNull(),
  handled: boolean("handled").notNull().default(false),
  createdAt: created(),
});

export const media = pgTable("media", {
  id: uuid("id").primaryKey().defaultRandom(),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  width: integer("width").notNull(), height: integer("height").notNull(), size: integer("size").notNull(),
  data: bytea("data").notNull(),
  createdAt: created(),
});

export const settings = pgTable("settings", { key: text("key").primaryKey(), value: jsonb("value").notNull(), updatedAt: updated() });

export const emailLog = pgTable("email_log", {
  id: serial("id").primaryKey(),
  to: text("to").notNull(), subject: text("subject").notNull(), html: text("html").notNull(),
  status: text("status").notNull(), error: text("error"),
  createdAt: created(),
});

export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(), target: text("target").notNull().default(""),
  createdAt: created(),
});

export const rateLimits = pgTable("rate_limits", { key: text("key").primaryKey(), count: integer("count").notNull(), resetAt: at("reset_at").notNull() });

export type Product = typeof products.$inferSelect;
export type Variant = typeof variants.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type User = typeof users.$inferSelect;
export type Article = typeof articles.$inferSelect;
export type Promo = typeof promoCodes.$inferSelect;
export type ShippingRate = typeof shippingRates.$inferSelect;
export type Role = User["role"];

/** Envoi de la lettre par lots : `cursor` retient le dernier abonné traité, un envoi interrompu peut reprendre. */
export const campaigns = pgTable("campaigns", {
  id: serial("id").primaryKey(),
  subject: text("subject").notNull(), body: text("body").notNull(),
  status: text("status").notNull().default("draft"),
  cursor: integer("cursor").notNull().default(0), sent: integer("sent").notNull().default(0), failed: integer("failed").notNull().default(0),
  createdAt: created(),
});
