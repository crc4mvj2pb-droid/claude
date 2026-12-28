/** Contrôleur d'application : cycle de vie du coffre, verrouillage, notifications. Aucune cryptographie ici. */
import { useSyncExternalStore } from 'react';
import type { UnlockMethod } from '../core/crypto/keyring';
import { uuid } from '../core/crypto/random';
import { verifyTotp } from '../core/crypto/totp';
import { seedDemo } from '../core/demo/seed';
import { DemoServiceHub } from '../core/demo/services';
import { KeyguardError } from '../core/errors';
import { generatePassword, PRESETS } from '../core/generator';
import { ConnectorRegistry, manualConnector } from '../core/rotation/connector';
import { RotationEngine } from '../core/rotation/engine';
import { Scheduler } from '../core/rotation/scheduler';
import { analyzeVault, type VaultHealth } from '../core/security/analysis';
import { HibpPasswords } from '../core/security/breach';
import { loadStrength } from '../core/security/strength';
import type { AppNotification, Settings } from '../core/types';
import { AccountService } from '../core/vault/accounts';
import { assertAllowed, recordFailure } from '../core/vault/attempts';
import { exportBackup, importBackup } from '../core/vault/backup';
import { MemoryStorage, type StoragePort } from '../core/vault/storage';
import { Vault } from '../core/vault/vault';
import { acquireTabLock, copySecret, deviceLabel, prefs } from '../platform/web/browser';
import { IndexedDbStorage } from '../platform/web/indexeddb';
import { unlockWithPasskey } from '../platform/web/passkey';
import { describeNotification, errorText } from './messages';
import { nav } from './nav';

export type Phase = 'loading' | 'welcome' | 'locked' | 'totp' | 'recovery' | 'open';
export interface Toast { id: string; tone: 'info' | 'good' | 'warn' | 'bad'; text: string; accountId?: string | null }
type Method = 'master' | 'recovery' | 'passkey' | 'demo';

export interface Open {
  vault: Vault; engine: RotationEngine; accounts: AccountService; registry: ConnectorRegistry; scheduler: Scheduler;
}

class Session {
  phase: Phase = 'loading';
  demo = false;
  toasts: Toast[] = [];
  /** Affiché une seule fois après création, puis oublié. */
  recoveryCode: string | null = null;
  hasVault = false;
  hasPasskey = false;
  blockedUntil = 0;
  checkingBreaches = false;
  open: Open | null = null;
  deviceId = '';

  private real: StoragePort = new IndexedDbStorage();
  private demoState: { storage: MemoryStorage; hub: DemoServiceHub; password: string } | null = null;
  private pending: { vault: Vault; method: Method } | null = null;
  private closing: Promise<void> = Promise.resolve();
  private releaseTab: (() => void) | null = null;
  private seen = new Set<string>();
  private lastActivity = Date.now();
  private version = 0;
  private listeners = new Set<() => void>();
  private healthCache: { v: number; minute: number; value: VaultHealth } | null = null;

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  snapshot = () => this.version;
  private bump = () => { this.version++; for (const l of this.listeners) l(); };

  get storage(): StoragePort { return this.demoState?.storage ?? this.real; }
  get hub() { return this.demo ? this.demoState?.hub ?? null : null; }

  async boot() {
    applyTheme((prefs.get('theme') as Settings['theme'] | null) ?? 'dark');
    this.deviceId = prefs.get('device') ?? uuid();
    prefs.set('device', this.deviceId);
    for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, () => { this.lastActivity = Date.now(); }, { passive: true });
    const idle = () => {
      const min = this.open?.vault.settings.autoLockMinutes ?? 0;
      if (this.phase === 'open' && min > 0 && Date.now() - this.lastActivity > min * 60_000) void this.lock('auto');
    };
    setInterval(idle, 5000);
    document.addEventListener('visibilitychange', idle);
    try { await loadStrength(); } catch { /* l'écran suivant signalera l'erreur au premier usage */ }
    await this.toEntry();
  }

  private async toEntry() {
    try {
      const h = await this.storage.readHeader();
      this.hasVault = !!h;
      this.hasPasskey = !!h?.wraps.passkey;
      this.blockedUntil = (await this.storage.readAttempts()).blockedUntil;
    } catch { this.hasVault = false; }
    this.phase = this.hasVault ? 'locked' : 'welcome';
    this.bump();
  }

  // --- Entrée -----------------------------------------------------------------------------------
  async createVault(password: string, name: string) {
    await this.takeTab();
    const { vault, recoveryCode } = await Vault.create(this.real, password);
    if (name) await vault.updateSettings(s => { s.profile.name = name; });
    this.recoveryCode = recoveryCode;
    this.pending = { vault, method: 'master' };
    this.phase = 'recovery';
    this.bump();
  }
  async finishCreation() { this.recoveryCode = null; await this.enter(this.pending!.vault, 'master'); }

  async startDemo() {
    const storage = new MemoryStorage();
    const hub = new DemoServiceHub();
    const password = generatePassword(PRESETS.strong);
    this.demoState = { storage, hub, password };
    this.demo = true;
    const { vault } = await Vault.create(storage, password);
    await seedDemo(vault, hub);
    await this.enter(vault, 'demo');
  }
  async leaveDemo() {
    if (this.open) await this.lock('user');
    await this.closing;
    this.demoState = null; this.demo = false;
    location.hash = '';
    await this.toEntry();
  }

  async unlock(m: UnlockMethod | { type: 'demo' }) {
    await this.closing;
    if (m.type === 'demo') return this.enter(await Vault.unlock(this.storage, { type: 'master', password: this.demoState!.password }), 'demo');
    await assertAllowed(this.storage, Date.now());
    await this.takeTab();
    let vault: Vault;
    try { vault = await Vault.unlock(this.storage, m); }
    catch (e) {
      this.dropTab();
      if (e instanceof KeyguardError && e.code === 'bad_credentials') await this.fail();
      throw e;
    }
    // Le code de récupération remplace les deux facteurs : c'est l'issue de secours.
    if (vault.settings.totpSecret && m.type !== 'recovery') {
      this.pending = { vault, method: m.type };
      this.phase = 'totp';
      this.bump();
    } else await this.enter(vault, m.type);
  }
  async unlockPasskey() {
    const p = (await this.storage.readHeader())?.wraps.passkey;
    if (!p) throw new KeyguardError('passkey_unsupported');
    await this.unlock({ type: 'passkey', prf: await unlockWithPasskey(p.credentialId, p.prfSalt) });
  }
  async submitTotp(code: string) {
    await assertAllowed(this.storage, Date.now());
    const p = this.pending!;
    if (!(await verifyTotp(p.vault.settings.totpSecret!, code, Date.now()))) { await this.fail(); throw new KeyguardError('bad_credentials'); }
    await this.enter(p.vault, p.method);
  }
  async cancelTotp() { await this.pending?.vault.lock(); this.pending = null; this.dropTab(); await this.toEntry(); }

  private async fail() { this.blockedUntil = await recordFailure(this.storage, Date.now()); this.bump(); }
  private async takeTab() {
    if (this.releaseTab) return;
    this.releaseTab = await acquireTabLock();
    if (!this.releaseTab) throw new KeyguardError('other_tab');
  }
  private dropTab() { this.releaseTab?.(); this.releaseTab = null; }

  private async enter(vault: Vault, method: Method) {
    this.pending = null;
    const registry = new ConnectorRegistry().register(manualConnector);
    if (this.demoState) registry.register(this.demoState.hub.connector());
    const engine = new RotationEngine(vault, registry);
    const accounts = new AccountService(vault);
    const scheduler = new Scheduler(vault, engine);

    const { failures } = await this.storage.readAttempts();
    this.seen = new Set(vault.list('notifications').map(n => n.id));
    await vault.mutate(tx => {
      for (const at of failures) tx.event('unlock_failed', { at });
      tx.event('unlock', { detail: method });
      if (failures.length >= 3 && vault.settings.notifications.security) {
        tx.put('notifications', { id: uuid(), at: tx.now, kind: 'unlock_failures', accountId: null, accountName: null, count: failures.length, read: false });
      }
      const known = vault.get('devices', this.deviceId);
      tx.put('devices', { id: this.deviceId, label: deviceLabel(), firstSeen: known?.firstSeen ?? tx.now, lastSeen: tx.now });
    });
    await this.storage.writeAttempts({ failures: [], blockedUntil: 0 });
    this.blockedUntil = 0;

    this.open = { vault, engine, accounts, registry, scheduler };
    this.lastActivity = Date.now();
    this.setTheme(vault.settings.theme);
    vault.subscribe(() => { this.announce(); this.bump(); });
    this.phase = 'open';
    this.announce();
    this.bump();
    await engine.recoverInterrupted();
    await accounts.purgeExpired();
    scheduler.start();
  }

  /** L'écran se ferme tout de suite ; la clé est oubliée dès que les rotations en vol ont livré leur issue. */
  async lock(detail: 'user' | 'auto') {
    const o = this.open;
    if (!o) return;
    this.open = null;
    this.healthCache = null;
    this.toasts = [];
    this.phase = 'locked';
    this.hasPasskey = !!o.vault.header.wraps.passkey;
    this.bump();
    o.scheduler.stop();
    this.closing = (async () => {
      await o.engine.stop();
      await o.vault.mutate(tx => tx.event('lock', { detail })).catch(() => undefined);
      await o.vault.lock();
      this.dropTab();
    })();
    await this.closing;
  }

  async eraseVault() {
    await this.lock('user');
    await this.real.destroy();
    location.hash = '';
    await this.toEntry();
  }
  exportBackup() { return exportBackup(this.storage, Date.now()); }
  async importBackup(text: string) { await importBackup(this.real, text); await this.toEntry(); }

  // --- Vue --------------------------------------------------------------------------------------
  health(): VaultHealth {
    const v = this.open!.vault;
    const minute = Math.floor(Date.now() / 60_000);
    if (this.healthCache?.v !== v.version || this.healthCache.minute !== minute) {
      this.healthCache = { v: v.version, minute, value: analyzeVault(v.list('accounts'), Date.now()) };
    }
    return this.healthCache.value;
  }
  setTheme(t: Settings['theme']) { prefs.set('theme', t); applyTheme(t); }

  async checkBreaches(): Promise<void> {
    const o = this.open;
    if (!o || this.checkingBreaches) return;
    this.checkingBreaches = true; this.bump();
    const source = new HibpPasswords();
    try {
      let hits = 0;
      const list = o.vault.list('accounts').filter(a => !a.deletedAt);
      for (const a of list) {
        const n = await source.occurrences(a.current.value);
        if (n > 0) hits++;
        await o.accounts.setBreach(a.id, a.current.id, n);
      }
      this.toast(hits ? 'warn' : 'good', hits ? `${hits} mot(s) de passe présent(s) dans des fuites connues.` : `${list.length} mots de passe vérifiés, aucun dans les fuites connues.`);
    } catch (e) { this.toast('bad', errorText(e)); }
    finally { this.checkingBreaches = false; this.bump(); }
  }

  async copy(text: string, label: string) {
    const s = this.open?.vault.settings.clipboardClearSeconds ?? 30;
    try {
      await copySecret(text, s);
      this.toast('good', s ? `${label} copié. Presse-papiers vidé dans ${s} s.` : `${label} copié.`);
    } catch { this.toast('bad', 'Copie refusée par le navigateur. Affichez la valeur et copiez-la à la main.'); }
  }

  toast(tone: Toast['tone'], text: string, accountId?: string | null) {
    const t: Toast = { id: uuid(), tone, text, accountId };
    this.toasts = [...this.toasts.slice(-2), t];
    this.bump();
    setTimeout(() => this.dismiss(t.id), tone === 'good' || tone === 'info' ? 5000 : 9000);
  }
  dismiss(id: string) { this.toasts = this.toasts.filter(t => t.id !== id); this.bump(); }

  /** Exécute une action d'interface et traduit toute erreur en message compréhensible. */
  async attempt<T>(fn: () => Promise<T>): Promise<T | undefined> {
    try { return await fn(); } catch (e) { this.toast('bad', errorText(e)); return undefined; }
  }

  private announce() {
    const v = this.open?.vault;
    if (!v) return;
    for (const n of v.list('notifications')) {
      if (this.seen.has(n.id)) continue;
      this.seen.add(n.id);
      const d = describeNotification(n);
      if (!n.accountId || nav.current().rotating !== n.accountId) this.toast(d.tone, d.title, n.accountId); // déjà à l'écran sinon
      this.system(n, v.settings);
    }
  }
  /** Notification système sans nom de service : elle peut s'afficher sur un écran verrouillé. */
  private system(n: AppNotification, s: Settings) {
    if (!s.notifications.system || !document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
    const body = n.kind === 'rotation_success' ? 'Une rotation a réussi.' : 'Un compte demande votre attention.';
    try { new Notification('KEYGUARD', { body }); } catch { /* non pris en charge */ }
  }
}

const light = matchMedia('(prefers-color-scheme: light)');
let theme: Settings['theme'] = 'dark';
function applyTheme(t: Settings['theme']) {
  theme = t;
  document.documentElement.dataset.kgTheme = t === 'system' ? (light.matches ? 'light' : 'dark') : t;
}
light.addEventListener('change', () => applyTheme(theme));

export const session = new Session();
export function useSession() { useSyncExternalStore(session.subscribe, session.snapshot); return session; }
/** Réservé aux écrans affichés coffre ouvert. */
export function useOpen(): Open { useSession(); return session.open!; }
