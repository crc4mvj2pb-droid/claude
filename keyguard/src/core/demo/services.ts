/**
 * SIMULATION. Des services web fictifs, en mémoire, qui détiennent leur propre copie du mot de passe
 * (hachée) et répondent comme le ferait un vrai site : le moteur ne peut pas tricher, il doit
 * réellement s'authentifier auprès d'eux pour prouver qu'une rotation a réussi.
 */
import { toB64, utf8 } from '../crypto/bytes';
import { randomBytes } from '../crypto/random';
import type { AutomaticConnector, ChangeResult, VerifyResult } from '../rotation/connector';

export type Behavior = 'normal' | 'lost_applied' | 'lost_not_applied' | 'rejects' | 'silent' | 'mfa';

interface FakeService { salt: string; hash: string; behavior: Behavior; outageUntil: number }

export const OUTAGE_MS = 12_000;

export class DemoServiceHub {
  private readonly services = new Map<string, FakeService>();
  constructor(private readonly latencyMs = 1100, private readonly clock: () => number = Date.now, private readonly outageMs = OUTAGE_MS) {}

  async register(accountId: string, password: string, behavior: Behavior = 'normal') {
    const salt = toB64(randomBytes(16));
    this.services.set(accountId, { salt, hash: await this.hash(salt, password), behavior, outageUntil: 0 });
  }
  behavior(accountId: string) { return this.services.get(accountId)?.behavior ?? null; }
  setBehavior(accountId: string, b: Behavior) { const s = this.services.get(accountId); if (s) { s.behavior = b; s.outageUntil = 0; } }

  private async hash(salt: string, p: string) { return toB64(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(salt + p)))); }
  private wait() { return new Promise(ok => setTimeout(ok, this.latencyMs)); }

  async login(accountId: string, password: string): Promise<VerifyResult> {
    await this.wait();
    const s = this.services.get(accountId);
    if (!s || this.clock() < s.outageUntil) return 'unknown';
    return (await this.hash(s.salt, password)) === s.hash ? 'valid' : 'invalid';
  }

  async change(accountId: string, current: string, next: string): Promise<ChangeResult> {
    await this.wait();
    const s = this.services.get(accountId);
    if (!s || this.clock() < s.outageUntil) return { status: 'unknown', code: 'network' };
    if ((await this.hash(s.salt, current)) !== s.hash) return { status: 'rejected', code: 'bad_current_password' };
    switch (s.behavior) {
      case 'mfa': return { status: 'user_action', code: 'mfa_required' };
      case 'rejects': return { status: 'rejected', code: 'policy_rejected' };
      case 'silent': return { status: 'accepted' }; // ment : dit oui, ne change rien
      case 'lost_not_applied': s.outageUntil = this.clock() + this.outageMs; return { status: 'unknown', code: 'network' };
      case 'lost_applied':
        s.hash = await this.hash(s.salt, next);
        s.outageUntil = this.clock() + this.outageMs;
        return { status: 'unknown', code: 'network' };
      case 'normal': s.hash = await this.hash(s.salt, next); return { status: 'accepted' };
    }
  }

  connector(): AutomaticConnector {
    return {
      id: 'demo', label: 'Service fictif', mode: 'automatic', simulated: true,
      changePassword: (ctx, current, next) => this.change(ctx.accountId, current, next),
      verify: (ctx, password) => this.login(ctx.accountId, password),
    };
  }
}
