/** Affichage de l'exposition d'un compte et actions possibles. Aucune action ne lance une rotation sans confirmation. */
import { CalendarCheck, CalendarPlus, CircleDashed, RotateCw, ShieldAlert, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import type { AccountHealth } from '../../core/security/analysis';
import type { Exposure, Level } from '../../core/security/exposure';
import { isQueued } from '../../core/vault/accounts';
import { isUnresolved } from '../../core/vault/guard';
import { date, describeFinding, EXPOSURE, plural, RISKS } from '../messages';
import { nav } from '../nav';
import { session, useOpen } from '../session';
import { Button, Confirm } from './kit';

const ICON = { compromised: ShieldAlert, warning: TriangleAlert, safe: ShieldCheck, unchecked: CircleDashed };
export function ExposureBadge({ level }: { level: Level }) {
  const I = ICON[level];
  return <span className={`expo ${level}`}><I size={15} />{EXPOSURE[level]}</span>;
}

export function Findings({ x }: { x: Exposure }) {
  return (
    <ul className="findings">
      {x.findings.map((f, i) => { const d = describeFinding(f); return <li key={i} className={f.risk}><p>{d.text}</p><small>Risque {RISKS[f.risk]}{d.meta ? `. ${d.meta}` : ''}</small></li>; })}
    </ul>
  );
}

export function ExposureActions({ h }: { h: AccountHealth }) {
  const { accounts, registry, vault } = useOpen();
  const [ask, setAsk] = useState(false);
  const a = h.account, breached = h.exposure.findings.some(f => f.kind === 'account' || f.kind === 'site');
  if (isUnresolved(a)) return <div className="row wrap"><Button onClick={() => nav.rotate(a.id)}>{a.rotation.state === 'in_progress' ? 'Suivre la rotation' : 'Résoudre la rotation en attente'}</Button></div>;
  const queued = isQueued(a);
  return (
    <div className="stack tight">
      {queued && <p className="queued"><CalendarCheck size={16} /><span>Prévu dans la rotation du {date(a.rotation.nextAt!)}.{registry.for(a).mode === 'guided' ? ' Vous terminerez le changement sur le site.' : ''}{vault.settings.rotation.autoRun ? '' : ' KEYGUARD attendra votre accord.'}</span></p>}
      <div className="row wrap">
        {queued ? <Button onClick={() => void session.attempt(() => accounts.leaveNextCycle(a.id))}>Retirer</Button>
          : <Button kind="primary" onClick={() => void session.joinNextCycle([a.id])}><CalendarPlus size={16} />Add to next rotation</Button>}
        <Button onClick={() => nav.rotate(a.id)}><RotateCw size={16} />Lancer maintenant</Button>
        {breached && <Button kind="ghost" onClick={() => setAsk(true)}>Déjà changé depuis</Button>}
      </div>
      {ask && <Confirm title="Mot de passe déjà changé ?" action="Oui, je l’ai changé depuis" onClose={() => setAsk(false)} onConfirm={() => session.monitor().acknowledge(a.id, true)}>
        <p>Avez-vous changé le mot de passe de <b>{a.name}</b> après la date de cette fuite ?</p>
        <p className="muted">KEYGUARD ne l’a pas constaté lui-même. Si vous confirmez, l’alerte est écartée pour ce mot de passe. En cas de doute, renouvelez-le.</p></Confirm>}
    </div>
  );
}

/** Dans la fiche d'un compte. */
export function ExposurePanel({ h }: { h: AccountHealth }) {
  const { vault } = useOpen();
  const x = h.exposure, acked = !!vault.get('monitor', 'monitor')?.acks[h.account.id];
  return (
    <section><h3>Exposition <ExposureBadge level={x.level} /></h3>
      {x.findings.length > 0 ? <Findings x={x} /> : <p className="muted">{x.level === 'safe' ? 'Rien trouvé dans les sources consultées. Cela ne prouve pas que ce compte est sûr.' : 'Ce mot de passe n’a pas encore été comparé aux fuites connues.'}</p>}
      <p className="muted small">{x.checkedAt ? `Vérifié le ${date(x.checkedAt)}. ` : ''}{x.gaps.includes('email') && x.checkedAt ? 'Adresse e-mail non vérifiée. ' : ''}{x.elsewhere > 0 ? `Votre adresse figure aussi dans ${plural(x.elsewhere, 'autre fuite', 'autres fuites')}. ` : ''}{x.checkedAt && <>Source : <a href="https://haveibeenpwned.com" target="_blank" rel="noopener noreferrer">Have I Been Pwned</a>.</>}</p>
      {x.past.length > 0 && <p className="muted small">Fuites antérieures à votre dernier changement : {x.past.map(b => b.title).join(', ')}. {acked && <button type="button" className="link" onClick={() => void session.attempt(() => session.monitor().acknowledge(h.account.id, false))}>Rétablir l’alerte</button>}</p>}
      {x.findings.length > 0 ? <ExposureActions h={h} /> : x.level === 'unchecked' && <Button onClick={() => nav.go('security')}>Ouvrir Security Center</Button>}
    </section>
  );
}
