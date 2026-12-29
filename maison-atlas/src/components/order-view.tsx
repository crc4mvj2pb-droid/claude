import Image from "next/image";
import type { Order, OrderItem } from "@/db/schema";
import { COUNTRIES } from "@/lib/forms";
import { euro } from "@/lib/money";
export function OrderView({ o, items }: { o: Order; items: OrderItem[] }) {
  const a = o.address, row = "flex justify-between gap-4";
  return (
    <div className="grid gap-x-[6vw] gap-y-10 md:grid-cols-[1.5fr_1fr]">
      <ul className="divide-y divide-line border-y border-line">{items.map((i) => <li key={i.id} className="flex items-center gap-5 py-5"><Image src={`/flacons/${i.productSlug}-s.webp`} alt="" width={360} height={300} className="w-20" /><p className="flex-1"><span className="text-xl uppercase">{i.name}</span><span className="block text-muted">{i.variantLabel} × {i.quantity}</span></p><p className="num">{euro(i.unitCents * i.quantity)}</p></li>)}</ul>
      <div className="grid content-start gap-8">
        <dl className="grid gap-2"><div className={row}><dt>Sous-total</dt><dd className="num">{euro(o.subtotalCents)}</dd></div>{o.discountCents > 0 && <div className={row}><dt>Code {o.promoCode}</dt><dd className="num">−{euro(o.discountCents)}</dd></div>}<div className={row}><dt>{o.shippingName}</dt><dd className="num">{o.shippingCents ? euro(o.shippingCents) : "Offerte"}</dd></div><div className={`${row} border-t border-line pt-3 text-xl`}><dt>Total</dt><dd className="num">{euro(o.totalCents)}</dd></div></dl>
        <address className="not-italic"><strong className="font-semibold">Livraison</strong><br />{a.firstName} {a.lastName}<br />{a.line1}{a.line2 && <><br />{a.line2}</>}<br />{a.postalCode} {a.city}<br />{COUNTRIES[a.country] ?? a.country}</address>
        {o.tracking && <p>Suivi : <strong className="num font-semibold">{o.tracking}</strong></p>}
      </div>
    </div>);
}
