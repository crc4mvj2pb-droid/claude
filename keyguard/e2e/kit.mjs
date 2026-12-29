import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const playwright = createRequire(import.meta.url)('playwright');
export const { chromium } = playwright;
/** `BROWSER=webkit` (moteur de Safari) ou `firefox` : utilisé par e2e/browsers.mjs. */
export const engine = process.env.BROWSER ?? "chromium", launcher = playwright[engine], devices = playwright.devices;
export const root = fileURLToPath(new URL('..', import.meta.url));
export const shots = process.env.E2E_SHOTS;
export const master = () => `girafe-violon-${Math.random().toString(36).slice(2, 10)}-tunnel`;

let failed = 0;
export async function step(name, fn, page) {
  try { await fn(); console.log('ok  ', name); }
  catch (e) { failed++; console.log('FAIL', name, '\n    ', e.message.split('\n').slice(0, 6).join('\n     ')); if (page && shots) await page.screenshot({ path: `${shots}/fail-${failed}.png` }).catch(() => {}); }
}
export const finish = () => { process.exitCode = failed ? 1 : 0; };
/**
 * Dans WebKit, Playwright ajoute un style à la page le temps d'une capture, et la CSP le refuse. Vérifié : sans capture,
 * le même parcours n'en produit aucun. Seul ce message, et seulement à ce moment, est écarté.
 */
let capturing = 0;
export const fromCapture = text => capturing > 0 && engine === 'webkit' && text.startsWith('Refused to apply a stylesheet because');
export const shot = async (p, n) => { if (!shots) return; capturing++; try { await p.screenshot({ path: `${shots}/${n}.png` }); await p.waitForTimeout(100); } finally { capturing--; } };
export const go = (p, page) => p.evaluate(x => { location.hash = x; }, page);

/**
 * Ouvre une page. Quand plusieurs pages s'ouvrent à la fois, Playwright rate parfois la fin de navigation de Firefox alors
 * que tout est chargé. On interroge alors la page elle-même : si elle n'est pas complète, l'échec reste un échec.
 */
export async function visit(p, url) {
  try { await p.goto(url, { timeout: 10000 }); } catch (e) {
    const done = await Promise.race([p.evaluate(u => location.href === u && document.readyState === 'complete', url), new Promise(ok => setTimeout(ok, 3000))]).catch(() => false);
    if (!done) throw e;
    console.log('      navigation non signalée par Playwright, page complète');
  }
}

export async function startServer(port, data, key, env = {}) {
  const c = spawn(process.execPath, [`${root}/server/keyguard-server.mjs`], { env: { ...process.env, ...env, PORT: String(port), KEYGUARD_DATA: data, KEYGUARD_REGISTRATION_KEY: key }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(ok => c.stdout.once('data', ok));
  return () => c.kill();
}
export async function createVault(p, pw) {
  await p.getByRole('button', { name: 'Créer mon coffre' }).first().click();
  await p.getByLabel('Mot de passe maître', { exact: true }).fill(pw);
  await p.getByLabel('Saisissez-le à nouveau').fill(pw);
  await p.getByRole('button', { name: 'Créer le coffre' }).click();
  await p.locator('.recovery').waitFor();
  const code = (await p.locator('.recovery span').allTextContents()).join('-');
  await p.locator('input.mono').fill(code.slice(-4));
  await p.getByRole('button', { name: 'Ouvrir mon coffre' }).click();
  await p.locator('.shell').waitFor();
  return code;
}
export async function unlock(p, pw) {
  await p.getByLabel('Mot de passe maître', { exact: true }).fill(pw);
  await p.getByRole('button', { name: 'Déverrouiller' }).click();
  await p.locator('.shell').waitFor();
}
export async function addAccount(p, { name, url, username, password, connector, otp }) {
  await go(p, 'vault');
  await p.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await p.getByLabel('Nom du service').fill(name);
  await p.getByLabel('Site web').fill(url);
  await p.getByLabel('Nom d’utilisateur ou e-mail').fill(username);
  await p.locator('dialog .pw-input input').fill(password);
  if (otp) await p.getByLabel('Clé 2FA').fill(otp);
  if (connector) await p.getByLabel('Rotation', { exact: true }).selectOption(connector);
  await p.getByRole('button', { name: 'Ajouter au coffre' }).click();
  await p.locator('.detail h2', { hasText: name }).waitFor();
}
export const shownPassword = async (p, i = 0) => {
  const box = p.locator('.detail .secret').nth(i);
  if (await box.getByRole('button', { name: 'Afficher' }).count()) await box.getByRole('button', { name: 'Afficher' }).click();
  return box.locator('code').textContent();
};
