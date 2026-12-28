import { KeyguardError } from '../errors';
import { utf8 } from '../crypto/bytes';

/** Une source de compromission. Elle répond avec une donnée réelle, ou lève : jamais de valeur inventée. */
export interface BreachSource {
  readonly name: string;
  occurrences(password: string): Promise<number>;
}

/**
 * Have I Been Pwned — Pwned Passwords. Protocole k-anonymity : seuls les 5 premiers caractères du SHA-1
 * quittent l'appareil ; la comparaison se fait localement. `Add-Padding` masque la taille de la réponse.
 */
export class HibpPasswords implements BreachSource {
  readonly name = 'Have I Been Pwned';
  constructor(private readonly fetcher: typeof fetch = (...a) => fetch(...a)) {}

  async occurrences(password: string): Promise<number> {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', utf8(password)));
    const hex = [...digest].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    let body: string;
    try {
      const res = await this.fetcher(`https://api.pwnedpasswords.com/range/${hex.slice(0, 5)}`, {
        headers: { 'Add-Padding': 'true' }, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(String(res.status));
      body = await res.text();
    } catch { throw new KeyguardError('source_unreachable'); }
    // Une page d'erreur ou un portail captif ne doit pas être lu comme « mot de passe absent ».
    const lines = body.trim().split(/\r?\n/);
    if (!lines.every(l => /^[0-9A-F]{35}:\d+$/i.test(l))) throw new KeyguardError('source_unreachable');
    const hit = lines.find(l => l.slice(0, 35).toUpperCase() === hex.slice(5));
    return hit ? Number(hit.slice(36)) : 0;
  }
}
