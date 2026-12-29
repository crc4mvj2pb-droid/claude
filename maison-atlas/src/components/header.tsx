"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useCart } from "./cart";

const NAV = [["/collection", "Collection"], ["/histoire", "Notre histoire"], ["/journal", "Journal"]] as const;

export function Header() {
  const path = usePathname(), { cart, setOpen } = useCart();
  const [hidden, setHidden] = useState(false), [solid, setSolid] = useState(false), [menu, setMenu] = useState(false);
  const last = useRef(0), dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const f = () => { const y = window.scrollY; setSolid(y > window.innerHeight * 0.85); setHidden(y > 160 && y > last.current); last.current = y; };
    f(); window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, [path]);
  useEffect(() => { setMenu(false); }, [path]);
  useEffect(() => { const d = dlg.current; if (menu && !d?.open) d?.showModal(); else if (!menu && d?.open) d.close(); }, [menu]);
  const n = cart?.count ?? 0;
  const bag = <button type="button" onClick={() => setOpen(true)} className="link link-quiet num py-2" aria-label={`Ouvrir le panier, ${n} article${n > 1 ? "s" : ""}`}>Panier{n > 0 && <span className="ml-1.5" data-count>{n}</span>}</button>;
  return (
    <header className={`site-header fixed inset-x-0 top-0 z-50 transition-[transform,background-color,color] duration-500 ease-atlas focus-within:translate-y-0 ${hidden ? "-translate-y-full" : ""} ${solid ? "bg-bg" : ""}`} data-solid={solid}>
      <div className="wrap grid h-[4.75rem] grid-cols-[1fr_auto_1fr] items-center">
        <nav aria-label="Navigation principale" className="hidden gap-8 lg:flex">
          {NAV.map(([h, l]) => <Link key={h} href={h} className="link link-quiet py-2" aria-current={path.startsWith(h) || (h === "/collection" && path.startsWith("/parfums")) ? "page" : undefined}>{l}</Link>)}
        </nav>
        <button type="button" className="justify-self-start py-3 lg:hidden" onClick={() => setMenu(true)} aria-haspopup="dialog">Menu</button>
        <Link href="/" className="text-[1.18rem] tracking-[0.28em] whitespace-nowrap uppercase sm:text-[1.35rem]" aria-label="MAISON ATLAS, accueil">Maison Atlas</Link>
        <div className="flex justify-end gap-8"><Link href="/trouver" className="link link-quiet hidden py-2 whitespace-nowrap xl:inline-block" aria-current={path === "/trouver" ? "page" : undefined}>Trouver mon parfum</Link><Link href="/compte" prefetch={false} className="link link-quiet hidden py-2 lg:inline-block">Compte</Link>{bag}</div>
      </div>
      <dialog ref={dlg} onClose={() => setMenu(false)} aria-label="Menu" className="m-0 h-dvh max-h-none w-screen max-w-none bg-ivory text-ink opacity-100 transition-opacity duration-500 starting:opacity-0">
        <div className="wrap flex h-full flex-col justify-between pb-10">
          <div className="flex h-[4.75rem] items-center justify-between"><span className="text-[1.18rem] tracking-[0.28em] uppercase">Maison Atlas</span><button type="button" className="py-3" onClick={() => setMenu(false)}>Fermer</button></div>
          <nav aria-label="Menu" className="grid gap-3">{[["/", "Accueil"], NAV[0], ["/trouver", "Trouver mon parfum"], ...NAV.slice(1)].map(([h, l]) => <Link key={h} href={h!} className="text-[2.9rem] leading-tight font-[230]" onClick={() => setMenu(false)}>{l}</Link>)}</nav>
          <nav aria-label="Aide" className="flex flex-wrap gap-x-7 gap-y-2">{[["/compte", "Compte"], ["/faq", "Questions fréquentes"], ["/contact", "Contact"]].map(([h, l]) => <Link key={h} href={h!} prefetch={false} className="link py-1" onClick={() => setMenu(false)}>{l}</Link>)}</nav>
        </div>
      </dialog>
    </header>
  );
}
