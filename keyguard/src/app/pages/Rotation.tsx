import { ChevronDown, LifeBuoy, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import type { Account, Operation, OperationStatus } from '../../core/types';
import { isQueued } from '../../core/vault/accounts';
import { date, dateTime, REASONS, relative } from '../messages';
import { nav } from '../nav';
import { useOpen } from '../session';
import { Horizon } from '../ui/charts';
import { Avatar, Button, Empty, Note, SecretValue, Segmented, StatusBadge, useNow } from '../ui/kit';
import { ResolvePanel, StepList, verifiedText } from '../ui/rotation';
import { ScheduleControl } from '../ui/schedule';

type Tab = 'plan' | 'log' | 'recovery';
const JUST_NOW = 10 * 60_000;

export function Rotation() {
  const { vault } = useOpen();
  const now = useNow(1000);
  const [tab, setTab] = useState<Tab>('plan');
  const accounts = vault.list('accounts').filter(a => !a.deletedAt);
  const ops = vault.list('operations').sort((a, b) => b.startedAt - a.startedAt);
  const open = accounts.filter(a => a.rotation.state === 'requires_action' || a.rotation.state === 'failed');

  return (
    <div className="page">
      <header className="page-head"><div><h1>Automatic Rotation</h1><p className="lead">L’ancien mot de passe reste dans le coffre jusqu’à ce que le nouveau soit confirmé.</p></div></header>
      {open.length > 0 && <section className="block"><header><h2>À résoudre</h2></header>
        <div className="stack">{open.map(a => <details key={a.id} className="case" open={open.length === 1}><summary><Avatar name={a.name} /><b>{a.name}</b><StatusBadge status={a.rotation.state as OperationStatus} /><ChevronDown size={17} /></summary><ResolvePanel account={a} /></details>)}</div></section>}
      <Segmented label="Vue" value={tab} onChange={setTab} options={[['plan', 'Planning'], ['log', 'Suivi'], ['recovery', 'Récupération']]} />
      {tab === 'plan' && <Plan accounts={accounts} ops={ops} now={now} />}
      {tab === 'log' && <Log ops={ops} />}
      {tab === 'recovery' && <Recovery accounts={accounts} />}
    </div>
  );
}

function Plan({ accounts, ops, now }: { accounts: Account[]; ops: Operation[]; now: number }) {
  const { registry, vault } = useOpen();
  if (!accounts.length) return <Empty icon={<RefreshCw size={26} />} title="Aucun compte à planifier"><p>Ajoutez un compte dans My Vault, puis choisissez sa fréquence ici.</p><Button kind="primary" onClick={() => nav.go('vault')}>Ouvrir My Vault</Button></Empty>;
  const status = (a: Account): OperationStatus | 'scheduled' | null => {
    if (a.rotation.state !== 'idle') return a.rotation.state;
    const last = ops.find(o => o.accountId === a.id);
    if (last?.status === 'success' && last.finishedAt && now - last.finishedAt < JUST_NOW) return 'success';
    return a.rotation.enabled ? 'scheduled' : null;
  };
  const sorted = [...accounts].sort((a, b) => Number(b.rotation.enabled) - Number(a.rotation.enabled) || (a.rotation.nextAt ?? 0) - (b.rotation.nextAt ?? 0) || a.name.localeCompare(b.name, 'fr'));
  return (
    <>
      <Horizon accounts={accounts} now={now} onPick={nav.account} />
      <p className="muted">{vault.settings.rotation.autoRun ? 'À l’échéance, la rotation démarre seule si KEYGUARD est ouvert et déverrouillé. Sinon, elle part au prochain déverrouillage.' : 'À l’échéance, KEYGUARD vous prévient et attend votre accord.'}</p>
      <div className="plan">
        {sorted.map(a => {
          const c = registry.for(a), st = status(a);
          return <div className="plan-row" key={a.id}>
            <button type="button" className="plan-name" onClick={() => nav.account(a.id)}><Avatar name={a.name} /><span><b>{a.name}</b><small>{c.mode === 'guided' ? 'Guidée' : c.simulated ? 'Automatique, simulée' : `Automatique, ${c.label}`}</small></span></button>
            <ScheduleControl account={a} compact />
            <div className="plan-next">{a.rotation.state === 'idle' && a.rotation.nextAt ? <><b>{relative(a.rotation.nextAt, now)}</b><small>{date(a.rotation.nextAt)}{isQueued(a) ? ', ajouté' : ''}</small></> : <small>{a.rotation.state === 'idle' ? 'Pas de date' : 'Planning suspendu'}</small>}</div>
            <div className="plan-status">{st ? <StatusBadge status={st} /> : <span className="status">Désactivée</span>}</div>
            <Button onClick={() => nav.rotate(a.id)}>{a.rotation.state === 'idle' ? 'Lancer' : 'Ouvrir'}</Button>
          </div>;
        })}
      </div>
    </>
  );
}

function Log({ ops }: { ops: Operation[] }) {
  const [f, setF] = useState<'all' | 'success' | 'failed' | 'requires_action'>('all');
  const list = ops.filter(o => f === 'all' || o.status === f);
  return (
    <>
      <div className="chips">{([['all', 'Toutes'], ['success', 'Réussies'], ['failed', 'Échouées'], ['requires_action', 'En attente']] as const).map(([k, l]) => <button type="button" key={k} aria-pressed={k === f} onClick={() => setF(k)}>{l} ({k === 'all' ? ops.length : ops.filter(o => o.status === k).length})</button>)}</div>
      {list.length === 0 ? <Empty icon={<RefreshCw size={26} />} title="Aucune opération ici" /> :
        <div className="ops">{list.map(o => <details key={o.id}><summary><Avatar name={o.accountName} /><span><b>{o.accountName}</b><small>{dateTime(o.startedAt)}, {o.trigger === 'manual' ? 'lancée par vous' : 'programmée'}{o.sample ? ', donnée d’exemple' : o.simulated ? ', simulation' : ''}</small></span><StatusBadge status={o.status} /><ChevronDown size={17} /></summary>
          <div className="stack"><StepList op={o} />{o.reason && <Note>{REASONS[o.reason]}</Note>}
            {o.confirmedBy && <p className="muted">{o.resolvedWith === 'new' ? 'Nouveau' : 'Ancien'} mot de passe confirmé {o.confirmedBy === 'user' ? 'par vous' : 'par une connexion au service'}.</p>}</div></details>)}</div>}
    </>
  );
}

function Recovery({ accounts }: { accounts: Account[] }) {
  const list = [...accounts].sort((a, b) => (a.rotation.state === 'idle' ? 1 : 0) - (b.rotation.state === 'idle' ? 1 : 0) || a.name.localeCompare(b.name, 'fr'));
  return (
    <>
      <p className="muted">Un accès ne marche plus ? Voici, pour chaque compte, le dernier identifiant connu et ce que KEYGUARD sait de lui.</p>
      {list.length === 0 ? <Empty icon={<LifeBuoy size={26} />} title="Aucun compte" /> :
        <div className="recover">{list.map(a => <div key={a.id}>
          <div className="plan-name"><Avatar name={a.name} /><span><b>{a.name}</b><small>{a.username}</small></span></div>
          <div><SecretValue value={a.current.value} label="Dernier identifiant connu" /><small className={a.current.verifiedAt ? '' : 'muted'}>{verifiedText(a.current)}</small></div>
          {a.candidate || a.history.length ? <Button onClick={() => nav.account(a.id)}>{a.candidate ? 'Voir les deux' : 'Voir les anciens'}</Button> : <span />}
        </div>)}</div>}
    </>
  );
}
