import { describe, expect, it } from 'vitest';
import { fromBase32, toBase32, utf8 } from '../src/core/crypto/bytes';
import { randomInt } from '../src/core/crypto/random';
import { totpCode, verifyTotp } from '../src/core/crypto/totp';
import { entropyBits, generatePassword, PRESETS } from '../src/core/generator';
import { exportBackup, importBackup } from '../src/core/vault/backup';
import { MemoryStorage } from '../src/core/vault/storage';
import { Vault } from '../src/core/vault/vault';
import { MASTER, setup } from './helpers';

describe('TOTP', () => {
  it('respecte les vecteurs de la RFC 6238', async () => {
    const secret = toBase32(utf8('12345678901234567890'));
    expect(await totpCode(secret, 59_000)).toBe('287082');
    expect(await totpCode(secret, 1111111109_000)).toBe('081804');
    expect(await totpCode(secret, 20000000000_000)).toBe('353130');
    expect(await verifyTotp(secret, '287 082', 89_000)).toBe(true);
    expect(await verifyTotp(secret, '287082', 200_000)).toBe(false);
  });
  it('base32 aller-retour', () => {
    const b = crypto.getRandomValues(new Uint8Array(20));
    expect(fromBase32(toBase32(b))).toEqual(b);
  });
});

describe('générateur', () => {
  it('respecte longueur, classes et exclusions', () => {
    for (let i = 0; i < 300; i++) {
      const p = generatePassword({ length: 12, upper: true, lower: true, digits: true, symbols: true, excludeAmbiguous: true });
      expect(p).toHaveLength(12);
      for (const re of [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9]/]) expect(p).toMatch(re);
      expect(p).not.toMatch(/[Il1O0o|B8S5Z2]/);
    }
  });
  it('refuse une configuration vide ou trop courte', () => {
    expect(() => generatePassword({ ...PRESETS.strong, upper: false, lower: false, digits: false, symbols: false })).toThrow();
    expect(() => generatePassword({ ...PRESETS.strong, length: 4 })).toThrow();
  });
  it('tirage uniforme (khi-deux large)', () => {
    const n = 10, N = 50_000, c = Array(n).fill(0) as number[];
    for (let i = 0; i < N; i++) c[randomInt(n)]!++;
    const chi2 = c.reduce((s, x) => s + (x - N / n) ** 2 / (N / n), 0);
    expect(chi2).toBeLessThan(40); // p < 1e-5 pour 9 ddl
  });
  it('entropie', () => expect(entropyBits(PRESETS.strong)).toBeGreaterThan(125));
});

describe('coffre', () => {
  it('ouvre avec le mot de passe maître ou le code de récupération, refuse le reste', async () => {
    const { storage, vault, recoveryCode, add } = await setup();
    const a = await add();
    await vault.lock();
    expect(vault.list('accounts')).toHaveLength(0);
    const v1 = await Vault.unlock(storage, { type: 'master', password: MASTER });
    expect(v1.get('accounts', a.id)!.current.value).toBe(a.current.value);
    const v2 = await Vault.unlock(storage, { type: 'recovery', code: recoveryCode.toLowerCase().replaceAll('-', ' ') });
    expect(v2.list('accounts')).toHaveLength(1);
    await expect(Vault.unlock(storage, { type: 'master', password: MASTER + 'x' })).rejects.toMatchObject({ code: 'bad_credentials' });
    await expect(Vault.unlock(storage, { type: 'passkey', prf: new Uint8Array(32) })).rejects.toMatchObject({ code: 'bad_credentials' });
  });

  it('ne laisse rien de lisible au repos', async () => {
    const { storage, add } = await setup();
    const a = await add();
    const raw = JSON.stringify([storage.header, await storage.readAll()]);
    for (const s of [a.current.value, MASTER, 'service.example', '"Service"']) expect(raw).not.toContain(s);
  });

  it('détecte un enregistrement altéré ou déplacé', async () => {
    const { storage, add } = await setup();
    const a = await add(), b = await add();
    const ra = storage.records.get(`accounts/${a.id}`)!, rb = storage.records.get(`accounts/${b.id}`)!;
    storage.records.set(ra.key, { ...ra, iv: rb.iv, ct: rb.ct });
    await expect(Vault.unlock(storage, { type: 'master', password: MASTER })).rejects.toMatchObject({ code: 'corrupted' });
  });

  it('changement de mot de passe maître : l’ancien ne marche plus, le code de secours si', async () => {
    const { storage, vault, recoveryCode } = await setup();
    const next = generatePassword(PRESETS.strong);
    await expect(vault.changeMaster({ type: 'master', password: 'faux' }, next)).rejects.toMatchObject({ code: 'bad_credentials' });
    await vault.changeMaster({ type: 'master', password: MASTER }, next);
    await expect(Vault.unlock(storage, { type: 'master', password: MASTER })).rejects.toThrow();
    await Vault.unlock(storage, { type: 'master', password: next });
    await Vault.unlock(storage, { type: 'recovery', code: recoveryCode });
  });

  it('sauvegarde chiffrée, restauration, et refus d’écraser', async () => {
    const { storage, add } = await setup();
    const a = await add();
    const text = await exportBackup(storage, 0);
    expect(text).not.toContain(a.current.value);
    const other = new MemoryStorage();
    await importBackup(other, text);
    expect((await Vault.unlock(other, { type: 'master', password: MASTER })).list('accounts')).toHaveLength(1);
    await expect(importBackup(other, text)).rejects.toMatchObject({ code: 'vault_exists' });
    await expect(importBackup(new MemoryStorage(), '{"type":"x"}')).rejects.toMatchObject({ code: 'invalid_backup' });
  });

  it('une écriture disque ratée ne modifie pas la mémoire', async () => {
    const { storage, vault, add } = await setup();
    const a = await add();
    const write = storage.write.bind(storage);
    storage.write = () => Promise.reject(new Error('disque plein'));
    await expect(vault.mutate(tx => { const x = tx.get('accounts', a.id); x.name = 'Z'; tx.put('accounts', x); })).rejects.toThrow('disque plein');
    storage.write = write;
    expect(vault.get('accounts', a.id)!.name).toBe('Service');
  });
});
