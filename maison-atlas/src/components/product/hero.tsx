"use client";
import Image from "next/image";
import { animate, useMotionValue, useReducedMotion, useScroll, useTransform, motion } from "motion/react";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { World } from "@/lib/worlds";
import { RevealPhoto } from "../reveal";
import { useStage } from "../stage";
import { Turntable } from "../turntable";
import { Atmosphere } from "./atmosphere";

type P = { slug: string; refNo: string; name: string; time: string; place: string; tagline: string; image: string; imageAlt: string; w: World; price: string; clock: ReactNode };

/** Six compositions, une par univers. Le flacon y atterrit à la fin de la transition, puis se tourne à la main. */
export function ProductHero(p: P) {
  const { land, playing } = useStage(), still = useReducedMotion();
  const box = useRef<HTMLDivElement>(null), root = useRef<HTMLElement>(null), angle = useMotionValue(0);
  const arriving = playing === p.slug;
  const [on, setOn] = useState(false), [load, setLoad] = useState(false);
  const { scrollYProgress } = useScroll({ target: root, offset: ["start start", "end start"] });
  const drift = useTransform(scrollYProgress, [0, 1], ["0%", still ? "0%" : "14%"]), sun = useTransform(scrollYProgress, [0, 1], ["0%", still ? "0%" : "46%"]);

  useEffect(() => { land(p.slug, box.current); return () => land(p.slug, null); }, [land, p.slug]);
  useEffect(() => { const a = requestAnimationFrame(() => setOn(true)), t = setTimeout(() => setLoad(true), 900); return () => { cancelAnimationFrame(a); clearTimeout(t); }; }, []);

  // Glisser pour tourner ; à la souris, le flacon suit légèrement le regard.
  const drag = useRef<{ x: number; v: number } | null>(null), free = useRef(false);
  const down = (e: PointerEvent) => { setLoad(true); angle.stop(); drag.current = { x: e.clientX, v: 0 }; free.current = true; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => { const d = drag.current; if (!d) return; const dx = e.clientX - d.x; d.x = e.clientX; d.v = dx; angle.set(angle.get() + dx * 0.55); };
  const up = () => { const d = drag.current; drag.current = null; if (d && !still) animate(angle, angle.get(), { type: "inertia", velocity: d.v * 26, timeConstant: 420, power: 0.8 }); };
  const look = (e: PointerEvent) => { if (free.current || drag.current || still || arriving || e.pointerType !== "mouse") return; const r = root.current!.getBoundingClientRect(); animate(angle, ((e.clientX - r.left) / r.width - 0.5) * 30, { duration: 1.4, ease: "easeOut" }); };
  const key = (e: React.KeyboardEvent) => { const s = e.key === "ArrowLeft" ? -20 : e.key === "ArrowRight" ? 20 : 0; if (s) { e.preventDefault(); setLoad(true); free.current = true; animate(angle, angle.get() + s, { duration: still ? 0 : 0.6 }); } };

  const bottle = (className: string) => (
    <div className={`absolute ${className}`}>
      {p.w.scene === "reflet" && <div aria-hidden className="absolute inset-x-0 top-[91%] h-[52%] overflow-hidden opacity-45 blur-[3px] [mask-image:linear-gradient(#000,transparent_85%)]"><Image src={`/flacons/${p.slug}-s.webp`} alt="" width={720} height={600} className="w-full -scale-y-100" /></div>}
      {p.w.scene !== "reflet" && <span aria-hidden className="absolute inset-x-[7%] bottom-[2.5%] h-[6%] rounded-[50%] bg-black/45 blur-lg" />}
      <div ref={box} role="slider" tabIndex={0} aria-label={`Tourner le flacon ${p.name}`} aria-valuemin={0} aria-valuemax={360} aria-valuenow={0} aria-valuetext="Flèches gauche et droite pour tourner"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
        className="relative cursor-grab touch-pan-y select-none active:cursor-grabbing" style={{ visibility: arriving ? "hidden" : "visible" }} data-bottle>
        <Turntable slug={p.slug} angle={angle} set="l" load={load} alt={`Flacon MAISON ATLAS ${p.refNo} ${p.name}`} priority sizes="(max-width: 768px) 84vw, 66vh" />
      </div>
    </div>
  );
  const info = (className: string) => (
    <div className={`absolute z-10 grid gap-4 ${className}`}>
      <p className="flex flex-wrap items-baseline gap-x-4"><span className="num text-4xl font-[230]">{p.time}</span><span>{p.place}</span></p>
      <p className="max-w-[24ch] text-2xl leading-snug font-light wide:text-[1.7rem]" lang={p.slug === "mexico" ? "en" : undefined}>{p.tagline}</p>
      <p className="mt-1 flex flex-wrap items-center gap-5"><a href="#acheter" className="btn">Choisir un format</a><span className="num">{p.price}</span></p>
    </div>
  );
  const title = (className: string) => <h1 className={`city absolute ${className}`}><span className="num mb-3 block text-lg font-normal tracking-normal wide:text-xl">{p.refNo}</span>{p.name}</h1>;
  const photo = (cls = "", shade?: string, q: 70 | 82 = 82) => <RevealPhoto on={on || arriving} src={p.image} alt={p.imageAlt} kind={p.w.reveal} sizes="(max-aspect-ratio: 3/2) 70vh, 100vw" quality={q} className={cls} priority>{shade && (shade.startsWith("linear") ? <div className="absolute inset-0" style={{ background: shade }} /> : <div className={`absolute inset-0 ${shade}`} />)}</RevealPhoto>;

  return (
    <section ref={root} onPointerMove={look} className="relative isolate h-[100svh] min-h-[42rem] overflow-hidden" data-scene={p.w.scene}>
      {p.w.scene === "reflet" && (<>
        <motion.div style={{ y: drift }} className="absolute inset-0 -z-20">{photo("", "linear-gradient(to top,#0f0f10 4%,#0f0f1066 45%,#0f0f1099)")}</motion.div>
        {title("inset-x-0 top-[13svh] -z-10 text-center text-[clamp(5.5rem,25vw,27rem)] text-fg/90 wide:top-[11svh]")}
        {bottle("bottom-[29svh] left-1/2 w-[min(86vw,50svh)] -translate-x-1/2 wide:bottom-[13svh] wide:w-[min(52vw,64svh)]")}
        {info("wrap inset-x-0 bottom-7 wide:right-auto wide:max-w-md wide:bottom-12")}
        <Atmosphere kind="pluie" />
      </>)}
      {p.w.scene === "salon" && (<>
        <div className="absolute inset-x-[7vw] top-[5.5rem] bottom-[33svh] wide:inset-x-auto wide:left-1/2 wide:bottom-0 wide:w-[min(46vw,78svh)] wide:-translate-x-1/2">{photo("", "tall:bg-[linear-gradient(#1c1813b3,#1c181300_38%)] wide:bg-[linear-gradient(to_top,#efe6d5e6,#efe6d500_42%)]")}</div>
        {title("top-[7rem] left-[calc(7vw+1rem)] z-10 text-[clamp(3.6rem,6.4vw,8rem)] tall:text-ivory wide:top-auto wide:bottom-14 wide:left-[4.5vw]")}
        {bottle("bottom-[30svh] left-1/2 w-[min(76vw,48svh)] -translate-x-1/2 wide:bottom-[6svh] wide:w-[min(38vw,58svh)]")}
        {info("inset-x-[7vw] bottom-7 wide:inset-x-auto wide:right-[4.5vw] wide:bottom-14 wide:w-[22vw]")}
      </>)}
      {p.w.scene === "jardin" && (<>
        <motion.div style={{ y: drift }} className="absolute inset-x-0 top-[4.75rem] bottom-[38svh] -z-20 wide:right-[40vw] wide:bottom-0">{photo("", "bg-[linear-gradient(#1a1e12a6,#1a1e1200_45%)] wide:bg-[linear-gradient(to_top,#1a1e12b3,#1a1e1200_50%)]")}</motion.div>
        <Atmosphere kind="feuilles" />
        {bottle("right-[3vw] bottom-[31svh] w-[min(72vw,46svh)] wide:right-auto wide:bottom-[7svh] wide:left-[57vw] wide:w-[min(35vw,56svh)] wide:-translate-x-1/2")}
        {title("top-[7rem] left-[5vw] z-10 text-[clamp(5rem,15vw,15rem)] text-paper wide:top-auto wide:bottom-10 wide:left-[4.5vw]")}
        {info("wrap inset-x-0 bottom-7 wide:right-0 wide:left-auto wide:bottom-14 wide:w-[27vw] wide:pl-0")}
      </>)}
      {p.w.scene === "vide" && (<>
        <div className="absolute top-[4.75rem] bottom-0 left-0 w-[24vw] wide:w-[23vw]">{photo()}</div>
        {title("top-[6.5rem] right-[5vw] text-[clamp(4.6rem,min(12vw,19svh),13rem)] [writing-mode:vertical-rl] [&>span]:mb-0 [&>span]:ml-4 wide:right-[7vw]")}
        {bottle("bottom-[33svh] left-[25vw] w-[min(54vw,40svh)] wide:bottom-[10svh] wide:left-[43vw] wide:w-[min(32vw,52svh)]")}
        {info("right-[5vw] bottom-7 left-[29vw] wide:right-auto wide:bottom-14 wide:left-[27vw] wide:w-[15vw] wide:min-w-52")}
        <Atmosphere kind="petales" />
      </>)}
      {p.w.scene === "horizon" && (<>
        <div className="absolute inset-0 -z-30 bg-[linear-gradient(to_top,#2a150d_22%,#8b3a1c_44%,#d9632f_64%,#a34422_84%,#6d2a16)]" />
        <motion.div aria-hidden style={{ y: sun, x: "-50%" }} className="absolute top-[23svh] left-1/2 -z-20 aspect-square w-[min(92vw,74svh)] rounded-full bg-[radial-gradient(circle_at_50%_78%,#ffe3b8,#f7a864_42%,#dd6a35_78%,#cf5a2b)]" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-[58svh] [mask-image:linear-gradient(to_top,#000_55%,transparent)]">{photo("mix-blend-multiply", "linear-gradient(to top,#2a150d 12%,#c4552a66 60%,#e2703a33)")}<div className="absolute inset-0 bg-[linear-gradient(to_top,#2a150d_6%,transparent_60%)]" /></div>
        {title("inset-x-0 top-[11svh] text-center text-[clamp(4.4rem,18.5vw,20rem)] text-[#ffe9cf] wide:top-[9svh] [&>span]:hidden")}
        {bottle("bottom-[30svh] left-1/2 w-[min(84vw,50svh)] -translate-x-1/2 wide:bottom-[9svh] wide:w-[min(50vw,62svh)]")}
        {info("wrap inset-x-0 bottom-7 wide:right-auto wide:bottom-12 wide:max-w-md")}
      </>)}
      {p.w.scene === "verticale" && (<>
        <div className="absolute inset-x-0 top-[4.75rem] bottom-[31svh] -z-20 wide:right-[25vw] wide:bottom-0 [&_.reveal[data-on=true]]:[--p:.62]">{photo("", "linear-gradient(20deg,#0e0d0ce6 8%,#0e0d0c66 45%,transparent 65%)")}</div>
        {title("bottom-[33svh] left-[5vw] z-10 max-w-min text-[clamp(4.4rem,14vw,15rem)] leading-[0.78] tracking-[-0.02em] text-paper wide:bottom-10 wide:left-[4.5vw]")}
        {bottle("right-[2vw] bottom-[47svh] w-[min(66vw,42svh)] wide:right-[13vw] wide:bottom-[6svh] wide:w-[min(38vw,58svh)]")}
        {info("wrap inset-x-0 bottom-7 wide:right-[2vw] wide:left-auto wide:top-[7rem] wide:bottom-auto wide:w-[20vw] wide:p-0")}
      </>)}
      <div className="absolute top-[5.5rem] right-[4.5vw] z-10 hidden text-right text-base wide:block">{["verticale", "vide", "salon"].includes(p.w.scene) ? null : p.clock}</div>
    </section>
  );
}
