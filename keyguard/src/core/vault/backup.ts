/** Sauvegarde : l'en-tête et les enregistrements tels quels, donc toujours chiffrés. */
import type { VaultHeader } from '../crypto/keyring';
import { KeyguardError } from '../errors';
import type { StoragePort, StoredRecord } from './storage';

interface Backup { type: 'keyguard-backup'; format: 1; exportedAt: number; header: VaultHeader; records: StoredRecord[] }

export async function exportBackup(storage: StoragePort, now: number): Promise<string> {
  for (;;) {
    const header = await storage.readHeader();
    if (!header) throw new KeyguardError('no_vault');
    const records = await storage.readAll();
    // La clé du coffre a changé entre les deux lectures : ce couple serait illisible, on recommence.
    if (JSON.stringify(await storage.readHeader()) !== JSON.stringify(header)) continue;
    return JSON.stringify({ type: 'keyguard-backup', format: 1, exportedAt: now, header, records } satisfies Backup);
  }
}

const COLLECTIONS = new Set(['accounts', 'operations', 'events', 'notifications', 'settings', 'devices', 'monitor']);
const str = (v: unknown): v is string => typeof v === 'string';

/** N'écrase jamais un coffre existant. L'authenticité est vérifiée au déverrouillage (AES-GCM). */
export async function importBackup(storage: StoragePort, text: string): Promise<void> {
  if (await storage.readHeader()) throw new KeyguardError('vault_exists');
  let b: Backup;
  try { b = JSON.parse(text) as Backup; } catch { throw new KeyguardError('invalid_backup'); }
  const ok = b?.type === 'keyguard-backup' && b.format === 1 && str(b.header?.vaultId) && str(b.header?.kdf?.salt)
    && str(b.header?.wraps?.master?.ct) && str(b.header?.wraps?.recovery?.ct) && Array.isArray(b.records)
    && b.records.every(r => r && COLLECTIONS.has(r.collection) && r.key === `${r.collection}/${r.id}` && Number.isInteger(r.rev) && str(r.iv) && str(r.ct));
  if (!ok) throw new KeyguardError('invalid_backup');
  await storage.write({ header: b.header, put: b.records });
}
