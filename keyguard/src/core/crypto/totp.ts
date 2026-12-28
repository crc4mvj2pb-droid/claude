/** TOTP (RFC 6238, HMAC-SHA1, 6 chiffres, 30 s) : compatible avec les applications d'authentification courantes. */
import { fromBase32, toBase32 } from './bytes';
import { randomBytes } from './random';

export const newTotpSecret = () => toBase32(randomBytes(20));

export async function totpCode(secret: string, atMs: number): Promise<string> {
  const msg = new DataView(new ArrayBuffer(8));
  msg.setBigUint64(0, BigInt(Math.floor(atMs / 30000)));
  const key = await crypto.subtle.importKey('raw', fromBase32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const mac = new DataView(await crypto.subtle.sign('HMAC', key, msg.buffer));
  const offset = mac.getUint8(19) & 15;
  return String((mac.getUint32(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** Accepte la fenêtre précédente et la suivante pour tolérer un léger décalage d'horloge. */
export async function verifyTotp(secret: string, code: string, atMs: number): Promise<boolean> {
  const clean = code.replace(/\s/g, '');
  for (const d of [0, -30000, 30000]) if ((await totpCode(secret, atMs + d)) === clean) return true;
  return false;
}

export const totpUri = (secret: string, label: string) =>
  `otpauth://totp/KEYGUARD:${encodeURIComponent(label)}?secret=${secret}&issuer=KEYGUARD`;
