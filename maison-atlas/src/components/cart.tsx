"use client";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { addToCart, applyPromo, getCart, setQuantity } from "@/actions/shop";
import { euro } from "@/lib/money";
import type { Cart } from "@/lib/cart";

type Api = { cart: Cart | null; open: boolean; setOpen: (v: boolean) => void; pending: boolean; notice: string; add: (variantId: number, q: number) => Promise<string | null>; change: (variantId: number, q: number) => void; promo: (code: string) => Promise<string | null>; refresh: () => void };
const Ctx = createContext<Api | null>(null);
export const useCart = () => useContext(Ctx)!;

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [open, setOpen] = useState(false), [notice, setNotice] = useState("");
  const [pending, start] = useTransition();
  const path = usePathname();
  const refresh = useCallback(() => start(async () => { try { setCart(await getCart()); } catch { /* le panier se rechargera à la prochaine action */ } }), []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { setOpen(false); }, [path]);

  const add = useCallback(async (id: number, q: number) => {
    try {
      const r = await addToCart(id, q);
      if ("error" in r) return r.error ?? "Ajout impossible.";
      setCart(r.cart); setNotice(r.notice ?? ""); setOpen(true);
      return null;
    } catch { return "La connexion a été interrompue. Réessayez."; }
  }, []);
  const change = useCallback((id: number, q: number) => start(async () => { setNotice(""); try { setCart((await setQuantity(id, q)).cart); } catch { setNotice("La connexion a été interrompue. Réessayez."); } }), []);
  const promo = useCallback(async (code: string) => { try { const r = await applyPromo(code); setCart(r.cart); return "error" in r ? r.error ?? null : null; } catch { return "La connexion a été interrompue. Réessayez."; } }, []);
  return <Ctx.Provider value={{ cart, open, setOpen, pending, notice, add, change, promo, refresh }}>{children}<Drawer /></Ctx.Provider>;
}

export function CartLines({ compact = false }: { compact?: boolean }) {
  const { cart, change, pending } = useCart();
  return (
    <ul className={`divide-y divide-line ${pending ? "opacity-70" : ""}`}>
      {cart?.items.map((i) => (
        <li key={i.variantId} className="flex gap-5 py-6">
          <Link href={`/parfums/${i.slug}`} className={compact ? "w-20 shrink-0" : "w-28 shrink-0"}><Image src={`/flacons/${i.slug}-s.webp`} alt="" width={360} height={300} sizes="112px" className="h-auto w-full" /></Link>
          <div className="flex flex-1 flex-col justify-between gap-3">
            <div className="flex justify-between gap-4">
              <p><Link href={`/parfums/${i.slug}`} className="link link-quiet text-xl uppercase">{i.name}</Link><span className="num block text-muted">{i.ref}, {i.label}</span></p>
              <p className="num">{euro(i.unitCents * i.quantity)}</p>
            </div>
            {i.stock < i.quantity && <p className="error" role="alert">{i.stock ? `Il ne reste que ${i.stock} exemplaire${i.stock > 1 ? "s" : ""}.` : "Ce format est épuisé. Retirez-le pour continuer."}</p>}
            <div className="flex items-center justify-between">
              <Quantity value={i.quantity} max={Math.min(10, i.stock)} onChange={(q) => change(i.variantId, q)} label={`${i.name} ${i.label}`} disabled={pending} />
              <button type="button" className="link text-muted" onClick={() => change(i.variantId, 0)} aria-label={`Retirer ${i.name} ${i.label}`}>Retirer</button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Quantity({ value, max, onChange, label, disabled }: { value: number; max: number; onChange: (n: number) => void; label: string; disabled?: boolean }) {
  const b = "grid size-11 place-items-center text-xl transition-opacity disabled:opacity-30";
  return (
    <div role="group" aria-label={`Quantité, ${label}`} className="inline-flex items-center border border-line">
      <button type="button" className={b} disabled={disabled || value <= 1} onClick={() => onChange(value - 1)} aria-label="Diminuer">−</button>
      <span className="num min-w-7 text-center" aria-live="polite">{value}</span>
      <button type="button" className={b} disabled={disabled || value >= max} onClick={() => onChange(value + 1)} aria-label="Augmenter">+</button>
    </div>
  );
}

function Drawer() {
  const { cart, open, setOpen, notice } = useCart();
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = panel.current;
    if (open && d && !d.open) d.showModal();
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <motion.dialog ref={panel} aria-label="Panier" onCancel={(e) => { e.preventDefault(); setOpen(false); }} onClick={(e) => { if (e.target === panel.current) setOpen(false); }}
          className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-transparent backdrop:bg-transparent"
          initial={{ backgroundColor: "rgba(15,13,10,0)" }} animate={{ backgroundColor: "rgba(15,13,10,.42)" }} exit={{ backgroundColor: "rgba(15,13,10,0)" }} transition={{ duration: 0.45 }}>
          <motion.div initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ duration: 0.6, ease: [0.22, 0.7, 0.16, 1] }}
            className="ml-auto flex h-full w-full max-w-md flex-col bg-ivory px-6 text-ink sm:px-9" style={{ "--fg": "#14120f", "--bg": "#f4f0e7", "--muted": "#6b655b", "--line": "#14120f22" } as React.CSSProperties}>
            <div className="flex items-center justify-between py-6"><h2 className="text-3xl">Panier</h2><button type="button" className="link link-quiet py-2" onClick={() => setOpen(false)}>Fermer</button></div>
            {cart?.items.length ? (<>
              <div className="flex-1 overflow-y-auto border-t border-line">{notice && <p role="status" className="pt-4 text-muted">{notice}</p>}<CartLines compact /></div>
              <div className="grid gap-4 border-t border-line py-6">
                <p className="flex justify-between text-xl"><span>Sous-total</span><span className="num">{euro(cart.subtotal)}</span></p>
                <p className="text-muted">Livraison calculée à l'étape suivante.</p>
                <Link href="/panier" className="btn">Voir le panier</Link>
              </div>
            </>) : (
              <div className="grid flex-1 content-center justify-items-start gap-6"><p className="text-2xl font-light">Votre panier est vide.</p><Link href="/collection" className="link">Voir la collection</Link></div>
            )}
          </motion.div>
        </motion.dialog>
      )}
    </AnimatePresence>
  );
}
