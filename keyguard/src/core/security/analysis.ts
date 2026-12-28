import type { Account, MonitorState } from '../types';
import { assess, emptyMonitor, type Exposure } from './exposure';
import { levelOf, strengthOf, type Strength, type StrengthLevel } from './strength';

export const DAY = 86_400_000;

/** Seul le résultat est gardé, jamais le mot de passe. Vidé au verrouillage. */
const cache = new Map<string, Strength>();
export const forgetStrengths = () => cache.clear();
function strengthOfAccount(a: Account): Strength {
  const key = `${a.current.id}/${a.name}/${a.username}`;
  let s = cache.get(key);
  if (!s) { s = strengthOf(a.current.value, [a.name, a.username, a.username.split('@')[0] ?? '']); cache.set(key, s); }
  return s;
}
export const OLD_AFTER_DAYS = 365;

export type Issue = 'breached' | 'exposed' | 'unresolved' | 'failed' | 'weak' | 'reused' | 'old';
export interface AccountHealth { account: Account; level: StrengthLevel; reusedWith: string[]; issues: Issue[]; score: number; exposure: Exposure }
export interface VaultHealth {
  accounts: AccountHealth[];
  /** null quand le coffre est vide : un score n'aurait aucun sens. */
  score: number | null;
  strong: number; fair: number; weak: number;
  reusedGroups: Account[][];
  attention: AccountHealth[];
  scheduled: number;
  nextRotation: Account | null;
}

export const activeBreach = (a: Account) => (a.breach && a.breach.secretId === a.current.id ? a.breach : null);

/** Un compte ne participe au planning que si rien n'est en suspens. */
export const isScheduled = (a: Account) => a.rotation.enabled && a.rotation.state === 'idle' && a.rotation.nextAt !== null;

const BASE = [0, 20, 45, 80, 100];

export function analyzeVault(all: Account[], now: number, monitor: MonitorState = emptyMonitor()): VaultHealth {
  const accounts = all.filter(a => !a.deletedAt);
  const groups = new Map<string, Account[]>();
  for (const a of accounts) groups.set(a.current.value, [...(groups.get(a.current.value) ?? []), a]);

  const health = accounts.map((account): AccountHealth => {
    const s = strengthOfAccount(account);
    const level = levelOf(s);
    const peers = groups.get(account.current.value)!.filter(o => o.id !== account.id);
    const reusedWith = peers.map(o => o.name);
    const exposure = assess(account, monitor, { weak: level === 'weak', peers });
    const issues: Issue[] = [];
    let score = BASE[s.score]!;
    if ((activeBreach(account)?.count ?? 0) > 0) { issues.push('breached'); score = Math.min(score, 5); }
    if (exposure.findings.some(f => f.kind === 'account')) { issues.push('exposed'); score = Math.min(score, 15); }
    if (account.rotation.state === 'requires_action') { issues.push('unresolved'); score -= 15; }
    if (account.rotation.state === 'failed') { issues.push('failed'); score -= 10; }
    if (level === 'weak') issues.push('weak');
    if (reusedWith.length) { issues.push('reused'); score = Math.min(score, 40); }
    if (now - account.passwordChangedAt > OLD_AFTER_DAYS * DAY) { issues.push('old'); score -= 15; }
    return { account, level, reusedWith, issues, score: Math.max(0, score), exposure };
  });

  const scheduled = accounts.filter(isScheduled).sort((a, b) => a.rotation.nextAt! - b.rotation.nextAt!);
  const count = (l: StrengthLevel) => health.filter(h => h.level === l).length;
  return {
    accounts: health,
    score: health.length ? Math.round(health.reduce((n, h) => n + h.score, 0) / health.length) : null,
    strong: count('strong'), fair: count('fair'), weak: count('weak'),
    reusedGroups: [...groups.values()].filter(g => g.length > 1),
    attention: health.filter(h => h.issues.length).sort((a, b) => a.score - b.score),
    scheduled: scheduled.length,
    nextRotation: scheduled[0] ?? null,
  };
}
