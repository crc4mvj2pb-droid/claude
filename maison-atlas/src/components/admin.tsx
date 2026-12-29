import type { ReactNode } from "react";
export const Head = ({ title, children }: { title: string; children?: ReactNode }) => <div className="mb-8 flex flex-wrap items-end justify-between gap-4"><h1 className="text-4xl">{title}</h1>{children}</div>;
export const Sec = ({ title, children, intro }: { title: string; children: ReactNode; intro?: ReactNode }) => <section className="mt-12 border-t border-line pt-7"><h2 className="mb-2 text-2xl">{title}</h2>{intro && <div className="mb-5 max-w-[68ch] text-base text-muted">{intro}</div>}<div className="mt-5">{children}</div></section>;
export function Table({ head, rows, empty }: { head: string[]; rows: { key: string | number; cells: ReactNode[] }[]; empty: string }) {
  if (!rows.length) return <p className="text-muted">{empty}</p>;
  return <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tableau"><table className="w-full min-w-[42rem] text-left text-base"><thead><tr>{head.map((h) => <th key={h} scope="col" className="border-b border-current py-2 pr-5 font-semibold">{h}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r.key} className="border-b border-line">{r.cells.map((c, i) => <td key={i} className="num py-3 pr-5 align-top">{c}</td>)}</tr>)}</tbody></table></div>;
}
export const State = ({ ok, children }: { ok: boolean; children: ReactNode }) => <li className="flex gap-3"><span aria-hidden className={ok ? "text-[#3d6b35]" : "text-alert"}>{ok ? "✓" : "✕"}</span><span><span className="sr-only">{ok ? "Fait : " : "À faire : "}</span>{children}</span></li>;
