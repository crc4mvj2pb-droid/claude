import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { importBackup } from '../src/core/vault/backup';
import { MemoryStorage } from '../src/core/vault/storage';
import { Vault } from '../src/core/vault/vault';

// Coffre entièrement fictif, chiffré par une version passée. S'il ne s'ouvre plus, de vrais coffres ne s'ouvriraient plus.
const old = JSON.parse(readFileSync(new URL('./fixtures/coffre-0.6.json', import.meta.url), 'utf8')) as { master: string; recoveryCode: string; accounts: unknown[]; backup: string };

describe('coffres des versions précédentes', () => {
  for (const [name, method] of [['mot de passe maître', { type: 'master', password: old.master }], ['code de récupération', { type: 'recovery', code: old.recoveryCode }]] as const)
    it(`0.6 : s’ouvre avec le ${name}, contenu intact, puis se modifie`, async () => {
      const s = new MemoryStorage(); await importBackup(s, old.backup);
      const v = await Vault.unlock(s, method);
      expect(v.list('accounts').map(a => ({ name: a.name, username: a.username, password: a.current.value }))).toEqual(old.accounts);
      await v.mutate(tx => { const a = v.list('accounts')[0]!; tx.put('accounts', { ...a, notes: 'modifié' }); });
      expect((await Vault.unlock(s, method)).list('accounts')[0]!.notes).toBe('modifié');
    });
});
