/**
 * Analyse du coffre. Trois sources indépendantes : l'échec de l'une n'efface ni ne bloque les autres,
 * et ce qui n'a pas été vérifié reste marqué comme tel. Ne lance JAMAIS de rotation.
 */
import { KeyguardError, type ErrorCode } from '../errors';
import type { Account, BreachInfo, Hit, MonitorSource, MonitorState } from '../types';
import type { Tx, Vault } from '../vault/vault';
import { normalizeEmail, RateLimited, type CatalogSource, type EmailSource, type PasswordSource } from './breach';
import { assess, emptyMonitor, hostOf, sameSite } from './exposure';

export interface MonitorSources {
  passwords: PasswordSource;
  catalog: CatalogSource;
  /** null : l'utilisateur n'a pas activé cette vérification. */
  emails: (() => Promise<EmailSource>) | null;
}
export interface Progress { source: MonitorSource; done: number; total: number }
export interface ScanOptions { onProgress?: (p: Progress) => void; missingOnly?: boolean; abort?: AbortSignal }

export const monitorState = (v: Vault): MonitorState => v.get('monitor', 'monitor') ?? emptyMonitor();
const codeOf = (e: unknown): ErrorCode => (e instanceof KeyguardError ? e.code : 'source_unreachable');
const MAX_WAIT_S = 90;

function pause(ms: number, abort?: AbortSignal) {
  return new Promise<void>((ok, no) => {
    const stop = () => { clearTimeout(t); no(new KeyguardError('locked')); };
    const t = setTimeout(() => { abort?.removeEventListener('abort', stop); ok(); }, ms);
    if (abort?.aborted) stop(); else abort?.addEventListener('abort', stop, { once: true });
  });
}

export class BreachMonitor {
  constructor(private readonly vault: Vault, private readonly sources: MonitorSources) {}

  private accounts() { return this.vault.list('accounts').filter(a => !a.deletedAt); }

  /** Vrai s'il reste des mots de passe jamais comparés. */
  get incomplete() { return this.accounts().some(a => a.breach?.secretId !== a.current.id); }

  async scan(o: ScanOptions = {}): Promise<Partial<Record<MonitorSource, ErrorCode | null>>> {
    const out: Partial<Record<MonitorSource, ErrorCode | null>> = {};
    for (const [source, run] of [['passwords', () => this.passwords(o)], ['sites', () => this.sites(o)], ['emails', this.sources.emails && (() => this.emails(o))]] as const) {
      if (!run) continue;
      let error: ErrorCode | null = null;
      try { await run(); } catch (e) { error = codeOf(e); }
      if (o.abort?.aborted || this.vault.locked) throw new KeyguardError('locked');
      out[source] = error;
      await this.save((m, tx) => {
        const last = m.runs[source];
        m.runs[source] = { okAt: error ? last?.okAt ?? null : tx.now, error, triedAt: tx.now };
        if (source === 'passwords' && !error && !o.missingOnly) m.lastRunAt = tx.now;
      });
    }
    return out;
  }

  private save(fn: (m: MonitorState, tx: Tx) => void) {
    return this.vault.mutate(tx => {
      // Relu dans la transaction : une synchronisation a pu passer entre-temps.
      const m = structuredClone(monitorState(this.vault));
      fn(m, tx);
      tx.put('monitor', m);
    });
  }

  /** Un même mot de passe n'est demandé qu'une fois. Les résultats obtenus avant une panne sont gardés. */
  private async passwords({ onProgress, missingOnly, abort }: ScanOptions) {
    const by = new Map<string, Account[]>();
    for (const a of this.accounts()) if (!missingOnly || a.breach?.secretId !== a.current.id) by.set(a.current.value, [...(by.get(a.current.value) ?? []), a]);
    const todo = [...by], found: { id: string; secretId: string; count: number }[] = [];
    let failure: unknown, done = 0;
    const worker = async () => {
      for (let next = todo.shift(); next && !failure && !abort?.aborted; next = todo.shift()) {
        try {
          const count = await this.sources.passwords.occurrences(next[0], abort);
          found.push(...next[1].map(a => ({ id: a.id, secretId: a.current.id, count })));
        } catch (e) { failure = e; }
        onProgress?.({ source: 'passwords', done: ++done, total: by.size });
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if (found.length) await this.vault.mutate(tx => {
      for (const f of found) {
        const a = this.vault.get('accounts', f.id);
        if (!a || a.current.id !== f.secretId) continue; // changé ou supprimé pendant la requête
        const before = a.breach?.secretId === f.secretId ? a.breach : null;
        tx.put('accounts', { ...a, breach: { secretId: f.secretId, checkedAt: tx.now, count: f.count, detectedAt: f.count ? before?.detectedAt ?? (before?.count ? before.checkedAt : tx.now) : null } });
        if (f.count && this.vault.settings.notifications.security && !this.vault.get('notifications', `breach-${f.secretId}`)) {
          tx.put('notifications', { id: `breach-${f.secretId}`, at: tx.now, kind: 'breach_found', accountId: a.id, accountName: a.name, count: f.count, read: false });
        }
      }
    });
    if (failure) throw failure;
  }

  private async sites({ onProgress, abort }: ScanOptions) {
    const hosts = [...new Set(this.accounts().map(a => hostOf(a.url)).filter(h => h !== null))];
    onProgress?.({ source: 'sites', done: 0, total: hosts.length });
    const catalog = (await this.sources.catalog.all(abort)).filter(b => !b.ignored);
    const names = new Map(catalog.map(b => [b.name, b]));
    await this.save((m, tx) => {
      const old = m.sites;
      m.sites = Object.fromEntries(hosts.map(h => [h, { checkedAt: tx.now, hits: hits(catalog.filter(b => sameSite(h, b.domain)).map(b => b.name), old[h]?.hits, tx.now) }]));
      keepUseful(m, names);
      this.alertAccounts(m, tx);
    });
  }

  private async emails({ onProgress, abort }: ScanOptions) {
    const list = [...new Set(this.accounts().map(a => normalizeEmail(a.username)).filter(e => e !== null))];
    if (!list.length) return;
    onProgress?.({ source: 'emails', done: 0, total: list.length });
    const source = await this.sources.emails!();
    // Les adresses jamais vérifiées, puis les plus anciennes : une analyse coupée avance quand même.
    const seen = monitorState(this.vault).emails;
    list.sort((a, b) => (seen[a]?.checkedAt ?? 0) - (seen[b]?.checkedAt ?? 0));
    for (const [i, email] of list.entries()) {
      if (i) await pause(source.intervalMs, abort);
      const found = await this.patiently(() => source.breaches(email, abort), abort);
      if (found) await this.save((m, tx) => {
        const before = m.emails[email];
        m.emails[email] = { checkedAt: tx.now, hits: hits(found, before?.hits, tx.now) };
        for (const e of Object.keys(m.emails)) if (!list.includes(e)) delete m.emails[e];
        const fresh = found.filter(n => !before?.hits.some(h => h.name === n)).length;
        if (fresh && this.vault.settings.notifications.security) tx.put('notifications', { id: `email-${tx.now}-${i}`, at: tx.now, kind: 'email_exposed', accountId: null, accountName: email, count: fresh, read: false });
        this.alertAccounts(m, tx);
      });
      onProgress?.({ source: 'emails', done: i + 1, total: list.length });
    }
    // Le détail des fuites trouvées par adresse vient du même catalogue public.
    const m = monitorState(this.vault);
    if (Object.values(m.emails).some(e => e.hits.some(h => !m.breaches[h.name]))) {
      const names = new Map((await this.sources.catalog.all(abort)).map(b => [b.name, b]));
      await this.save((x, tx) => { keepUseful(x, names); this.alertAccounts(x, tx); });
    }
  }

  private async patiently<T>(fn: () => Promise<T>, abort?: AbortSignal): Promise<T> {
    for (let i = 0; ; i++) {
      try { return await fn(); } catch (e) {
        if (!(e instanceof RateLimited) || i >= 3 || e.seconds > MAX_WAIT_S) throw e;
        await pause((e.seconds + 0.2) * 1000, abort);
      }
    }
  }

  /** Une alerte par compte et par fuite, une seule fois. */
  private alertAccounts(m: MonitorState, tx: Tx) {
    if (!this.vault.settings.notifications.security) return;
    for (const a of this.accounts()) for (const f of assess(a, m, { weak: false, peers: [] }).findings) {
      if (f.kind !== 'account') continue;
      const id = `exposure-${a.id}-${f.breach.name.replace(/[^A-Za-z0-9]/g, '-')}`;
      if (!this.vault.get('notifications', id)) tx.put('notifications', { id, at: tx.now, kind: 'account_exposed', accountId: a.id, accountName: a.name, detail: f.breach.title, read: false });
    }
  }

  /** L'utilisateur atteste avoir changé ce mot de passe après ces fuites. Vaut pour CE mot de passe seulement. */
  acknowledge(accountId: string, on: boolean) {
    return this.save(m => {
      const a = this.vault.get('accounts', accountId);
      if (!a) throw new KeyguardError('not_found');
      delete m.acks[accountId];
      if (!on) return;
      const names = assess(a, m, { weak: false, peers: [] }).findings.flatMap(f => (f.kind === 'account' || f.kind === 'site' ? [f.breach.name] : []));
      m.acks[accountId] = { secretId: a.current.id, names };
    });
  }
}

const hits = (names: string[], before: Hit[] | undefined, now: number): Hit[] =>
  [...new Set(names)].map(name => ({ name, detectedAt: before?.find(h => h.name === name)?.detectedAt ?? now }));

/** Seules les fuites utiles à ce coffre sont gardées, pas les centaines du catalogue. */
function keepUseful(m: MonitorState, catalog: Map<string, BreachInfo>) {
  const wanted = new Set([...Object.values(m.sites), ...Object.values(m.emails)].flatMap(x => x.hits.map(h => h.name)));
  m.breaches = Object.fromEntries([...wanted].flatMap(n => { const b = catalog.get(n) ?? m.breaches[n]; return b ? [[n, b]] : []; }));
}
