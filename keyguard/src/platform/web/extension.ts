/** Capacités propres à l'extension de navigateur. Hors extension, tout est désactivé proprement. */
interface ChromeApi {
  runtime: {
    id: string; getURL(p: string): string; sendMessage(m: unknown): Promise<unknown>;
    onMessage: { addListener(f: (m: unknown, sender: { id?: string; url?: string }, reply: (r: unknown) => void) => boolean | undefined): void };
  };
  permissions: { request(p: { origins: string[] }): Promise<boolean>; contains(p: { origins: string[] }): Promise<boolean> };
  tabs: {
    query(q: object): Promise<{ id?: number; url?: string }[]>; create(p: { url: string }): Promise<unknown>;
    update(id: number, p: { active: boolean }): Promise<unknown>;
  };
  scripting: { executeScript<A extends unknown[], R>(o: { target: { tabId: number }; func: (...a: A) => R; args: A }): Promise<{ result?: R }[]> };
}
export const isExtension = /^(chrome|moz)-extension:$/.test(location.protocol);
export const chromeApi = () => (globalThis as unknown as { chrome: ChromeApi }).chrome;

/** Demande l'accès à UNE origine, au moment où l'utilisateur en a besoin. À appeler depuis un clic. */
export async function requestOrigin(url: string): Promise<boolean> {
  if (!isExtension) return true;
  // Un motif d'autorisation ne porte pas de numéro de port.
  try { const u = new URL(url); return await chromeApi().permissions.request({ origins: [`${u.protocol}//${u.hostname}/*`] }); } catch { return false; }
}

export type Ask = { type: 'kg:find'; host: string } | { type: 'kg:secret' | 'kg:change' | 'kg:otp'; host: string; id: string };
export interface Found { items: { id: string; name: string; username: string; pending: boolean; change: boolean; otp: boolean }[] }

/** Seule la fenêtre de l'extension est écoutée : ni les pages web, ni un script injecté. */
export function onAsk(handler: (m: Ask) => unknown) {
  if (!isExtension) return;
  chromeApi().runtime.onMessage.addListener((m, sender, reply) => {
    const c = chromeApi().runtime;
    if (sender.id !== c.id || sender.url?.split(/[?#]/)[0] !== c.getURL('popup.html')) return undefined;
    const r = handler(m as Ask);
    if (r instanceof Promise) { void r.then(reply, () => reply(undefined)); return true; }
    if (r !== undefined) reply(r);
    return undefined;
  });
}

/** Hôte exact, à « www. » près. Un sous-domaine ou un domaine ressemblant ne correspond PAS. */
export const siteOf = (url: string): string | null => {
  try {
    const u = new URL(url);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    return u.protocol === 'https:' || (local && u.protocol === 'http:') ? u.host.replace(/^www\./, '') : null;
  } catch { return null; }
};
