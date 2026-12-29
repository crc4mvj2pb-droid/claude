import type { MetadataRoute } from "next";
export default (): MetadataRoute.Robots => ({ rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/espace", "/projet/"] } });
