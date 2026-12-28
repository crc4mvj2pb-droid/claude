/** Codes 2FA des comptes : lecture des clés données par les sites (texte ou otpauth://) et calcul du code (RFC 6238). */
import { KeyguardError } from '../errors';
import { fromBase32 } from './bytes';

export interface Otp { secret: string; digits: number; period: number; hash: 'SHA-1' | 'SHA-256' | 'SHA-512' }

/** Lève `invalid_otp` plutôt que d'accepter une clé approximative : un code faux ferait croire à une panne du site. */
export function parseOtp(raw: string): Otp {
  const bad = () => new KeyguardError('invalid_otp');
  const s = raw.trim();
  let secret = s, digits = 6, period = 30, hash: Otp['hash'] = 'SHA-1';
  if (/^[a-z]+:/i.test(s)) {
    let u: URL;
    try { u = new URL(s); } catch { throw bad(); }
    // Les codes à compteur (hotp) et le format propre à Steam ne se calculent pas ainsi.
    if (u.protocol !== 'otpauth:' || !/^\/\/totp\//i.test(u.href.slice('otpauth:'.length)) || u.searchParams.get('encoder')) throw bad();
    const q = u.searchParams;
    secret = q.get('secret') ?? '';
    digits = Number(q.get('digits') ?? 6); period = Number(q.get('period') ?? 30);
    const h = (q.get('algorithm') ?? 'SHA1').toUpperCase().replace('-', '');
    if (h !== 'SHA1' && h !== 'SHA256' && h !== 'SHA512') throw bad();
    hash = `SHA-${h.slice(3)}` as Otp['hash'];
  }
  secret = secret.toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
  if (!/^[A-Z2-7]{16,256}$/.test(secret) || ![6, 7, 8].includes(digits) || !Number.isInteger(period) || period < 15 || period > 120) throw bad();
  return { secret, digits, period, hash };
}

export async function otpCode(o: Otp, atMs: number): Promise<{ code: string; expiresIn: number }> {
  const t = Math.floor(atMs / 1000), msg = new DataView(new ArrayBuffer(8));
  msg.setBigUint64(0, BigInt(Math.floor(t / o.period)));
  const key = await crypto.subtle.importKey('raw', fromBase32(o.secret), { name: 'HMAC', hash: o.hash }, false, ['sign']);
  const mac = new DataView(await crypto.subtle.sign('HMAC', key, msg.buffer));
  const n = mac.getUint32(mac.getUint8(mac.byteLength - 1) & 15) & 0x7fffffff;
  return { code: String(n % 10 ** o.digits).padStart(o.digits, '0'), expiresIn: o.period - (t % o.period) };
}

export const sameOtp = (a: Otp | null | undefined, b: Otp | null | undefined) => (a?.secret ?? null) === (b?.secret ?? null);
/** Forme lisible, pour la réafficher dans un formulaire. */
export const otpText = (o: Otp) => (o.digits === 6 && o.period === 30 && o.hash === 'SHA-1' ? o.secret
  : `otpauth://totp/compte?secret=${o.secret}&digits=${o.digits}&period=${o.period}&algorithm=${o.hash.replace('-', '')}`);
