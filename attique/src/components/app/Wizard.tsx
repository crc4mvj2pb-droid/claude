"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, ApiError, errorText } from "@/lib/api";
import { STYLES } from "@/lib/styles";

type Page = { key: string; file: Blob; name: string; thumb: string | null; role: "level" | "view"; level: number; on: boolean };
const MODEL = /\.(glb|obj|stl)$/i, IMAGE = /\.(png|jpe?g|webp|tiff?)$/i;
const ROOFS = [["", "Selon le style"], ["flat", "Toit plat"], ["gable", "Deux pans"], ["hip", "Quatre pans"], ["shed", "Un pan"]] as const;
const levelName = (n: number) => (n === 0 ? "Rez-de-chaussée" : n === 1 ? "1er étage" : `${n}e étage`);

/** Rend chaque page du PDF en image, dans le navigateur : le document n'est lu qu'une fois par le serveur. */
async function pdfPages(file: File, onPage: (n: number, total: number) => void): Promise<Page[]> {
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise, out: Page[] = [], total = Math.min(12, doc.numPages);
  for (let i = 1; i <= total; i++) {
    onPage(i, total);
    const p = await doc.getPage(i), v = p.getViewport({ scale: 1 }), c = document.createElement("canvas"), view = p.getViewport({ scale: 2400 / Math.max(v.width, v.height) });
    c.width = Math.round(view.width); c.height = Math.round(view.height);
    await p.render({ canvas: c, viewport: view, background: "#fff" }).promise;
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
    if (blob) out.push({ key: `${file.name}-${i}`, file: blob, name: `Page ${i}`, thumb: URL.createObjectURL(blob), role: "level", level: i - 1, on: i <= (total > 4 ? 1 : 2) });
    c.width = 0;
  }
  await doc.loadingTask.destroy();
  return out;
}

export function Wizard({ vision, credits, guest, max }: { max: number; vision: boolean; credits: number; guest: boolean }) {
  const router = useRouter(), input = useRef<HTMLInputElement>(null), [over, setOver] = useState(false), [source, setSource] = useState<File | null>(null), [pages, setPages] = useState<Page[]>([]);
  const [busy, setBusy] = useState(""), [error, setError] = useState<{ text: string; code?: string } | null>(null), [name, setName] = useState(""), [style, setStyle] = useState("contemporain"), [roof, setRoof] = useState(""), [width, setWidth] = useState("");
  const [preview, setPreview] = useState(0), isModel = !!source && MODEL.test(source.name);
  useEffect(() => () => pages.forEach((p) => p.thumb && URL.revokeObjectURL(p.thumb)), []); // eslint-disable-line react-hooks/exhaustive-deps

  async function take(list: FileList | File[]) {
    const files = [...list]; if (!files.length) return;
    setError(null); setPreview(0);
    const big = files.find((f) => f.size > max * 1048576); if (big) return setError({ text: `${big.name} dépasse ${max} Mo.` });
    const first = files[0], title = first.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 120);
    if (MODEL.test(first.name)) { setPages([]); setSource(first); setName(title); return; }
    try {
      if (/\.pdf$/i.test(first.name)) { setBusy("Ouverture du PDF"); const got = await pdfPages(first, (n, t) => setBusy(`Lecture de la page ${n} sur ${t}`)); if (!got.length) throw new Error(); setPages(got); }
      else if (files.every((f) => IMAGE.test(f.name))) setPages(files.slice(0, 6).map((f, i) => ({ key: `${f.name}-${i}`, file: f, name: f.name, thumb: /\.tiff?$/i.test(f.name) ? null : URL.createObjectURL(f), role: "level", level: i, on: true })));
      else return setError({ text: "Ce format n'est pas pris en charge. Importez un PDF, une image, ou un modèle GLB, OBJ ou STL. Un fichier DWG ou RVT s'exporte en PDF depuis votre logiciel." });
      setSource(first); setName(title);
    } catch { setError({ text: "Ce PDF n'a pas pu être ouvert. S'il est protégé par un mot de passe, exportez-en une copie libre." }); } finally { setBusy(""); }
  }
  // Un fichier choisi avant que la page ne soit prête ne doit pas être perdu.
  useEffect(() => { const f = input.current?.files; if (f?.length) void take(f); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const patch = (k: string, v: Partial<Page>) => setPages((l) => l.map((p) => (p.key === k ? { ...p, ...v } : p)));
  const chosen = pages.filter((p) => p.on), levels = chosen.filter((p) => p.role === "level").map((p) => p.level), dup = new Set(levels).size !== levels.length;
  const w = Number(width.replace(",", ".")), badWidth = !!width && !(w >= 2 && w <= 200);
  const problem = isModel ? null : !chosen.length ? "Choisissez au moins une page." : chosen.length > 6 ? "Six pages au maximum." : dup ? "Deux plans portent le même niveau." : badWidth ? "La largeur doit être comprise entre 2 et 200 mètres." : null;

  async function send(e: React.FormEvent) {
    e.preventDefault(); if (!source || problem || busy) return;
    setBusy("Envoi du projet"); setError(null);
    const f = new FormData(), n = name.trim() || "Mon projet";
    f.set("source", source); if (isModel) f.set("kind", "model");
    f.set("meta", JSON.stringify({ name: n, style, roof: roof || undefined, widthMeters: width ? w : undefined, pages: isModel ? [] : chosen.map(({ role, level }) => ({ role, level })) }));
    if (!isModel) chosen.forEach((p, i) => f.append("page", p.file, `page-${i + 1}`));
    try { const r = await api<{ id: string }>("/api/projects", { body: f }); router.push(`/projet/${r.id}`); }
    catch (x) { setError({ text: errorText(x), code: x instanceof ApiError ? x.code : undefined }); setBusy(""); }
  }

  if (!source) return (
    <div className={`drop on-dark ${over ? "over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files); }}>
      <img src="/images/plans/horizon.svg" alt="" />
      <div className="drop-in">
        <h1>Déposez votre plan</h1>
        <p className="lede">PDF, PNG, JPG, WebP ou TIFF. Les modèles GLB, OBJ et STL s&apos;ouvrent aussi.</p>
        <input ref={input} type="file" multiple className="sr" id="fichier" accept=".pdf,.png,.jpg,.jpeg,.webp,.tif,.tiff,.glb,.obj,.stl" onChange={(e) => { if (e.target.files) void take(e.target.files); e.target.value = ""; }} />
        <label htmlFor="fichier" className="btn btn-main">{busy ? <><span className="spin" />{busy}</> : "Choisir un fichier"}</label>
        {error && <p className="notice notice-bad" role="alert">{error.text}</p>}
        <p className="drop-note">{vision ? "Un croquis ou une photo de façade conviennent aussi." : "Pour un bon relevé : vue de dessus, murs pleins et foncés, angles droits. Les croquis à main levée ne sont pas encore lus."} Jusqu&apos;à {max} Mo.</p>
        <p className="drop-note">Pas de plan sous la main ? <Link href="/galerie">Partez d&apos;une maison de la galerie</Link>.</p>
      </div>
    </div>
  );
  const shown = pages[preview];
  return (
    <form className="wiz" onSubmit={send}>
      <div className="wiz-doc">
        {isModel ? <div className="wiz-file"><strong>{source.name}</strong><span>{(source.size / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo</span></div> : shown.thumb ? <img src={shown.thumb} alt={`Aperçu, ${shown.name}`} /> : <div className="wiz-file"><strong>{shown.name}</strong><span>Le format TIFF n&apos;a pas d&apos;aperçu, mais il sera bien lu.</span></div>}
      </div>
      <div className="wiz-form">
        <div className="row" style={{ justifyContent: "space-between" }}><h1>{isModel ? "Votre modèle" : "Votre projet"}</h1><button type="button" className="btn-text" onClick={() => { setSource(null); setPages([]); setError(null); }}>Changer de fichier</button></div>
        <label className="field"><span>Nom du projet</span><input className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} required /></label>
        {!isModel && <>
          <fieldset className="field"><legend>Pages à reconstruire</legend>
            <ul className="pages">{pages.map((p, i) => (
              <li key={p.key} className={p.on ? "on" : ""}>
                <label className="page-pick"><input type="checkbox" checked={p.on} onChange={(e) => { patch(p.key, { on: e.target.checked }); setPreview(i); }} />{p.thumb ? <img src={p.thumb} alt="" /> : <i />}<span>{p.name}</span></label>
                <button type="button" className="btn-text" onClick={() => setPreview(i)} aria-pressed={preview === i}>Aperçu</button>
                {p.on && <select className="input" aria-label={`Contenu de ${p.name}`} value={p.role === "view" ? "view" : p.level} onChange={(e) => patch(p.key, e.target.value === "view" ? { role: "view" } : { role: "level", level: Number(e.target.value) })}>{Array.from({ length: 8 }, (_, n) => <option key={n} value={n}>{levelName(n)}</option>)}{vision && <option value="view">Façade, croquis ou photo</option>}</select>}
              </li>))}</ul>
          </fieldset>
          <label className="field"><span>Largeur du bâtiment, en mètres</span><input className="input" inputMode="decimal" placeholder="Par exemple 12,40" value={width} onChange={(e) => setWidth(e.target.value)} aria-invalid={badWidth} /><small>Facultatif, mais recommandé : c&apos;est ce qui donne l&apos;échelle exacte. Sans elle, l&apos;échelle est estimée d&apos;après la largeur des portes.</small></label>
          <fieldset className="field"><legend>Style de départ</legend><div className="choices">{Object.entries(STYLES).map(([k, s]) => <button key={k} type="button" aria-pressed={style === k} onClick={() => setStyle(k)}>{s.label}</button>)}</div></fieldset>
          <label className="field"><span>Toiture</span><select className="input" value={roof} onChange={(e) => setRoof(e.target.value)}>{ROOFS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><small>Tout reste modifiable ensuite.</small></label>
        </>}
        {error && <div className="notice notice-bad" role="alert">{error.text}{["credits", "projects"].includes(error.code ?? "") && <> <Link href="/tarifs">Voir les formules</Link></>}</div>}
        <div className="wiz-send"><button className="btn btn-dark" disabled={!!busy || !!problem}>{busy ? <><span className="spin" />{busy}</> : isModel ? "Ouvrir en 3D" : "Reconstruire en 3D"}</button><small>{problem ?? (isModel ? "Sans crédit." : `Un crédit sur ${credits}${guest ? ", offert, sans compte" : ""}. Rendu si l'analyse échoue.`)}</small></div>
      </div>
    </form>
  );
}
