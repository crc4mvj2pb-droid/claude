import type { NextConfig } from "next";
const dev = process.env.NODE_ENV !== "production";
const analytics = process.env.NEXT_PUBLIC_ANALYTICS_SRC ? ` ${new URL(process.env.NEXT_PUBLIC_ANALYTICS_SRC).origin}` : "";
// Les pages publiques sont statiques : un nonce par requête est impossible, d'où 'unsafe-inline' pour l'amorçage de Next.
const csp = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}${analytics}`, "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "font-src 'self'", `connect-src 'self' blob:${analytics}`, "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'",
  "form-action 'self' https://checkout.stripe.com", "frame-ancestors 'none'",
].join("; ");
const config: NextConfig = {
  poweredByHeader: false,
  images: { formats: ["image/avif", "image/webp"], qualities: [70, 82, 90], deviceSizes: [420, 640, 828, 1080, 1440, 1920, 2400], minimumCacheTTL: 60 * 60 * 24 * 30, localPatterns: [{ pathname: "/images/**" }, { pathname: "/flacons/**" }, { pathname: "/media/**" }] },
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  async headers() {
    const long = [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" }];
    return [
      { source: "/(.*)", headers: [
        { key: "Content-Security-Policy", value: csp }, { key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "DENY" }, { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }, ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]),
      ] },
      { source: "/flacons/(.*)", headers: long }, { source: "/models/(.*)", headers: long }, { source: "/images/(.*)", headers: long },
      { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Cache-Control", value: "private, no-store" }] },
    ];
  },
};
export default config;
