import { ArrowRight, Globe, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { activeBreach, type AccountHealth, type Issue } from '../../core/security/analysis';
import type { AuditEvent } from '../../core/types';
import { dateTime, describeEvent, describeNotification, ISSUES, plural } from '../messages';
import { nav } from '../nav';
import { useOpen, useSession } from '../session';
import { StrengthBar } from '../ui/charts';
import { Avatar, Button, Empty, Note } from '../ui/kit';

function AccountLine({ h, children }: { h: AccountHealth; children?: ReactNode }) {
  return <li><button type="button" onClick={() => nav.account(h.account.id)}><Avatar name={h.account.name} /><span><b>{h.account.name}</b><small>{children}</small></span><ArrowRight size={16} /></button></li>;
}

export function SecurityCenter() {
  const s = useSession();
  const { vault } = useOpen();
  const h = s.health();
  const by = (i: Issue) => h.accounts.filter(x => x.issues.includes(i));
  const weak = by('weak'), old = by('old');
  const checked = h.accounts.filter(x => activeBreach(x.account)), hit = by('breached');
  const events = vault.list('events').sort((a, b) => b.at - a.at);
  const logins = events.filter(e => e.type === 'unlock' || e.type === 'unlock_failed' || e.type === 'lock').slice(0, 12);
  const changes = events.filter(e => e.type === 'password_changed').slice(0, 12);
  const alerts = vault.list('notifications').filter(n => n.kind !== 'rotation_success' && !n.read).sort((a, b) => b.at - a.at).slice(0, 6);

  if (!h.accounts.length) return <div className="page"><h1>Security Center</h1><Empty icon={<ShieldCheck size={28} />} title="Rien à analyser"><p>Ajoutez des comptes pour voir leur état de sécurité.</p></Empty><Logins list={logins} /></div>;
  return (
    <div className="page">
      <h1>Security Center</h1>
      <section className="block"><header><h2>Alertes</h2></header>
        {alerts.length === 0 ? <p className="muted">Aucune alerte non lue.</p> : <ul className="rows">{alerts.map(n => { const d = describeNotification(n); return <li key={n.id}><button type="button" onClick={() => n.accountId && nav.account(n.accountId)}><i className={`dot ${d.tone}`} /><span><b>{d.title}</b><small>{d.body}</small></span><time>{dateTime(n.at)}</time></button></li>; })}</ul>}
      </section>
      <section className="block"><header><div><h2>Robustesse</h2><p>Estimée ici même, à partir des mots courants, prénoms, dates et motifs de clavier.</p></div></header>
        <StrengthBar h={h} />
      </section>
      <div className="cols">
        <section className="block"><header><h2>Mots de passe faibles</h2></header>
          {weak.length ? <ul className="rows">{weak.map(x => <AccountLine key={x.account.id} h={x}>{x.issues.filter(i => i !== 'weak').map(i => ISSUES[i]).join(', ') || 'Facile à deviner'}</AccountLine>)}</ul> : <p className="muted">Aucun mot de passe faible.</p>}</section>
        <section className="block"><header><h2>Mots de passe réutilisés</h2></header>
          {h.reusedGroups.length ? h.reusedGroups.map(g => <div key={g[0]!.id}><p className="muted">{plural(g.length, 'compte partage', 'comptes partagent')} le même mot de passe. Si l’un fuit, les autres sont exposés.</p><ul className="rows">{g.map(a => <AccountLine key={a.id} h={h.accounts.find(x => x.account.id === a.id)!}>{a.username}</AccountLine>)}</ul></div>) : <p className="muted">Chaque compte a son propre mot de passe.</p>}
          {old.length > 0 && <><h3>Inchangés depuis plus d’un an</h3><ul className="rows">{old.map(x => <AccountLine key={x.account.id} h={x}>Dernier changement : {new Date(x.account.passwordChangedAt).toLocaleDateString('fr-FR')}</AccountLine>)}</ul></>}</section>
      </div>
      <section className="block"><header><div><h2>Fuites de données</h2><p>Compare vos mots de passe au corpus public de Have I Been Pwned.</p></div>
        <Button busy={s.checkingBreaches} onClick={() => void s.checkBreaches()}><Globe size={16} />Vérifier maintenant</Button></header>
        {checked.length === 0 ? <p>Aucune vérification effectuée. KEYGUARD n’affiche un résultat qu’après une réponse de la source.</p>
          : hit.length ? <ul className="rows">{hit.map(x => <AccountLine key={x.account.id} h={x}>Vu {x.account.breach!.count.toLocaleString('fr-FR')} fois dans des fuites</AccountLine>)}</ul>
            : <p>{plural(checked.length, 'mot de passe vérifié, absent', 'mots de passe vérifiés, absents')} des fuites connues.</p>}
        {checked.length > 0 && checked.length < h.accounts.length && <p className="muted">{plural(h.accounts.length - checked.length, 'mot de passe n’a', 'mots de passe n’ont')} pas encore été vérifié.</p>}
        <Note>Seuls 5 caractères d’une empreinte du mot de passe quittent l’appareil, jamais le mot de passe ni le nom du service. Le résultat porte sur le mot de passe : il ne dit pas si votre compte précis a été piraté.</Note>
      </section>
      <div className="cols">
        <Logins list={logins} />
        <section className="block"><header><h2>Changements de mots de passe</h2></header>
          {changes.length ? <ul className="log">{changes.map(e => <li key={e.id}><span><b>{e.accountName}</b><small>{describeEvent(e)}{e.sample ? ', donnée d’exemple' : ''}</small></span><time>{dateTime(e.at)}</time></li>)}</ul> : <p className="muted">Aucun changement enregistré.</p>}</section>
      </div>
    </div>
  );
}

function Logins({ list }: { list: AuditEvent[] }) {
  return <section className="block"><header><div><h2>Connexions au coffre</h2><p>Sur cet appareil.</p></div></header>
    <ul className="log">{list.map(e => <li key={e.id} className={e.type === 'unlock_failed' ? 'bad' : ''}><span>{describeEvent(e)}</span><time>{dateTime(e.at)}</time></li>)}</ul></section>;
}
