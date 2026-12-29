import "server-only";
export const SITE_URL = (process.env.SITE_URL ?? process.env.URL ?? "http://localhost:3000").replace(/\/$/, "");
export const IS_PRODUCTION = process.env.APP_ENV === "production";
export const STRIPE_KEY = process.env.STRIPE_SECRET_KEY ?? "";
export const STRIPE_LIVE = /^(sk|rk)_live_/.test(STRIPE_KEY);
