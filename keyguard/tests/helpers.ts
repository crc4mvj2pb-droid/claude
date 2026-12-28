import { ConnectorRegistry, manualConnector, type AutomaticConnector, type ChangeResult, type VerifyResult } from '../src/core/rotation/connector';
import { RotationEngine } from '../src/core/rotation/engine';
import { AccountService } from '../src/core/vault/accounts';
import { MemoryStorage } from '../src/core/vault/storage';
import { Vault } from '../src/core/vault/vault';
import { generatePassword, PRESETS } from '../src/core/generator';

export const MASTER = generatePassword(PRESETS.strong);

export async function setup(connectors: (AutomaticConnector)[] = []) {
  const clock = { now: Date.UTC(2026, 0, 1) };
  const storage = new MemoryStorage();
  const { vault, recoveryCode } = await Vault.create(storage, MASTER, () => clock.now);
  const registry = new ConnectorRegistry().register(manualConnector);
  for (const c of connectors) registry.register(c);
  const engine = new RotationEngine(vault, registry, { callTimeoutMs: 60, retryDelayMs: 1 });
  const service = new AccountService(vault);
  const add = async (connectorId = 'fake') => {
    const a = await service.add({ name: 'Service', url: 'https://service.example/', username: 'u', password: generatePassword(PRESETS.standard), category: 'other', notes: '' });
    await vault.mutate(tx => { const x = tx.get('accounts', a.id); x.connectorId = connectorId; tx.put('accounts', x); });
    return vault.get('accounts', a.id)!;
  };
  return { clock, storage, vault, recoveryCode, registry, engine, service, add };
}

type R<T> = T | (() => Promise<T>);
/** Service scriptable : `live` est le vrai mot de passe côté service. */
export function fake(o: { change: R<ChangeResult>; applies?: boolean; verify?: R<VerifyResult> }) {
  const state = { live: '', seen: [] as string[], onChange: null as null | (() => void) };
  const run = <T>(r: R<T>) => (typeof r === 'function' ? (r as () => Promise<T>)() : Promise.resolve(r));
  const connector: AutomaticConnector = {
    id: 'fake', label: 'fake', mode: 'automatic', simulated: true,
    async changePassword(_c, _old, next) {
      state.seen.push(next); state.onChange?.();
      if (o.applies) state.live = next;
      return run(o.change);
    },
    verify: async (_c, p) => (o.verify !== undefined ? run(o.verify) : p === state.live ? 'valid' : 'invalid'),
  };
  return { connector, state, options: o };
}
