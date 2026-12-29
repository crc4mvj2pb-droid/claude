import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import Stripe from "stripe";

// Navigateur simulé : chaque « client » a son propre bocal à cookies.
type Jar = Map<string, string>;
const h = vi.hoisted(() => ({ jar: new Map<string, string>(), pending: [] as Promise<unknown>[] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (h.jar.has(k) ? { value: h.jar.get(k) } : undefined), set: (k: string, v: string) => h.jar.set(k, v), delete: (k: string) => h.jar.delete(k) }) }));
vi.mock("next/server", async (o) => ({ ...(await o<object>()), after: (f: () => Promise<unknown>) => { h.pending.push(f()); } }));

process.env.DATA_DIR = "memory";
Object.assign(process.env, { STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_test", STRIPE_PRICE_HOME_MONTHLY: "price_home_m", STRIPE_PRICE_PRO_YEARLY: "price_pro_y" });
const auth = await import("../src/app/api/auth/[action]/route"), projects = await import("../src/app/api/projects/route"), one = await import("../src/app/api/projects/[id]/route"), exp = await import("../src/app/api/projects/[id]/export/route"), renders = await import("../src/app/api/projects/[id]/renders/route"), assets = await import("../src/app/api/assets/[id]/route"), hook = await import("../src/app/api/stripe/route");
const { getDb, t } = await import("../src/server/db"), { balance, spend } = await import("../src/server/credits"), { claim, reapStale } = await import("../src/server/jobs"), { eq } = await import("drizzle-orm"), { planSvg } = await import("../src/engine/plan-svg"), { sample } = await import("../src/engine/samples"), { nextPath } = await import("../src/lib/next-path");

let ip = 1;
const as = (jar: Jar) => { h.jar = jar; };
const req = (url: string, init: RequestInit & { json?: unknown } = {}) => new Request(`http://localhost:3000${url}`, { method: init.json !== undefined || init.body ? "POST" : "GET", ...init, headers: { host: "localhost:3000", "x-forwarded-for": `10.0.0.${ip}`, ...(init.json !== undefined ? { "content-type": "application/json" } : {}), ...(init.headers as object) }, body: init.json !== undefined ? JSON.stringify(init.json) : init.body });
const P = <T extends object>(v: T) => ({ params: Promise.resolve(v) }), J = async (r: Response) => [r.status, await r.json()] as [number, Record<string, any>]; // eslint-disable-line @typescript-eslint/no-explicit-any
const act = (action: string, json: unknown) => auth.POST(req(`/api/auth/${action}`, { json }), P({ action })).then(J);
const settle = async () => { while (h.pending.length) await h.pending.shift(); };
let png: Buffer;
beforeAll(async () => { png = await sharp(Buffer.from(planSvg(sample("horizon")!.model, 0).svg)).flatten({ background: "#fff" }).png().toBuffer(); await getDb(); });
afterEach(() => { ip++; });
const form = (file: Buffer, name = "plan.png") => { const f = new FormData(), b = new File([new Uint8Array(file)], name); f.set("source", b); f.set("meta", JSON.stringify({ name: "Maison test", style: "contemporain", widthMeters: 17.3, pages: [{ role: "level", level: 0 }] })); f.append("page", b); return f; };
const upload = async (file = png) => { const r = await J(await projects.POST(req("/api/projects", { body: form(file) }), undefined)); await settle(); return r; };
const get = (id: string) => one.GET(req(`/api/projects/${id}`), P({ id })).then(J);
const user = async (email: string) => (await (await getDb()).select().from(t.users).where(eq(t.users.email, email)))[0];

describe("API", () => {
  const alice: Jar = new Map(), eve: Jar = new Map(); let project = "";
  it("un visiteur importe un plan, un crédit est dépensé, le modèle est à l'échelle", async () => {
    as(alice); const [s, b] = await upload(); expect(s).toBe(200); project = b.id;
    const [, d] = await get(project); expect(d.status).toBe("ready"); expect(d.engine).toBe("geometry"); expect(d.jobs[0].status).toBe("done");
    const [row] = await (await getDb()).select().from(t.projects).where(eq(t.projects.id, project));
    expect(row.model!.levels[0].rooms.length).toBeGreaterThanOrEqual(5); expect(await balance(await getDb(), row.userId)).toBe(2);
  });
  it("le compte récupère les projets du visiteur ; mauvais mot de passe refusé", async () => {
    as(alice); expect((await act("sign-up", { email: "Alice@Example.com ", password: "motdepasse-long", name: "Alice" }))[0]).toBe(200);
    expect((await get(project))[0]).toBe(200);
    as(new Map()); expect((await act("sign-in", { email: "alice@example.com", password: "non" }))[0]).toBe(401);
    expect((await act("sign-in", { email: "alice@example.com", password: "motdepasse-long" }))[0]).toBe(200); expect((await get(project))[0]).toBe(200);
    expect((await act("sign-up", { email: "alice@example.com", password: "motdepasse-long", name: "x" }))[0]).toBe(409);
  });
  it("un autre compte n'accède à rien", async () => {
    as(eve); await act("sign-up", { email: "eve@example.com", password: "motdepasse-long", name: "Eve" });
    const c = P({ id: project }); expect((await get(project))[0]).toBe(404);
    expect((await exp.GET(req(`/api/projects/${project}/export?format=svg`), c)).status).toBe(404);
    expect((await one.DELETE(req(`/api/projects/${project}`, { method: "DELETE" }), c)).status).toBe(404);
    const [a] = await (await getDb()).select().from(t.assets).where(eq(t.assets.projectId, project)); expect((await assets.GET(req(`/api/assets/${a.id}`), P({ id: a.id }))).status).toBe(404);
  });
  it("enregistre, refuse une révision dépassée et un modèle invalide", async () => {
    as(alice); const [row] = await (await getDb()).select().from(t.projects).where(eq(t.projects.id, project));
    const patch = (json: unknown) => one.PATCH(req(`/api/projects/${project}`, { json, method: "PATCH" }), P({ id: project })).then(J);
    expect((await patch({ model: row.model, revision: row.revision }))[1].revision).toBe(row.revision + 1);
    expect((await patch({ model: row.model, revision: row.revision }))[0]).toBe(409);
    expect((await patch({ model: { levels: [] }, revision: row.revision + 1 }))[0]).toBe(400);
  });
  it("les exports suivent la formule", async () => {
    as(alice); const go = (f: string) => exp.GET(req(`/api/projects/${project}/export?format=${f}`), P({ id: project }));
    expect((await go("svg")).status).toBe(200); expect((await go("glb")).status).toBe(402);
    const u = await user("alice@example.com"), db = await getDb(); await db.update(t.users).set({ plan: "pro" }).where(eq(t.users.id, u.id));
    for (const f of ["glb", "obj", "stl", "dxf"]) { const r = await go(f); expect(r.status).toBe(200); expect((await r.arrayBuffer()).byteLength).toBeGreaterThan(1000); }
    await db.update(t.users).set({ planEndsAt: new Date(Date.now() - 1000) }).where(eq(t.users.id, u.id)); expect((await go("glb")).status).toBe(402);
    await db.update(t.users).set({ plan: "free", planEndsAt: null }).where(eq(t.users.id, u.id));
  });
  it("un rendu gratuit est réduit et marqué", async () => {
    as(alice); const img = await sharp({ create: { width: 1920, height: 1280, channels: 3, background: "#246" } }).png().toBuffer();
    const [s, r] = await J(await renders.POST(req(`/api/projects/${project}/renders`, { body: new Uint8Array(img), headers: { "content-type": "image/png" } }), P({ id: project })));
    expect(s).toBe(200); expect(r.width).toBe(1280);
    const out = await sharp(Buffer.from(await (await assets.GET(req(`/api/assets/${r.id}`), P({ id: r.id }))).arrayBuffer())).stats(); expect(out.channels[0].max).toBeGreaterThan(200);
    const [c] = await J(await renders.POST(req(`/api/projects/${project}/renders`, { json: { camera: { pos: [0, 0, 0], target: [1, 1, 1], lens: 28, level: false }, hour: 12, ratio: 1.5 } }), P({ id: project }))); expect(c).toBe(503);
  });
  it("une analyse impossible rend le crédit et explique pourquoi", async () => {
    as(new Map()); const blank = await sharp({ create: { width: 900, height: 700, channels: 3, background: "#fff" } }).png().toBuffer();
    const [, b] = await upload(blank), [, d] = await get(b.id); expect(d.status).toBe("failed"); expect(d.jobs[0].error.length).toBeGreaterThan(20);
    const [row] = await (await getDb()).select().from(t.projects).where(eq(t.projects.id, b.id)); expect(await balance(await getDb(), row.userId)).toBe(3);
  });
  it("refuse un faux fichier, une origine étrangère et un quota dépassé", async () => {
    as(new Map()); expect((await upload(Buffer.from("<html>pas une image</html>")))[0]).toBe(415);
    expect((await projects.POST(req("/api/projects", { json: { sample: "patio" }, headers: { origin: "https://pirate.example" } }), undefined)).status).toBe(403);
    const mk = () => projects.POST(req("/api/projects", { json: { sample: "patio" } }), undefined).then((r) => r.status); expect(await mk()).toBe(200); expect(await mk()).toBe(200); expect(await mk()).toBe(402);
  });
  it("deux dépenses simultanées ne passent pas sous zéro", async () => {
    const db = await getDb(), u = await user("eve@example.com");
    const r = await Promise.allSettled(Array.from({ length: 6 }, (_, i) => db.transaction((tx) => spend(tx, u.id, 1, "test", `s${i}`))));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(3); expect(await balance(db, u.id)).toBe(0);
  });
  it("un traitement interrompu est remboursé une seule fois", async () => {
    const db = await getDb(), u = await user("eve@example.com"), [p] = await db.insert(t.projects).values({ userId: u.id, name: "x", status: "analyzing" }).returning();
    const [j] = await db.insert(t.jobs).values({ userId: u.id, projectId: p.id, type: "analysis", cost: 1 }).returning(); expect((await claim(j.id))!.id).toBe(j.id); expect(await claim(j.id)).toBeNull();
    await db.update(t.jobs).set({ heartbeatAt: new Date(Date.now() - 600e3) }).where(eq(t.jobs.id, j.id)); await reapStale(); await reapStale(); expect(await balance(db, u.id)).toBe(1);
  });
  it("Stripe : signature exigée, crédits accordés une fois, formule suivie", async () => {
    const db = await getDb(), u = await user("eve@example.com"), before = await balance(db, u.id); await db.update(t.users).set({ stripeCustomerId: "cus_e" }).where(eq(t.users.id, u.id));
    const send = (type: string, object: object, id: string, secret = "whsec_test") => { const body = JSON.stringify({ id, object: "event", type, data: { object } }); return hook.POST(req("/api/stripe", { body, headers: { "stripe-signature": new Stripe("sk_test_x").webhooks.generateTestHeaderString({ payload: body, secret }) } }), undefined).then((r) => r.status); };
    const pack = { id: "cs_1", mode: "payment", payment_status: "paid", customer: "cus_e", metadata: { userId: u.id, item: "pack10" } };
    expect(await send("checkout.session.completed", pack, "evt_0", "whsec_faux")).toBe(400); expect(await balance(db, u.id)).toBe(before);
    expect(await send("checkout.session.completed", pack, "evt_1")).toBe(200); expect(await send("checkout.session.completed", pack, "evt_1")).toBe(200); expect(await balance(db, u.id)).toBe(before + 10);
    const sub = { id: "sub_1", customer: "cus_e", status: "active", cancel_at_period_end: false, items: { data: [{ price: { id: "price_home_m" }, current_period_end: 2e9 }] } };
    expect(await send("customer.subscription.created", sub, "evt_2")).toBe(200); expect((await user("eve@example.com")).plan).toBe("home");
    expect(await send("invoice.paid", { id: "in_1", billing_reason: "subscription_create", customer: "cus_e", lines: { data: [{ period: { start: 0, end: 30 * 86400 }, pricing: { price_details: { price: "price_home_m" } } }] } }, "evt_3")).toBe(200); expect(await balance(db, u.id)).toBe(before + 25);
    expect(await send("customer.subscription.deleted", { ...sub, status: "canceled" }, "evt_4")).toBe(200); expect((await user("eve@example.com")).plan).toBe("free");
  });
  it("supprimer un projet puis le compte efface tout", async () => {
    as(alice); expect((await one.DELETE(req(`/api/projects/${project}`, { method: "DELETE" }), P({ id: project }))).status).toBe(200); expect((await get(project))[0]).toBe(404);
    expect((await act("delete-account", { current: "faux" }))[0]).toBe(400); expect((await act("delete-account", { current: "motdepasse-long" }))[0]).toBe(200); expect(await user("alice@example.com")).toBeUndefined();
  });
  it("la redirection après connexion reste interne", () => { for (const v of ["https://x.fr", "//x.fr", "/\\x.fr", undefined]) expect(nextPath(v)).toBe("/espace"); expect(nextPath("/projet/a-b")).toBe("/projet/a-b"); });
  it("recolle un envoi arrivé en morceaux, puis efface les morceaux", async () => {
    const up = await import("../src/app/api/uploads/route"), jar: Jar = new Map(); as(jar);
    const r = new Response(form(png)), type = r.headers.get("content-type")!, all = Buffer.from(await r.arrayBuffer()), cut = Math.ceil(all.length / 3), ids: string[] = [];
    for (let i = 0; i < all.length; i += cut) ids.push((await J(await up.POST(req("/api/uploads", { body: new Uint8Array(all.subarray(i, i + cut)) }), undefined)))[1].id);
    const go = () => projects.POST(req("/api/projects", { method: "POST", headers: { "x-upload-parts": ids.join(","), "x-upload-type": type } }), undefined).then(J);
    as(new Map()); expect((await go())[0]).toBe(401);
    as(jar); const [st, d] = await go(); await settle();
    expect(st).toBe(200); expect((await get(d.id))[1].status).toBe("ready");
    expect(await (await getDb()).select().from(t.assets).where(eq(t.assets.kind, "upload"))).toHaveLength(0);
    expect((await go())[0]).toBe(404);
  });
});
