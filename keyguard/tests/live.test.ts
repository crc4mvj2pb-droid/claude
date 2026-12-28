import { expect, it } from 'vitest';
import { directGateway, emailSource, HibpCatalog, HibpPasswords } from '../src/core/security/breach';

/** Contre le vrai service, avec la clé et les adresses de test que Have I Been Pwned publie pour cela. `KEYGUARD_LIVE=1 npx vitest run tests/live.test.ts` */
const live = it.runIf(process.env.KEYGUARD_LIVE);
const key = '0'.repeat(32), at = (n: string) => `${n}@hibp-integration-tests.com`;

live('Pwned Passwords', async () => {
  const s = new HibpPasswords();
  expect(await s.occurrences('password')).toBeGreaterThan(1_000_000);
  expect(await s.occurrences(crypto.randomUUID())).toBe(0);
});
live('catalogue des fuites', async () => {
  const all = await new HibpCatalog().all();
  expect(all.length).toBeGreaterThan(900);
  expect(all.find(b => b.name === 'Adobe')).toMatchObject({ domain: 'adobe.com', verified: true, ignored: false });
});
live('adresses', async () => {
  // La clé de test n'ouvre pas l'état d'abonnement : on fixe ici ce qu'il aurait répondu.
  const s = await emailSource({ ...directGateway(key), plan: async () => ({ anonymous: false, perMinute: 10 }) });
  expect(await s.breaches(at('account-exists'))).toEqual(['Adobe']);
  expect((await s.breaches(at('multiple-breaches')))?.length).toBe(3);
  expect(await s.breaches(at('opt-out'))).toEqual([]);
  await expect(directGateway(key).plan()).rejects.toMatchObject({ code: 'breach_key_refused' });
});
