import { CalendarPlus, ChevronDown, KeyRound, Radar } from 'lucide-react';
import { useState } from 'react';
import type { ErrorCode } from '../../core/errors';
import { KeyguardError } from '../../core/errors';
import type { Level } from '../../core/security/exposure';
import { monitorState } from '../../core/security/monitor';
import type { MonitorSource } from '../../core/types';
import { isQueued } from '../../core/vault/accounts';
import { isUnresolved } from '../../core/vault/guard';
import { isExtension } from '../../platform/web/extension';
import { dataClass, date, dateTime, errorText, EXPOSURE, monthYear, plural } from '../messages';
import { nav } from '../nav';
import { session, useOpen, useSession } from '../session';
import { ExposureActions, ExposureBadge, Findings } from './exposure';
import { Avatar, Button, Confirm, Field, Modal, Note, Switch } from './kit';

const LEVELS: { id: Level; text: string }[] = [
  { id: 'compromised', text: 'Mot de passe ou compte associé à une fuite connue' },
  { id: 'warning', text: 'Mot de passe faible ou réutilisé, ou site touché par une fuite' },
  { id: 'safe', text: 'Rien trouvé dans les sources consultées' },
];
const DOING: Record<MonitorSource, string> = { passwords: 'Comparaison des mots de passe', sites: 'Lecture du catalogue des fuites', emails: 'Vérification des adresses' };

export function Monitor() {
  const s = useSession();
  const { vault } = useOpen();
  const h = s.health(), m = monitorState(vault);
  const [pick, setPick] = useState<Level | null>(null);
  const of = (l: Level) => h.accounts.filter(x => x.exposure.level === l);
  const level = pick ?? (['compromised', 'warning', 'unchecked', 'safe'] as const).find(l => of(l).length) ?? 'safe';
  const list = of(level).sort((a, b) => a.score - b.score), unchecked = of('unchecked').length;
  const ready = list.filter(x => !isUnresolved(x.account) && !isQueued(x.account));
  const p = s.scanning;

  return (
    <>
      <section className="block"><header><div><h2>Dark Web &amp; Password Breach Monitor</h2>
        <p>{p ? `${DOING[p.source]}${p.total ? `, ${p.done} sur ${p.total}` : ''}…` : m.lastRunAt ? `Dernière analyse complète des mots de passe : ${dateTime(m.lastRunAt)}.` : 'Aucune analyse effectuée pour l’instant.'}</p></div>
        <Button kind="primary" busy={!!p} onClick={() => void s.scan()}>{!p && <Radar size={16} />}Analyser maintenant</Button></header>
        <div className="levels" role="group" aria-label="Niveau d’exposition">
          {LEVELS.map(l => <button type="button" key={l.id} aria-pressed={level === l.id} onClick={() => setPick(l.id)}><ExposureBadge level={l.id} /><strong>{of(l.id).length}</strong><span>{l.text}</span></button>)}
        </div>
        {unchecked > 0 && <p className="muted">{plural(unchecked, 'compte sans alerte n’a', 'comptes sans alerte n’ont')} pas encore été comparé aux fuites. <button type="button" className="link" onClick={() => setPick('unchecked')}>Voir</button></p>}
        {level === 'safe' && list.length > 0 && <Note>« Safe » ne veut pas dire que ces comptes sont sûrs. Beaucoup de fuites ne sont jamais rendues publiques, ou le sont des mois plus tard.</Note>}

        {list.length === 0 ? <p className="muted">Aucun compte à ce niveau.</p> : <>
          {ready.length > 1 && (level === 'compromised' || level === 'warning') && <div className="row between wrap"><h3>{plural(list.length, 'compte', 'comptes')}</h3><Button onClick={() => void s.joinNextCycle(ready.map(x => x.account.id))}><CalendarPlus size={16} />Tout ajouter à la prochaine rotation</Button></div>}
          <ul className="expo-list">{list.map(x => <li key={x.account.id}>
            <div className="row between"><button type="button" className="plan-name" onClick={() => nav.account(x.account.id)}><Avatar name={x.account.name} /><span><b>{x.account.name}</b><small>{x.account.username || 'Sans identifiant'}</small></span></button>
              {x.exposure.findings.length ? <ExposureBadge level={x.exposure.level} /> : <small>{x.exposure.checkedAt ? `Vérifié le ${date(x.exposure.checkedAt)}` : EXPOSURE.unchecked}</small>}</div>
            {x.exposure.findings.length > 0 && <div className="expo-body"><Findings x={x.exposure} /><ExposureActions h={x} /></div>}
          </li>)}</ul></>}
      </section>
      <Addresses />
      <Sources />
    </>
  );
}

function Addresses() {
  const { vault } = useOpen();
  const m = monitorState(vault);
  const list = Object.entries(m.emails).sort((a, b) => b[1].hits.length - a[1].hits.length);
  if (!list.length) return null;
  return (
    <section className="block"><header><div><h2>Vos adresses e-mail</h2><p>Fuites publiques où elles figurent, y compris sur des sites absents de votre coffre.</p></div></header>
      <div className="ops">{list.map(([email, r]) => <details key={email}><summary><Avatar name={email} /><span><b>{email}</b><small>Vérifiée le {date(r.checkedAt)}</small></span><span className={r.hits.length ? 'expo compromised' : 'muted'}>{r.hits.length ? plural(r.hits.length, 'fuite', 'fuites') : 'Aucune fuite trouvée'}</span><ChevronDown size={17} /></summary>
        <ul className="log">{r.hits.map(x => { const b = m.breaches[x.name]; return <li key={x.name}><span><b>{b?.title ?? x.name}</b><small>{b ? b.dataClasses.slice(0, 6).map(dataClass).join(', ') : ''}{b && !b.verified ? ' (fuite non vérifiée par la source)' : ''}</small></span><time>{b ? monthYear(b.date) : ''}</time></li>; })}</ul>
      </details>)}</div>
    </section>
  );
}

function Sources() {
  const s = useSession();
  const { vault } = useOpen();
  const m = monitorState(vault), on = s.monitoring.emails && !s.demo;
  const rows: { id: MonitorSource; title: string; text: string }[] = [
    { id: 'passwords', title: 'Mots de passe', text: 'Service Pwned Passwords. Seuls 5 caractères d’une empreinte quittent l’appareil, jamais le mot de passe.' },
    { id: 'sites', title: 'Sites de vos comptes', text: 'Le catalogue entier est téléchargé et comparé ici. Rien n’indique à la source quels sites vous utilisez.' },
    { id: 'emails', title: 'Adresses e-mail', text: s.demo ? 'Disponible avec un vrai coffre : les adresses de la démo sont fictives.' : 'Demande une clé d’API et votre accord, car l’adresse peut être transmise à la source.' },
  ];
  return (
    <section className="block"><header><div><h2>Sources et limites</h2><p>Une seule source : <a href="https://haveibeenpwned.com" target="_blank" rel="noopener noreferrer">Have I Been Pwned</a>, qui recense les fuites devenues publiques.</p></div></header>
      <div className="sources">{rows.map(r => { const run = m.runs[r.id]; const off = r.id === 'emails' && !on; return <div key={r.id}><div><b>{r.title}</b><p>{r.text}</p></div>
        <div><span>{off ? 'Désactivé' : run?.okAt ? `Vérifié le ${dateTime(run.okAt)}` : 'Jamais vérifié'}</span>{!off && run?.error && <small className="error">Échec le {dateTime(run.triedAt)}. {errorText(new KeyguardError(run.error as ErrorCode))}</small>}
          {off && !s.demo && <Button kind="ghost" onClick={() => nav.go('preferences')}>Configurer</Button>}</div></div>; })}</div>
      <details className="limits"><summary>Ce que cette analyse ne voit pas</summary><ul>
        <li>KEYGUARD ne parcourt pas le dark web. Il interroge un service qui collecte des données déjà diffusées.</li>
        <li>Une fuite récente, privée ou jamais publiée n’apparaît pas.</li>
        <li>Un mot de passe trouvé a pu être celui de quelqu’un d’autre. Il est quand même à changer, car il figure dans les listes d’essai des pirates.</li>
        <li>Certaines fuites sensibles, et les adresses dont le propriétaire a demandé le retrait, ne sont pas montrées par la source.</li>
        <li>Les identifiants qui ne sont pas des adresses e-mail ne peuvent pas être recherchés.</li>
        <li>Les dates de fuite sont celles de la source, souvent approximatives.</li></ul></details>
    </section>
  );
}

/** Réglages, dans la page Paramètres. */
export function MonitorRows({ Row }: { Row: typeof import('../pages/Settings').Row }) {
  const s = useSession();
  const { vault } = useOpen();
  const [dialog, setDialog] = useState<'key' | 'relay' | null>(null);
  const c = s.monitoring, sync = !!vault.settings.sync;
  const can = !s.demo && (isExtension || sync);
  const route = s.emailRoute();
  const hint = s.demo ? 'Disponible avec un vrai coffre, pas dans la démo.'
    : isExtension ? (c.apiKey ? 'Clé d’API enregistrée, chiffrée dans le coffre.' : 'Avec votre clé d’API Have I Been Pwned (abonnement payant chez eux).')
      : sync ? 'Par votre serveur KEYGUARD, s’il a une clé d’API Have I Been Pwned.' : 'Have I Been Pwned n’accepte pas ces demandes depuis une page web. Utilisez l’extension, ou activez la synchronisation avec un serveur qui a une clé.';
  return (
    <>
      <Row title="Analyse automatique" hint="Quand le coffre est ouvert. Contacte Have I Been Pwned sans vous le redemander."><select aria-label="Analyse automatique" value={c.everyDays} onChange={e => void session.attempt(() => s.setMonitoring({ everyDays: Number(e.target.value) as 0 | 1 | 7 }))}><option value={0}>Jamais</option><option value={1}>Chaque jour</option><option value={7}>Chaque semaine</option></select></Row>
      <Row title="Vérifier mes adresses e-mail" hint={hint}><Switch label="Vérifier mes adresses e-mail" disabled={!can} checked={c.emails && !!route} onChange={v => { if (!v) void session.attempt(() => s.setMonitoring({ emails: false })); else if (isExtension && !c.apiKey) setDialog('key'); else setDialog('relay'); }} /></Row>
      {isExtension && !s.demo && <Row title="Clé d’API Have I Been Pwned"><div className="row"><Button onClick={() => setDialog('key')}><KeyRound size={16} />{c.apiKey ? 'Remplacer' : 'Ajouter'}</Button>{c.apiKey && <Button onClick={() => void session.attempt(() => s.setMonitoring({ apiKey: null, emails: false }))}>Retirer</Button>}</div></Row>}
      {dialog === 'key' && <KeyDialog onClose={() => setDialog(null)} />}
      {dialog === 'relay' && <Confirm title="Vérifier vos adresses e-mail ?" action="Activer" onClose={() => setDialog(null)} onConfirm={async () => {
        const plan = await s.testEmailRoute();
        await s.setMonitoring({ emails: true });
        session.toast('good', plan.anonymous ? 'Activé. Seule une empreinte partielle de vos adresses sera transmise.' : 'Activé. Lancez une analyse dans Security Center.');
      }}><Consent relay={route === 'relay'} /></Confirm>}
    </>
  );
}
const Consent = ({ relay }: { relay: boolean }) => <><p>Les adresses e-mail utilisées comme identifiants seront recherchées chez Have I Been Pwned{relay ? ', en passant par votre serveur KEYGUARD' : ''}.</p>
  <p className="muted">Si l’abonnement permet la recherche anonyme, seuls 6 caractères de leur empreinte sont envoyés. Sinon, l’adresse complète est transmise. Les mots de passe ne le sont jamais.</p></>;

function KeyDialog({ onClose }: { onClose: () => void }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title="Clé d’API Have I Been Pwned" onClose={onClose}>
      <form onSubmit={async e => {
        e.preventDefault(); setBusy(true); setError(null);
        try { const plan = await session.saveBreachKey(key); session.toast('good', plan.anonymous ? 'Clé acceptée. Recherche anonyme disponible.' : 'Clé acceptée. Lancez une analyse dans Security Center.'); onClose(); }
        catch (x) { setError(errorText(x)); setBusy(false); }
      }}>
        <div className="stack"><Consent relay={false} />
          <Field label="Clé d’API" error={error} hint={<>32 caractères, à créer sur <a href="https://haveibeenpwned.com/API/Key" target="_blank" rel="noopener noreferrer">haveibeenpwned.com</a>. Elle est chiffrée dans le coffre.</>}>{id => <input id={id} className="mono" value={key} onChange={e => setKey(e.target.value)} autoComplete="off" spellCheck={false} />}</Field></div>
        <footer><Button onClick={onClose}>Annuler</Button><Button kind="primary" type="submit" busy={busy} disabled={!key.trim()}>Vérifier et enregistrer</Button></footer>
      </form>
    </Modal>
  );
}
