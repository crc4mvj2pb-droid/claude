import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
const N = 2 ** 16, OPT = { N, r: 8, p: 1, maxmem: 256 * N * 8 };
const derive = (pw: string, salt: Buffer) => new Promise<Buffer>((ok, ko) => scrypt(pw.normalize("NFKC"), salt, 32, OPT, (e, k) => (e ? ko(e) : ok(k))));
export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${(await derive(pw, salt)).toString("base64")}`;
}
export async function verifyPassword(pw: string, stored: string) {
  const [, s, h] = stored.split("$");
  if (!s || !h) return false;
  const want = Buffer.from(h, "base64");
  return timingSafeEqual(want, await derive(pw, Buffer.from(s, "base64")));
}
