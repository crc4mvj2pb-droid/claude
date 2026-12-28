import { ArrowRight, ShieldCheck } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { AccountHealth, Issue } from '../../core/security/analysis';
import type { AuditEvent } from '../../core/types';
import { date, dateTime, describeEvent, describeNotification, ISSUES, plural } from '../messages';
import { nav } from '../nav';
import { useOpen, useSession } from '../session';
import { StrengthBar } from '../ui/charts';
import { Avatar, Empty, Segmented } from '../ui/kit';
import { Monitor } from '../ui/monitor';

function AccountLine({ h, children }: { h: AccountHealth; children?: ReactNode }) {
  return <li><button type="button" onClick={() => nav.account(h.account.id)}><Avatar name={h.account.name} /><span><b>{h.account.name}</b><small>{children}</small></span><ArrowRight size={16} /></button></li>;
}

type Tab = 'monitor' | 'passwords' | 'log';
export function SecurityCenter() {
  const s = useSession();
  const [tab, setTab] = useState<Tab>('monitor');
  const empty = !s.health().accounts.length;
  return (
    <div className="page">
      <h1>Security Center</h1>
      <Segmented label="Vue" value={tab} onChange={setTab} options={[['monitor', 'Fuites'], ['passwords', 'Mots de passe'], ['log', 'Historique']]} />
      {tab === 'log' ? <History /> : empty ? <Empty icon={<ShieldCheck size={28} />} title="Rien à analyser"><p>Ajoutez des comptes pour voir leur état de sécurité.</p></Empty> : tab === 'monitor' ? <Monitor /> : <Passwords />}
    </div>
  );
}

function Passwords() {
  const h = useSession().health();
  const by = (i: Issue) => h.accounts.filter(x => x.issues.includes(i));
  const weak = by('weak'), old = by('old');
  return (
    <>
      <section className="block"><header><div><h2>Robustesse</h2><p>Estimée ici même, à partir des mots courants, prénoms, dates et motifs de clavier.</p></div></header>
        <StrengthBar h={h} />
      </section>
      <div className="cols">
        <section className="block"><header><h2>Mots de passe faibles</h2></header>
          {weak.length ? <ul className="rows">{weak.map(x => <AccountLine key={x.account.id} h={x}>{x.issues.filter(i => i !== 'weak').map(i => ISSUES[i]).join(', ') || 'Facile à deviner'}</AccountLine>)}</ul> : <p className="muted">Aucun mot de passe faible.</p>}</section>
        <section className="block"><header><h2>Mots de passe réutilisés</h2></header>
          {h.reusedGroups.length ? h.reusedGroups.map(g => <div key={g[0]!.id}><p className="muted">{plural(g.length, 'compte partage', 'comptes partagent')} le même mot de passe. Si l’un fuit, les autres sont exposés.</p><ul className="rows">{g.map(a => <AccountLine key={a.id} h={h.accounts.find(x => x.account.id === a.id)!}>{a.username}</AccountLine>)}</ul></div>) : <p className="muted">Chaque compte a son propre mot de passe.</p>}
          {old.length > 0 && <><h3>Inchangés depuis plus d’un an</h3><ul className="rows">{old.map(x => <AccountLine key={x.account.id} h={x}>Dernier changement : {date(x.account.passwordChangedAt)}</AccountLine>)}</ul></>}</section>
      </div>
    </>
  );
}

function History() {
  const { vault } = useOpen();
  const events = vault.list('events').sort((a, b) => b.at - a.at);
  const logins = events.filter(e => e.type === 'unlock' || e.type === 'unlock_failed' || e.type === 'lock').slice(0, 12);
  const changes = events.filter(e => e.type === 'password_changed').slice(0, 12);
  const alerts = vault.list('notifications').filter(n => n.kind !== 'rotation_success' && !n.read).sort((a, b) => b.at - a.at).slice(0, 8);
  return (
    <>
      <section className="block"><header><h2>Alertes non lues</h2></header>
        {alerts.length === 0 ? <p className="muted">Aucune alerte non lue.</p> : <ul className="rows">{alerts.map(n => { const d = describeNotification(n); return <li key={n.id}><button type="button" onClick={() => n.accountId && nav.account(n.accountId)}><i className={`dot ${d.tone}`} /><span><b>{d.title}</b><small>{d.body}</small></span><time>{dateTime(n.at)}</time></button></li>; })}</ul>}
      </section>
      <div className="cols">
        <Logins list={logins} />
        <section className="block"><header><h2>Changements de mots de passe</h2></header>
          {changes.length ? <ul className="log">{changes.map(e => <li key={e.id}><span><b>{e.accountName}</b><small>{describeEvent(e)}{e.sample ? ', donnée d’exemple' : ''}</small></span><time>{dateTime(e.at)}</time></li>)}</ul> : <p className="muted">Aucun changement enregistré.</p>}</section>
      </div>
    </>
  );
}

function Logins({ list }: { list: AuditEvent[] }) {
  return <section className="block"><header><div><h2>Connexions au coffre</h2><p>Sur cet appareil.</p></div></header>
    <ul className="log">{list.map(e => <li key={e.id} className={e.type === 'unlock_failed' ? 'bad' : ''}><span>{describeEvent(e)}</span><time>{dateTime(e.at)}</time></li>)}</ul></section>;
}
