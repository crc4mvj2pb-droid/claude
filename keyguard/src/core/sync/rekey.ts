/**
 * Nouvelle clé de coffre, pour exclure un appareil perdu.
 *
 * Tout est rechiffré avec une clé neuve et le jeton du serveur change : l'appareil exclu ne reçoit plus rien
 * et ne pourrait plus rien lire. Même principe que pour une rotation de mot de passe :
 *  1. la nouvelle clé est gardée, chiffrée, sur le disque AVANT de contacter le serveur ;
 *  2. une réponse perdue n'est pas interprétée : on demande au serveur quel jeton il reconnaît ;
 *  3. l'ancienne clé n'est abandonnée qu'une fois la nouvelle confirmée, dans une seule écriture atomique.
 */
import { fromB64, toB64, type Bytes } from '../crypto/bytes';
import { importVaultKey, newVaultKey, openJson, sealJson, unlockKeyring, type UnlockMethod, type VaultHeader } from '../crypto/keyring';
import { KeyguardError } from '../errors';
import type { PendingRekey, StoragePort } from '../vault/storage';
import type { Vault } from '../vault/vault';
import { newSyncToken, parsePairing, portable, SyncEngine } from './engine';
import { httpTransport, type SyncTransport } from './transport';

type MakeTransport = (cfg: { url: string; token: string }, vaultId: string) => SyncTransport;
interface Secret { raw: string; token: string; recoveryCode: string }
const context = (h: VaultHeader) => `keyguard/v1/rekey/${h.vaultId}`;

const accepts = async (t: SyncTransport): Promise<boolean> => {
  try { await t.pull(Number.MAX_SAFE_INTEGER); return true; }
  catch (e) { if (e instanceof KeyguardError && e.code === 'sync_refused') return false; throw e; }
};

/** Renvoie le nouveau code de récupération. Le mot de passe maître ne change pas. */
export const rekey = (vault: Vault, storage: StoragePort, password: string, make: MakeTransport = httpTransport) => vault.withKeys(() => change(vault, storage, password, make));
async function change(vault: Vault, storage: StoragePort, password: string, make: MakeTransport): Promise<string> {
  await vault.prove({ type: 'master', password });
  // Une demande précédente dont l'issue est inconnue passe d'abord : l'écraser perdrait la clé qu'elle a peut-être installée.
  const earlier = await conclude(vault, storage, make);
  if (earlier) return earlier;
  const cfg = vault.settings.sync, id = vault.header.vaultId;
  let base = vault.header;
  const { header, raw, recoveryCode } = await newVaultKey(password, id, vault.header.createdAt);
  if (!cfg) {
    await vault.adoptKey(header, await importVaultKey(raw), null);
    return recoveryCode;
  }
  const token = newSyncToken(), old = make(cfg, id);
  const pending: PendingRekey = { header, secret: await vault.sealSecret({ raw: toB64(raw), token, recoveryCode } satisfies Secret, context(header)) };
  await storage.write({ rekey: pending });
  const key = await importVaultKey(raw);
  for (let i = 0; ; i++) {
    let seq: number;
    try {
      await new SyncEngine(vault, storage, old).run();
      // Mot de passe maître changé entre-temps sur un autre appareil : ne pas remettre l'ancien en vigueur.
      if (vault.header !== base) { await vault.prove({ type: 'master', password }); base = vault.header; }
      seq = (await old.pull(Number.MAX_SAFE_INTEGER)).seq;
    } catch (e) { await storage.write({ rekey: null }); throw e; } // rien n'a encore été demandé
    try {
      const { records } = await vault.resealed(header, key, { ...cfg, token });
      const done = await old.rekey({ baseSeq: seq, token, header: { value: portable(header), sealed: await sealJson(key, portable(header), `keyguard/v1/header/${id}`) }, records });
      if (done) break;
    } catch {
      if (await conclude(vault, storage, make)) return recoveryCode;
      throw new KeyguardError('sync_unreachable');
    }
    if (i >= 4) { await storage.write({ rekey: null }); throw new KeyguardError('sync_unreachable'); } // un autre appareil écrit sans arrêt
  }
  await vault.adoptKey(header, key, { ...cfg, token });
  return recoveryCode;
}

/**
 * Termine un changement de clé dont l'issue est restée inconnue (réponse perdue, fermeture).
 * Renvoie le code de récupération s'il a eu lieu, null s'il n'a pas eu lieu ou s'il n'y en avait pas. Lève si le serveur est injoignable.
 */
export const settle = (vault: Vault, storage: StoragePort, make: MakeTransport = httpTransport) => vault.withKeys(() => conclude(vault, storage, make));
async function conclude(vault: Vault, storage: StoragePort, make: MakeTransport): Promise<string | null> {
  const p = await storage.readRekey();
  if (!p) return null;
  const cfg = vault.settings.sync, id = vault.header.vaultId;
  let s: Secret;
  try { s = await vault.openSecret<Secret>(p.secret, context(p.header)); } catch { await storage.write({ rekey: null }); return null; } // déjà adopté
  if (!cfg) { await storage.write({ rekey: null }); return null; }
  if (await accepts(make({ ...cfg, token: s.token }, id))) {
    await vault.adoptKey(p.header, await importVaultKey(fromB64(s.raw) as Bytes), { ...cfg, token: s.token });
    return s.recoveryCode;
  }
  // Le nouveau jeton est inconnu ET l'ancien encore reconnu : la demande n'a pas été appliquée.
  if (await accepts(make(cfg, id))) { await storage.write({ rekey: null }); return null; }
  throw new KeyguardError('sync_refused');
}

/** Appareil conservé, après un changement de clé fait ailleurs. Ses modifications non envoyées sont gardées et fusionnées. */
export const rejoin = (vault: Vault, code: string, method: UnlockMethod, make: MakeTransport = httpTransport) => vault.withKeys(() => reconnect(vault, code, method, make));
async function reconnect(vault: Vault, code: string, method: UnlockMethod, make: MakeTransport): Promise<void> {
  const { cfg, id } = parsePairing(code);
  if (id !== vault.header.vaultId) throw new KeyguardError('invalid_pairing');
  const r = await make(cfg, id).pull(Number.MAX_SAFE_INTEGER);
  const header = r.header.value.value;
  if (header.vaultId !== id) throw new KeyguardError('invalid_pairing');
  const key = await unlockKeyring(header, method);
  try { await openJson(key, r.header.value.sealed, `keyguard/v1/header/${id}`); } catch { throw new KeyguardError('corrupted'); }
  await vault.adoptKey(portable(header), key, cfg);
}
