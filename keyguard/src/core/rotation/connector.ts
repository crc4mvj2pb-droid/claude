import type { Account, ReasonCode } from '../types';

/** Ce qu'un connecteur reçoit : le strict nécessaire, jamais l'accès au coffre. */
export interface ConnectorContext {
  readonly accountId: string;
  readonly username: string;
  readonly url: string;
  readonly signal: AbortSignal;
}

/**
 * Réponse à une demande de changement. « accepted » signifie que le service DIT avoir accepté :
 * ce n'est jamais traité comme une réussite, seule `verify` peut l'établir.
 */
export type ChangeResult =
  | { status: 'accepted' }
  | { status: 'rejected'; code: ReasonCode }
  | { status: 'unknown'; code: ReasonCode }
  /** Le service exige une étape humaine (2FA, captcha). On s'arrête : on ne contourne pas. */
  | { status: 'user_action'; code: ReasonCode };

export type VerifyResult = 'valid' | 'invalid' | 'unknown';

interface ConnectorBase { readonly id: string; readonly label: string; readonly simulated: boolean }

export interface AutomaticConnector extends ConnectorBase {
  readonly mode: 'automatic';
  /** false : ce service refuse parfois un BON mot de passe avec la même réponse (blocage temporaire). */
  readonly refusalIsProof?: boolean;
  changePassword(ctx: ConnectorContext, current: string, next: string): Promise<ChangeResult>;
  /** Doit s'appuyer sur une authentification réelle, distincte de la demande de changement. */
  verify(ctx: ConnectorContext, password: string): Promise<VerifyResult>;
}

export interface GuidedConnector extends ConnectorBase {
  readonly mode: 'guided';
  /** Page officielle où l'utilisateur effectue lui-même le changement. */
  changeUrl(account: Pick<Account, 'url'>): string | null;
}

export type Connector = AutomaticConnector | GuidedConnector;

export class ConnectorRegistry {
  private readonly map = new Map<string, Connector>();
  register(c: Connector): this { this.map.set(c.id, c); return this; }
  has(id: string) { return this.map.has(id); }
  /** Connecteur inconnu (ex. coffre restauré ailleurs) : on retombe sur la procédure guidée, jamais sur une erreur. */
  for(a: Pick<Account, 'connectorId'>): Connector { return this.map.get(a.connectorId) ?? manualConnector; }
}

/** Pour tous les services sans API officielle de changement de mot de passe, c'est-à-dire la grande majorité. */
export const manualConnector: GuidedConnector = {
  id: 'manual', label: 'Guidée', mode: 'guided', simulated: false,
  // Adresse standard W3C : les sites compatibles redirigent vers leur page de changement.
  changeUrl: a => { try { return new URL('/.well-known/change-password', a.url).href; } catch { return null; } },
};
