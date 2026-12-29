import Image from "next/image";
import { deleteMedia, uploadMedia } from "@/actions/admin";
import { Head } from "@/components/admin";
import { ActionForm } from "@/components/form";
import { requirePermission } from "@/lib/auth";
import { listMedia } from "@/lib/media";
export const metadata = { title: "Médiathèque" };
export default async function Medias() {
  await requirePermission("content"); const ms = await listMedia();
  return (<><Head title="Médiathèque" /><div className="mb-12 max-w-xl"><ActionForm action={uploadMedia} submit="Ajouter l'image" fields={[{ name: "file", label: "Image (4 Mo au maximum)", type: "file", required: true, hint: "Idéalement 2400 pixels de large. L'optimisation est automatique." }]} /></div>
    {!ms.length && <p className="text-muted">Aucune image ajoutée. Les photographies livrées avec le site restent disponibles dans les formulaires.</p>}
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-8">{ms.map((m) => <li key={m.id} className="grid content-start gap-2"><div className="relative aspect-[4/3] bg-sand/40"><Image src={`/media/${m.id}`} alt={m.filename} fill sizes="260px" className="object-contain" /></div><p className="truncate text-base">{m.filename}</p><p className="num text-base text-muted">{m.width} × {m.height}, {Math.round(m.size / 1024)} Ko</p><code className="block overflow-x-auto text-sm">/media/{m.id}</code><ActionForm action={deleteMedia} submit="Supprimer" quiet hidden={{ id: m.id }} fields={[]} /></li>)}</ul></>);
}
