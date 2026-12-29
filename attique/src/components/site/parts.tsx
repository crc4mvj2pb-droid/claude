"use client";
import Lenis from "lenis";
import { useEffect } from "react";

export function SmoothScroll() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce), (hover: none)").matches) return;
    const l = new Lenis({ lerp: 0.11, anchors: true }); let raf = 0;
    const t = (n: number) => { l.raf(n); raf = requestAnimationFrame(t); }; raf = requestAnimationFrame(t);
    return () => { cancelAnimationFrame(raf); l.destroy(); };
  }, []);
  return null;
}

export const hourLabel = (h: number) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
