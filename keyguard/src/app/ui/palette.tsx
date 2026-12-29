/** Recherche rapide (Ctrl ou ⌘ + K) : ouvrir un compte, copier son mot de passe, aller à une page. */
import { ArrowRight, Copy, Lock, Plus, Search, Wand2, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { generatePassword, PRESETS } from '../../core/generator';
import { fold } from '../messages';
import { nav } from '../nav';
import { session, useOpen } from '../session';
import { Avatar, Modal } from './kit';

interface Item { id: string; label: string; detail: string; icon?: LucideIcon; run: () => void; copy?: () => void }

/** Un résultat commence par le nom, puis par un mot, puis contient la recherche ailleurs. */
export function rank(q: string, label: string, detail: string) {
  const a = fold(label), b = fold(detail);
  return a.startsWith(q) ? 0 : a.split(/\s+/).some(w => w.startsWith(q)) ? 1 : a.includes(q) ? 2 : b.includes(q) ? 3 : -1;
}

export function Palette({ pages, onClose }: { pages: { id: string; label: string; icon: LucideIcon; go: () => void }[]; onClose: () => void }) {
  const { vault } = useOpen();
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null), id = useId();
  const items: Item[] = [
    ...vault.list('accounts').filter(a => !a.deletedAt).sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name, 'fr'))
      .map(a => ({ id: a.id, label: a.name, detail: a.username || a.url, run: () => nav.account(a.id), copy: () => void session.copy(a.current.value, 'Mot de passe') })),
    { id: 'new', label: 'Ajouter un compte', detail: 'Avec un mot de passe déjà généré', icon: Plus, run: () => nav.draft(generatePassword(PRESETS.strong)) },
    ...pages.map(p => ({ id: p.id, label: p.label, detail: 'Page', icon: p.icon, run: p.go })),
    { id: 'generate', label: 'Copier un nouveau mot de passe', detail: 'Vingt caractères tirés au hasard', icon: Wand2, run: () => void session.copy(generatePassword(PRESETS.strong), 'Mot de passe') },
    { id: 'lock', label: 'Verrouiller', detail: 'Ferme le coffre', icon: Lock, run: () => void session.lock('user') },
  ];
  const s = fold(q.trim());
  const found = s ? items.map(i => [rank(s, i.label, i.detail), i] as const).filter(([r]) => r >= 0).sort((a, b) => a[0] - b[0]).map(([, i]) => i) : items;
  const cur = Math.min(at, found.length - 1);
  useEffect(() => { list.current?.children[cur]?.scrollIntoView({ block: 'nearest' }); }, [cur, q]);
  const pick = (i: Item | undefined, copy = false) => { if (!i) return; onClose(); if (copy && i.copy) i.copy(); else i.run(); };
  const key = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && found.length) { e.preventDefault(); setAt((cur + step + found.length) % found.length); }
    if (e.key === 'Enter') { e.preventDefault(); pick(found[cur], e.shiftKey); }
  };
  return (
    <Modal title="Recherche rapide" onClose={onClose} className="palette">
      <div className="search"><Search size={17} /><input role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={found[cur] ? `${id}-${cur}` : undefined} aria-label="Rechercher un compte, une page ou une action"
        placeholder="Un compte, une page, une action…" autoComplete="off" spellCheck={false} autoFocus value={q} onChange={e => { setQ(e.target.value); setAt(0); }} onKeyDown={key} /></div>
      <ul role="listbox" id={id} ref={list} aria-label="Résultats">{found.map((i, k) => (
        <li key={i.id} id={`${id}-${k}`} role="option" aria-selected={k === cur} onPointerMove={() => setAt(k)} onClick={() => pick(i)}>
          {i.icon ? <span className="pal-icon"><i.icon size={18} /></span> : <Avatar name={i.label} />}<span><b>{i.label}</b><small>{i.detail}</small></span>
          {i.copy ? <span className="pal-copy" title="Copier le mot de passe" onClick={e => { e.stopPropagation(); pick(i, true); }}><Copy size={16} /></span> : <ArrowRight size={16} />}
        </li>))}</ul>
      <p role="status" className={found.length ? 'sr' : 'muted'}>{found.length ? `${found.length} résultats` : 'Rien ne correspond à cette recherche.'}</p>
      <p className="fine pal-keys"><kbd>↵</kbd> ouvrir <kbd>⇧ ↵</kbd> copier le mot de passe <kbd>Échap</kbd> fermer</p>
    </Modal>
  );
}
