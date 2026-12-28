/**
 * Niveau d'exposition d'un compte, déduit uniquement de réponses reçues des sources.
 * « safe » veut dire « rien trouvé dans ce qui a été consulté », jamais « ce compte est sûr ».
 * Un compte dont le mot de passe actuel n'a pas été comparé est « unchecked », pas « safe ».
 */
import type { Account, BreachInfo, MonitorState } from '../types';
import { normalizeEmail } from './breach';

export type Level = 'compromised' | 'warning' | 'safe' | 'unchecked';
export type Risk = 'critical' | 'high' | 'moderate';
export type Finding =
  | { kind: 'password'; risk: Risk; count: number; detectedAt: number }
  | { kind: 'account'; risk: Risk; breach: BreachInfo; detectedAt: number }
  /** Le site a fui, sans confirmation que ce compte précis y figure. */
  | { kind: 'site'; risk: Risk; breach: BreachInfo; detectedAt: number; hidden: boolean }
  | { kind: 'reused'; risk: Risk; with: string[]; exposedBy: string | null }
  | { kind: 'weak'; risk: Risk };
/** Contrôle non effectué pour ce compte. */
export type Gap = 'password' | 'site' | 'email' | 'no_email' | 'no_site';
export interface Exposure {
  level: Level; risk: Risk | null; findings: Finding[]; gaps: Gap[];
  /** Date du plus ancien contrôle sur lequel repose ce résultat. */
  checkedAt: number | null;
  /** Fuites de ce site antérieures à un changement de mot de passe constaté, ou écartées par l'utilisateur. */
  past: BreachInfo[];
  /** Autres fuites où figure l'adresse de ce compte. */
  elsewhere: number;
}

export const emptyMonitor = (): MonitorState => ({ id: 'monitor', sites: {}, emails: {}, breaches: {}, acks: {}, runs: {}, lastRunAt: null });

export const hostOf = (url: string): string | null => {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '') || null; } catch { return null; }
};
/** Même domaine ou sous-domaine. « monlinkedin.com » ne correspond pas à « linkedin.com ». */
export const sameSite = (host: string, domain: string) => !!domain && domain.includes('.') && (host === domain || host.endsWith(`.${domain}`));

const DAY = 86_400_000;
/** Les dates de fuite sont approximatives : un mois de marge. */
const MARGIN = 31 * DAY;
/**
 * Un compte ajouté ou importé peut porter un très vieux mot de passe : sa date d'ajout ne prouve rien.
 * Seul un changement constaté par KEYGUARD compte.
 */
const changedSince = (a: Account, b: BreachInfo) => a.passwordChangedAt > a.createdAt && a.passwordChangedAt > b.date + MARGIN;

const leaksPassword = (b: BreachInfo) => b.stealerLog || b.dataClasses.some(c => /password/i.test(c));
const ORDER: Record<Risk, number> = { critical: 0, high: 1, moderate: 2 };

function breachesOf(a: Account, m: MonitorState) {
  const host = hostOf(a.url), email = normalizeEmail(a.username);
  const site = host ? m.sites[host] : undefined, mail = email ? m.emails[email] : undefined;
  const ack = m.acks[a.id];
  const acked = new Set(ack && ack.secretId === a.current.id ? ack.names : []);
  const confirmed: { breach: BreachInfo; detectedAt: number }[] = [], possible: { breach: BreachInfo; detectedAt: number; hidden: boolean }[] = [], past: BreachInfo[] = [];
  for (const { name, detectedAt } of site?.hits ?? []) {
    const breach = m.breaches[name];
    if (!breach || breach.ignored) continue;
    const inMail = mail?.hits.find(h => h.name === name);
    // Adresse vérifiée et absente de cette fuite : elle ne concerne pas ce compte, sauf si la source la masque.
    if (mail && !inMail && !breach.sensitive && mail.checkedAt >= detectedAt) continue;
    if (acked.has(name) || changedSince(a, breach)) past.push(breach);
    else if (inMail) confirmed.push({ breach, detectedAt: Math.max(detectedAt, inMail.detectedAt) });
    else possible.push({ breach, detectedAt, hidden: !!mail && breach.sensitive });
  }
  const here = new Set((site?.hits ?? []).map(h => h.name));
  return { host, email, site, mail, confirmed, possible, past, elsewhere: (mail?.hits ?? []).filter(h => !here.has(h.name) && !m.breaches[h.name]?.ignored).length };
}

/** `peers` : autres comptes ayant le même mot de passe. */
export function assess(a: Account, m: MonitorState, o: { weak: boolean; peers: Account[] }): Exposure {
  const b = breachesOf(a, m);
  const pw = a.breach && a.breach.secretId === a.current.id ? a.breach : null;
  const findings: Finding[] = [];
  if (pw && pw.count > 0) findings.push({ kind: 'password', risk: 'critical', count: pw.count, detectedAt: pw.detectedAt ?? pw.checkedAt });
  for (const c of b.confirmed) findings.push({ kind: 'account', risk: leaksPassword(c.breach) ? 'critical' : 'high', ...c });
  for (const p of b.possible) findings.push({ kind: 'site', risk: leaksPassword(p.breach) ? 'high' : 'moderate', ...p });
  if (o.peers.length) {
    const exposedBy = o.peers.find(p => breachesOf(p, m).confirmed.some(c => leaksPassword(c.breach)))?.name ?? null;
    findings.push({ kind: 'reused', risk: exposedBy ? 'high' : 'moderate', with: o.peers.map(p => p.name), exposedBy });
  }
  if (o.weak) findings.push({ kind: 'weak', risk: 'high' });
  findings.sort((x, y) => ORDER[x.risk] - ORDER[y.risk]);

  const gaps: Gap[] = [];
  if (!pw) gaps.push('password');
  if (!b.host) gaps.push('no_site'); else if (!b.site) gaps.push('site');
  if (!b.email) gaps.push('no_email'); else if (!b.mail) gaps.push('email');
  const dates = [pw?.checkedAt, b.site?.checkedAt, b.mail?.checkedAt].filter((t): t is number => t !== undefined);
  return {
    level: findings.some(f => f.kind === 'password' || f.kind === 'account') ? 'compromised' : findings.length ? 'warning' : pw ? 'safe' : 'unchecked',
    risk: findings[0]?.risk ?? null, findings, gaps, checkedAt: dates.length ? Math.min(...dates) : null, past: b.past, elsewhere: b.elsewhere,
  };
}
