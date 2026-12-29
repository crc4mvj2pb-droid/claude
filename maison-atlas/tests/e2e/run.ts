/** Parcours complets dans un vrai navigateur, sur une base dédiée. Prérequis : npm run build, TEST_DATABASE_URL (base jetable, vidée à chaque lancement). */
import "../../scripts/env.ts";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import postgres from "postgres";
import { fauxSmtp, fauxStripe } from "./faux-services.ts";
type Page = import("playwright-core").Page; type Ctx = import("playwright-core").BrowserContext;
const { chromium } = createRequire(import.meta.url)("playwright-core") as typeof import("playwright-core");

const DBURL = process.env.TEST_DATABASE_URL ?? "postgres://atlas:atlas@localhost:5432/atlas_test", PORT = 3100, SITE = `http://localhost:${PORT}`;
if (!/test/.test(new URL(DBURL).pathname)) throw new Error("Refus : le nom de la base de test doit contenir « test ».");
const env = { ...process.env, DATABASE_URL: DBURL, SITE_URL: SITE, APP_ENV: "preview", STRIPE_SECRET_KEY: "sk_test_faux", STRIPE_WEBHOOK_SECRET: "whsec_test_atlas", STRIPE_API_BASE: "http://localhost:4242", SMTP_URL: "smtp://localhost:2525?ignoreTLS=true", EMAIL_FROM: "MAISON ATLAS <test@example.test>", CRON_SECRET: "cron-test", ADMIN_PASSWORD: "motdepasse-admin-1" };
const sql = postgres(DBURL, { onnotice: () => {}, max: 3 });
await sql.unsafe("drop schema public cascade; create schema public; drop schema if exists drizzle cascade");
const run = (...a: string[]) => execFileSync("node", ["--import", "tsx", ...a], { env, stdio: "pipe" });
run("scripts/migrate.ts"); run("scripts/seed.ts"); run("scripts/create-admin.ts", "admin@example.test");

const stripe = fauxStripe(4242, SITE), smtp = fauxSmtp(2525);
const next = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env, stdio: "pipe" }); let logs = ""; next.stdout.on("data", (d) => { logs += d; }); next.stderr.on("data", (d) => { logs += d; });
for (let i = 0; i < 60 && !(await fetch(`${SITE}/api/health`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
let ok = 0; const ko: string[] = [];
const contexts: Ctx[] = [];
const page = async (opt: Parameters<typeof browser.newContext>[0] = {}) => { const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce", ...opt }); c.setDefaultTimeout(9000); contexts.push(c); const p = await c.newPage(); p.on("pageerror", (e) => ko.push(`Erreur JS sur ${p.url()} : ${e.message}`)); return p; };
const test = async (name: string, f: () => Promise<void>) => { try { await f(); ok++; console.log(`✔ ${name}`); } catch (e) { ko.push(name); console.log(`✖ ${name}\n   ${(e instanceof Error ? e.message : String(e)).slice(0, 700)}`); } };
const see = (p: Page, t: string | RegExp) => p.getByText(t).first().waitFor();
const stock = async (sku: string) => (await sql`select stock from variants where sku = ${sku}`)[0]!.stock as number;
const until = async (f: () => Promise<boolean> | boolean, what: string) => { for (let i = 0; i < 40; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 150)); } throw new Error(`Attendu : ${what}`); };
const add = async (p: Page, slug: string, format = "50 ml") => { await p.goto(`${SITE}/parfums/${slug}`); await p.getByText(format, { exact: true }).first().click(); await p.getByRole("button", { name: /Ajouter au panier/ }).click(); await p.getByRole("link", { name: "Voir le panier" }).waitFor(); };
const fill = async (p: Page, email: string) => { for (const [l, v] of [["Email", email], ["Prénom", "Ana"], ["Nom", "Test"], ["Adresse", "1 rue d'Essai"], ["Code postal", "75001"], ["Ville", "Paris"]] as const) await p.getByLabel(l, { exact: true }).fill(v); await p.getByLabel(/J'accepte/).check(); };
const buy = async (p: Page, email: string) => { await p.goto(`${SITE}/paiement`); await fill(p, email); await p.getByRole("button", { name: /Commander et payer/ }).click(); await p.waitForURL(/localhost:4242\/pay/); };
const login = async (p: Page, email: string, pw: string) => { await p.goto(`${SITE}/compte/connexion`); await p.getByLabel("Email").fill(email); await p.getByLabel("Mot de passe").fill(pw); await p.getByRole("button", { name: "Se connecter" }).click(); await p.waitForURL((u) => !u.pathname.includes("connexion")); };

const achat = async () => {
  const p = await page(); await sql`insert into promo_codes (code, type, value, max_uses) values ('ATLAS10', 'percent', 10, 1)`;
  await test("panier : ajout, quantité, retrait, persistance", async () => {
    await add(p, "paris"); await add(p, "tokyo", "100 ml"); await p.goto(`${SITE}/panier`);
    await p.getByRole("group", { name: /Quantité, Paris/ }).getByLabel("Augmenter").click(); await see(p, /^335\s€$/);
    await p.getByRole("button", { name: /Retirer Tokyo/ }).click(); await p.getByRole("button", { name: /Retirer Tokyo/ }).waitFor({ state: "detached" }); await p.reload(); await see(p, /^190\s€$/);
  });
  await test("code promo : refus puis acceptation", async () => {
    await p.getByLabel("Code promotionnel").fill("FAUX"); await p.getByRole("button", { name: "Appliquer" }).click(); await see(p, "Ce code n'est pas valable.");
    await p.getByLabel("Code promotionnel").fill("atlas10"); await p.getByRole("button", { name: "Appliquer" }).click(); await see(p, "Code ATLAS10 appliqué"); await see(p, /^171\s€$/);
  });
  await test("commande : champs vérifiés, saisie conservée, frais selon le pays", async () => {
    await p.goto(`${SITE}/paiement`); await p.getByLabel("Prénom").fill("Ana"); await p.getByRole("button", { name: /Commander et payer/ }).click(); await see(p, /Saisissez une adresse email valide/); assert.equal(await p.getByLabel("Prénom").inputValue(), "Ana");
    await p.getByLabel("Pays").selectOption("DE"); await see(p, /^6,90\s€$/); await p.getByLabel("Pays").selectOption("BE"); await see(p, /Commander et payer 171\s€/); await p.getByLabel("Pays").selectOption("FR"); await see(p, /Commander et payer 171\s€/);
  });
  let number = "";
  await test("paiement : total Stripe exact, stock réservé, confirmation, panier vidé, email", async () => {
    const before = await stock("MA-001-50"); await buy(p, "ana@example.test"); assert.equal(await p.locator("#total").textContent(), "17100"); assert.equal(await stock("MA-001-50"), before - 2);
    await p.click("#payer"); await see(p, "Merci, Ana."); await see(p, /Commande de test/); number = new URL(p.url()).pathname.split("/").pop()!;
    assert.equal(await stock("MA-001-50"), before - 2); await until(() => smtp.mails.some((m) => m.includes("ana@example.test") && m.includes(number)), "email de confirmation");
    await p.goto(`${SITE}/panier`); await see(p, /Votre panier est vide/); assert.equal((await sql`select uses from promo_codes where code='ATLAS10'`)[0]!.uses, 1);
  });
  await test("page de commande : inaccessible sans la clé", async () => { const q = await page(); assert.equal((await q.goto(`${SITE}/commande/${number}`))!.status(), 404); assert.equal((await q.goto(`${SITE}/commande/${number}?cle=faux`))!.status(), 404); });
  await test("webhook : signature exigée, rejeu sans effet", async () => {
    const s = [...stripe.sessions.values()][0]!, n = smtp.mails.length, before = await stock("MA-001-50");
    assert.equal((await stripe.emit("checkout.session.completed", s, "whsec_pirate")).status, 400); assert.equal((await stripe.emit("checkout.session.completed", s)).status, 200); assert.equal((await stripe.emit("checkout.session.expired", s)).status, 200);
    assert.equal(await stock("MA-001-50"), before); assert.equal(smtp.mails.length, n); assert.equal((await sql`select status from orders where number=${number}`)[0]!.status, "paid");
  });
  await test("rétractation : deux étapes, accusé de réception daté", async () => {
    await p.goto(`${SITE}/retractation?commande=${number}`); await p.getByLabel("Nom", { exact: true }).fill("Ana Test"); await p.getByLabel("Email", { exact: true }).fill("ana@example.test"); await p.getByRole("button", { name: "Continuer" }).click(); assert.equal((await sql`select 1 from messages where subject like 'RÉTRACTATION%'`).length, 0);
    await p.getByRole("button", { name: "Confirmer la rétractation" }).click(); await see(p, /est enregistrée/); assert.equal((await sql`select 1 from messages where subject like ${"%" + number}`).length, 1); assert.ok(smtp.mails.some((m) => /R=C3=A9tractation|Rétractation|rétractation/.test(m) && m.includes(number) && m.includes("heure de Paris")));
  });
  return number;
};
const incidents = async () => {
  const p = await page();
  await test("trouver mon parfum : trois réponses, un résultat, ajout au panier", async () => {
    const q = await page(); await q.goto(`${SITE}/trouver?heure=matin`); await see(q, "Question 2 sur 3");
    await q.getByRole("button", { name: "Un pétale" }).click(); await q.getByRole("button", { name: "Une douceur" }).click(); await q.locator('[data-result="tokyo"]').waitFor();
    await q.getByRole("button", { name: /^Ajouter 50 ml/ }).click(); await q.locator("[data-count]").first().waitFor(); assert.equal(await q.locator("[data-count]").first().textContent(), "1"); await q.context().close();
  });
  await test("retour en arrière : panier intact, ancien stock rendu, nouvelle session", async () => {
    await add(p, "london"); const b = await stock("MA-002-50"); await buy(p, "leo@example.test"); await p.click("#retour"); await see(p, /Rien n'a été débité/); await fill(p, "leo@example.test"); await p.getByRole("button", { name: /Commander et payer/ }).click(); await p.waitForURL(/localhost:4242/); assert.equal(await stock("MA-002-50"), b - 1);
  });
  await test("webhook perdu : la page de retour interroge Stripe et confirme", async () => { await p.click("#muet"); await see(p, "Merci, Ana."); });
  await test("session expirée : stock rendu", async () => { await add(p, "rome"); const b = await stock("MA-003-50"); await buy(p, "leo@example.test"); assert.equal(await stock("MA-003-50"), b - 1); const s = [...stripe.sessions.values()].at(-1)!; const [o] = await sql`select id from orders where id=${s.metadata.order_id!}`; assert.ok(o); await stripe.emit("checkout.session.expired", s); assert.equal(await stock("MA-003-50"), b); });
  await test("dernier flacon : une seule des deux commandes passe", async () => {
    await sql`update variants set stock=1 where sku='MA-004-50'`; const [a, b] = [await page(), await page()]; await add(a, "tokyo"); await add(b, "tokyo");
    for (const x of [a, b]) { await x.goto(`${SITE}/paiement`); await fill(x, "duo@example.test"); }
    await Promise.all([a, b].map((x) => x.getByRole("button", { name: /Commander et payer/ }).click())); await until(async () => [a, b].filter((x) => x.url().includes("4242")).length === 1, "un seul paiement ouvert");
    const lost = a.url().includes("4242") ? b : a; await see(lost, /épuisé/i); assert.equal(await stock("MA-004-50"), 0);
  });
  await test("prix modifié pendant l'achat : paiement refusé, pas de surprise", async () => { const x = await page(); await add(x, "mexico"); await x.goto(`${SITE}/paiement`); await fill(x, "prix@example.test"); await sql`update variants set price_cents=9900 where sku='MA-005-50'`; await x.getByRole("button", { name: /Commander et payer/ }).click(); await see(x, /Un prix a changé/); assert.ok(x.url().startsWith(SITE)); });
  await test("Stripe en panne : message clair, stock rendu", async () => { const x = await page(); await add(x, "new-york"); const b = await stock("MA-006-50"); await x.goto(`${SITE}/paiement`); await fill(x, "panne@example.test"); stripe.setDown(true); await x.getByRole("button", { name: /Commander et payer/ }).click(); await see(x, /Le service de paiement ne répond pas/); stripe.setDown(false); assert.equal(await stock("MA-006-50"), b); });
  await test("tâche planifiée : protégée, libère les commandes abandonnées", async () => {
    assert.equal((await fetch(`${SITE}/api/cron/reconcile`)).status, 401); await sql`update orders set created_at = now() - interval '2 hours', stripe_session_id = null where status='pending'`;
    const r = await (await fetch(`${SITE}/api/cron/reconcile`, { headers: { authorization: "Bearer cron-test" } })).json(); assert.ok(r.checked >= 1); assert.equal(r.stillPending, 0);
  });
};
const compte = async () => {
  const p = await page();
  await test("compte : inscription, profil, commandes, export", async () => {
    await p.goto(`${SITE}/compte`); await p.waitForURL(/connexion/); await p.goto(`${SITE}/compte/inscription`); for (const [l, v] of [["Prénom", "Mia"], ["Nom", "Essai"], ["Email", "mia@example.test"], ["Mot de passe", "ma-phrase-1"]] as const) await p.getByLabel(l, { exact: true }).fill(v);
    await p.getByRole("button", { name: "Créer mon compte" }).click(); await see(p, "Bonjour Mia"); await p.getByLabel("Prénom").fill("Maya"); await p.getByRole("button", { name: "Enregistrer" }).click(); await see(p, "Vos informations sont enregistrées.");
    const d = await p.evaluate(async () => (await fetch("/compte/export")).text()); assert.ok(d.includes("Maya") && !d.includes("scrypt"));
  });
  await test("compte client : aucune porte vers l'administration", async () => { for (const x of ["", "/commandes", "/equipe", "/newsletter/export"]) { await p.goto(`${SITE}/admin${x}`); assert.equal(new URL(p.url()).pathname, "/compte"); } });
  await test("mot de passe oublié : lien à usage unique", async () => {
    await p.getByRole("button", { name: "Se déconnecter" }).click(); await p.waitForURL(`${SITE}/`); await p.goto(`${SITE}/compte/mot-de-passe-oublie`); await p.getByLabel("Email").fill("mia@example.test"); await p.getByRole("button", { name: "Envoyer le lien" }).click(); await see(p, /Si un compte existe/);
    const link = () => smtp.mails.findLast((m) => m.includes("nouveau-mot-de-passe"))?.match(/href="([^"]*nouveau-mot-de-passe[^"]*)"/)?.[1]; await until(() => Boolean(link()), "email de réinitialisation"); await p.goto(link()!);
    await p.getByLabel("Nouveau mot de passe").fill("ma-phrase-2"); await p.getByRole("button", { name: "Enregistrer" }).click(); await see(p, "Bonjour Maya"); const q = await page(); await q.goto(link()!); await q.getByLabel("Nouveau mot de passe").fill("ma-phrase-3"); await q.getByRole("button", { name: "Enregistrer" }).click(); await see(q, /a expiré ou a déjà servi/);
  });
  await test("compte : suppression", async () => { await p.getByText("Supprimer mon compte").click(); await p.locator("details form").getByLabel("Mot de passe actuel").fill("ma-phrase-2"); await p.getByRole("button", { name: "Supprimer définitivement" }).click(); await p.waitForURL(/supprime/); assert.equal((await sql`select 1 from users where email='mia@example.test'`).length, 0); });
  await test("newsletter : double validation et désinscription", async () => {
    await p.goto(SITE); await p.getByLabel(/email/i).last().fill("lettre@example.test"); await p.getByRole("button", { name: "S'inscrire" }).click(); await see(p, /Un email de confirmation/); const st = async () => (await sql`select status, token from subscribers where email='lettre@example.test'`)[0]!; assert.equal((await st()).status, "pending");
    const link = smtp.mails.findLast((m) => m.includes("newsletter/confirmer"))!.match(/href="([^"]*confirmer[^"]*)"/)![1]!; await p.goto(link); assert.equal((await st()).status, "pending"); await p.getByRole("button", { name: "Confirmer" }).click(); await see(p, /C'est confirmé/); assert.equal((await st()).status, "confirmed");
  });
  await test("contact : message reçu", async () => { await p.goto(`${SITE}/contact`); for (const [l, v] of [["Nom", "Zoé"], ["Email", "zoe@example.test"], ["Sujet", "Question"], ["Message", "Bonjour, une question sur Rome."]] as const) await p.getByLabel(l, { exact: true }).fill(v); await p.getByRole("button", { name: "Envoyer" }).click(); await see(p, /bien arrivé/); });
};
const admin = async (number: string) => {
  const p = await page(); await login(p, "admin@example.test", "motdepasse-admin-1");
  await test("admin : toutes les pages s'ouvrent", async () => { for (const x of ["", "/commandes", "/clients", "/messages", "/parfums", "/promotions", "/livraison", "/accueil", "/journal", "/journal/nouveau", "/medias", "/newsletter", "/newsletter/nouveau", "/boutique", "/entreprise", "/textes", "/emails", "/equipe"]) { const r = await p.goto(`${SITE}/admin${x}`); assert.equal(r!.status(), 200, x); assert.equal(new URL(p.url()).pathname, `/admin${x}`); await p.locator("h1").waitFor(); } });
  await test("admin : prix, stock et textes visibles aussitôt sur le site", async () => {
    await p.goto(`${SITE}/admin/parfums`); await p.getByRole("link", { name: "Rome" }).click(); const f = p.locator("#formats form").first(); await f.getByLabel("Prix").fill("98,50"); await f.getByLabel("Stock").fill("3"); await f.getByRole("button", { name: "Enregistrer" }).click(); await see(p, /Le site est à jour/);
    await p.getByLabel("Slogan").fill("Un jardin d'essai."); await p.getByRole("button", { name: "Enregistrer la fiche" }).click(); await until(async () => (await sql`select tagline from products where slug='rome'`)[0]!.tagline === "Un jardin d'essai.", "slogan enregistré");
    const q = await page(); await q.goto(`${SITE}/parfums/rome`); await see(q, "Un jardin d'essai."); await see(q, /98,50\s€/); await see(q, "Plus que 3 en stock");
  });
  await test("admin : prix non valable refusé avec explication", async () => { await p.goto(`${SITE}/admin/parfums/1`); const f = p.locator("#formats form").first(); await f.getByLabel("Prix").fill("gratuit"); await f.getByRole("button", { name: "Enregistrer" }).click(); await see(p, /Montant attendu/); });
  await test("admin : code promo", async () => { await p.goto(`${SITE}/admin/promotions`); const f = p.locator("form").last(); await f.getByLabel(/^Code/).fill("PORT"); await f.getByLabel("Avantage").selectOption("shipping"); await f.getByRole("button", { name: "Créer le code" }).click(); await until(async () => (await sql`select type from promo_codes where code='PORT'`)[0]?.type === "shipping", "code créé"); });
  await test("admin : image et article publiés, script neutralisé", async () => {
    await p.goto(`${SITE}/admin/medias`); await p.getByLabel(/^Image/).setInputFiles("public/flacons/rome-s.webp"); await p.getByRole("button", { name: "Ajouter l'image" }).click(); await see(p, /Image ajoutée/); const [m] = await sql`select id from media`; assert.equal((await fetch(`${SITE}/media/${m!.id}`)).headers.get("content-type"), "image/webp");
    await p.goto(`${SITE}/admin/journal/nouveau`); for (const [l, v] of [["Titre", "Carnet d'essai"], ["Chapeau", "Un chapeau."], ["Description de l'image", "Flacon"], ["Texte", "## Une partie\n\n<script>window.pirate=1</script>\n\n[lien](javascript:alert(1)) **gras**"]] as const) await p.getByLabel(l, { exact: true }).fill(v);
    await p.getByLabel("Image", { exact: true }).fill(`/media/${m!.id}`); await p.getByLabel("État").selectOption("published"); await p.getByRole("button", { name: "Enregistrer" }).click(); await p.waitForURL(/journal\/\d+/); const q = await page(); await q.goto(`${SITE}/journal/carnet-d-essai`); await see(q, "Une partie"); const h = await q.locator(".prose-atlas").innerHTML(); assert.ok(!/script|javascript/i.test(h), h); await q.goto(`${SITE}/journal`); await see(q, "Carnet d'essai");
  });
  await test("admin : expédition puis remboursement, stock rendu", async () => {
    await p.goto(`${SITE}/admin/commandes?q=${number}`); await p.getByRole("link", { name: number }).click(); await p.getByLabel(/Numéro de suivi/).fill("SUIVI123"); await p.getByRole("button", { name: "Marquer comme expédiée" }).click(); await see(p, /Expédiée\. Passée/); await until(() => smtp.mails.some((m) => m.includes("SUIVI123")), "email d'expédition");
    const b = await stock("MA-001-50"); await p.getByLabel("Recopiez le numéro").fill("MA-FAUX"); await p.getByRole("button", { name: "Rembourser" }).click(); await see(p, /pour confirmer/); assert.equal(stripe.refunds.length, 0);
    await p.getByLabel("Recopiez le numéro").fill(number); await p.getByLabel(/Remettre les flacons/).check(); await p.getByRole("button", { name: "Rembourser" }).click(); await see(p, /Remboursée\. Passée/); assert.equal(stripe.refunds.length, 1); assert.equal(await stock("MA-001-50"), b + 2);
  });
  await test("admin : lettre envoyée une seule fois aux abonnés confirmés", async () => {
    await sql`insert into subscribers (email, token, status) select 'abo'||g||'@example.test', 'jeton-long-de-test-numero-'||g, 'confirmed' from generate_series(1,12) g`; await sql`insert into subscribers (email, token, status) values ('attente@example.test','jeton-long-attente-xxxxxxx','pending')`;
    await p.goto(`${SITE}/admin/newsletter/nouveau`); await p.getByLabel("Objet").fill("Lettre d'essai"); await p.getByLabel("Texte").fill("Bonjour de **Rome**."); await p.getByRole("button", { name: "Enregistrer le brouillon" }).click(); await p.waitForURL(/newsletter\/\d+/); await p.getByLabel(/Envoyer à/).check(); await p.getByRole("button", { name: "Envoyer la lettre" }).click(); await until(async () => (await sql`select status from campaigns`)[0]?.status === "sent", "lettre envoyée");
    const got = smtp.mails.filter((m) => /desinscription/.test(m)); for (let i = 1; i <= 12; i++) assert.equal(got.filter((m) => m.includes(`To: abo${i}@example.test`)).length, 1); assert.ok(!got.some((m) => m.includes("attente@")));
  });
  await test("admin : entreprise, accueil et ouverture bloquée tant que le dossier est incomplet", async () => { await p.goto(`${SITE}/admin/entreprise`); await p.getByLabel("Dénomination sociale").fill("Atlas Essai SAS"); await p.getByRole("button", { name: "Enregistrer" }).first().click(); await see(p, /Le site est à jour/); await p.goto(`${SITE}/mentions-legales`); await see(p, /Atlas Essai SAS/); await see(p, /À COMPLÉTER/); await p.goto(`${SITE}/admin`); await see(p, "Boutique non ouverte"); });
  await test("rôles : le service client ne voit que son périmètre", async () => {
    const c = await page(); await c.goto(`${SITE}/compte/inscription`); for (const [l, v] of [["Prénom", "Sam"], ["Nom", "Aide"], ["Email", "sam@example.test"], ["Mot de passe", "ma-phrase-9"]] as const) await c.getByLabel(l, { exact: true }).fill(v); await c.getByRole("button", { name: "Créer mon compte" }).click(); await see(c, "Bonjour Sam");
    await p.goto(`${SITE}/admin/equipe`); await p.getByLabel("Email du compte").fill("sam@example.test"); await p.getByLabel("Rôle").selectOption("support"); await p.getByRole("button", { name: "Enregistrer le rôle" }).click(); await see(p, /devra se reconnecter/); await login(c, "sam@example.test", "ma-phrase-9");
    assert.equal(new URL(c.url()).pathname, "/admin"); await c.goto(`${SITE}/admin/commandes`); assert.equal(new URL(c.url()).pathname, "/admin/commandes"); assert.equal(await c.getByRole("link", { name: "Textes légaux" }).count(), 0); for (const x of ["parfums", "equipe", "entreprise", "promotions"]) { await c.goto(`${SITE}/admin/${x}`); assert.equal(new URL(c.url()).pathname, "/admin", x); }
  });
};
const vitrine = async () => {
  await test("liens internes : aucun cassé", async () => {
    const p = await page(), seen = new Set(["/"]), queue = ["/"], bad: string[] = [];
    while (queue.length) { const u = queue.shift()!, r = await fetch(SITE + u); if (r.status >= 400) bad.push(`${r.status} ${u}`); if (!/html/.test(r.headers.get("content-type") ?? "")) continue; for (const m of (await r.text()).matchAll(/href="(\/[^"#?]*)/g)) if (!m[1]!.startsWith("/_next") && !seen.has(m[1]!)) { seen.add(m[1]!); queue.push(m[1]!); } }
    assert.deepEqual(bad, []); assert.ok(seen.size > 25, String(seen.size)); void p;
  });
  await test("tactile : le premier toucher révèle, le second ouvre", async () => { const p = await page({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" }); await p.goto(`${SITE}/collection`); const a = p.locator('main a[href="/parfums/london"]'); await a.scrollIntoViewIfNeeded(); await p.waitForTimeout(500); await a.tap(); await p.waitForTimeout(500); assert.equal(await a.getAttribute("data-on"), "true"); assert.equal(new URL(p.url()).pathname, "/collection"); await a.tap(); await p.waitForURL(/parfums\/london/); });
  await test("transition : le flacon passe de la collection à la fiche", async () => { const p = await page({ reducedMotion: "no-preference" }); await p.goto(`${SITE}/collection`); await p.waitForTimeout(400); await p.locator('main a[href="/parfums/paris"]').click(); await p.waitForURL(/parfums\/paris/); await p.waitForFunction(() => { const b = document.querySelector("[data-bottle]"); return b && getComputedStyle(b).visibility === "visible"; }); await p.goBack(); await p.waitForURL(/collection/); await p.locator('main a[href="/parfums/rome"]').click(); await p.waitForURL(/parfums\/rome/); });
  await test("clavier : accès direct au contenu et ouverture d'un parfum", async () => { const p = await page(); await p.goto(`${SITE}/collection`); await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => document.activeElement?.textContent), "Aller au contenu"); await p.locator('main a[href="/parfums/paris"]').focus(); await p.keyboard.press("Enter"); await p.waitForURL(/parfums\/paris/); });
  await test("sécurité : en-têtes, préproduction non indexée", async () => { const r = await fetch(SITE); assert.match(r.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/); assert.equal(r.headers.get("x-content-type-options"), "nosniff"); assert.match(await (await fetch(`${SITE}/robots.txt`)).text(), /Disallow: \//); assert.equal((await fetch(`${SITE}/nulle-part`)).status, 404); });
};
const t0 = Date.now();
try { const [number] = await Promise.all([achat(), vitrine()]); await Promise.all([incidents(), compte()]); await admin(number); }
finally {
  await browser.close(); next.kill(); stripe.close(); smtp.close(); await sql.end();
  const errs = logs.split("\n").filter((l) => /⨯|Error:/.test(l)); if (errs.length) console.log("Journal serveur :\n" + errs.slice(0, 12).join("\n"));
  console.log(`\n${ok} réussis, ${ko.length} en échec, ${Math.round((Date.now() - t0) / 1000)} s`); if (ko.length) console.log(ko.join("\n"));
  console.log("Les pages mises en cache par ce build contiennent des données de test : relancer « npm run build » avant de servir le site.");
  process.exit(ko.length ? 1 : 0);
}
