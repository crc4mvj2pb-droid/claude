import { NextResponse } from "next/server";
import { handleWebhook } from "@/server/billing";
import { route } from "@/server/http";
export const POST = route(async (req) => { await handleWebhook(await req.text(), req.headers.get("stripe-signature") ?? ""); return NextResponse.json({ received: true }); });
