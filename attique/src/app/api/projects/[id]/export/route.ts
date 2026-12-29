import { NextResponse } from "next/server";
import { z } from "zod";
import { buildMeshes } from "@/engine/build";
import { toDXF, toGLB, toOBJ, toSTL } from "@/engine/export";
import { planSvg } from "@/engine/plan-svg";
import { FORMAT_LABEL, PLANS } from "@/lib/plans";
import { requireUser, userPlan } from "@/server/auth";
import { getDb, t } from "@/server/db";
import { AppError, route } from "@/server/http";
import { ownProject } from "@/server/projects";

export const GET = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const u = await requireUser(), p = await ownProject((await params).id, u.id), q = new URL(req.url).searchParams;
  const format = z.enum(["svg", "glb", "obj", "stl", "dxf"]).parse(q.get("format"));
  if (!userPlan(u).exports.includes(format)) throw new AppError(402, `L'export ${FORMAT_LABEL[format].name} est compris à partir de la formule ${PLANS.find((x) => x.exports.includes(format))!.name}.`, "plan");
  if (!p.model) throw new AppError(400, "Ce projet n'a pas de modèle à exporter.");
  const level = Math.min(p.model.levels.length - 1, Math.max(0, Number(q.get("level") ?? 0) || 0));
  const parts = () => buildMeshes(p.model!, { trees: format !== "stl", ground: false, furniture: format !== "stl", leaves: 0.8 });
  const [body, mime]: [BodyInit, string] = format === "glb" ? [toGLB(parts()), "model/gltf-binary"] : format === "obj" ? [toOBJ(parts()), "model/obj"] : format === "stl" ? [toSTL(parts()), "model/stl"]
    : format === "dxf" ? [toDXF(p.model), "application/dxf"] : [planSvg(p.model, level).svg, "image/svg+xml"];
  const base = p.name.normalize("NFD").replace(/[^\w -]/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "projet", filename = `${base}${format === "svg" ? `-niveau-${level}` : ""}.${format}`;
  await (await getDb()).insert(t.downloads).values({ userId: u.id, projectId: p.id, format, filename });
  return new NextResponse(body, { headers: { "content-type": mime, "content-disposition": `attachment; filename="${filename}"`, "cache-control": "no-store" } });
});
