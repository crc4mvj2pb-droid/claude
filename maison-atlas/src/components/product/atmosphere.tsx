"use client";
import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";

/** Effets d'air : pluie fine, pétales, ombres de feuilles. Le canvas s'arrête dès qu'il sort de l'écran. */
export function Atmosphere({ kind }: { kind: "pluie" | "petales" | "feuilles" }) {
  const ref = useRef<HTMLCanvasElement>(null), still = useReducedMotion();
  useEffect(() => {
    const c = ref.current;
    if (!c || still || kind === "feuilles") return;
    const x = c.getContext("2d")!; let w = 0, h = 0, raf = 0, last = 0, on = false;
    const mouse = { x: 0 };
    const size = () => { const d = Math.min(devicePixelRatio, 1.5); w = c.clientWidth; h = c.clientHeight; c.width = w * d; c.height = h * d; x.setTransform(d, 0, 0, d, 0, 0); };
    size();
    const R = Math.random, n = kind === "pluie" ? Math.min(90, w / 14) : Math.min(26, 10 + w / 90);
    const P = Array.from({ length: n }, () => ({ x: R() * w, y: R() * h, z: 0.35 + R() * 0.65, a: R() * 6.3, r: R() * 6.3, s: R() }));
    const step = (t: number) => {
      const dt = Math.min(0.04, (t - last) / 1000); last = t; x.clearRect(0, 0, w, h);
      for (const p of P) {
        if (kind === "pluie") {
          p.y += (520 + 620 * p.z) * dt; p.x -= 46 * dt;
          if (p.y > h) { p.y = -40; p.x = R() * (w + 80); }
          const l = 16 + 34 * p.z; x.strokeStyle = `rgba(226,214,190,${0.05 + 0.13 * p.z * p.z})`; x.lineWidth = 0.6 + p.z * 0.5; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(p.x + l * 0.075, p.y - l); x.stroke();
        } else {
          p.a += dt * (0.5 + p.s); p.r += dt * (0.6 + p.s * 0.8); p.y += (14 + 34 * p.z) * dt; p.x += (Math.sin(p.a) * 22 + 12 + mouse.x * 30 * p.z) * dt;
          if (p.y > h + 20) { p.y = -20; p.x = R() * w; } if (p.x > w + 20) p.x = -20;
          const s = 4 + 8 * p.z; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(p.a * 0.8))); x.globalAlpha = 0.35 + 0.55 * p.z; x.fillStyle = p.s > 0.5 ? "#efc6c8" : "#f7dede";
          x.beginPath(); x.moveTo(0, -s); x.bezierCurveTo(s, -s * 0.9, s * 0.9, s * 0.6, 0, s); x.bezierCurveTo(-s * 0.9, s * 0.6, -s, -s * 0.9, 0, -s); x.fill(); x.restore();
        }
      }
      if (on) raf = requestAnimationFrame(step);
    };
    const io = new IntersectionObserver(([e]) => { const v = e!.isIntersecting; if (v && !on) { on = true; last = performance.now(); raf = requestAnimationFrame(step); } else if (!v) { on = false; cancelAnimationFrame(raf); } });
    const mv = (e: PointerEvent) => { mouse.x = e.clientX / innerWidth - 0.5; };
    io.observe(c); addEventListener("resize", size); addEventListener("pointermove", mv, { passive: true });
    return () => { on = false; cancelAnimationFrame(raf); io.disconnect(); removeEventListener("resize", size); removeEventListener("pointermove", mv); };
  }, [kind, still]);
  if (kind === "feuilles") return <div aria-hidden className="pointer-events-none absolute inset-[-6%] -z-10 bg-[url(/images/ombre-feuilles.webp)] bg-cover opacity-40 mix-blend-multiply [animation:leaf_9s_ease-in-out_infinite_alternate]" />;
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />;
}
