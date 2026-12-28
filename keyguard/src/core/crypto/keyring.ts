/**
 * Hiérarchie de clés.
 *
 *   mot de passe maître --Argon2id--> HKDF --> KEK maître ----+
 *   code de récupération (160 bits) --HKDF--> KEK secours ----+--> déballe la clé de coffre (aléatoire, 256 bits)
 *   passkey (WebAuthn PRF) ----------HKDF--> KEK passkey -----+
 *
 * La clé de coffre chiffre chaque enregistrement (AES-256-GCM, IV aléatoire, contexte authentifié).
 */
import { argon2id } from 'hash-wasm';
import { KeyguardError } from '../errors';
import { fromB64, fromBase32, fromUtf8, toB64, toBase32, utf8, type Bytes } from './bytes';
import { randomBytes } from './random';

export interface KdfParams { alg: 'argon2id'; memoryKiB: number; iterations: number; parallelism: number; salt: string }
export interface Sealed { iv: string; ct: string }
export interface PasskeyWrap extends Sealed { credentialId: string; prfSalt: string }

export interface VaultHeader {
  format: 1;
  vaultId: string;
  createdAt: number;
  kdf: KdfParams;
  wraps: { master: Sealed; recovery: Sealed; passkey: PasskeyWrap | null };
}

export const DEFAULT_KDF = { alg: 'argon2id', memoryKiB: 65536, iterations: 3, parallelism: 1 } as const;

const subtle = crypto.subtle;

export async function seal(key: CryptoKey, plain: Bytes, context: string): Promise<Sealed> {
  const iv = randomBytes(12);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(context) }, key, plain);
  return { iv: toB64(iv), ct: toB64(new Uint8Array(ct)) };
}

export async function open(key: CryptoKey, box: Sealed, context: string): Promise<Bytes> {
  const pt = await subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(box.iv), additionalData: utf8(context) }, key, fromB64(box.ct));
  return new Uint8Array(pt);
}

export const sealJson = (key: CryptoKey, value: unknown, context: string) => seal(key, utf8(JSON.stringify(value)), context);
export async function openJson<T>(key: CryptoKey, box: Sealed, context: string): Promise<T> {
  return JSON.parse(fromUtf8(await open(key, box, context))) as T;
}

async function kekFrom(ikm: Bytes, purpose: string, salt: Bytes): Promise<CryptoKey> {
  const base = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: utf8(`keyguard/v1/${purpose}`) },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** NFKC : le même mot de passe saisi sur deux claviers/OS doit donner les mêmes octets. */
async function masterKek(password: string, kdf: KdfParams, vaultId: string): Promise<CryptoKey> {
  const sane = kdf.alg === 'argon2id' && kdf.memoryKiB >= 19456 && kdf.memoryKiB <= 1048576
    && kdf.iterations >= 2 && kdf.iterations <= 20 && kdf.parallelism >= 1 && kdf.parallelism <= 8;
  if (!sane) throw new KeyguardError('corrupted', 'Paramètres de dérivation hors limites');
  const raw = await argon2id({
    password: utf8(password.normalize('NFKC')), salt: fromB64(kdf.salt), hashLength: 32,
    memorySize: kdf.memoryKiB, iterations: kdf.iterations, parallelism: kdf.parallelism, outputType: 'binary',
  });
  const key = await kekFrom(raw as Bytes, 'master', utf8(vaultId));
  raw.fill(0);
  return key;
}

const recoveryKek = (code: string, vaultId: string) => kekFrom(parseRecoveryCode(code), 'recovery', utf8(vaultId));
const passkeyKek = (prf: Bytes, vaultId: string) => kekFrom(prf, 'passkey', utf8(vaultId));
const ctx = (h: { vaultId: string }, which: string) => `keyguard/v1/wrap/${h.vaultId}/${which}`;

export function newRecoveryCode(): string {
  return toBase32(randomBytes(20)).match(/.{4}/g)!.join('-');
}
function parseRecoveryCode(code: string): Bytes {
  const clean = code.toUpperCase().replace(/[\s-]/g, '').replace(/0/g, 'O').replace(/1/g, 'I').replace(/8/g, 'B');
  if (!/^[A-Z2-7]{32}$/.test(clean)) throw new KeyguardError('bad_credentials');
  return fromBase32(clean);
}

export type UnlockMethod =
  | { type: 'master'; password: string }
  | { type: 'recovery'; code: string }
  | { type: 'passkey'; prf: Bytes };

async function unwrap(header: VaultHeader, method: UnlockMethod): Promise<Bytes> {
  let kek: CryptoKey, box: Sealed | null;
  if (method.type === 'master') { kek = await masterKek(method.password, header.kdf, header.vaultId); box = header.wraps.master; }
  else if (method.type === 'recovery') { kek = await recoveryKek(method.code, header.vaultId); box = header.wraps.recovery; }
  else { kek = await passkeyKek(method.prf, header.vaultId); box = header.wraps.passkey; }
  if (!box) throw new KeyguardError('bad_credentials');
  try { return await open(kek, box, ctx(header, method.type)); }
  catch { throw new KeyguardError('bad_credentials'); }
}

/** La clé de session n'est pas extractible : le code applicatif ne peut pas en relire les octets. */
export const importVaultKey = (raw: Bytes) => sessionKey(raw);
async function sessionKey(raw: Bytes): Promise<CryptoKey> {
  const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  raw.fill(0);
  return key;
}

export async function createKeyring(password: string, vaultId: string, now: number) {
  const { header, recoveryCode, raw } = await newVaultKey(password, vaultId, now);
  return { header, recoveryCode, key: await sessionKey(raw) };
}
/** `raw` ne sert qu'au changement de clé, le temps de le mener à bien. */
export async function newVaultKey(password: string, vaultId: string, now: number) {
  const raw = randomBytes(32);
  const kdf: KdfParams = { ...DEFAULT_KDF, salt: toB64(randomBytes(16)) };
  const recoveryCode = newRecoveryCode();
  const header: VaultHeader = {
    format: 1, vaultId, createdAt: now, kdf,
    wraps: {
      master: await seal(await masterKek(password, kdf, vaultId), raw, ctx({ vaultId }, 'master')),
      recovery: await seal(await recoveryKek(recoveryCode, vaultId), raw, ctx({ vaultId }, 'recovery')),
      passkey: null,
    },
  };
  return { header, recoveryCode, raw };
}

export async function unlockKeyring(header: VaultHeader, method: UnlockMethod): Promise<CryptoKey> {
  return sessionKey(await unwrap(header, method));
}

export async function rewrapMaster(header: VaultHeader, proof: UnlockMethod, newPassword: string): Promise<VaultHeader> {
  const raw = await unwrap(header, proof);
  const kdf: KdfParams = { ...DEFAULT_KDF, salt: toB64(randomBytes(16)) };
  const master = await seal(await masterKek(newPassword, kdf, header.vaultId), raw, ctx(header, 'master'));
  raw.fill(0);
  return { ...header, kdf, wraps: { ...header.wraps, master } };
}

export async function rewrapRecovery(header: VaultHeader, proof: UnlockMethod) {
  const raw = await unwrap(header, proof);
  const recoveryCode = newRecoveryCode();
  const recovery = await seal(await recoveryKek(recoveryCode, header.vaultId), raw, ctx(header, 'recovery'));
  raw.fill(0);
  return { header: { ...header, wraps: { ...header.wraps, recovery } } as VaultHeader, recoveryCode };
}

export async function addPasskey(
  header: VaultHeader, proof: UnlockMethod, passkey: { credentialId: string; prfSalt: string; prf: Bytes },
): Promise<VaultHeader> {
  const raw = await unwrap(header, proof);
  const box = await seal(await passkeyKek(passkey.prf, header.vaultId), raw, ctx(header, 'passkey'));
  raw.fill(0);
  return { ...header, wraps: { ...header.wraps, passkey: { ...box, credentialId: passkey.credentialId, prfSalt: passkey.prfSalt } } };
}
