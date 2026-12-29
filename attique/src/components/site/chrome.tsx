import Link from "next/link";
import { MobileMenu } from "./MobileMenu";
import { BRAND } from "@/lib/brand";
import { currentUser } from "@/server/auth";

/** Le signe : un étage d'attique en retrait, fenêtre allumée. */
export function Mark({ href = "/" }: { href?: string }) {
  return <Link href={href} className="mark" aria-label={`${BRAND.name}, accueil`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 22V11.5h20V22M7 11.5V3h10v8.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M9.6 6h4.8v5.5H9.6z" fill="#ffc27a" /></svg>{BRAND.name}</Link>;
}
const LINKS = [["/#transformation", "La transformation"], ["/galerie", "Galerie"], ["/tarifs", "Tarifs"]] as const;

export async function Header({ overlay = false, current }: { overlay?: boolean; current?: string }) {
  const u = await currentUser(), space = u && !u.guest;
  const account = space ? <Link href="/espace">Mon espace</Link> : <Link href="/connexion">Connexion</Link>;
  return (
    <header className={overlay ? "head on-dark" : "head head-solid"} style={overlay ? { color: "#fff" } : undefined}>
      <Mark />
      <nav aria-label="Navigation principale">{LINKS.map(([h, l]) => <Link key={h} href={h} aria-current={current === h ? "page" : undefined}>{l}</Link>)}</nav>
      <div className="head-links">{account}<Link href="/creer" className="btn btn-main">Créer mon projet</Link></div>
      <MobileMenu>{LINKS.map(([h, l]) => <Link key={h} href={h}>{l}</Link>)}{account}<Link href="/creer" className="btn btn-main">Créer mon projet</Link></MobileMenu>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="foot on-dark">
      <div className="foot-row"><Mark /><ul>{LINKS.map(([h, l]) => <li key={h}><Link href={h}>{l}</Link></li>)}<li><Link href="/creer">Créer mon projet</Link></li><li><Link href="/confidentialite">Vos données</Link></li></ul></div>
      <small>Les maisons présentées sont des projets de démonstration, reconstruits et rendus par {BRAND.name}. Un modèle 3D aide à se projeter : il ne remplace ni les plans d&apos;exécution, ni l&apos;avis d&apos;un architecte.</small>
    </footer>
  );
}
