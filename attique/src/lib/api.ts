export class ApiError extends Error { constructor(message: string, public code: string, public status: number) { super(message); } }
const PART = 4 * 1024 * 1024;
/** Au-delà de 4 Mo, le corps part en morceaux : les hébergeurs serverless refusent les grosses requêtes. */
async function split(body: BodyInit | undefined, signal?: AbortSignal): Promise<{ body?: BodyInit; headers?: Record<string, string> }> {
  const size = body instanceof Blob ? body.size : body instanceof FormData ? [...body.values()].reduce((s, x) => s + (x instanceof File ? x.size : x.length), 0) : 0;
  if (size < PART - 65536) return { body };
  const r = new Response(body), type = r.headers.get("content-type") ?? "application/octet-stream", all = await r.blob(), ids: string[] = [];
  for (let i = 0; i < all.size; i += PART) ids.push((await api<{ id: string }>("/api/uploads", { body: await all.slice(i, i + PART).arrayBuffer(), signal })).id);
  return { headers: { "x-upload-parts": ids.join(","), "x-upload-type": type } };
}
/** Appel JSON vers l'API ; les erreurs portent déjà un message destiné à l'utilisateur. */
export async function api<T = Record<string, unknown>>(url: string, init: { method?: string; json?: unknown; body?: BodyInit; signal?: AbortSignal; keepalive?: boolean } = {}): Promise<T> {
  let r: Response; const sent = await split(init.body, init.signal);
  try { r = await fetch(url, { method: init.method ?? (init.json !== undefined || init.body ? "POST" : "GET"), headers: init.json !== undefined ? { "content-type": "application/json" } : sent.headers, body: init.json !== undefined ? JSON.stringify(init.json) : sent.body, signal: init.signal, keepalive: init.keepalive }); }
  catch (e) { if ((e as Error).name === "AbortError") throw e; throw new ApiError("La connexion a été perdue. Vérifiez votre réseau, puis réessayez.", "network", 0); }
  const d = (await r.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!r.ok) throw new ApiError(d.error ?? "Le serveur n'a pas répondu correctement.", d.code ?? "error", r.status);
  return d as T;
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Une erreur est survenue.");
