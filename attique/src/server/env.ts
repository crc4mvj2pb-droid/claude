import "server-only";
import { existsSync } from "node:fs";

const v = (k: string) => process.env[k]?.trim() || undefined;
export const env = {
  get databaseUrl() { return v("DATABASE_URL") ?? v("NETLIFY_DB_URL"); },
  /** Sur Netlify : la base est migrée au déploiement (netlify/database/migrations) et les fichiers vont dans Netlify Blobs. */
  get netlify() { return !v("DATABASE_URL") && !!v("NETLIFY_DB_URL"); },
  /** Netlify ne sait pas renvoyer une réponse de plus de 20 Mo. */
  get maxFile() { return (v("NETLIFY_DB_URL") ? 18 : 40) * 1024 * 1024; },
  get dataDir() { return v("DATA_DIR") ?? ".data"; },
  get appUrl() { return v("APP_URL") ?? v("URL") ?? "http://localhost:3000"; },
  get s3() { const [endpoint, bucket, key, secret] = [v("S3_ENDPOINT"), v("S3_BUCKET"), v("S3_ACCESS_KEY_ID"), v("S3_SECRET_ACCESS_KEY")]; return endpoint && bucket && key && secret ? { endpoint, bucket, key, secret, region: v("S3_REGION") ?? "auto" } : undefined; },
  /** Le moteur de vision n'est actif que sur demande explicite : il est facturé à l'usage. */
  get vision() { return v("VISION_ENGINE") === "claude"; },
  get visionModel() { return v("VISION_MODEL") ?? "claude-opus-5-6"; },
  get stripe() { const secret = v("STRIPE_SECRET_KEY"), hook = v("STRIPE_WEBHOOK_SECRET"); return secret && hook ? { secret, hook } : undefined; },
  price: (k: string) => v(`STRIPE_PRICE_${k.toUpperCase()}`),
  get renderPython() { const p = v("RENDER_PYTHON"); return p && existsSync(/*turbopackIgnore: true*/ p) ? p : undefined; },
  get jobRunner() { return v("JOB_RUNNER") === "worker" ? "worker" : "inline"; },
  get resend() { const key = v("RESEND_API_KEY"), from = v("EMAIL_FROM"); return key && from ? { key, from } : undefined; },
};
/** Ce que l'interface peut proposer sans mentir. */
export const capabilities = () => ({ vision: env.vision, cycles: !!env.renderPython || env.jobRunner === "worker", payments: !!env.stripe, email: !!env.resend });
export type Capabilities = ReturnType<typeof capabilities>;
