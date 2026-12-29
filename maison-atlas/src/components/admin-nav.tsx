"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
export function AdminNav({ items }: { items: [string, string][] }) {
  const at = usePathname();
  return <nav aria-label="Administration" className="-mx-1 flex gap-x-5 gap-y-1 overflow-x-auto px-1 whitespace-nowrap lg:flex-col">{items.map(([h, l]) => { const on = h === "/admin" ? at === h : at.startsWith(h); return <Link key={h} href={h} prefetch={false} aria-current={on ? "page" : undefined} className={`py-1.5 ${on ? "font-semibold underline underline-offset-4" : "hover:underline hover:underline-offset-4"}`}>{l}</Link>; })}</nav>;
}
