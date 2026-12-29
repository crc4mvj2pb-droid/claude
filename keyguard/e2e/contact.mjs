/** Page de contact : ce qui part, l'échec signalé sans perdre le texte. La réception est faite par Netlify, simulée ici. */
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, finish, shot, startServer, step } from './kit.mjs';
const url = 'http://localhost:8800/', stop = await startServer(8800, await mkdtemp(join(tmpdir(), 'kg-')), 'cle-de-test-locale'), b = await chromium.launch(), p = await b.newPage({ viewport: { width: 390, height: 780 } }), errors = []; p.setDefaultTimeout(8000);
p.on('console', m => { if (m.type() === 'error' && !/status of 500/.test(m.text())) errors.push(m.text()); }); let status = 500; const sent = [];
await p.route('**/contact.html', r => (r.request().method() === 'POST' ? (sent.push(new URLSearchParams(r.request().postData())), r.fulfill({ status, body: '' })) : r.continue()));
await step('accueil → contact, champ piège invisible, aucun débordement', async () => { await p.goto(url); await p.locator('.legal').getByRole('link', { name: 'Contact' }).click(); await p.getByRole('heading', { name: 'Contact' }).waitFor(); if (await p.locator('[name=site-web]').isVisible()) throw new Error('piège visible'); if (await p.evaluate(() => document.documentElement.scrollWidth) > 390) throw new Error('déborde'); await shot(p, 'contact'); });
await step('échec : dit clairement, texte conservé', async () => { await p.getByRole('button', { name: 'Envoyer' }).click(); if (sent.length) throw new Error('message vide envoyé'); await p.getByLabel('Message').fill('Bonjour, une question.'); await p.getByRole('button', { name: 'Envoyer' }).click(); await p.getByText('L’envoi a échoué').waitFor(); if (await p.getByLabel('Message').inputValue() !== 'Bonjour, une question.') throw new Error('texte perdu'); });
await step('succès : seuls les champs prévus partent', async () => { status = 200; await p.getByRole('button', { name: 'Envoyer' }).click(); await p.getByText('Message envoyé').waitFor(); const o = Object.fromEntries(sent.at(-1)); if (Object.keys(o).sort().join() !== 'email,form-name,message,objet,site-web' || o['form-name'] !== 'contact' || o['site-web']) throw new Error(JSON.stringify(o)); if (await p.getByLabel('Message').inputValue()) throw new Error('non vidé'); if (errors.length) throw new Error(errors.join()); });
await b.close(); stop(); finish();
