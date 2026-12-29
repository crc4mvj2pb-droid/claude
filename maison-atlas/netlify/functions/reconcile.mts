/** Toutes les 15 minutes : confirme les paiements dont le webhook s'est perdu, libère le stock des commandes abandonnées. */
export default async () => {
  if (!process.env.STRIPE_SECRET_KEY) return; // sans paiement, rien à vérifier : la base reste en veille
  const site = process.env.SITE_URL ?? process.env.URL;
  const r = await fetch(`${site}/api/cron/reconcile`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  if (!r.ok) throw new Error(`Réconciliation : ${r.status}`);
  console.log(await r.text());
};
export const config = { schedule: "*/15 * * * *" };
