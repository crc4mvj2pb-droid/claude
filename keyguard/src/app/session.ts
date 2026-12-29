/** Contrôleur d'application : cycle de vie du coffre, verrouillage, notifications. Aucune cryptographie ici. */
import { useSyncExternalStore } from 'react';
import type { UnlockMethod } from '../core/crypto/keyring';
import { otpCode } from '../core/crypto/otp';
import { uuid } from '../core/crypto/random';
import { verifyTotp } from '../core/crypto/totp';
import { seedDemo } from '../core/demo/seed';
import { DemoServiceHub } from '../core/demo/services';
import { KeyguardError } from '../core/errors';
import { generatePassword, PRESETS } from '../core/generator';
import { ConnectorRegistry, manualConnector } from '../core/rotation/connector';
import { REAL_CONNECTORS } from '../core/rotation/connectors';
import { RotationEngine } from '../core/rotation/engine';
import { Scheduler } from '../core/rotation/scheduler';
import { analyzeVault, forgetStrengths, type VaultHealth } from '../core/security/analysis';
import { directGateway, emailSource, HibpCatalog, HibpPasswords, validApiKey, type EmailGateway } from '../core/security/breach';
import { BreachMonitor, monitorState, type Progress } from '../core/security/monitor';
import { loadStrength } from '../core/security/strength';
import { newSyncToken, pair, pairingCode, remoteHeader, SyncEngine } from '../core/sync/engine';
import { rejoin, rekey, settle } from '../core/sync/rekey';
import { httpTransport, relayGateway, syncOrigin } from '../core/sync/transport';
import type { Account, AppNotification, Settings } from '../core/types';
import { AccountService } from '../core/vault/accounts';
import { assertAllowed, recordFailure } from '../core/vault/attempts';
import { exportBackup, importBackup } from '../core/vault/backup';
import { MemoryStorage, type StoragePort } from '../core/vault/storage';
import { Vault } from '../core/vault/vault';
import { acquireTabLock, copySecret, deviceLabel, prefs } from '../platform/web/browser';
import { isExtension, onAsk, requestOrigin, siteOf } from '../platform/web/extension';
import { keepStorage } from '../platform/web/install';
import { IndexedDbStorage } from '../platform/web/indexeddb';
import { unlockWithPasskey } from '../platform/web/passkey';
import { describeNotification, errorText, plural } from './messages';
import { nav } from './nav';

export type Phase = 'loading' | 'welcome' | 'locked' | 'totp' | 'recovery' | 'open';
export interface Toast { id: string; tone: 'info' | 'good' | 'warn' | 'bad'; text: string; accountId?: string | null }
type Method = 'master' | 'recovery' | 'passkey' | 'demo';

export interface Open {
  vault: Vault; engine: RotationEngine; accounts: AccountService; registry: ConnectorRegistry; scheduler: Scheduler;
}

const TOTP_WAIT = 3 * 60_000;
/** Un nouveau mot de passe est prêt et c'est à l'utilisateur de le poser sur le site. */
const awaiting = (a: Account) => a.candidate !== null && a.rotation.state === 'requires_action' && a.rotation.reason === 'manual_change_required';

class Session {
  phase: Phase = 'loading';
  demo = false;
  toasts: Toast[] = [];
  /** Affiché une seule fois après création, puis oublié. */
  recoveryCode: string | null = null;
  /** Après un changement de clé : affiché une seule fois, puis oublié. */
  newRecoveryCode: string | null = null;
  /** Recherche rapide ouverte, et repères du parcours de la démo. */
  palette = false;
  paletteUsed = false;
  tryoutHidden = false;
  /** Une nouvelle version attend le rechargement de la page. */
  updateReady = false;
  backupLater = false;
  hasVault = false;
  hasPasskey = false;
  blockedUntil = 0;
  scanning: Progress | null = null;
  open: Open | null = null;
  sync: { state: 'off' | 'busy' | 'ok' | 'error'; at: number | null; error: string | null } = { state: 'off', at: null, error: null };
  deviceId = '';

  private real: StoragePort = new IndexedDbStorage();
  private demoState: { storage: MemoryStorage; hub: DemoServiceHub; password: string } | null = null;
  private pending: { vault: Vault; method: Method } | null = null;
  private pendingSince = 0;
  private scanAbort: AbortController | null = null;
  private scanTriedAt = 0;
  private syncer: SyncEngine | null = null;
  private syncTimer: ReturnType<typeof setTimeout> | undefined;
  private closing: Promise<void> = Promise.resolve();
  private releaseTab: (() => void) | null = null;
  private seen = new Set<string>();
  private lastActivity = Date.now();
  private version = 0;
  private listeners = new Set<() => void>();
  private healthCache: { v: number; minute: number; value: VaultHealth } | null = null;

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  snapshot = () => this.version;
  refresh = () => this.bump();
  updateFound = () => { this.updateReady = true; this.bump(); };
  remindLater = () => { this.backupLater = true; this.bump(); };
  openPalette = () => { if (this.phase === 'open') { this.palette = true; this.bump(); } };
  closePalette = () => { this.palette = false; this.paletteUsed = true; this.bump(); };
  private bump = () => { this.version++; for (const l of this.listeners) l(); };

  get storage(): StoragePort { return this.demoState?.storage ?? this.real; }
  get hub() { return this.demo ? this.demoState?.hub ?? null : null; }

  async boot() {
    applyTheme((prefs.get('theme') as Settings['theme'] | null) ?? 'dark');
    this.deviceId = prefs.get('device') ?? uuid();
    prefs.set('device', this.deviceId);
    /** true si le délai est dépassé. */
    const idle = () => {
      const quiet = Date.now() - this.lastActivity, min = this.open?.vault.settings.autoLockMinutes ?? 0;
      // En attente du code 2FA, le coffre est déjà déchiffré en mémoire : il ne doit pas y rester.
      if (this.phase === 'totp' && Date.now() - this.pendingSince > TOTP_WAIT) { void this.cancelTotp(); return true; }
      if (this.phase !== 'open' || min <= 0 || quiet <= min * 60_000) return false;
      void this.lock('auto');
      return true;
    };
    // Au réveil d'un ordinateur, le premier geste arrive avant la minuterie : il verrouille au lieu de prolonger.
    for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, ev => { if (!idle()) { this.lastActivity = Date.now(); return; } ev.stopImmediatePropagation(); if (e !== 'wheel') ev.preventDefault(); }, { capture: true, passive: e === 'wheel' });
    setInterval(idle, 5000);
    document.addEventListener('visibilitychange', idle);
    addEventListener('focus', () => { if (!idle()) this.queueSync(200); });
    addEventListener('online', () => this.queueSync(200));
    setInterval(() => { this.queueSync(0); void this.autoScan(); }, 60_000);
    onAsk(m => {
      if (this.phase !== 'open' || !this.open || this.demo) return undefined; // verrouillé : pas de réponse
      const match = this.open.vault.list('accounts').filter(a => !a.deletedAt && siteOf(a.url) === m.host);
      if (m.type === 'kg:find') return { items: match.map(a => ({ id: a.id, name: a.name, username: a.username, pending: a.rotation.state !== 'idle', change: awaiting(a), otp: !!a.otp })) };
      const a = match.find(x => x.id === m.id);
      if (m.type === 'kg:change') return a && awaiting(a) ? { username: a.username, current: a.current.value, next: a.candidate!.value } : undefined;
      if (m.type === 'kg:otp') return a?.otp ? otpCode(a.otp, Date.now()).then(x => x.code) : undefined;
      return a ? { username: a.username, password: a.current.value } : undefined;
    });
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
    void keepStorage(true);
    this.pending = { vault, method: 'master' };
    this.phase = 'recovery';
    this.bump();
  }
  async finishCreation() { this.recoveryCode = null; await this.enter(this.pending!.vault, 'master'); }

  async startDemo() {
    const storage = new MemoryStorage();
    const hub = new DemoServiceHub();
    const password = generatePassword(PRESETS.strong);
    this.demoState = { storage, hub, password }; this.tryoutHidden = this.paletteUsed = false;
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
      this.pendingSince = Date.now();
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
    // Une page web ordinaire est bloquée par CORS : seule l'extension peut parler directement à ces services.
    if (isExtension && !this.demoState) for (const c of REAL_CONNECTORS) registry.register(c.make());
    const engine = new RotationEngine(vault, registry, { deviceId: this.deviceId });
    const accounts = new AccountService(vault);
    const scheduler = new Scheduler(vault, engine, async () => {
      if (!this.syncer) return true;
      await this.runSync();
      return this.sync.state === 'ok';
    });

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
    this.startSync();
    vault.subscribe(() => { this.announce(); this.bump(); this.queueSync(2500); });
    this.phase = 'open';
    this.announce();
    this.bump();
    await engine.recoverInterrupted();
    await accounts.purgeExpired();
    await accounts.trimJournal();
    await this.runSync();
    if (this.open?.engine === engine) { scheduler.start(); void this.autoScan(); }
  }

  // --- Synchronisation --------------------------------------------------------------------------
  private startSync() {
    const o = this.open!, cfg = o.vault.settings.sync;
    this.syncer = cfg && !this.demo ? new SyncEngine(o.vault, this.storage, httpTransport(cfg, o.vault.header.vaultId), id => o.engine.isRunning(id)) : null;
    this.sync = { state: this.syncer ? 'busy' : 'off', at: null, error: null };
  }
  private queueSync(ms: number) {
    if (!this.syncer) return;
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => void this.runSync(), ms);
  }
  async runSync(): Promise<void> {
    const s = this.syncer, o = this.open;
    if (!s || !o) return;
    try {
      const code = await settle(o.vault, this.storage);
      if (code) { await this.rekeyed(code); return; }
      await s.run();
      await o.engine.recoverInterrupted();
      this.sync = { state: 'ok', at: Date.now(), error: null };
      if (!o.vault.settings.sync) this.startSync();
    } catch (e) {
      if (this.open !== o) return;
      // Une rotation est en cours : la passe suivante s'en chargera.
      if (e instanceof KeyguardError && (e.code === 'rotation_running' || e.code === 'keys_busy')) { this.queueSync(3000); return; }
      this.sync = { state: 'error', at: this.sync.at, error: errorText(e) };
    }
    this.bump();
  }
  async enableSync(rawUrl: string, registrationKey: string) {
    const url = syncOrigin(rawUrl);
    if (!url) throw new KeyguardError('sync_unreachable');
    if (!(await requestOrigin(url))) throw new KeyguardError('sync_refused');
    const { vault } = this.open!;
    const cfg = { url, token: newSyncToken() };
    await httpTransport(cfg, vault.header.vaultId).create(await remoteHeader(vault), registrationKey.trim());
    await this.storage.writeSync({ cursor: 0, headerSeq: 0, headerTag: '', records: {} });
    await vault.mutate(tx => { const s = tx.get('settings', 'settings'); s.sync = cfg; tx.put('settings', s); tx.event('sync_enabled'); });
    this.startSync();
    await this.runSync();
  }
  /** Efface la copie du serveur ; chaque appareil garde la sienne. */
  async disableSync() {
    const { vault } = this.open!;
    // Déjà effacé depuis un autre appareil : il reste à l'oublier ici.
    await httpTransport(vault.settings.sync!, vault.header.vaultId).destroy().catch(e => { if (!(e instanceof KeyguardError && e.code === 'sync_refused')) throw e; });
    await vault.mutate(tx => { const s = tx.get('settings', 'settings'); s.sync = null; tx.put('settings', s); tx.event('sync_disabled'); });
    this.startSync();
    this.bump();
  }
  /** Change la clé du coffre. La synchronisation ordinaire est suspendue pendant l'opération. */
  async rekey(password: string) {
    const { vault } = this.open!;
    clearTimeout(this.syncTimer);
    const busy = this.syncer;
    this.syncer = null;
    try {
      await busy?.run();
      await this.rekeyed(await rekey(vault, this.storage, password));
    } catch (e) { this.startSync(); this.queueSync(500); throw e; }
  }
  private async rekeyed(code: string) {
    const o = this.open;
    if (!o) return;
    this.newRecoveryCode = code;
    this.hasPasskey = false;
    await o.vault.mutate(tx => {
      for (const d of o.vault.list('devices')) if (d.id !== this.deviceId) tx.delete('devices', d.id);
      tx.event('vault_rekeyed');
    });
    this.startSync();
    await this.runSync();
  }
  async rejoin(code: string, method: UnlockMethod) {
    const o = this.open!;
    clearTimeout(this.syncTimer);
    this.syncer = null;
    try { await rejoin(o.vault, code, method); this.hasPasskey = false; } finally { this.startSync(); }
    await o.vault.mutate(tx => tx.put('devices', { id: this.deviceId, label: deviceLabel(), firstSeen: Date.now(), lastSeen: Date.now() }));
    await this.runSync();
    if (this.sync.error) throw new KeyguardError('sync_unreachable');
  }
  pairingCode() { const { vault } = this.open!; return pairingCode(vault.settings.sync!, vault.header.vaultId); }
  async pairDevice(code: string) { await pair(this.real, code); void keepStorage(true); await this.toEntry(); }

  /** L'écran se ferme tout de suite ; la clé est oubliée dès que les rotations en vol ont livré leur issue. */
  async lock(detail: 'user' | 'auto') {
    const o = this.open;
    if (!o) return;
    this.open = null;
    this.scanAbort?.abort();
    this.scanning = null;
    this.scanTriedAt = 0;
    clearTimeout(this.syncTimer);
    const syncer = this.syncer;
    this.syncer = null;
    this.healthCache = null;
    forgetStrengths();
    this.toasts = [];
    this.newRecoveryCode = null;
    this.phase = 'locked';
    this.hasPasskey = !!o.vault.header.wraps.passkey;
    this.bump();
    o.scheduler.stop();
    this.closing = (async () => {
      await o.engine.stop();
      await o.vault.mutate(tx => tx.event('lock', { detail })).catch(() => undefined);
      // Dernier envoi, borné : un serveur lent ne doit pas retarder l'oubli de la clé.
      if (syncer) await Promise.race([syncer.run().catch(() => undefined), new Promise(ok => setTimeout(ok, 3000))]);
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
  async importBackup(text: string) { await importBackup(this.real, text); void keepStorage(true); await this.toEntry(); }

  // --- Vue --------------------------------------------------------------------------------------
  health(): VaultHealth {
    const v = this.open!.vault;
    const minute = Math.floor(Date.now() / 60_000);
    if (this.healthCache?.v !== v.version || this.healthCache.minute !== minute) {
      this.healthCache = { v: v.version, minute, value: analyzeVault(v.list('accounts'), Date.now(), monitorState(v)) };
    }
    return this.healthCache.value;
  }
  setTheme(t: Settings['theme']) { prefs.set('theme', t); applyTheme(t); }

  // --- Surveillance des fuites -------------------------------------------------------------------
  get monitoring() { return this.open?.vault.settings.monitor ?? { everyDays: 0 as const, emails: false, apiKey: null }; }
  /** Par où vérifier les adresses. null : rien n'est configuré. */
  emailRoute(): 'key' | 'relay' | null {
    if (this.demo) return null;
    if (isExtension && this.monitoring.apiKey) return 'key';
    return this.open?.vault.settings.sync ? 'relay' : null;
  }
  private gateway(): EmailGateway {
    const { settings, header } = this.open!.vault, route = this.emailRoute();
    if (route === 'key') return directGateway(this.monitoring.apiKey!);
    if (route === 'relay') return relayGateway(settings.sync!, header.vaultId);
    throw new KeyguardError('breach_key_missing');
  }
  monitor() {
    return new BreachMonitor(this.open!.vault, {
      passwords: new HibpPasswords(), catalog: new HibpCatalog(),
      emails: this.monitoring.emails && !this.demo ? async () => emailSource(this.gateway(), this.scanAbort?.signal) : null,
    });
  }
  async scan(o: { auto?: boolean; missingOnly?: boolean } = {}): Promise<void> {
    const open = this.open;
    if (!open || this.scanAbort) return;
    const abort = this.scanAbort = new AbortController();
    this.scanTriedAt = Date.now();
    this.scanning = { source: 'passwords', done: 0, total: 0 }; this.bump();
    try {
      const r = await this.monitor().scan({ abort: abort.signal, missingOnly: !!o.missingOnly, onProgress: p => { if (this.open === open) { this.scanning = p; this.bump(); } } });
      const errors = [...new Set(Object.values(r).filter(e => e !== null))];
      if (!o.auto && this.open === open) {
        const n = this.health().accounts.filter(h => h.exposure.level === 'compromised').length;
        if (errors.length) this.toast('warn', `Analyse incomplète. ${errors.map(e => errorText(new KeyguardError(e))).join(' ')}`);
        else this.toast(n ? 'warn' : 'info', n ? `Analyse terminée : ${plural(n, 'compte compromis', 'comptes compromis')}.` : 'Analyse terminée : aucune compromission trouvée dans les sources consultées.');
      }
    } catch (e) { if (this.open === open) this.toast('bad', errorText(e)); }
    finally { if (this.scanAbort === abort) { this.scanAbort = null; this.scanning = null; this.bump(); } }
  }
  /** Seulement si l'utilisateur l'a activé. Après un échec, pas de nouvel essai avant dix minutes. */
  private async autoScan() {
    const o = this.open, days = this.monitoring.everyDays;
    if (!o || !days || this.scanAbort || Date.now() - this.scanTriedAt < 600_000 || !o.vault.list('accounts').some(a => !a.deletedAt)) return;
    const last = monitorState(o.vault).lastRunAt;
    if (last === null || Date.now() - last > days * 86_400_000) await this.scan({ auto: true });
    else if (this.monitor().incomplete) await this.scan({ auto: true, missingOnly: true });
  }
  async setMonitoring(p: Partial<NonNullable<Settings['monitor']>>) {
    const next = { ...this.monitoring, ...p };
    await this.open!.vault.updateSettings(s => { s.monitor = next; });
    if (p.everyDays) { this.scanTriedAt = 0; void this.autoScan(); }
  }
  /** Essaie la clé avant de l'enregistrer. À appeler depuis un clic : le navigateur demande l'accès au site. */
  async saveBreachKey(raw: string) {
    const key = raw.trim();
    if (!validApiKey(key)) throw new KeyguardError('breach_key_refused');
    if (!(await requestOrigin('https://haveibeenpwned.com'))) throw new KeyguardError('source_unreachable');
    const plan = await directGateway(key).plan();
    await this.setMonitoring({ apiKey: key, emails: true });
    return plan;
  }
  testEmailRoute() { return this.gateway().plan(); }
  async joinNextCycle(ids: string[]) {
    const { accounts, vault } = this.open!;
    const at = await this.attempt(() => accounts.joinNextCycle(ids));
    if (at === undefined) return;
    const one = ids.length === 1 ? vault.get('accounts', ids[0]!) : null;
    const when = new Date(one?.rotation.nextAt ?? at).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    this.toast('good', one ? `${one.name} rejoint la rotation du ${when}.` : `${ids.length} comptes rejoignent la rotation du ${when}.`);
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
      const listed = nav.current().page === 'security' && ['breach_found', 'account_exposed', 'email_exposed'].includes(n.kind);
      if (!listed && (!n.accountId || nav.current().rotating !== n.accountId)) this.toast(d.tone, d.title, n.accountId); // déjà à l'écran sinon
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
