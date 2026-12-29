/** Faux Stripe et faux SMTP pour les tests. Ils ne remplacent PAS un essai dans le mode test de Stripe avant l'ouverture. */
import { createHmac, randomBytes } from "node:crypto";
import http from "node:http";
import net from "node:net";
type Session = Record<string, unknown> & { id: string; metadata: Record<string, string>; amount_total: number; payment_status: string; status: string; success_url: string; cancel_url: string };
export const SECRET = "whsec_test_atlas";
export function fauxStripe(port: number, site: string) {
  const sessions = new Map<string, Session>(), refunds: string[] = [], coupons = new Map<string, number>();
  let down = false;
  const emit = async (type: string, object: unknown, secret = SECRET, id = `evt_${randomBytes(8).toString("hex")}`) => {
    const body = JSON.stringify({ id, object: "event", type, data: { object } }), t = Math.floor(Date.now() / 1000);
    return fetch(`${site}/api/stripe/webhook`, { method: "POST", body, headers: { "stripe-signature": `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}` } });
  };
  const pay = (s: Session) => { s.payment_status = "paid"; s.status = "complete"; s.payment_intent = `pi_${s.id.slice(8)}`; };
  const server = http.createServer(async (req, res) => {
    let raw = ""; for await (const c of req) raw += c;
    const f = new URLSearchParams(raw), url = new URL(req.url!, "http://x"), json = (o: unknown, c = 200) => { res.writeHead(c, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
    if (url.pathname.startsWith("/pay/")) {
      const s = sessions.get(url.pathname.slice(5))!;
      if (url.searchParams.has("ok")) { pay(s); if (!url.searchParams.has("muet")) await emit("checkout.session.completed", s); res.writeHead(303, { location: s.success_url }); return res.end(); }
      res.writeHead(200, { "content-type": "text/html" }); return res.end(`<h1>Faux Stripe</h1><p id=total>${s.amount_total}</p><a id=payer href="?ok">Payer</a> <a id=muet href="?ok&muet">Payer sans webhook</a> <a id=retour href="${s.cancel_url}">Retour</a>`);
    }
    if (down) return json({ error: { message: "indisponible", type: "invalid_request_error" } }, 400);
    if (url.pathname === "/v1/coupons") { const id = `co_${coupons.size}`; coupons.set(id, Number(f.get("amount_off"))); return json({ id }); }
    if (url.pathname === "/v1/checkout/sessions") {
      const id = `cs_test_${randomBytes(8).toString("hex")}`; let sum = Number(f.get("shipping_options[0][shipping_rate_data][fixed_amount][amount]") ?? 0);
      for (let i = 0; f.has(`line_items[${i}][quantity]`); i++) sum += Number(f.get(`line_items[${i}][quantity]`)) * Number(f.get(`line_items[${i}][price_data][unit_amount]`));
      sum -= coupons.get(f.get("discounts[0][coupon]") ?? "") ?? 0;
      const s: Session = { id, object: "checkout.session", url: `http://localhost:${port}/pay/${id}`, metadata: { order_id: f.get("metadata[order_id]")! }, amount_total: sum, payment_status: "unpaid", status: "open", livemode: false, payment_intent: null, success_url: f.get("success_url")!, cancel_url: f.get("cancel_url")! };
      sessions.set(id, s); return json(s);
    }
    const m = url.pathname.match(/^\/v1\/checkout\/sessions\/(\w+)(\/expire)?$/);
    if (m) { const s = sessions.get(m[1]!)!; if (m[2]) s.status = "expired"; return json(s); }
    if (url.pathname === "/v1/refunds") { refunds.push(f.get("payment_intent")!); return json({ id: "re_1", status: "succeeded" }); }
    json({ error: { message: "inconnu" } }, 404);
  }).listen(port);
  return { sessions, refunds, emit, setDown: (v: boolean) => { down = v; }, close: () => server.close() };
}
export function fauxSmtp(port: number) {
  const mails: string[] = [];
  const server = net.createServer((s) => {
    let data = false, buf = ""; s.write("220 test\r\n"); s.on("error", () => {});
    s.on("data", (d) => {
      buf += d.toString();
      if (data) { const e = buf.indexOf("\r\n.\r\n"); if (e < 0) return; const raw = buf.slice(0, e), [h = "", ...b] = raw.split("\r\n\r\n"), body = b.join("\r\n\r\n"); mails.push(`${h.replace(/\r\n[ \t]/g, "")}\n${/base64/i.test(h) ? Buffer.from(body, "base64").toString() : Buffer.from(body.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_, x: string) => String.fromCharCode(parseInt(x, 16))), "latin1").toString()}`); buf = ""; data = false; s.write("250 ok\r\n"); return; }
      for (let i = buf.indexOf("\r\n"); i >= 0 && !data; i = buf.indexOf("\r\n")) { const l = buf.slice(0, i).toUpperCase(); buf = buf.slice(i + 2); if (l.startsWith("DATA")) { data = true; s.write("354 go\r\n"); } else if (l.startsWith("QUIT")) { s.write("221 bye\r\n"); s.end(); } else s.write("250 ok\r\n"); }
    });
  }).listen(port);
  return { mails, close: () => server.close() };
}
