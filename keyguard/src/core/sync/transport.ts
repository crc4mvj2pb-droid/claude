import type { Sealed, VaultHeader } from '../crypto/keyring';
import { KeyguardError } from '../errors';
import type { StoredRecord } from '../vault/storage';

export interface RemoteHeader {
  /** Lisible : permet à un nouvel appareil de demander le mot de passe maître. */
  value: VaultHeader;
  /** Même contenu, scellé par la clé de coffre : seule cette version est adoptée par un appareil déjà en service. */
  sealed: Sealed;
}
export interface RemoteChange { key: string; seq: number; record: StoredRecord | null }
export interface PullResult { seq: number; header: { seq: number; value: RemoteHeader }; changes: RemoteChange[] }
export interface PushRequest {
  header?: { baseSeq: number; value: RemoteHeader };
  changes: { key: string; baseSeq: number; record: StoredRecord | null }[];
}
export interface PushResult { accepted: { key: string; seq: number }[]; conflicts: string[]; headerSeq: number | null }

/** Le serveur ne voit que des enregistrements chiffrés et des numéros d'ordre. */
export interface SyncTransport {
  create(header: RemoteHeader, registrationKey: string): Promise<{ seq: number }>;
  pull(since: number): Promise<PullResult>;
  push(req: PushRequest): Promise<PushResult>;
  destroy(): Promise<void>;
}

export interface SyncConfig { url: string; token: string }

export function httpTransport(cfg: SyncConfig, vaultId: string, fetcher: typeof fetch = (...a) => fetch(...a)): SyncTransport {
  const call = async <T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> => {
    let res: Response;
    try {
      res = await fetcher(`${cfg.url}/api/v1/vaults/${vaultId}${path}`, {
        method, body: body === undefined ? null : JSON.stringify(body), credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
        headers: { ...headers, Authorization: `Bearer ${cfg.token}`, ...(body !== undefined && { 'Content-Type': 'application/json' }) },
        signal: AbortSignal.timeout(20_000),
      });
    } catch { throw new KeyguardError('sync_unreachable'); }
    if (res.status === 401 || res.status === 403) throw new KeyguardError('sync_refused');
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) throw new KeyguardError('sync_unreachable');
    return await res.json() as T;
  };
  return {
    create: (header, key) => call('POST', '', { header }, { 'X-Registration-Key': key }),
    pull: since => call('GET', `/changes?since=${since}`),
    push: req => call('POST', '/changes', req),
    destroy: () => call('DELETE', ''),
  };
}

/** https obligatoire, sauf boucle locale. Renvoie l'origine seule. */
export function syncOrigin(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    return u.protocol === 'https:' || (local && u.protocol === 'http:') ? u.origin : null;
  } catch { return null; }
}
