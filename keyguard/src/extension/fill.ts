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
