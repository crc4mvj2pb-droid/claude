/** Démo seulement : quatre choses à essayer. Une case se coche quand l'action a vraiment eu lieu dans le coffre. */
import { ArrowRight, Check, X } from 'lucide-react';
import { useState } from 'react';
import { nav } from '../nav';
import { useOpen, useSession } from '../session';
import { Button, IconButton } from './kit';

export function Tryout() {
  const s = useSession();
  const { vault } = useOpen();
  const [hidden, setHidden] = useState(s.tryoutHidden);
  if (!s.demo || hidden) return null;
  const mine = vault.list('operations').filter(o => !o.sample && o.trigger === 'manual');
  const account = (name: string) => vault.list('accounts').find(a => a.name === name && !a.deletedAt);
  const rotate = (name: string) => { const a = account(name); if (!a) return; nav.go('rotation'); setTimeout(() => nav.rotate(a.id), 60); };
  const items = [
    { title: 'Renouveler un mot de passe', text: 'Suivez les sept étapes sur Colisio, un site qui répond bien.', done: mine.some(o => o.accountName === 'Colisio' && o.status === 'success'), run: () => rotate('Colisio') },
    { title: 'Couper la connexion en plein changement', text: 'Pixelane se tait au pire moment. Vérifiez que rien n’est perdu.', done: mine.some(o => o.accountName === 'Pixelane' && (o.status === 'requires_action' || o.finishedAt !== null)), run: () => rotate('Pixelane') },
    { title: 'Faire monter le score', text: 'Le mot de passe de Fildo se devine. Remplacez-le, puis revenez ici.', done: mine.some(o => o.accountName === 'Fildo' && o.status === 'success'), run: () => rotate('Fildo') },
    { title: 'Retrouver un compte en deux lettres', text: 'Ouvrez la recherche rapide et tapez « ba ».', done: s.paletteUsed, run: () => s.openPalette() },
  ];
  const n = items.filter(i => i.done).length;
  return (
    <section className="tryout" aria-labelledby="tryout">
      <header><div><h2 id="tryout">{n === items.length ? 'Vous avez fait le tour' : 'À essayer dans cette démo'}</h2><p>{n === items.length ? 'Il ne reste qu’à créer le vôtre. La démo s’effacera.' : `${n} sur ${items.length}`}</p></div>
        {n === items.length && <Button className="on-color" onClick={() => void s.leaveDemo()}>Quitter et créer mon coffre<ArrowRight size={16} /></Button>}
        <IconButton label="Masquer ces propositions" onClick={() => { s.tryoutHidden = true; setHidden(true); }}><X size={17} /></IconButton></header>
      <ol>{items.map((i, k) => <li key={i.title} className={i.done ? 'done' : ''}><button type="button" onClick={i.run}><i aria-hidden="true">{i.done ? <Check size={15} /> : k + 1}</i><span><b>{i.title}{i.done && <span className="sr"> (fait)</span>}</b><small>{i.text}</small></span></button></li>)}</ol>
    </section>
  );
}
