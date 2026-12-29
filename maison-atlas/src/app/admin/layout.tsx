import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/actions/account";
import { AdminNav } from "@/components/admin-nav";
import { currentUser } from "@/lib/auth";
import { can, isStaff, ROLE_LABEL, type Permission } from "@/lib/permissions";
export const metadata: Metadata = { title: { default: "Administration", template: "%s | Administration ATLAS" }, robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
const NAV: [Permission, string, string][] = [["dashboard", "/admin", "Vue d'ensemble"], ["orders", "/admin/commandes", "Commandes"], ["customers", "/admin/clients", "Clients"], ["customers", "/admin/messages", "Messages"], ["catalog", "/admin/parfums", "Parfums et stocks"], ["promos", "/admin/promotions", "Codes promo"], ["settings", "/admin/livraison", "Livraison"], ["content", "/admin/accueil", "Page d'accueil"], ["content", "/admin/journal", "Journal"], ["content", "/admin/medias", "Médiathèque"], ["newsletter", "/admin/newsletter", "Newsletter"], ["settings", "/admin/boutique", "Ouverture de la boutique"], ["settings", "/admin/entreprise", "Entreprise"], ["settings", "/admin/textes", "Textes légaux"], ["settings", "/admin/emails", "Emails"], ["team", "/admin/equipe", "Équipe et activité"]];
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const u = await currentUser();
  if (!u) redirect("/compte/connexion?suite=/admin");
  if (!isStaff(u.role)) redirect("/compte");
  return (
    <div className="grid min-h-dvh lg:grid-cols-[15rem_1fr]" style={{ "--bg": "#fbf9f4" } as React.CSSProperties}>
      <a href="#contenu" className="fixed top-2 left-2 z-50 -translate-y-20 bg-ink px-4 py-2 text-ivory focus:translate-y-0">Aller au contenu</a>
      <aside className="grid content-start gap-6 border-line bg-[#efeade] px-6 py-6 max-lg:border-b lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:border-r">
        <Link href="/" className="tracking-[0.22em]">MAISON ATLAS</Link>
        <AdminNav items={NAV.filter(([p]) => can(u.role, p)).map(([, h, l]) => [h, l])} />
        <div className="grid justify-items-start gap-1 text-base text-muted max-lg:flex max-lg:gap-5"><span>{ROLE_LABEL[u.role]}</span><form action={logout}><button className="underline underline-offset-4">Se déconnecter</button></form></div>
      </aside>
      <main id="contenu" className="min-w-0 bg-paper px-[clamp(1.25rem,4vw,3.5rem)] py-10">{children}</main>
    </div>);
}
