import type { Product } from "@/db/schema";
export const toActor = (p: Pick<Product, "slug" | "name" | "ref" | "time" | "place" | "atmosphere" | "imagePlace">) => ({ slug: p.slug, name: p.name, refNo: p.ref, time: p.time, place: p.place, atmosphere: p.atmosphere, image: p.imagePlace });
