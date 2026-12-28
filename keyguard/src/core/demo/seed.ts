/** Jeu de données FICTIF. Marques inventées, domaines en .example (réservés, RFC 2606), secrets tirés à l'exécution. */
import { randomInt, uuid } from '../crypto/random';
import { generatePassword, PRESETS } from '../generator';
import { DAY } from '../security/analysis';
import { strengthOf } from '../security/strength';
import type { Category, Operation, OperationStatus, ReasonCode, StepId } from '../types';
import { buildAccount } from '../vault/accounts';
import type { Vault } from '../vault/vault';
import type { Behavior, DemoServiceHub } from './services';

type Quality = 'strong' | 'fair' | 'weak' | 'shared';
interface Row {
  name: string; host: string; category: Category; quality: Quality; ageDays: number;
  every?: number; inDays?: number; behavior?: Behavior; guided?: boolean; favorite?: boolean; user?: string;
}

const ROWS: Row[] = [
  { name: 'Banque Alméria', host: 'almeria-banque.example', category: 'bank', quality: 'strong', ageDays: 27, every: 30, inDays: 3, favorite: true, user: '4471 902 318' },
  { name: 'Courrielo', host: 'courrielo.example', category: 'email', quality: 'strong', ageDays: 60, every: 60, inDays: 2 / 1440, favorite: true },
  { name: 'Pixelane', host: 'pixelane.example', category: 'social', quality: 'strong', ageDays: 48, every: 60, inDays: 12, behavior: 'lost_applied' },
  { name: 'Atelier Cloud', host: 'atelier-cloud.example', category: 'work', quality: 'strong', ageDays: 11, every: 30, inDays: 19, behavior: 'mfa', user: 'c.morel@studio-nord.example' },
  { name: 'Marché Vert', host: 'marchevert.example', category: 'shopping', quality: 'shared', ageDays: 410 },
  { name: 'Cinéroute', host: 'cineroute.example', category: 'entertainment', quality: 'shared', ageDays: 290, behavior: 'silent' },
  { name: 'Railio', host: 'railio.example', category: 'travel', quality: 'weak', ageDays: 520, behavior: 'rejects' },
  { name: 'Fildo', host: 'fildo.example', category: 'social', quality: 'weak', ageDays: 198 },
  { name: 'Tandem RH', host: 'tandem-rh.example', category: 'work', quality: 'strong', ageDays: 34, every: 90, inDays: 56, user: 'c.morel@studio-nord.example' },
  { name: 'Épargne Lys', host: 'epargne-lys.example', category: 'bank', quality: 'strong', ageDays: 63, every: 90, inDays: 27, guided: true, user: '88 201 447' },
  { name: 'Sonora', host: 'sonora.example', category: 'entertainment', quality: 'fair', ageDays: 122, behavior: 'lost_not_applied' },
  { name: 'Colisio', host: 'colisio.example', category: 'shopping', quality: 'strong', ageDays: 15, every: 90, inDays: 75 },
  { name: 'Mairie de Valbourg', host: 'valbourg.example', category: 'other', quality: 'strong', ageDays: 88, guided: true },
];

/** Volontairement devinable, pour illustrer la détection. Construit à l'exécution, jamais écrit en dur. */
const guessable = () => ['soleil', 'marseille', 'chocolat', 'papillon'][randomInt(4)]! + (1980 + randomInt(30));
const middling = () => {
  for (;;) {
    const p = generatePassword({ ...PRESETS.standard, length: 9, upper: false });
    if (strengthOf(p).score === 3) return p;
  }
};

export async function seedDemo(vault: Vault, hub: DemoServiceHub): Promise<void> {
  const now = vault.clock();
  const shared = guessable();
  const accounts = ROWS.map(r => {
    const password = r.quality === 'strong' ? generatePassword(PRESETS.strong)
      : r.quality === 'fair' ? middling() : r.quality === 'shared' ? shared : guessable();
    const a = buildAccount({
      name: r.name, url: `https://${r.host}/`, username: r.user ?? 'camille.morel@courrielo.example', password, category: r.category, notes: '',
    }, now - r.ageDays * DAY, r.every ?? 90, r.guided ? 'manual' : 'demo');
    a.favorite = !!r.favorite;
    if (r.inDays !== undefined) { a.rotation.enabled = true; a.rotation.nextAt = Math.round(now + r.inDays * DAY); }
    return { a, r, password };
  });
  for (const { a, r, password } of accounts) if (!r.guided) await hub.register(a.id, password, r.behavior);

  const steps: StepId[] = ['generate', 'strength', 'attempt', 'verify', 'store', 'replace', 'archive'];
  const op = (name: string, daysAgo: number, status: OperationStatus, reason: ReasonCode | null = null): Operation => {
    const { a, r } = accounts.find(x => x.a.name === name)!;
    const at = Math.round(now - daysAgo * DAY);
    const ok = status === 'success';
    return {
      id: uuid(), accountId: a.id, accountName: name, connectorId: a.connectorId, simulated: !r.guided, sample: true, trigger: 'scheduled',
      startedAt: at, finishedAt: at + 4200, status, reason, confirmedBy: ok ? (r.guided ? 'user' : 'connector') : 'connector', resolvedWith: ok ? 'new' : 'old',
      steps: steps.map((id, i) => ({ id, at: at + i * 600, status: ok || i < 2 ? 'done' : i < 4 ? 'failed' : 'skipped' })),
    };
  };
  const ops = [
    op('Atelier Cloud', 11, 'success'), op('Colisio', 15, 'success'), op('Railio', 21, 'failed', 'policy_rejected'),
    op('Banque Alméria', 27, 'success'), op('Tandem RH', 34, 'success'), op('Pixelane', 48, 'success'),
  ];

  await vault.mutate(tx => {
    for (const { a } of accounts) tx.put('accounts', a);
    for (const o of ops) {
      tx.put('operations', o);
      if (o.status === 'success') tx.event('password_changed', { at: o.finishedAt!, accountId: o.accountId, accountName: o.accountName, detail: 'rotation', sample: true });
    }
    const s = tx.get('settings', 'settings');
    s.profile = { name: 'Camille Morel', email: 'camille.morel@courrielo.example' };
    tx.put('settings', s);
  });
}
