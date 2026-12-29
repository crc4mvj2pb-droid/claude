"use client";
import { useEffect, useRef, useState } from "react";
export function MobileMenu({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null), [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && ref.current) ref.current.open = false; };
    document.body.style.overflow = "hidden"; addEventListener("keydown", esc);
    return () => { document.body.style.overflow = ""; removeEventListener("keydown", esc); };
  }, [open]);
  return <details className="menu" ref={ref} onToggle={(e) => setOpen(e.currentTarget.open)}><summary>{open ? "Fermer" : "Menu"}</summary><div className="menu-sheet on-dark" onClick={(e) => { if ((e.target as HTMLElement).closest("a") && ref.current) ref.current.open = false; }}>{children}</div></details>;
}
