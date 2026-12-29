import { NextResponse } from "next/server";
import { requireUser } from "@/server/auth";
import { getDb, t } from "@/server/db";
import { route } from "@/server/http";
import { deleteAsset } from "@/server/projects";
import { get, ownAsset } from "@/server/storage";

type Ctx = { params: Promise<{ id: string }> };
const INLINE = ["image/png", "image/webp"];
export const GET = route(async (req, { params }: Ctx) => {
  const u = await requireUser(), a = await ownAsset((await params).id, u.id), download = new URL(req.url).searchParams.has("download");
  if (download) await (await getDb()).insert(t.downloads).values({ userId: u.id, projectId: a.projectId, format: a.mime === "image/png" ? "png" : (a.filename.split(".").at(-1) ?? "").slice(0, 8), filename: a.filename });
  return new NextResponse(new Uint8Array(await get(a.key)), { headers: {
    "content-type": INLINE.includes(a.mime) ? a.mime : "application/octet-stream", "x-content-type-options": "nosniff", "content-security-policy": "sandbox", "cache-control": "private, max-age=31536000, immutable",
    ...(download || !INLINE.includes(a.mime) ? { "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.filename)}` } : {}),
  } });
});
export const DELETE = route(async (_req, { params }: Ctx) => { await deleteAsset((await params).id, (await requireUser()).id); return NextResponse.json({ ok: true }); });
