import { NextResponse } from "next/server";
import { currentUser, ensureUser } from "@/server/auth";
import { AppError, clientIp, limit, route } from "@/server/http";
import { PART, savePart } from "@/server/uploads";

/** Un morceau d'un envoi trop lourd pour une seule requête ; voir server/uploads.ts. */
export const POST = route(async (req) => {
  await limit(`upload:${clientIp(req)}`, 400, 3600);
  if (!(await currentUser())) await limit(`guest:${clientIp(req)}`, 8, 86400);
  const data = new Uint8Array(await req.arrayBuffer());
  if (!data.length || data.length > PART) throw new AppError(413, "Morceau de fichier invalide.");
  return NextResponse.json({ id: await savePart(await ensureUser(), data) });
});
