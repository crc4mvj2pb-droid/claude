import { Bell, FlaskConical, KeyRound, LayoutDashboard, Lock, RefreshCw, Search, Settings as Cog, ShieldCheck, Wand2, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ago, describeNotification } from './messages';
import { Dashboard } from './pages/Dashboard';
import { Entry } from './pages/Entry';
import { Generator } from './pages/Generator';
import { Rotation } from './pages/Rotation';
import { SecurityCenter } from './pages/SecurityCenter';
import { SettingsPage } from './pages/Settings';
import { VaultPage } from './pages/Vault';
import { nav, useNav, type Page } from './nav';
import { session, useOpen, useSession } from './session';
import { Button, Empty, IconButton, Logo, useNow } from './ui/kit';
import { RekeyDone } from './ui/rekey';
import { Palette } from './ui/palette';
import { RotationDialog } from './ui/rotation';

const PAGES: { id: Page; label: string; short: string; icon: typeof Lock }[] = [
  { id: 'dashboard', label: 'Dashboard', short: 'Accueil', icon: LayoutDashboard },
  { id: 'vault', label: 'My Vault', short: 'Vault', icon: KeyRound },
  { id: 'rotation', label: 'Automatic Rotation', short: 'Rotation', icon: RefreshCw },
  { id: 'generator', label: 'Générateur', short: 'Générer', icon: Wand2 },
  { id: 'security', label: 'Security Center', short: 'Sécurité', icon: ShieldCheck },
  { id: 'preferences', label: 'Paramètres', short: 'Réglages', icon: Cog },
];

export function App() {
  const s = useSession();
  return <>{s.phase === 'open' && s.open ? <Shell /> : <Entry />}{s.updateReady && <div className="update" role="status"><p>Une nouvelle version est prête.{s.phase === 'open' && ' Votre coffre sera à déverrouiller.'}</p><Button kind="primary" onClick={() => location.reload()}>Recharger</Button></div>}<Toasts /></>;
}

function Shell() {
  const s = useSession();
  const { vault } = useOpen();
  const { page, rotating } = useNav();
  const main = useRef<HTMLElement>(null);
  useEffect(() => { main.current?.scrollTo(0, 0); }, [page]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k' && (session.palette || !document.querySelector('dialog[open]'))) { e.preventDefault(); if (session.palette) session.closePalette(); else session.openPalette(); } };
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); session.palette = false; };
  }, []);
  const attention = vault.list('accounts').filter(a => !a.deletedAt && (a.rotation.state === 'requires_action' || a.rotation.state === 'failed')).length;
  const name = vault.settings.profile.name;

  return (
    <div className="shell">
      <aside>
        <div className="brand"><Logo /><b>KEYGUARD</b></div>
        <nav aria-label="Navigation principale">
          {PAGES.map(p => (
            <a key={p.id} href={`#${p.id}`} aria-current={p.id === page ? 'page' : undefined}>
              <p.icon size={18} /><span className="full">{p.label}</span><span className="short">{p.short}</span>
              {p.id === 'rotation' && attention > 0 && <em aria-label={`${attention} à résoudre`}>{attention}</em>}
            </a>
          ))}
        </nav>
        <div className="side-foot">
          <div className="who"><b>{name || 'Mon coffre'}</b><span>{s.demo ? 'Démonstration' : 'Chiffré sur cet appareil'}</span></div>
          <IconButton label="Verrouiller" onClick={() => void s.lock('user')}><Lock size={17} /></IconButton>
        </div>
      </aside>
      <div className="content">
        <div className="topbar">
          <span className="brand small"><Logo size={24} /></span>
          {s.demo ? <p className="demo"><FlaskConical size={15} /><span>Démo : comptes <span className="wide-only">et services </span>fictifs<span className="wide-only">, effacés à la fermeture</span>.</span> <button type="button" onClick={() => void s.leaveDemo()}>Quitter<span className="wide-only"> la démo</span></button></p> : <span />}
          <div className="row tools"><button type="button" className="quick" onClick={s.openPalette}><Search size={16} /><span>Rechercher</span><kbd aria-hidden="true">{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd></button><Bells /><IconButton label="Verrouiller" className="only-mobile" onClick={() => void s.lock('user')}><Lock size={17} /></IconButton></div>
        </div>
        <main ref={main} key={page}>
          {page === 'dashboard' && <Dashboard />}
          {page === 'vault' && <VaultPage />}
          {page === 'rotation' && <Rotation />}
          {page === 'generator' && <Generator />}
          {page === 'security' && <SecurityCenter />}
          {page === 'preferences' && <SettingsPage />}
        </main>
      </div>
      {s.newRecoveryCode && <RekeyDone />}
      {s.palette && <Palette pages={PAGES.map(p => ({ id: p.id, label: p.label, icon: p.icon, go: () => nav.go(p.id) }))} onClose={s.closePalette} />}
      {rotating && <RotationDialog key={rotating} accountId={rotating} onClose={() => nav.rotate(null)} />}
    </div>
  );
}

function Bells() {
  const { vault } = useOpen();
  const now = useNow(30_000);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = vault.list('notifications').sort((a, b) => b.at - a.at);
  const unread = list.filter(n => !n.read).length;
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    addEventListener('pointerdown', out); addEventListener('keydown', esc);
    return () => { removeEventListener('pointerdown', out); removeEventListener('keydown', esc); };
  }, [open]);
  const markRead = () => session.attempt(() => vault.mutate(tx => { for (const n of list) if (!n.read) tx.put('notifications', { ...n, read: true }); }));
  return (
    <div className="bell" ref={box}>
      <IconButton label={unread ? `Notifications, ${unread} non lues` : 'Notifications'} aria-expanded={open} onClick={() => setOpen(!open)}><Bell size={18} />{unread > 0 && <em>{unread}</em>}</IconButton>
      {open && <div className="popover">
        <header><h3>Notifications</h3>{unread > 0 && <Button kind="ghost" onClick={() => void markRead()}>Tout marquer comme lu</Button>}</header>
        {list.length === 0 ? <Empty icon={<Bell size={22} />} title="Rien à signaler"><p>Les rotations et alertes apparaîtront ici.</p></Empty>
          : <ul>{list.slice(0, 30).map(n => {
            const d = describeNotification(n);
            return <li key={n.id}><button type="button" className={n.read ? '' : 'unread'} onClick={() => {
              setOpen(false);
              if (!n.read) void session.attempt(() => vault.mutate(tx => tx.put('notifications', { ...n, read: true })));
              if (n.accountId) nav.account(n.accountId); else nav.go('security');
            }}><i className={d.tone} /><span><b>{d.title}</b>{d.body}<time>{ago(n.at, now)}</time></span></button></li>;
          })}</ul>}
      </div>}
    </div>
  );
}

function Toasts() {
  const s = useSession();
  const box = useRef<HTMLDivElement>(null);
  // Rouvert à chaque message : la couche supérieure du navigateur place alors les toasts devant un dialogue.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el?.showPopover) return;
    if (el.matches(':popover-open')) el.hidePopover();
    if (s.toasts.length) el.showPopover();
  }, [s.toasts]);
  return (
    <div ref={box} popover="manual" className="toasts" role="status" aria-live="polite">
      {s.toasts.map(t => (
        <div key={t.id} className="toast"><i className={t.tone} /><p>{t.text}</p>
          {t.accountId && s.phase === 'open' && <button type="button" onClick={() => { nav.account(t.accountId!); s.dismiss(t.id); }}>Voir</button>}
          <IconButton label="Fermer" onClick={() => s.dismiss(t.id)}><X size={15} /></IconButton></div>
      ))}
    </div>
  );
}
