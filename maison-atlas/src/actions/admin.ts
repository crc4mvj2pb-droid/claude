"use server";
import { and, eq, gt, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import sharp from "sharp";
import { z } from "zod";
import { articles, campaigns, db, media, messages, orderItems, orders, products, promoCodes, sessions, shippingRates, subscribers, users, variants } from "@/db";
import { audit, requirePermission } from "@/lib/auth";
import { emailReady, newsletterMail, orderPaidMail, orderRefundedMail, orderShippedMail } from "@/lib/email";
import { COUNTRIES, email, parse, type FormState } from "@/lib/forms";
import { slugify } from "@/lib/journal";
import { LEGAL } from "@/lib/legal";
import { markdown } from "@/lib/markdown";
import { SITE_URL } from "@/lib/env";
import { markRefunded, releaseOrder, restock, syncOrder } from "@/lib/orders";
import { saveSetting, getSettings } from "@/lib/settings";
import { COMPANY_FIELDS, DEFAULTS, type SettingsMap } from "@/lib/settings-shape";
import { stripe } from "@/lib/stripe";
import { RENDERED } from "@/lib/worlds";

const refresh = () => revalidatePath("/", "layout");
const done = (message = "Enregistré. Le site est à jour."): FormState => ({ ok: true, message });
const req = (l = "Ce champ", max = 400) => z.string().trim().min(1, `${l} est nécessaire.`).max(max, `${max} caractères au maximum.`);
const opt = (max = 400) => z.string().trim().max(max, `${max} caractères au maximum.`).default("");
const id = z.coerce.number().int().positive();
const flag = z.string().optional().transform((v) => v === "on");
const euros = (allowZero = false) => z.string().trim().regex(/^\d{1,6}([.,]\d{1,2})?$/, "Montant attendu, par exemple 95 ou 95,50.").transform((v) => Math.round(Number(v.replace(",", ".")) * 100)).refine((v) => allowZero || v > 0, "Le montant doit être supérieur à zéro.");
const orEmpty = <T extends z.ZodType>(s: T) => z.union([z.literal("").transform(() => null), s]);
const int = (min: number, max: number) => z.string().trim().regex(/^\d+$/, "Nombre entier attendu.").transform(Number).refine((n) => n >= min && n <= max, `Entre ${min} et ${max}.`);
const list = z.string().transform((v) => v.split(/\r?\n|,/).map((x) => x.trim()).filter(Boolean)).refine((v) => v.length > 0 && v.length <= 12, "Entre 1 et 12 notes, une par ligne.");
const image = z.string().trim().regex(/^\/(images|media)\/[\w./-]+$/, "Choisissez une image de la médiathèque.").refine((v) => !v.includes(".."), "Adresse non valable.");
/** Une date de calendrier s'entend à l'heure de Paris. */
const day = (end: boolean) => orEmpty(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date non reconnue.").transform((d) => {
  const utc = new Date(`${d}T${end ? "23:59:59" : "00:00:00"}Z`);
  const local = new Date(`${utc.toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).replace(" ", "T")}Z`);
  return new Date(utc.getTime() * 2 - local.getTime());
}));
const unique = (e: unknown) => /duplicate key|unique/i.test(e instanceof Error ? `${e.message} ${(e.cause as Error | undefined)?.message ?? ""}` : "");

/* ——— Parfums ——— */
const productSchema = z.object({
  id, ref: req("Le numéro", 10), name: req("Le nom", 40), place: req("Le lieu", 120), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Heure attendue, par exemple 07:15."),
  timezone: z.string().refine((t) => { try { new Intl.DateTimeFormat("fr", { timeZone: t }); return true; } catch { return false; } }, "Fuseau non reconnu, par exemple Europe/Paris."),
  latitude: opt(20), longitude: opt(20),
  tagline: req("Le slogan", 200), atmosphere: req("L'atmosphère", 600), identity: req("L'identité", 600), narrative: z.string().transform((v) => v.split(/\r?\n\s*\r?\n/).map((x) => x.trim()).filter(Boolean)).refine((v) => v.length > 0, "Écrivez au moins un paragraphe."),
  topNotes: list, heartNotes: list, baseNotes: list, signature: req("L'ingrédient signature", 80), signatureText: req("Le texte", 900),
  imagePlace: image, imageMoment: image, imageDetail: image, imageCampaign: image, imageAlt: req("La description", 250),
  seoTitle: opt(80), seoDescription: opt(200), status: z.enum(["draft", "published"]), position: int(0, 999),
});
export async function saveProduct(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("catalog"), p = parse(productSchema, fd);
  if (p.state) return p.state;
  const { id: pid, ...d } = p.data;
  const [cur] = await db.select().from(products).where(eq(products.id, pid));
  if (!cur) return { message: "Ce parfum n'existe plus." };
  if (d.status === "published" && !RENDERED.includes(cur.slug)) return { message: "Ce parfum ne peut pas encore être publié : son flacon n'a pas été rendu. La marche à suivre est dans docs/STUDIO.md.", errors: { status: "Rendu du flacon manquant." } };
  await db.update(products).set(d).where(eq(products.id, pid));
  await audit(u.id, "Parfum modifié", cur.name); refresh();
  return done();
}
export async function createProduct(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("catalog"), p = parse(z.object({ name: req("Le nom", 40), ref: req("Le numéro", 10) }), fd);
  if (p.state) return p.state;
  const slug = slugify(p.data.name); if (!slug) return { errors: { name: "Nom non valable." } };
  const [n] = await db.insert(products).values({ ...p.data, slug, place: "À compléter", time: "12:00", tagline: "À compléter", atmosphere: "À compléter", identity: "À compléter", narrative: ["À compléter"], topNotes: ["À compléter"], heartNotes: ["À compléter"], baseNotes: ["À compléter"], signature: "À compléter", signatureText: "À compléter", imagePlace: "/images/og.jpg", imageMoment: "/images/og.jpg", imageDetail: "/images/og.jpg", imageCampaign: "/images/og.jpg", imageAlt: "À compléter", status: "draft", position: 99 }).onConflictDoNothing().returning();
  if (!n) return { errors: { name: "Un parfum porte déjà ce nom." } };
  await audit(u.id, "Parfum créé", n.name);
  redirect(`/admin/parfums/${n.id}`);
}
const variantSchema = z.object({ label: req("Le format", 40), volumeMl: int(1, 5000), sku: req("La référence", 40), price: euros(), stock: int(0, 100000), active: flag });
export async function saveVariant(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("catalog"), p = parse(variantSchema.extend({ id: orEmpty(id), productId: id, was: z.coerce.number().int().default(0) }), fd);
  if (p.state) return p.state;
  const { id: vid, productId, was, price, stock, ...d } = p.data;
  try {
    // Le stock est corrigé par différence : une vente survenue pendant la saisie n'est pas effacée.
    if (vid) await db.update(variants).set({ ...d, priceCents: price, stock: sql`greatest(0, ${variants.stock} + ${stock - was})` }).where(and(eq(variants.id, vid), eq(variants.productId, productId)));
    else await db.insert(variants).values({ ...d, productId, priceCents: price, stock });
  } catch (e) { if (unique(e)) return { errors: { sku: "Cette référence est déjà utilisée." }, values: Object.fromEntries([...fd].map(([k, v]) => [k, String(v)])) }; throw e; }
  await audit(u.id, vid ? "Format modifié" : "Format créé", `${d.sku} : ${price / 100} €, stock ${stock}`); refresh();
  return done();
}

/* ——— Commandes ——— */
const loadOrder = async (fd: FormData) => (await db.select().from(orders).where(eq(orders.id, z.uuid().parse(fd.get("id")))))[0];
export async function advanceOrder(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("orders"), o = await loadOrder(fd), to = String(fd.get("to"));
  const from: Record<string, ("paid" | "preparing" | "shipped")[]> = { preparing: ["paid"], shipped: ["paid", "preparing"], delivered: ["shipped"] };
  if (!o || !from[to]?.some((s) => s === o.status)) return { message: "La commande a changé d'état entre-temps. Rechargez la page." };
  const tracking = String(fd.get("tracking") ?? "").trim().slice(0, 80) || null;
  const [n] = await db.update(orders).set({ status: to as "shipped", ...(to === "shipped" && { shippedAt: new Date(), tracking }) }).where(and(eq(orders.id, o.id), eq(orders.status, o.status))).returning();
  if (!n) return { message: "La commande a changé d'état entre-temps. Rechargez la page." };
  await audit(u.id, `Commande : ${to}`, o.number); revalidatePath("/admin", "layout");
  if (to === "shipped") return (await orderShippedMail(n)) ? done("Commande expédiée, le client est prévenu par email.") : done("Commande expédiée. L'email n'est pas parti : voir Emails.");
  return done("Commande mise à jour.");
}
export async function noteOrder(_: FormState, fd: FormData): Promise<FormState> {
  await requirePermission("orders"); const o = await loadOrder(fd); if (!o) return { message: "Commande introuvable." };
  await db.update(orders).set({ note: String(fd.get("note") ?? "").trim().slice(0, 2000) || null }).where(eq(orders.id, o.id)); revalidatePath("/admin", "layout");
  return done("Note enregistrée.");
}
export async function checkOrder(_: FormState, fd: FormData): Promise<FormState> {
  await requirePermission("orders"); const o = await loadOrder(fd); if (!o) return { message: "Commande introuvable." };
  try { if (o.stripeSessionId) await syncOrder(o); else if (Date.now() - o.createdAt.getTime() > 40 * 60_000) await releaseOrder(o.id); } catch { return { message: "Stripe ne répond pas. Réessayez dans un instant." }; }
  revalidatePath("/admin", "layout"); return done("État vérifié auprès de Stripe.");
}
export async function resendOrderMail(_: FormState, fd: FormData): Promise<FormState> {
  await requirePermission("orders"); const o = await loadOrder(fd); if (!o || !o.paidAt) return { message: "Commande non payée." };
  const ok = await orderPaidMail(o, await db.select().from(orderItems).where(eq(orderItems.orderId, o.id))); revalidatePath("/admin", "layout");
  return ok ? done("Confirmation renvoyée.") : { message: "L'email n'est pas parti : voir Emails." };
}
export async function refundOrder(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("refund"), o = await loadOrder(fd);
  if (!o || !["paid", "preparing", "shipped", "delivered"].includes(o.status)) return { message: "Cette commande ne peut pas être remboursée." };
  if (String(fd.get("confirm") ?? "").trim().toUpperCase() !== o.number) return { errors: { confirm: "Recopiez le numéro de commande pour confirmer." } };
  if (!o.stripePaymentIntent) return { message: "Aucun paiement Stripe n'est rattaché à cette commande." };
  try { await stripe().refunds.create({ payment_intent: o.stripePaymentIntent, metadata: { order_number: o.number } }, { idempotencyKey: `refund-${o.id}` }); }
  catch (e) { return { message: `Stripe a refusé le remboursement : ${e instanceof Error ? e.message : "erreur inconnue"}` }; }
  await markRefunded(o.stripePaymentIntent, true, o.totalCents);
  if (fd.get("restock") === "on") await restock(o.id);
  await audit(u.id, "Commande remboursée", o.number); refresh();
  return (await orderRefundedMail(o)) ? done("Remboursement lancé, le client est prévenu par email.") : done("Remboursement lancé. L'email n'est pas parti : voir Emails.");
}

/* ——— Promotions et livraison ——— */
export async function savePromo(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("promos");
  const p = parse(z.object({ id: orEmpty(id), code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,24}$/, "3 à 24 lettres ou chiffres, sans espace."), type: z.enum(["percent", "fixed", "shipping"]), value: z.string().trim().default(""), min: orEmpty(euros(true)), startsAt: day(false), endsAt: day(true), maxUses: orEmpty(int(1, 1_000_000)), active: flag }), fd);
  if (p.state) return p.state;
  const { id: pid, min, value, ...d } = p.data;
  const v = d.type === "shipping" ? { success: true as const, data: 0 } : d.type === "percent" ? int(1, 100).safeParse(value) : euros().safeParse(value);
  if (!v.success) return { errors: { value: d.type === "percent" ? "Pourcentage entre 1 et 100." : "Montant attendu, par exemple 10." }, values: Object.fromEntries([...fd].map(([k, x]) => [k, String(x)])) };
  if (d.startsAt && d.endsAt && d.endsAt < d.startsAt) return { errors: { endsAt: "La fin doit suivre le début." } };
  const row = { ...d, value: v.data, minSubtotalCents: min ?? 0 };
  try { if (pid) await db.update(promoCodes).set(row).where(eq(promoCodes.id, pid)); else await db.insert(promoCodes).values(row); }
  catch (e) { if (unique(e)) return { errors: { code: "Ce code existe déjà." } }; throw e; }
  await audit(u.id, pid ? "Code promo modifié" : "Code promo créé", d.code); revalidatePath("/admin", "layout");
  return done("Code enregistré.");
}
export async function saveRate(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("settings");
  const p = parse(z.object({ id: orEmpty(id), name: req("Le nom", 80), countries: z.string().transform((v) => [...new Set(v.toUpperCase().split(/[\s,;]+/).filter(Boolean))]).refine((v) => v.length > 0 && v.every((c) => c in COUNTRIES), `Codes acceptés : ${Object.keys(COUNTRIES).join(", ")}.`), price: euros(true), free: orEmpty(euros(true)), delay: opt(120), active: flag, position: int(0, 99) }), fd);
  if (p.state) return p.state;
  const { id: rid, price, free, ...d } = p.data, row = { ...d, priceCents: price, freeFromCents: free };
  if (rid) await db.update(shippingRates).set(row).where(eq(shippingRates.id, rid)); else await db.insert(shippingRates).values(row);
  await audit(u.id, "Tarif de livraison modifié", d.name); refresh(); return done();
}

/* ——— Journal ——— */
export async function saveArticle(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("content");
  const p = parse(z.object({ id: orEmpty(id), title: req("Le titre", 160), slug: opt(80), category: req("La catégorie", 60), excerpt: req("Le chapeau", 320), body: req("Le texte", 60000), cover: image, coverAlt: req("La description de l'image", 250), productSlug: orEmpty(z.string()), status: z.enum(["draft", "published"]) }), fd);
  if (p.state) return p.state;
  const { id: aid, ...d } = p.data, slug = slugify(d.slug || d.title);
  if (!slug) return { errors: { slug: "Adresse non valable." } };
  const cur = aid ? (await db.select().from(articles).where(eq(articles.id, aid)))[0] : null;
  const row = { ...d, slug, publishedAt: d.status === "published" ? cur?.publishedAt ?? new Date() : cur?.publishedAt ?? null };
  let nid = aid;
  try { if (aid) await db.update(articles).set(row).where(eq(articles.id, aid)); else nid = (await db.insert(articles).values(row).returning({ id: articles.id }))[0]!.id; }
  catch (e) { if (unique(e)) return { errors: { slug: "Un article utilise déjà cette adresse." }, values: Object.fromEntries([...fd].map(([k, x]) => [k, String(x)])) }; throw e; }
  await audit(u.id, aid ? "Article modifié" : "Article créé", d.title); refresh();
  if (!aid) redirect(`/admin/journal/${nid}`);
  return done();
}
export async function deleteArticle(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("content");
  if (fd.get("sure") !== "on") return { errors: { sure: "Cochez la case pour confirmer." } };
  const [a] = await db.delete(articles).where(eq(articles.id, id.parse(fd.get("id")))).returning();
  if (a) await audit(u.id, "Article supprimé", a.title); refresh(); redirect("/admin/journal");
}

/* ——— Médiathèque ——— */
export async function uploadMedia(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("content"), f = fd.get("file");
  if (!(f instanceof File) || !f.size) return { errors: { file: "Choisissez une image." } };
  if (f.size > 4_000_000) return { errors: { file: "4 Mo au maximum." } };
  try {
    const img = sharp(Buffer.from(await f.arrayBuffer()), { limitInputPixels: 60_000_000 }), meta = await img.metadata();
    if (!["jpeg", "png", "webp", "avif", "heif"].includes(meta.format ?? "")) return { errors: { file: "Formats acceptés : JPEG, PNG, WebP, AVIF." } };
    const o = await img.rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).webp({ quality: 86 }).toBuffer({ resolveWithObject: true });
    await db.insert(media).values({ filename: f.name.slice(0, 160), mime: "image/webp", width: o.info.width, height: o.info.height, size: o.data.length, data: o.data });
  } catch { return { errors: { file: "Ce fichier n'a pas pu être lu comme une image." } }; }
  await audit(u.id, "Image ajoutée", f.name.slice(0, 160)); revalidatePath("/admin", "layout"); return done("Image ajoutée. Elle est disponible dans les fiches et les articles.");
}
export async function deleteMedia(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("content"), mid = z.uuid().parse(fd.get("id")), path = `/media/${mid}`;
  const [p] = await db.select({ n: products.name }).from(products).where(sql`${path} in (${products.imagePlace}, ${products.imageMoment}, ${products.imageDetail}, ${products.imageCampaign})`);
  const [a] = await db.select({ n: articles.title }).from(articles).where(sql`${articles.cover} = ${path} or position(${path} in ${articles.body}) > 0`);
  if (p || a) return { message: `Image utilisée par « ${(p ?? a)!.n} ». Remplacez-la d'abord.` };
  await db.delete(media).where(eq(media.id, mid)); await audit(u.id, "Image supprimée", mid); revalidatePath("/admin", "layout"); return done("Image supprimée.");
}

/* ——— Contenus et réglages ——— */
export async function saveHome(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("content");
  const p = parse(z.object(Object.fromEntries(Object.keys(DEFAULTS.home).map((k) => [k, req("Ce texte", 1500)]))), fd); if (p.state) return p.state;
  await saveSetting("home", p.data as SettingsMap["home"]); await audit(u.id, "Accueil modifié"); refresh(); return done();
}
export async function saveCompany(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("settings");
  const p = parse(z.object(Object.fromEntries(COMPANY_FIELDS.map((f) => [f.key, f.key === "email" ? orEmpty(email).transform((v) => v ?? "") : opt(600)]))), fd); if (p.state) return p.state;
  await saveSetting("company", p.data as SettingsMap["company"]); await audit(u.id, "Informations d'entreprise modifiées"); refresh(); return done();
}
export async function saveSocial(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("settings"), link = z.string().trim().max(200).regex(/^(https:\/\/\S+)?$/, "Adresse complète attendue, commençant par https://.");
  const p = parse(z.object({ instagram: link, tiktok: link, pinterest: link }), fd); if (p.state) return p.state;
  await saveSetting("social", p.data); await audit(u.id, "Réseaux sociaux modifiés"); refresh(); return done();
}
export async function saveShop(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("settings");
  const p = parse(z.object({ vatRate: orEmpty(z.string().regex(/^\d{1,2}([.,]\d{1,2})?$/, "Taux attendu, par exemple 20.").transform((v) => Number(v.replace(",", ".")))), open: flag, pricesConfirmed: flag, stockConfirmed: flag, shippingConfirmed: flag, legalValidated: flag, photosOfficial: flag }), fd);
  if (p.state) return p.state;
  await saveSetting("shop", p.data); await audit(u.id, p.data.open ? "Boutique : ouverte" : "Boutique : fermée"); refresh(); return done();
}
export async function savePage(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("settings"), k = String(fd.get("page")), body = String(fd.get("body") ?? "").trim().slice(0, 60000);
  if (!(k in LEGAL)) return { message: "Page inconnue." };
  const { pages } = await getSettings(), next = { ...pages };
  if (!body || body === LEGAL[k]!.body.trim()) delete next[k]; else next[k] = body;
  await saveSetting("pages", next); await audit(u.id, "Texte légal modifié", LEGAL[k]!.title); refresh(); return done(body ? undefined : "Texte d'origine rétabli.");
}

/* ——— Messages et équipe ——— */
export async function handleMessage(_: FormState, fd: FormData): Promise<FormState> {
  await requirePermission("customers"); await db.update(messages).set({ handled: fd.get("handled") === "1" }).where(eq(messages.id, id.parse(fd.get("id")))); revalidatePath("/admin", "layout"); return undefined;
}
export async function setRole(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("team"), p = parse(z.object({ email, role: z.enum(["customer", "support", "editor", "admin"]) }), fd); if (p.state) return p.state;
  if (p.data.email === u.email) return { message: "Vous ne pouvez pas modifier votre propre rôle." };
  const [t] = await db.update(users).set({ role: p.data.role }).where(eq(users.email, p.data.email)).returning();
  if (!t) return { errors: { email: "Aucun compte avec cet email. La personne doit d'abord créer un compte sur le site." }, values: p.data };
  await db.delete(sessions).where(eq(sessions.userId, t.id)); // les droits changent : reconnexion obligatoire
  await audit(u.id, `Rôle : ${p.data.role}`, t.email); revalidatePath("/admin", "layout"); return done("Rôle enregistré. La personne devra se reconnecter.");
}

/* ——— Lettre ——— */
export async function saveCampaign(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("newsletter"), p = parse(z.object({ id: orEmpty(id), subject: req("L'objet", 150), body: req("Le texte", 30000) }), fd); if (p.state) return p.state;
  const { id: cid, ...d } = p.data;
  if (cid) { if (!(await db.update(campaigns).set(d).where(and(eq(campaigns.id, cid), eq(campaigns.status, "draft"))).returning()).length) return { message: "Cette lettre est déjà partie." }; revalidatePath("/admin", "layout"); return done("Brouillon enregistré."); }
  const [n] = await db.insert(campaigns).values(d).returning(); await audit(u.id, "Lettre créée", d.subject); redirect(`/admin/newsletter/${n!.id}`);
}
const letter = (md: string) => markdown(md).replace(/(src|href)="\//g, `$1="${SITE_URL}/`).replace(/<img /g, '<img style="max-width:100%;height:auto" ');
export async function testCampaign(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requirePermission("newsletter"), [c] = await db.select().from(campaigns).where(eq(campaigns.id, id.parse(fd.get("id")))); if (!c) return { message: "Lettre introuvable." };
  return (await newsletterMail(u.email, "test", `[Test] ${c.subject}`, letter(c.body))) ? done("Test envoyé à votre adresse.") : { message: "L'envoi d'emails n'est pas configuré ou a échoué : voir Emails." };
}
/** Un lot par appel ; l'interface relance jusqu'à la fin. */
export async function sendBatch(cid: number): Promise<{ error?: string; sent: number; failed: number; done: boolean }> {
  const u = await requirePermission("newsletter"); id.parse(cid);
  if (!emailReady()) return { error: "L'envoi d'emails n'est pas configuré.", sent: 0, failed: 0, done: true };
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(campaigns).where(eq(campaigns.id, cid)).for("update", { skipLocked: true });
    if (!c || c.status === "sent") return { error: c ? undefined : "Un envoi est déjà en cours.", sent: c?.sent ?? 0, failed: c?.failed ?? 0, done: true };
    if (c.status === "draft") await audit(u.id, "Lettre envoyée", c.subject);
    const batch = await tx.select().from(subscribers).where(and(eq(subscribers.status, "confirmed"), gt(subscribers.id, c.cursor))).orderBy(subscribers.id).limit(10);
    const res = await Promise.all(batch.map((s) => newsletterMail(s.email, s.token, c.subject, letter(c.body))));
    const ok = res.filter(Boolean).length, next = { sent: c.sent + ok, failed: c.failed + res.length - ok, cursor: batch.at(-1)?.id ?? c.cursor, status: batch.length < 10 ? "sent" : "sending" };
    await tx.update(campaigns).set(next).where(eq(campaigns.id, cid));
    return { sent: next.sent, failed: next.failed, done: next.status === "sent" };
  });
}
