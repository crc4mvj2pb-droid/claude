import type { ReactNode } from "react";
export function Page({ title, intro, children, narrow }: { title: string; intro?: ReactNode; children: ReactNode; narrow?: boolean }) {
  return <div className="wrap pt-[16vh] pb-[14vh]"><div className={narrow ? "mx-auto max-w-xl" : ""}><h1 className="text-[clamp(2.6rem,5.6vw,5.6rem)] font-[220]">{title}</h1>{intro && <div className="mt-5 max-w-[46ch] text-xl font-light">{intro}</div>}<div className="mt-12">{children}</div></div></div>;
}
