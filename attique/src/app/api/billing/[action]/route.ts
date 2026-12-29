import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/server/auth";
import { checkout, portal } from "@/server/billing";
import { AppError, route } from "@/server/http";

const Item = z.union([z.object({ plan: z.enum(["home", "pro", "studio"]), yearly: z.boolean() }), z.object({ pack: z.enum(["pack10", "pack50"]) })]);
export const POST = route(async (req, { params }: { params: Promise<{ action: string }> }) => {
  const { action } = await params, u = await requireUser();
  if (u.guest) throw new AppError(401, "Créez votre compte avant de choisir une formule.", "auth");
  if (action === "checkout") return NextResponse.json({ url: await checkout(u, Item.parse(await req.json())) });
  if (action === "portal") return NextResponse.json({ url: await portal(u) });
  throw new AppError(404, "Action inconnue.");
});
