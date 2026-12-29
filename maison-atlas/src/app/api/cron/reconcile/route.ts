import { revalidatePath } from "next/cache";
import { reconcile } from "@/lib/orders";
import { sameString } from "@/lib/security";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const s = process.env.CRON_SECRET;
  if (!s || !sameString(req.headers.get("authorization") ?? "", `Bearer ${s}`)) return new Response("Non autorisé", { status: 401 });
  if (new URL(req.url).searchParams.has("tout")) { revalidatePath("/", "layout"); return Response.json({ pages: "régénérées" }); }
  const r = await reconcile();
  if (r.checked > r.stillPending) revalidatePath("/parfums/[slug]", "page");
  return Response.json(r);
}
