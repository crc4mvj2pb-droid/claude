/** Fenêtre de l'extension. Elle ne détient ni clé ni coffre : elle interroge l'onglet KEYGUARD déverrouillé. */
import { KeyRound, LogIn } from 'lucide-react';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Avatar, Button, Logo } from '../app/ui/kit';
import '../app/styles.css';
import { prefs } from '../platform/web/browser';
import { chromeApi, siteOf, type Ask, type Found } from '../platform/web/extension';
import { fillChange, fillLogin, fillOtp } from './fill';

const ask = <T,>(m: Ask) => chromeApi().runtime.sendMessage(m).catch(() => undefined) as Promise<T | undefined>;

async function openApp() {
  const url = chromeApi().runtime.getURL('index.html');
  const tab = (await chromeApi().tabs.query({})).find(t => t.url?.startsWith(url));
  if (tab?.id !== undefined) await chromeApi().tabs.update(tab.id, { active: true }); else await chromeApi().tabs.create({ url });
  window.close();
}

function Popup() {
  const [tab, setTab] = useState<{ id: number; host: string } | null>(null);
  const [found, setFound] = useState<Found | 'locked' | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => { void (async () => {
    const [t] = await chromeApi().tabs.query({ active: true, currentWindow: true });
    const host = t?.url ? siteOf(t.url) : null;
    if (t?.id !== undefined && host) setTab({ id: t.id, host });
    setFound((await ask<Found>({ type: 'kg:find', host: host ?? '' })) ?? 'locked');
  })(); }, []);

  const fill = async (id: string) => {
    if (!tab) return;
    const s = await ask<{ username: string; password: string }>({ type: 'kg:secret', host: tab.host, id });
    if (!s) { setFound('locked'); return; }
    const [r] = await chromeApi().scripting.executeScript({ target: { tabId: tab.id }, func: fillLogin, args: [tab.host, s.username, s.password] }).catch(() => []);
    if (r?.result === 'filled') window.close();
    else setNote(r?.result === 'username' ? 'Identifiant rempli. Rouvrez cette fenêtre à l’étape du mot de passe.' : r?.result === 'moved' ? 'La page a changé d’adresse. Rien n’a été rempli.' : 'Aucun formulaire de connexion trouvé sur cette page.');
  };

  const code = async (id: string) => {
    if (!tab) return;
    const c = await ask<string>({ type: 'kg:otp', host: tab.host, id });
    if (!c) { setFound('locked'); return; }
    const [r] = await chromeApi().scripting.executeScript({ target: { tabId: tab.id }, func: fillOtp, args: [tab.host, c] }).catch(() => []);
    setNote(r?.result === 'filled' ? 'Code 2FA rempli. Validez la page vous-même.' : r?.result === 'moved' ? 'La page a changé d’adresse. Rien n’a été rempli.' : `Aucun champ de code reconnu. Code actuel : ${c}`);
  };
  const change = async (id: string, how: 'form' | 'login') => {
    if (!tab) return;
    const s = await ask<{ username: string; current: string; next: string }>({ type: 'kg:change', host: tab.host, id });
    if (!s) { setFound('locked'); return; }
    const target = { tabId: tab.id };
    if (how === 'login') {
      const [r] = await chromeApi().scripting.executeScript({ target, func: fillLogin, args: [tab.host, s.username, s.next] }).catch(() => []);
      setNote(r?.result === 'filled' ? 'Nouveau mot de passe rempli. Si la connexion réussit, confirmez-le dans KEYGUARD.' : 'Aucun formulaire de connexion trouvé sur cette page.');
      return;
    }
    const [r] = await chromeApi().scripting.executeScript({ target, func: fillChange, args: [tab.host, s.current, s.next] }).catch(() => []);
    const x = r?.result ?? 'none';
    setNote(x === 'filled' ? 'Ancien et nouveau mots de passe remplis. Relisez la page, validez-la vous-même, puis confirmez le résultat dans KEYGUARD.'
      : x === 'filled_new' ? 'Nouveau mot de passe rempli. Validez la page vous-même, puis confirmez le résultat dans KEYGUARD.'
        : x === 'ambiguous' ? 'KEYGUARD n’est pas sûr du rôle de chaque champ. Rien n’a été rempli : copiez les mots de passe depuis la fiche.'
          : x === 'moved' ? 'La page a changé d’adresse. Rien n’a été rempli.'
            : x.startsWith('too_long') ? `Ce site limite les mots de passe à ${x.slice(9)} caractères, le nouveau est plus long. Rien n’a été rempli.`
              : 'Aucun formulaire de changement trouvé sur cette page.');
  };

  return (
    <div className="popup">
      <header><div className="brand"><Logo size={24} /><b>KEYGUARD</b></div><Button kind="ghost" onClick={() => void openApp()}>Ouvrir</Button></header>
      {found === 'locked' && <><p>Ouvrez et déverrouillez KEYGUARD dans un onglet pour remplir vos identifiants.</p><Button kind="primary" onClick={() => void openApp()}><LogIn size={16} />Déverrouiller</Button></>}
      {found && found !== 'locked' && (!tab ? <p className="muted">Le remplissage fonctionne sur les pages web en https.</p>
        : found.items.length === 0 ? <p className="muted"><KeyRound size={14} /> Aucun compte enregistré pour {tab.host}.</p>
          : <ul className="rows">{found.items.map(i => <li key={i.id}><button type="button" onClick={() => void fill(i.id)}><Avatar name={i.name} /><span><b>{i.name}</b><small>{i.username}{i.pending ? ' (vérification en attente)' : ''}</small></span></button>
            {i.change && <div className="change"><Button kind="primary" onClick={() => void change(i.id, 'form')}>Remplir le changement</Button><Button onClick={() => void change(i.id, 'login')}>Tester le nouveau</Button></div>}
            {i.otp && <div className="change"><Button onClick={() => void code(i.id)}>Remplir le code 2FA</Button></div>}</li>)}</ul>)}
      {note && <p role="status">{note}</p>}
    </div>
  );
}

const theme = prefs.get('theme');
document.documentElement.dataset.kgTheme = theme === 'light' || (theme === 'system' && matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
createRoot(document.getElementById('root')!).render(<StrictMode><Popup /></StrictMode>);
