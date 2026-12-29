import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { db, emailLog, type Order, type OrderItem } from "@/db";
import { IS_PRODUCTION, SITE_URL } from "./env";
import { euro } from "./money";

export const emailReady = () => Boolean(process.env.SMTP_URL && process.env.EMAIL_FROM);
let transport: Transporter | null = null;
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function layout(title: string, body: string, foot = "") {
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#f4f0e7;color:#14120f;font-family:'Gill Sans',Optima,Candara,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:48px 20px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;text-align:left">
<tr><td style="letter-spacing:.3em;font-size:14px;padding-bottom:48px">MAISON ATLAS</td></tr>
<tr><td style="font-size:28px;line-height:1.25;font-weight:300;padding-bottom:24px">${title}</td></tr>
<tr><td style="font-size:16px;line-height:1.65">${body}</td></tr>
<tr><td style="padding-top:48px;font-size:13px;color:#6b655b;line-height:1.6">${foot || "The world, captured in a fragrance."}</td></tr>
</table></td></tr></table></body></html>`;
}
const button = (href: string, label: string) => `<p style="padding:20px 0"><a href="${href}" style="display:inline-block;background:#14120f;color:#f4f0e7;text-decoration:none;padding:15px 28px">${label}</a></p>`;

type Mail = { to: string; subject: string; title: string; body: string; foot?: string; secret?: boolean };
/** Envoie et consigne. N'interrompt jamais une commande : en cas d'échec, le statut est visible dans l'administration. */
export async function sendMail(m: Mail) {
  const html = layout(m.title, m.body, m.foot);
  let status = "not_configured", error: string | null = null;
  if (emailReady()) {
    try {
      transport ??= nodemailer.createTransport(process.env.SMTP_URL);
      await transport.sendMail({ from: process.env.EMAIL_FROM, to: m.to, subject: m.subject, html });
      status = "sent";
    } catch (e) { status = "failed"; error = e instanceof Error ? e.message : String(e); }
  } else if (!IS_PRODUCTION && m.secret) console.info(`[email non envoyé] ${m.to} — ${m.subject}\n${m.body.match(/href="([^"]+)"/)?.[1] ?? ""}`);
  await db.insert(emailLog).values({ to: m.to, subject: m.subject, html: m.secret ? "Contenu masqué : cet email contient un lien personnel." : html, status, error });
  return status === "sent";
}

export const orderUrl = (o: Pick<Order, "number" | "accessToken">) => `${SITE_URL}/commande/${o.number}?cle=${o.accessToken}`;
const lines = (items: OrderItem[]) => items.map((i) => `<tr><td style="padding:12px 0;border-top:1px solid #dcd3c2">${esc(i.name)}, ${esc(i.variantLabel)} × ${i.quantity}</td><td align="right" style="padding:12px 0;border-top:1px solid #dcd3c2">${euro(i.unitCents * i.quantity)}</td></tr>`).join("");
const row = (a: string, b: string) => `<tr><td style="padding:6px 0">${a}</td><td align="right">${b}</td></tr>`;

export function orderPaidMail(o: Order, items: OrderItem[]) {
  const a = o.address;
  return sendMail({
    to: o.email, subject: `Commande ${o.number} confirmée`, title: `Merci, ${esc(a.firstName)}.`,
    body: `${o.livemode ? "" : `<p style="background:#e8dcc2;padding:12px"><strong>Commande de test.</strong> Aucun montant n'a été débité, rien ne sera expédié.</p>`}
<p>Votre paiement est accepté et votre commande <strong>${o.number}</strong> est enregistrée.</p>
<table role="presentation" width="100%">${lines(items)}${row("Sous-total", euro(o.subtotalCents))}${o.discountCents ? row(`Code ${esc(o.promoCode ?? "")}`, `−${euro(o.discountCents)}`) : ""}${row(esc(o.shippingName), o.shippingCents ? euro(o.shippingCents) : "Offerte")}${row("<strong>Total</strong>", `<strong>${euro(o.totalCents)}</strong>`)}</table>
<p>${esc(a.firstName)} ${esc(a.lastName)}<br>${esc(a.line1)}${a.line2 ? `<br>${esc(a.line2)}` : ""}<br>${esc(a.postalCode)} ${esc(a.city)}, ${esc(a.country)}</p>${button(orderUrl(o), "Suivre ma commande")}`,
  });
}
export const orderShippedMail = (o: Order) => sendMail({ to: o.email, subject: `Commande ${o.number} expédiée`, title: "Votre commande est en route.", body: `<p>La commande <strong>${o.number}</strong> vient de partir.${o.tracking ? ` Numéro de suivi : <strong>${esc(o.tracking)}</strong>.` : ""}</p>${button(orderUrl(o), "Voir la commande")}` });
export const orderRefundedMail = (o: Order) => sendMail({ to: o.email, subject: `Commande ${o.number} remboursée`, title: "Votre remboursement est lancé.", body: `<p>Nous avons remboursé ${euro(o.totalCents)} pour la commande <strong>${o.number}</strong>, sur le moyen de paiement utilisé. Le délai d'affichage dépend de votre banque.</p>` });
export const resetMail = (to: string, t: string) => sendMail({ to, secret: true, subject: "Choisir un nouveau mot de passe", title: "Choisir un nouveau mot de passe", body: `<p>Ce lien est valable une heure et ne sert qu'une fois.</p>${button(`${SITE_URL}/compte/nouveau-mot-de-passe?cle=${t}`, "Choisir un mot de passe")}<p>Vous n'avez rien demandé ? Ignorez ce message, votre mot de passe reste inchangé.</p>` });
export const confirmMail = (to: string, t: string) => sendMail({ to, secret: true, subject: "Confirmez votre inscription", title: "Plus qu'un geste.", body: `<p>Confirmez votre adresse pour recevoir la lettre MAISON ATLAS.</p>${button(`${SITE_URL}/newsletter/confirmer?cle=${t}`, "Confirmer mon inscription")}<p>Sans confirmation, vous ne recevrez rien.</p>` });
export const newsletterMail = (to: string, t: string, subject: string, html: string) => sendMail({ to, secret: true, subject, title: esc(subject), body: html, foot: `Vous recevez cette lettre car vous vous êtes inscrit·e sur maison-atlas. <a href="${SITE_URL}/newsletter/desinscription?cle=${t}" style="color:#6b655b">Se désinscrire</a>` });
