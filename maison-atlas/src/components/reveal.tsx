"use client";
import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from "react";
import type { World } from "@/lib/worlds";

export function useInView<T extends Element>(margin = "0px 0px -18% 0px", once = true) {
  const ref = useRef<T>(null);
  const [inView, set] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e!.isIntersecting) { set(true); if (once) io.disconnect(); } else if (!once) set(false); }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [margin, once]);
  return [ref, inView] as const;
}

/** Apparition douce au défilement. */
export function Rise({ as: Tag = "div", delay = 0, className = "", children, ...rest }: { as?: ElementType; delay?: number; className?: string; children: ReactNode; style?: CSSProperties; id?: string }) {
  const [ref, on] = useInView<HTMLElement>("0px 0px -8% 0px");
  return <Tag ref={ref} data-in={on} className={`rise ${className}`} {...rest} style={{ ...rest.style, "--d": `${delay}s` }}>{children}</Tag>;
}

type Photo = { src: string; alt: string; kind: World["reveal"]; sizes: string; className?: string; imgClass?: string; quality?: 70 | 82; children?: ReactNode };
/** Photographie qui se révèle selon le geste propre à la ville. */
export function RevealPhoto({ on, src, alt, kind, sizes, className = "", imgClass = "", quality = 70, children, priority }: Photo & { on: boolean; priority?: boolean }) {
  return (
    <div className={`reveal absolute inset-0 overflow-hidden ${className}`} data-kind={kind} data-on={on}>
      <Image src={src} alt={alt} fill sizes={sizes} quality={quality} priority={priority} className={`object-cover ${imgClass}`} />
      {children}
    </div>
  );
}
export function ScrollPhoto({ className = "", frame = "", ...p }: Photo & { frame?: string }) {
  const [ref, on] = useInView<HTMLDivElement>("0px 0px -25% 0px");
  return <div ref={ref} className={`relative ${frame}`}><RevealPhoto {...p} className={className} on={on} /></div>;
}
