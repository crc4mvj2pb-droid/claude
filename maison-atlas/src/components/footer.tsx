import Link from "next/link";
import { getSettings } from "@/lib/settings";
import { listProducts } from "@/lib/catalog";
import { ConsentButton } from "./consent";

const HELP = [["/faq", "Questions fréquentes"], ["/contact", "Contact"], ["/livraison", "Livraison"], ["/retours", "Retours"], ["/retractation", "Renoncer au contrat ici"], ["/compte", "Compte client"]] as const;
const LEGAL = [["/mentions-legales", "Mentions légales"], ["/cgv", "Conditions de vente"], ["/confidentialite", "Confidentialité"], ["/credits", "Crédits photographiques"]] as const;
export async function Footer() {
  const [s, ps] = await Promise.all([getSettings(), listProducts()]);
  const social = Object.entries(s.social).filter(([, v]) => /^https:\/\//.test(v));
  const col = "grid content-start justify-items-start gap-2";
  return (
    <footer className="wrap mt-auto border-t border-line pt-16 pb-8">
      <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div className="grid content-start gap-4"><p className="text-2xl tracking-[0.28em] uppercase">Maison Atlas</p><p lang="en" className="max-w-[22ch] text-muted">The world, captured in a fragrance.</p></div>
        <nav aria-label="Parfums" className={col}>{ps.map((p) => <Link key={p.slug} href={`/parfums/${p.slug}`} className="link link-quiet"><span className="num mr-3 text-muted">{p.ref}</span>{p.name}</Link>)}</nav>
        <nav aria-label="Aide" className={col}>{HELP.map(([h, l]) => <Link key={h} href={h} prefetch={false} className="link link-quiet">{l}</Link>)}</nav>
        <div className={col}>
          <nav aria-label="Informations légales" className="contents">{LEGAL.map(([h, l]) => <Link key={h} href={h} prefetch={false} className="link link-quiet">{l}</Link>)}</nav><ConsentButton />
          {social.map(([k, v]) => <a key={k} href={v} rel="noopener" target="_blank" className="link link-quiet capitalize">{k}</a>)}
        </div>
      </div>
      <p className="mt-16 text-base text-muted">{s.company.legalName ? `© ${new Date().getFullYear()} ${s.company.legalName}` : "MAISON ATLAS"}. Prix en euros{s.shop.vatRate !== null ? `, TVA ${String(s.shop.vatRate).replace(".", ",")} % incluse` : ""}.</p>
    </footer>
  );
}
