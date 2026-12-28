/**
 * Moteur de rotation.
 *
 * Règles, dans l'ordre d'importance :
 *  1. Le candidat est écrit, chiffré, sur le disque AVANT tout contact avec le service.
 *  2. Seule une vérification positive du nouveau mot de passe fait une réussite.
 *  3. L'ancien ne quitte l'emplacement principal que dans la transaction qui y place un secret confirmé.
 *  4. Au moindre doute, les deux sont gardés et les rotations automatiques du compte s'arrêtent.
 * Le garde `assertNoCredentialLoss` fait respecter 3 et 4 même si ce fichier contient un bug.
 */
import { uuid } from '../crypto/random';
import { KeyguardError } from '../errors';
import { generatePassword } from '../generator';
import { DAY } from '../security/analysis';
import { strengthOf } from '../security/strength';
import type { Account, NotificationKind, Operation, OperationStatus, ReasonCode, StepId, StepStatus, Verifier } from '../types';
import { newSecret } from '../vault/accounts';
import type { Tx, Vault } from '../vault/vault';
import type { AutomaticConnector, ChangeResult, ConnectorContext, ConnectorRegistry, VerifyResult } from './connector';

const STEPS: StepId[] = ['generate', 'strength', 'attempt', 'verify', 'store', 'replace', 'archive'];

export interface EngineOptions { callTimeoutMs?: number; verifyAttempts?: number; retryDelayMs?: number; deviceId?: string }
export type RecheckResult = 'new' | 'old' | 'none' | 'unknown';

const NOTIFICATION: Partial<Record<ReasonCode, NotificationKind>> = {
  mfa_required: 'rotation_mfa', manual_change_required: 'rotation_manual', interrupted: 'rotation_interrupted',
};

function setStep(op: Operation, id: StepId, status: StepStatus, at: number) {
  const s = op.steps.find(x => x.id === id)!;
  s.status = status;
  s.at = at;
}

export class RotationEngine {
  private readonly running = new Map<string, Promise<unknown>>();
  private stopped = false;
  private readonly timeout: number;
  private readonly attempts: number;
  private readonly retryDelay: number;
  private readonly deviceId: string | null;

  constructor(private readonly vault: Vault, private readonly connectors: ConnectorRegistry, o: EngineOptions = {}) {
    this.timeout = o.callTimeoutMs ?? 20_000;
    this.attempts = o.verifyAttempts ?? 2;
    this.retryDelay = o.retryDelayMs ?? 900;
    this.deviceId = o.deviceId ?? null;
  }

  isRunning(accountId: string) { return this.running.has(accountId); }
  /** À appeler avant verrouillage : plus aucun départ, et on attend l'issue des opérations en vol. */
  async stop() { this.stopped = true; await Promise.allSettled(this.running.values()); }

  rotate(accountId: string, trigger: Operation['trigger'] = 'manual'): Promise<OperationStatus> {
    return this.exclusive(accountId, () => this.run(accountId, trigger));
  }

  private exclusive<T>(accountId: string, fn: () => Promise<T>): Promise<T> {
    if (this.stopped) return Promise.reject(new KeyguardError('locked'));
    if (this.running.has(accountId)) return Promise.reject(new KeyguardError('rotation_running'));
    const p = fn().finally(() => this.running.delete(accountId));
    this.running.set(accountId, p);
    return p;
  }

  private async run(accountId: string, trigger: Operation['trigger']): Promise<OperationStatus> {
    const found = this.vault.get('accounts', accountId);
    if (!found || found.deletedAt) throw new KeyguardError('not_found');
    const connector = this.connectors.for(found);

    // Étapes 1 et 2 : générer, contrôler, puis persister le candidat à côté de l'ancien.
    const next = this.generateStrong();
    const opId = uuid();
    // Le compte est relu dans la transaction : une synchronisation a pu le mettre à jour entre-temps.
    const account = await this.vault.mutate(tx => {
      const a = tx.get('accounts', accountId);
      const { state } = a.rotation;
      if (state === 'in_progress') throw new KeyguardError('rotation_running');
      if (state === 'requires_action' || (state === 'failed' && trigger === 'scheduled')) throw new KeyguardError('unresolved_rotation');
      if (a.candidate) a.quarantine = [a.candidate, ...a.quarantine];
      a.candidate = newSecret(next, tx.now);
      a.rotation = { ...a.rotation, state: 'in_progress', reason: null, operationId: opId, attemptStarted: false, deviceId: this.deviceId, dueNotifiedAt: null };
      const op: Operation = {
        id: opId, accountId, accountName: a.name, connectorId: connector.id, simulated: connector.simulated, sample: false, trigger,
        startedAt: tx.now, finishedAt: null, status: 'in_progress', reason: null, confirmedBy: null, resolvedWith: null,
        steps: STEPS.map(id => ({ id, status: 'pending', at: null })),
      };
      setStep(op, 'generate', 'done', tx.now);
      setStep(op, 'strength', 'done', tx.now);
      tx.put('accounts', a);
      tx.put('operations', op);
      return a;
    });

    if (connector.mode === 'guided') {
      return this.suspend(accountId, opId, 'requires_action', 'manual_change_required', 'waiting', 'pending');
    }
    try {
      return await this.runAutomatic(connector, accountId, opId, account, next);
    } catch (e) {
      if (e instanceof KeyguardError && e.code === 'locked') throw e;
      // Erreur inattendue après le départ possible de la demande : l'issue est inconnue, on le dit.
      return this.suspend(accountId, opId, 'requires_action', 'uncertain', 'unknown', 'unknown');
    }
  }

  private async runAutomatic(c: AutomaticConnector, accountId: string, opId: string, account: Account, next: string): Promise<OperationStatus> {
    const old = account.current.value;
    // Étape 3 : ce marqueur est durable avant l'envoi, un crash sera donc traité comme « incertain ».
    await this.vault.mutate(tx => {
      const a = tx.get('accounts', accountId);
      a.rotation.attemptStarted = true;
      tx.put('accounts', a);
      this.step(tx, opId, 'attempt', 'running');
    });
    const change = await this.call<ChangeResult>(account, ctx => c.changePassword(ctx, old, next), { status: 'unknown', code: 'timeout' });

    if (change.status === 'user_action') {
      return this.suspend(accountId, opId, 'requires_action', change.code, 'waiting', 'skipped');
    }

    // Étape 4 : on interroge le service, quelle qu'ait été sa réponse.
    await this.vault.mutate(tx => {
      this.step(tx, opId, 'attempt', change.status === 'accepted' ? 'done' : change.status === 'rejected' ? 'failed' : 'unknown');
      this.step(tx, opId, 'verify', 'running');
    });
    const newWorks = await this.verify(c, account, next);
    if (newWorks === 'valid') { await this.confirm(accountId, 'candidate', 'connector'); return 'success'; }

    const attempt: StepStatus = change.status === 'accepted' ? 'done' : change.status === 'rejected' ? 'failed' : 'unknown';
    const oldWorks = await this.verify(c, account, old);
    // Échec avéré : le nouveau est refusé ET l'ancien ouvre encore, ou refus explicite sans signe contraire.
    const provenFailure = newWorks === 'invalid' && oldWorks === 'valid';
    const explicitRefusal = change.status === 'rejected' && oldWorks !== 'invalid';
    if (provenFailure || explicitRefusal) {
      const reason = change.status === 'accepted' ? 'change_not_applied' : change.code;
      if (oldWorks === 'valid') await this.markCurrentVerified(accountId);
      return this.suspend(accountId, opId, 'failed', reason, attempt, 'failed');
    }
    return this.suspend(accountId, opId, 'requires_action', 'uncertain', attempt, 'unknown');
  }

  /** Arrêt sans réussite : les deux secrets restent, le planning du compte est gelé, l'utilisateur est prévenu. */
  private async suspend(
    accountId: string, opId: string, status: 'failed' | 'requires_action', reason: ReasonCode, attempt: StepStatus, verify: StepStatus,
  ): Promise<OperationStatus> {
    await this.vault.mutate(tx => {
      const a = tx.get('accounts', accountId);
      a.rotation = { ...a.rotation, state: status, reason };
      tx.put('accounts', a);
      const op = tx.get('operations', opId);
      op.status = status; op.reason = reason; op.finishedAt = tx.now;
      setStep(op, 'attempt', attempt, tx.now);
      setStep(op, 'verify', verify, tx.now);
      for (const s of op.steps) if (s.status === 'pending') s.status = status === 'failed' ? 'skipped' : 'pending';
      tx.put('operations', op);
      this.notify(tx, NOTIFICATION[reason] ?? (status === 'failed' ? 'rotation_failed' : 'rotation_uncertain'), a);
    });
    return status;
  }

  /**
   * Étapes 5 à 7. Un secret CONFIRMÉ devient (ou reste) l'identifiant principal ; alors seulement
   * les autres peuvent partir, ou rejoindre l'historique si l'utilisateur l'a demandé.
   */
  private confirm(accountId: string, which: 'candidate' | 'current' | { id: string }, by: Verifier): Promise<'new' | 'old'> {
    return this.vault.mutate(tx => {
      const a = tx.get('accounts', accountId);
      const pending = [...(a.candidate ? [a.candidate] : []), ...a.quarantine];
      const chosen = which === 'candidate' ? a.candidate : which === 'current' ? a.current
        : [a.current, ...pending].find(s => s.id === which.id);
      if (!chosen) throw new KeyguardError('not_found');
      const changed = chosen.id !== a.current.id;
      const previous = a.current;
      a.current = { ...chosen, verifiedAt: tx.now, verifiedBy: by };
      a.candidate = null;
      a.quarantine = [];
      if (changed) {
        if (this.vault.settings.rotation.keepHistory) a.history = [previous, ...a.history];
        a.passwordChangedAt = tx.now;
        a.updatedAt = tx.now;
      }
      const opId = a.rotation.operationId;
      const delay = changed ? a.rotation.everyDays : Math.min(7, a.rotation.everyDays);
      a.rotation = {
        ...a.rotation, state: 'idle', reason: null, operationId: null, attemptStarted: false, deviceId: null, dueNotifiedAt: null,
        nextAt: a.rotation.enabled ? tx.now + delay * DAY : null,
      };
      // Ajout ponctuel terminé : le compte retrouve le planning que l'utilisateur avait choisi.
      if (changed && a.rotation.queued) {
        if (!a.rotation.queued.before.enabled) { a.rotation.enabled = false; a.rotation.nextAt = null; }
        a.rotation.queued = null;
      }
      tx.put('accounts', a, { confirmedSecretId: chosen.id });
      // Les alertes de rotation de ce compte n'ont plus d'objet.
      for (const n of this.vault.list('notifications')) {
        if (n.accountId === accountId && !n.read && n.kind.startsWith('rotation_') && n.kind !== 'rotation_success') tx.put('notifications', { ...n, read: true });
      }

      if (opId) {
        const op = tx.get('operations', opId);
        op.status = changed ? 'success' : 'failed';
        op.confirmedBy = by;
        op.resolvedWith = changed ? 'new' : 'old';
        op.finishedAt = tx.now;
        if (changed) { op.reason = null; for (const s of op.steps) if (s.status !== 'done') setStep(op, s.id, 'done', tx.now); }
        else {
          for (const s of op.steps) if (s.status !== 'done') s.status = 'skipped';
          setStep(op, 'archive', 'done', tx.now);
        }
        tx.put('operations', op);
      }
      if (changed) {
        tx.event('password_changed', { accountId, accountName: a.name, detail: by === 'user' ? 'rotation_user' : 'rotation' });
        this.notify(tx, 'rotation_success', a);
      }
      return changed ? 'new' : 'old';
    });
  }

  /** L'utilisateur atteste avoir ouvert une session avec ce secret précis. */
  resolveByUser(accountId: string, secretId: string): Promise<'new' | 'old'> {
    return this.exclusive(accountId, async () => {
      const a = this.vault.get('accounts', accountId);
      if (!a || (a.rotation.state !== 'requires_action' && a.rotation.state !== 'failed')) throw new KeyguardError('not_found');
      return this.confirm(accountId, { id: secretId }, 'user');
    });
  }

  /**
   * Aucun des secrets conservés ne marche et l'utilisateur a réinitialisé son accès sur le site :
   * il fournit le mot de passe avec lequel il vient de se connecter.
   */
  resolveWithReplacement(accountId: string, value: string): Promise<'new' | 'old'> {
    return this.exclusive(accountId, async () => {
      const secret = await this.vault.mutate(tx => {
        const a = tx.get('accounts', accountId);
        if (a.rotation.state !== 'requires_action' && a.rotation.state !== 'failed') throw new KeyguardError('not_found');
        const s = newSecret(value, tx.now);
        a.quarantine = [s, ...a.quarantine];
        tx.put('accounts', a);
        return s;
      });
      return this.confirm(accountId, { id: secret.id }, 'user');
    });
  }

  /** Réinterroge le service avec chaque secret conservé. Ne change rien si aucun n'est confirmé. */
  recheck(accountId: string): Promise<RecheckResult> {
    return this.exclusive(accountId, async () => {
      const a = this.vault.get('accounts', accountId);
      if (!a || (a.rotation.state !== 'requires_action' && a.rotation.state !== 'failed')) throw new KeyguardError('not_found');
      const c = this.connectors.for(a);
      if (c.mode !== 'automatic') return 'unknown';
      let unknown = false;
      for (const s of [...(a.candidate ? [a.candidate] : []), a.current, ...a.quarantine]) {
        const r = await this.verify(c, a, s.value);
        if (r === 'valid') return this.confirm(accountId, { id: s.id }, 'connector');
        unknown ||= r === 'unknown';
      }
      return unknown || c.refusalIsProof === false ? 'unknown' : 'none';
    });
  }

  /** Au déverrouillage : une rotation « en cours » a été coupée (fermeture, panne). On ne devine pas son issue. */
  async recoverInterrupted(): Promise<number> {
    const now = this.vault.clock();
    const cut = this.vault.list('accounts').filter(a => {
      if (a.rotation.state !== 'in_progress' || this.running.has(a.id)) return false;
      if (a.rotation.deviceId === this.deviceId) return true;
      // Menée par un autre appareil : on lui laisse dix minutes avant de la déclarer interrompue.
      return now - (a.candidate?.createdAt ?? 0) > 10 * 60_000;
    });
    for (const a of cut) {
      const sent = a.rotation.attemptStarted;
      await this.suspend(a.id, a.rotation.operationId!, sent ? 'requires_action' : 'failed',
        sent ? 'interrupted' : 'interrupted_before_change', sent ? 'unknown' : 'skipped', sent ? 'unknown' : 'skipped');
    }
    return cut.length;
  }

  /** Essaie le mot de passe actuel sans rien changer d'autre que sa date de vérification. */
  checkCurrent(accountId: string): Promise<VerifyResult> {
    return this.exclusive(accountId, async () => {
      const a = this.vault.get('accounts', accountId);
      const c = a && this.connectors.for(a);
      if (!a || c?.mode !== 'automatic') throw new KeyguardError('not_found');
      const r = await this.verify(c, a, a.current.value);
      if (r === 'valid') await this.markCurrentVerified(accountId);
      return r === 'invalid' && c.refusalIsProof === false ? 'unknown' : r;
    });
  }

  private generateStrong(): string {
    const { generator } = this.vault.settings.rotation;
    for (let i = 0; i < 10; i++) {
      const p = generatePassword(generator);
      if (strengthOf(p).score === 4) return p;
    }
    throw new KeyguardError('weak_generator');
  }

  private markCurrentVerified(accountId: string) {
    return this.vault.mutate(tx => {
      const a = tx.get('accounts', accountId);
      a.current = { ...a.current, verifiedAt: tx.now, verifiedBy: 'connector' };
      tx.put('accounts', a);
    });
  }

  private step(tx: Tx, opId: string, id: StepId, status: StepStatus) {
    const op = tx.get('operations', opId);
    setStep(op, id, status, tx.now);
    tx.put('operations', op);
  }

  private notify(tx: Tx, kind: NotificationKind, a: Account) {
    if (kind === 'rotation_success' && !this.vault.settings.notifications.rotationSuccess) return;
    tx.put('notifications', { id: uuid(), at: tx.now, kind, accountId: a.id, accountName: a.name, read: false });
  }

  private async verify(c: AutomaticConnector, a: Account, password: string): Promise<VerifyResult> {
    let r: VerifyResult = 'unknown';
    for (let i = 0; i < this.attempts && r === 'unknown'; i++) {
      if (i > 0) await new Promise(ok => setTimeout(ok, this.retryDelay));
      r = await this.call<VerifyResult>(a, ctx => c.verify(ctx, password), 'unknown');
    }
    return r;
  }

  /** Une exception ou un délai dépassé n'apporte aucune information : on renvoie `fallback`, sans journaliser l'erreur brute. */
  private async call<T>(a: Account, fn: (ctx: ConnectorContext) => Promise<T>, fallback: T): Promise<T> {
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        fn({ accountId: a.id, username: a.username, url: a.url, signal: ctl.signal }),
        new Promise<T>(ok => { timer = setTimeout(() => { ctl.abort(); ok(fallback); }, this.timeout); }),
      ]);
    } catch { return fallback; }
    finally { clearTimeout(timer); }
  }
}
