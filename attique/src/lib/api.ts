export class ApiError extends Error { constructor(message: string, public code: string, public status: number) { super(message); } }
/** Appel JSON vers l'API ; les erreurs portent déjà un message destiné à l'utilisateur. */
export async function api<T = Record<string, unknown>>(url: string, init: { method?: string; json?: unknown; body?: BodyInit; signal?: AbortSignal; keepalive?: boolean } = {}): Promise<T> {
  let r: Response;
  try { r = await fetch(url, { method: init.method ?? (init.json !== undefined || init.body ? "POST" : "GET"), headers: init.json !== undefined ? { "content-type": "application/json" } : undefined, body: init.json !== undefined ? JSON.stringify(init.json) : init.body, signal: init.signal, keepalive: init.keepalive }); }
  catch (e) { if ((e as Error).name === "AbortError") throw e; throw new ApiError("La connexion a été perdue. Vérifiez votre réseau, puis réessayez.", "network", 0); }
  const d = (await r.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!r.ok) throw new ApiError(d.error ?? "Le serveur n'a pas répondu correctement.", d.code ?? "error", r.status);
  return d as T;
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Une erreur est survenue.");
