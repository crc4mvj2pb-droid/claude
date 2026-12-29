import "server-only";
import { desc } from "drizzle-orm";
import { db, media } from "@/db";
import { RENDERED } from "./worlds";
export const listMedia = () => db.select({ id: media.id, filename: media.filename, width: media.width, height: media.height, size: media.size }).from(media).orderBy(desc(media.createdAt)).limit(300);
/** Images proposées dans les formulaires : la médiathèque, puis les photographies livrées avec le site. */
export async function imageOptions(): Promise<[string, string][]> {
  const m = await listMedia();
  return [...m.map((x): [string, string] => [`/media/${x.id}`, x.filename]), ...RENDERED.flatMap((s) => ["lieu", "moment", "matiere", "campagne"].map((k): [string, string] => [`/images/${s}-${k}.jpg`, `${s}, ${k}`]))];
}
