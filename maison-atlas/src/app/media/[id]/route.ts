import { eq } from "drizzle-orm";
import { db, media } from "@/db";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id.replace(/\.webp$/, "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response(null, { status: 404 });
  const [m] = await db.select().from(media).where(eq(media.id, id));
  return m ? new Response(new Uint8Array(m.data), { headers: { "Content-Type": m.mime, "Cache-Control": "public, max-age=31536000, immutable" } }) : new Response(null, { status: 404 });
}
