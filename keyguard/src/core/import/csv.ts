/** Import des exports CSV courants. Les colonnes sont reconnues par leur nom, pas par le logiciel d'origine. */
import { parseOtp, type Otp } from '../crypto/otp';
import { KeyguardError } from '../errors';
import type { Account, Category } from '../types';
import { normalizeUrl, type AccountInput } from '../vault/accounts';

/** RFC 4180 : guillemets doublés, virgules et retours à la ligne dans les champs. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (quoted) throw new KeyguardError('invalid_import');
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(Boolean));
}

const COLUMNS = {
  name: ['name', 'title'], url: ['url', 'login_uri', 'website', 'web site'], username: ['username', 'login_username', 'login', 'user name'],
  password: ['password', 'login_password'], notes: ['notes', 'note', 'extra'], otp: ['login_totp', 'otpauth', 'totp', 'otp'],
};

const GUESS: [RegExp, Category][] = [
  [/banque|bank|paypal|boursorama|revolut|credit|caisse/i, 'bank'], [/mail|outlook|proton/i, 'email'],
  [/facebook|instagram|twitter|linkedin|tiktok|snapchat|reddit|discord|mastodon/i, 'social'],
  [/amazon|fnac|darty|leboncoin|vinted|ebay|cdiscount|zalando/i, 'shopping'], [/netflix|spotify|disney|youtube|twitch|deezer|steam/i, 'entertainment'],
  [/sncf|airbnb|booking|airfrance|blablacar|uber/i, 'travel'], [/slack|github|gitlab|notion|jira|atlassian|zoom/i, 'work'],
];

export interface ImportPreview { accounts: AccountInput[]; duplicates: number; withoutPassword: number }

const keyOf = (a: { url: string; username: string }, password: string) => JSON.stringify([a.url && new URL(a.url).host, a.username, password]);

export function readExport(text: string, existing: Account[]): ImportPreview {
  const [head, ...rows] = parseCsv(text);
  const names = (head ?? []).map(h => h.trim().toLowerCase());
  const col = (k: keyof typeof COLUMNS) => names.findIndex(n => COLUMNS[k].includes(n));
  const at = { name: col('name'), url: col('url'), username: col('username'), password: col('password'), notes: col('notes'), otp: col('otp') };
  if (at.password < 0 || (at.url < 0 && at.name < 0)) throw new KeyguardError('invalid_import');

  const seen = new Set(existing.map(a => keyOf(a, a.current.value)));
  const out: ImportPreview = { accounts: [], duplicates: 0, withoutPassword: 0 };
  for (const r of rows) {
    const get = (k: keyof typeof at) => (at[k] >= 0 ? r[at[k]] ?? '' : '');
    const password = get('password');
    if (!password) { out.withoutPassword++; continue; }
    const raw = get('url');
    const url = normalizeUrl(raw.split(',')[0]!) ?? '';
    const username = get('username').trim();
    const k = keyOf({ url, username }, password);
    if (seen.has(k)) { out.duplicates++; continue; }
    seen.add(k);
    const name = get('name').trim() || (url ? new URL(url).hostname.replace(/^www\./, '') : username || 'Sans nom');
    // Une adresse qu'on ne sait pas ouvrir (android://…) est gardée en note plutôt que perdue.
    let otp: Otp | undefined, otpNote = '';
    const key = get('otp').trim();
    if (key) try { otp = parseOtp(key); } catch { otpNote = `Clé 2FA non reconnue : ${key}`; }
    const notes = [get('notes'), otpNote, raw && !url ? `Adresse d’origine : ${raw}` : ''].filter(Boolean).join('\n');
    out.accounts.push({ name, url, username, password, notes, ...(otp && { otp }), category: GUESS.find(([re]) => re.test(`${name} ${url}`))?.[1] ?? 'other' });
  }
  return out;
}
