/** Suivi d'une rotation et résolution des situations en suspens. */
import { ArrowRight, Check, CircleHelp, ExternalLink, FlaskConical, KeyRound, LoaderCircle, Minus, RefreshCw, RotateCw, X } from 'lucide-react';
import { useState } from 'react';
import type { Behavior } from '../../core/demo/services';
import type { Account, Operation, Secret } from '../../core/types';
import { isExtension, siteOf } from '../../platform/web/extension';
import { BEHAVIORS, dateTime, REASONS, STEPS } from '../messages';
import { session, useOpen } from '../session';
import { Button, Confirm, Field, Modal, Note, PasswordInput, SecretValue, StatusBadge } from './kit';

const ICON = { done: Check, failed: X, running: LoaderCircle, unknown: CircleHelp, waiting: CircleHelp, skipped: Minus, pending: null };
const WORD = { done: 'Fait', failed: 'Échec', running: 'En cours', unknown: 'Issue inconnue', waiting: 'Attend votre action', skipped: 'Non exécuté', pending: '' };

export function StepList({ op }: { op: Operation }) {
  return (
    <ol className="steps">
      {op.steps.map(s => {
        const I = ICON[s.status];
        return <li key={s.id} className={s.status}><i>{I && <I size={13} className={s.status === 'running' ? 'spin' : ''} />}</i><span>{STEPS[s.id]}</span><em>{WORD[s.status]}</em></li>;
      })}
    </ol>
  );
}

/** Où en sont les deux mots de passe. L'ancien ne s'efface que lorsque le nouveau est prouvé, comme dans le coffre. */
function Swap({ op }: { op: Operation }) {
  const step = (id: string) => op.steps.find(s => s.id === id)?.status;
  const won = op.status === 'success', made = step('generate') === 'done', busy = op.status === 'in_progress';
  const link = busy && (step('attempt') === 'running' || step('verify') === 'running');
  const Tile = ({ name, state, tone }: { name: string; state: string; tone: string }) => <div className={`swap-key ${tone}`}><KeyRound size={26} /><b>{name}</b><small>{state}</small></div>;
  return (
    <div className="swap">
      <Tile name="Ancien" state={won ? 'Retiré' : 'En place'} tone={won ? 'off' : 'ok'} />
      <span className={link ? 'swap-link on' : 'swap-link'} aria-hidden="true"><i /><ArrowRight size={18} /></span>
      <Tile name="Nouveau" state={won ? 'En place, vérifié' : !made ? 'En préparation' : busy ? 'Pas encore prouvé' : 'Écarté'} tone={won ? 'ok' : made && busy ? 'doubt' : 'off'} />
    </div>
  );
}

export function verifiedText(s: Secret) {
  if (!s.verifiedAt) return 'Jamais vérifié par KEYGUARD';
  return `${s.verifiedBy === 'connector' ? 'Vérifié par connexion' : 'Confirmé par vous'} le ${dateTime(s.verifiedAt)}`;
}

export function BehaviorPicker({ account }: { account: Account }) {
  const [v, set] = useState(session.hub?.behavior(account.id) ?? null);
  if (!v) return null;
  return (
    <div className="lab">
      <Field label="Simulation : comportement du service fictif" hint={v.startsWith('lost') ? 'Après la panne, ce service reste injoignable environ 12 secondes, puis répond de nouveau.' : undefined}>
        {id => <select id={id} value={v} onChange={e => { const b = e.target.value as Behavior; session.hub!.setBehavior(account.id, b); set(b); }}>
          {Object.entries(BEHAVIORS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>}
      </Field>
    </div>
  );
}

/** Les deux identifiants, l'explication, et les seules issues possibles : une preuve ou une attestation. */
export function ResolvePanel({ account: a }: { account: Account }) {
  const { engine, registry } = useOpen();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Secret | null>(null);
  const [reset, setReset] = useState(false);
  const c = registry.for(a);
  const failed = a.rotation.state === 'failed';
  const site = (c.mode === 'guided' ? c.changeUrl(a) : null) ?? (a.url || null);
  const tag = failed ? 'Non confirmé' : 'Vérification en attente';

  const recheck = async () => {
    setBusy(true);
    const r = await session.attempt(() => engine.recheck(a.id));
    setBusy(false);
    if (r === 'old') session.toast('info', `${a.name} : l’ancien mot de passe fonctionne toujours. Il reste votre identifiant.`);
    if (r === 'none') session.toast('warn', `${a.name} : aucun des mots de passe conservés n’ouvre le compte.`);
    if (r === 'unknown') session.toast('warn', `${a.name} ne répond toujours pas. Rien n’a changé, réessayez dans un instant.`);
  };

  return (
    <div className="resolve">
      {a.rotation.reason && <Note tone={failed ? 'bad' : 'warn'}>{REASONS[a.rotation.reason]}</Note>}
      <div className="pair">
        <section>
          <h4>{failed ? 'Mot de passe actuel (présumé)' : 'Ancien mot de passe'} <small className={failed && a.current.verifiedAt ? 'ok' : ''}>{failed && a.current.verifiedAt ? 'Fonctionne' : tag}</small></h4>
          <SecretValue value={a.current.value} label="Ancien mot de passe" />
          <p>{verifiedText(a.current)}</p>
          <Button onClick={() => setAsk(a.current)}>L’ancien fonctionne</Button>
        </section>
        {[...(a.candidate ? [a.candidate] : []), ...a.quarantine].map((s, i) => (
          <section key={s.id}>
            <h4>{i === 0 ? 'Nouveau mot de passe' : `Essai précédent ${i}`} <small>{tag}</small></h4>
            <SecretValue value={s.value} label="Nouveau mot de passe" />
            <p>Créé le {dateTime(s.createdAt)}</p>
            <Button onClick={() => setAsk(s)}>{i === 0 ? 'Le nouveau fonctionne' : 'Celui-ci fonctionne'}</Button>
          </section>
        ))}
      </div>
      {isExtension && c.mode === 'guided' && a.rotation.reason === 'manual_change_required' && siteOf(a.url) && <p className="muted">Sur la page de changement du site, cliquez sur l’icône KEYGUARD puis « Remplir le changement ». Vous validez vous-même.</p>}
      <div className="row wrap">
        {c.mode === 'automatic' && <Button kind="primary" busy={busy} onClick={() => void recheck()}><RefreshCw size={16} />Vérifier maintenant</Button>}
        {c.mode === 'guided' && site && <a className="btn primary" href={site} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} />Changer sur le site</a>}
        {failed && <Button busy={busy} onClick={() => void session.attempt(() => engine.rotate(a.id))}><RotateCw size={16} />Réessayer</Button>}
        <Button kind="ghost" onClick={() => setReset(true)}>Aucun ne fonctionne</Button>
      </div>

      {ask && <Confirm title="Confirmer ce mot de passe" action="Oui, je me suis connecté avec" onClose={() => setAsk(null)}
        onConfirm={() => engine.resolveByUser(a.id, ask.id)}>
        <p>Avez-vous réellement ouvert une session sur <b>{a.name}</b> avec {ask.id === a.current.id ? 'l’ancien' : 'ce'} mot de passe ?</p>
        <p className="muted">Il deviendra l’identifiant principal et {ask.id === a.current.id ? 'le nouveau sera écarté' : 'l’ancien sera retiré'}. KEYGUARD ne peut pas le vérifier à votre place : en cas de doute, annulez et testez d’abord sur le site.</p>
      </Confirm>}
      {reset && <ResetDialog account={a} onClose={() => setReset(false)} />}
    </div>
  );
}

function ResetDialog({ account: a, onClose }: { account: Account; onClose: () => void }) {
  const { engine } = useOpen();
  const [pw, setPw] = useState('');
  return (
    <Modal title="Retrouver l’accès au compte" onClose={onClose}>
      <div className="stack">
        <ol className="plain-steps">
          <li>Sur le site de {a.name}, utilisez « Mot de passe oublié ».</li>
          <li>Choisissez un nouveau mot de passe et connectez-vous avec.</li>
          <li>Saisissez-le ici pour en faire l’identifiant principal.</li>
        </ol>
        <p className="muted">D’ici là, KEYGUARD garde tous les mots de passe en attente.</p>
        <Field label="Mot de passe qui vient de fonctionner">{id => <PasswordInput id={id} value={pw} onChange={e => setPw(e.target.value)} />}</Field>
      </div>
      <footer><Button onClick={onClose}>Plus tard</Button>
        <Button kind="primary" disabled={!pw} onClick={async () => { await session.attempt(() => engine.resolveWithReplacement(a.id, pw)); onClose(); }}>Enregistrer comme identifiant</Button></footer>
    </Modal>
  );
}

export function RotationDialog({ accountId, onClose }: { accountId: string; onClose: () => void }) {
  const { vault, engine, registry } = useOpen();
  const [started, setStarted] = useState(false);
  const [opId, setOpId] = useState<string | null>(null);
  const a = vault.get('accounts', accountId);
  if (!a) return null;
  const c = registry.for(a);
  const guided = c.mode === 'guided';
  // Dès qu'elle démarre, l'opération est rattachée au compte ; on retient son id pour la suivre jusqu'au bout.
  if (a.rotation.operationId && a.rotation.operationId !== opId) setOpId(a.rotation.operationId);
  const op = opId ? vault.get('operations', opId) : undefined;
  const pending = a.rotation.state === 'requires_action' || a.rotation.state === 'failed';

  return (
    <Modal title={`Rotation : ${a.name}`} onClose={onClose} wide>
      <div className="stack">
        {c.simulated && <Note><b>Simulation.</b> {a.name} est un service fictif qui tourne dans cette page. Le moteur s’y connecte pour de bon, mais aucun site réel n’est contacté.</Note>}
        {!op && !started && <>
          <p>{guided
            ? 'KEYGUARD prépare un nouveau mot de passe robuste. Vous le changez sur le site, puis vous confirmez qu’il fonctionne.'
            : 'KEYGUARD crée un mot de passe robuste, demande le changement au service, puis se connecte avec pour vérifier.'}</p>
          <p>L’ancien mot de passe reste dans le coffre tant que le nouveau n’est pas confirmé.</p>
          <BehaviorPicker account={a} />
        </>}
        {op && <><div className="row between"><StatusBadge status={op.status} /><span className="muted">{dateTime(op.startedAt)}</span></div>{!pending && op.resolvedWith !== 'old' && <Swap op={op} />}<StepList op={op} /></>}
        {op?.status === 'success' && <Note tone="good">{op.confirmedBy === 'user' ? 'Vous avez confirmé le nouveau mot de passe.' : 'Connexion réussie avec le nouveau mot de passe.'} C’est désormais votre identifiant principal.</Note>}
        {op?.resolvedWith === 'old' && <Note>L’ancien mot de passe est confirmé et reste votre identifiant principal.</Note>}
        {pending && op && <ResolvePanel account={a} />}
      </div>
      <footer>
        <Button onClick={onClose}>{a.rotation.state === 'in_progress' ? 'Continuer en arrière-plan' : 'Fermer'}</Button>
        {!op && <Button kind="primary" busy={started} onClick={async () => { setStarted(true); await session.attempt(() => engine.rotate(a.id)); setStarted(false); }}>
          {c.simulated ? <FlaskConical size={16} /> : <RotateCw size={16} />}{guided ? 'Préparer le mot de passe' : 'Lancer la rotation'}</Button>}
      </footer>
    </Modal>
  );
}
