/**
 * Exécutée DANS la page, après un clic de l'utilisateur. Doit rester autonome (aucune référence extérieure) :
 * le navigateur la sérialise. Revérifie l'adresse, la page ayant pu naviguer entre-temps.
 */
export function fillLogin(host: string, username: string, password: string): 'filled' | 'username' | 'none' | 'moved' {
  if (location.host.replace(/^www\./, '') !== host) return 'moved';
  const visible = (e: HTMLInputElement) => !e.disabled && !e.readOnly && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const put = (e: HTMLInputElement, v: string) => {
    e.focus();
    // Passe par le setter natif : les pages React ou Vue ignorent sinon la valeur.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(e, v);
    for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true }));
  };
  const inputs = [...document.querySelectorAll('input')].filter(visible);
  const isUser = (e: HTMLInputElement) => ['text', 'email', 'tel', ''].includes(e.type);
  const pass = inputs.find(e => e.type === 'password' && e.autocomplete !== 'new-password');
  if (pass) {
    const user = inputs.slice(0, inputs.indexOf(pass)).filter(e => isUser(e) && e.form === pass.form).pop();
    if (user && username) put(user, username);
    put(pass, password);
    return 'filled';
  }
  const only = inputs.find(e => isUser(e) && /user|email|login|identifiant/i.test(`${e.name} ${e.id} ${e.autocomplete}`));
  if (only && username) { put(only, username); return 'username'; }
  return 'none';
}

export type ChangeFill = 'filled' | 'filled_new' | 'ambiguous' | 'none' | 'moved' | `too_long:${number}`;
/**
 * Page « changer mon mot de passe » : remplit l'actuel, le nouveau et sa confirmation. N'envoie JAMAIS le formulaire :
 * c'est l'utilisateur qui relit et valide. Au moindre doute sur le rôle d'un champ, ne remplit rien.
 * Autonome, comme fillLogin.
 */
export function fillChange(host: string, current: string, next: string): ChangeFill {
  if (location.host.replace(/^www\./, '') !== host) return 'moved';
  const visible = (e: HTMLInputElement) => !e.disabled && !e.readOnly && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const groups = new Map<HTMLFormElement | null, HTMLInputElement[]>();
  for (const e of document.querySelectorAll('input')) if (e.type === 'password' && visible(e)) groups.set(e.form, [...(groups.get(e.form) ?? []), e]);
  const text = (e: HTMLInputElement) => `${e.name} ${e.id} ${e.placeholder} ${e.getAttribute('aria-label') ?? ''} ${[...(e.labels ?? [])].map(l => l.textContent).join(' ')}`.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const role = (e: HTMLInputElement): 'current' | 'new' | 'again' | null => {
    const t = text(e), again = /confirm|repeat|retype|again|verif|repet|a nouveau|encore/.test(t);
    if (e.autocomplete === 'current-password') return 'current';
    if (e.autocomplete === 'new-password') return again ? 'again' : 'new';
    if (again) return 'again';
    if (/current|existing|actuel|\bold|old_?pass|ancien/.test(t)) return 'current';
    return /new|nouveau/.test(t) ? 'new' : null;
  };
  const plans: { cur: HTMLInputElement | null; fresh: HTMLInputElement[] }[] = [];
  let doubt = false;
  for (const g of groups.values()) {
    const roles = g.map(role);
    // Sans aucune indication, trois champs se lisent toujours : actuel, nouveau, confirmation.
    if (g.length === 3 && roles.every(r => r === null)) { plans.push({ cur: g[0]!, fresh: g.slice(1) }); continue; }
    // [actuel, nouveau, ?] : le dernier champ sans indice, juste après le nouveau, est sa confirmation.
    if (g.length === 3 && roles[1] === 'new' && roles[2] === null) roles[2] = 'again';
    if (g.length === 3 && roles[0] === null && roles[1] === 'new' && roles[2] === 'again') roles[0] = 'current';
    const n = (r: string) => roles.filter(x => x === r).length;
    // Deux champs « new-password » sans mot « confirmer » : nouveau puis confirmation.
    const fresh = g.filter((_, i) => roles[i] === 'new' || roles[i] === 'again');
    if (roles.includes(null) || n('current') > 1 || fresh.length > 2) { if (g.length > 1) doubt = true; continue; }
    if (fresh.length && n('new') > 0) plans.push({ cur: g[roles.indexOf('current')] ?? null, fresh });
  }
  if (plans.length !== 1) return plans.length || doubt ? 'ambiguous' : 'none';
  const { cur, fresh } = plans[0]!;
  // Certains sites coupent en silence un mot de passe trop long : on serait alors enfermé dehors.
  const max = Math.min(...fresh.map(e => (e.maxLength > 0 ? e.maxLength : Infinity)));
  if (next.length > max) return `too_long:${max}`;
  const put = (e: HTMLInputElement, v: string) => {
    e.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(e, v);
    for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true }));
  };
  if (cur) put(cur, current);
  for (const e of fresh) put(e, next);
  return cur ? 'filled' : 'filled_new';
}

/** Étape du code à usage unique. Un seul champ clairement prévu pour cela, sinon rien. N'envoie pas la page. */
export function fillOtp(host: string, code: string): 'filled' | 'none' | 'moved' {
  if (location.host.replace(/^www\./, '') !== host) return 'moved';
  const all = [...document.querySelectorAll('input')].filter(e => ['text', 'tel', 'number', 'password', ''].includes(e.type) && !e.disabled && !e.readOnly && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden');
  const marked = all.filter(e => e.autocomplete === 'one-time-code');
  const named = all.filter(e => /otp|totp|2fa|mfa|two.?factor|one.?time|verification.?code|code.?(de.?)?verif/i.test(`${e.name} ${e.id} ${e.placeholder} ${e.getAttribute('aria-label') ?? ''}`));
  const field = marked.length === 1 ? marked[0] : !marked.length && named.length === 1 ? named[0] : undefined;
  if (!field || (field.maxLength > 0 && field.maxLength < code.length)) return 'none';
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, code);
  for (const t of ['input', 'change']) field.dispatchEvent(new Event(t, { bubbles: true }));
  return 'filled';
}
