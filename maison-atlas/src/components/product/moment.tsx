import type { World } from "@/lib/worlds";
import { Rise, ScrollPhoto } from "../reveal";

type P = { w: World; image: string; alt: string; lines: string[]; coords: string; clock: React.ReactNode };
/** Sections 2 et 3 : le lieu, puis l'instant. Chaque univers a sa mise en page. */
export function Moment({ w, image, alt, lines, coords, clock }: P) {
  const [a = "", ...rest] = lines;
  const foot = (className = "") => <p className={`num text-base text-muted ${className}`}>{coords}<br />{clock}</p>;
  switch (w.scene) {
    case "reflet": return (<>
      <ScrollPhoto src={image} alt={alt} kind={w.reveal} sizes="(max-aspect-ratio: 3/2) 70vh, 100vw" quality={82} frame="h-[110svh]"><div className="absolute inset-0 bg-[linear-gradient(to_bottom,#0f0f10,transparent_22%,transparent_70%,#0f0f10)]" /></ScrollPhoto>
      <div className="wrap grid gap-[14vh] py-[18vh]">
        <Rise as="p" className="text-[clamp(2.4rem,6.4vw,6.6rem)] leading-[1.02] font-[210]">{a}</Rise>
        {rest.map((l, i) => <Rise as="p" key={l} className={`max-w-[26ch] text-[clamp(1.5rem,2.5vw,2.4rem)] leading-snug font-light ${i % 2 ? "md:ml-[14vw]" : "md:ml-[48vw]"}`}>{l}</Rise>)}
        {foot()}
      </div></>);
    case "salon": return (
      <div className="wrap grid items-center gap-x-[6vw] gap-y-14 py-[18vh] md:grid-cols-[1fr_1.1fr]">
        <ScrollPhoto src={image} alt={alt} kind={w.reveal} sizes="(max-width: 768px) 100vw, 50vw" quality={82} frame="aspect-[4/5]" />
        <div className="grid gap-8 text-center md:px-[3vw]">
          <Rise as="p" className="text-[clamp(1.9rem,3.2vw,3.2rem)] leading-tight font-[230]">{a}</Rise>
          {rest.map((l, i) => <Rise as="p" key={l} delay={0.12 * (i + 1)} className="text-xl leading-relaxed font-light">{l}</Rise>)}
          {foot("pt-6")}
        </div>
      </div>);
    case "jardin": return (
      <div className="relative py-[16vh]">
        <div className="wrap grid gap-x-[5vw] gap-y-12 md:grid-cols-12">
          <div className="grid content-start gap-10 md:col-span-6 md:pt-[16vh]">
            <Rise as="p" className="text-[clamp(2.2rem,4.6vw,4.8rem)] leading-[1.04] font-[220]">{a}</Rise>
            <div className="gap-10 text-xl font-light md:columns-2">{rest.map((l) => <Rise as="p" key={l} className="mb-6 break-inside-avoid">{l}</Rise>)}</div>
            {foot()}
          </div>
          <ScrollPhoto src={image} alt={alt} kind={w.reveal} sizes="(max-width: 768px) 100vw, 45vw" quality={82} frame="aspect-[3/4] md:col-span-6 md:-mr-[4.5vw]" />
        </div>
      </div>);
    case "vide": return (
      <div className="wrap py-[22vh]">
        <Rise as="p" className="mx-auto max-w-[18ch] text-center text-[clamp(1.9rem,3.4vw,3.4rem)] leading-tight font-[210]">{a}</Rise>
        <ScrollPhoto src={image} alt={alt} kind={w.reveal} sizes="(max-width: 768px) 100vw, 64vw" quality={82} frame="mx-auto my-[16vh] aspect-[3/2] md:w-[64vw]" />
        <div className="grid gap-[12vh]">
          {rest.map((l, i) => <Rise as="p" key={l} className={`max-w-[30ch] text-2xl font-light ${i % 2 ? "md:ml-[56vw]" : "md:ml-[20vw]"}`}>{l}</Rise>)}
          {foot("md:ml-[20vw]")}
        </div>
      </div>);
    case "horizon": return (<>
      <div className="wrap grid gap-10 pt-[16vh] pb-[9vh] md:grid-cols-[1.5fr_1fr] md:items-end">
        <Rise as="p" className="text-[clamp(2.8rem,8.4vw,9rem)] leading-[0.94] font-[210]">{a}</Rise>
        <div className="grid gap-6 text-xl font-light">{rest.map((l, i) => <Rise as="p" key={l} delay={0.12 * i}>{l}</Rise>)}{foot()}</div>
      </div>
      <ScrollPhoto src={image} alt={alt} kind={w.reveal} sizes="(max-aspect-ratio: 3/2) 70vh, 100vw" quality={82} frame="h-[88svh]" imgClass="object-[50%_35%]"><div className="absolute inset-0 bg-[linear-gradient(to_top,#2a150d,#c4552a33_40%,transparent)]" /></ScrollPhoto></>);
    default: return (
      <div className="grid md:grid-cols-[1.35fr_1fr]">
        <ScrollPhoto src={image} alt={alt} kind={w.reveal} sizes="(max-width: 768px) 100vw, 58vw" quality={82} frame="h-[70svh] md:h-[118svh]" />
        <div className="wrap flex flex-col justify-between gap-14 py-[12vh] md:pl-[4vw]">
          <Rise as="p" className="text-[clamp(2.4rem,4.4vw,4.8rem)] leading-[0.96] font-[300] tracking-[-0.015em]">{a}</Rise>
          <div className="grid gap-7 text-xl">{rest.map((l) => <Rise as="p" key={l} className="border-t border-line pt-5">{l}</Rise>)}{foot()}</div>
        </div>
      </div>);
  }
}
