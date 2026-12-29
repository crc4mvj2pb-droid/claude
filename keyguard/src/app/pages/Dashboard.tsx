import { ArrowRight, Plus, ShieldCheck } from 'lucide-react';
import { ISSUES, plural, relative, dateTime } from '../messages';
import { mayForget } from '../../platform/web/install';
import { nav } from '../nav';
import { useOpen, useSession } from '../session';
import { Horizon, ScoreDial, StrengthBar } from '../ui/charts';
import { Tryout } from '../ui/tryout';
import { Avatar, Button, Empty, StatusBadge, useNow } from '../ui/kit';

const MONTH = 30 * 86_400_000;
/** Un coffre réel ne vit que dans ce navigateur : vider ses données l'efface. */
function BackupReminder() {
  const s = useSession(), { vault } = useOpen();
  const last = vault.list('events').reduce((m, e) => (e.type === 'backup_exported' ? Math.max(m, e.at) : m), 0);
  if (s.demo || s.backupLater || vault.settings.sync || Date.now() - last < MONTH) return null;
  return <section className="reminder"><div><h2>{last ? 'Votre sauvegarde a plus d’un mois' : 'Gardez une copie de votre coffre'}</h2><p>Il n’existe que dans ce navigateur : effacer ses données le supprimerait. {mayForget() && 'Safari peut aussi l’effacer après sept jours sans visite : ajoutez KEYGUARD à l’écran d’accueil ou au Dock avant de créer votre coffre. '}La sauvegarde est chiffrée.</p></div>
    <div className="row"><Button kind="ghost" onClick={s.remindLater}>Plus tard</Button><Button onClick={() => nav.go('preferences')}>Sauvegarder<ArrowRight size={16} /></Button></div></section>;
}

export function Dashboard() {
  const s = useSession();
  const { vault, registry } = useOpen();
  const now = useNow(1000);
  const h = s.health();
  const ops = vault.list('operations').sort((a, b) => b.startedAt - a.startedAt).slice(0, 6);
  const total = h.accounts.length;
  const next = h.nextRotation;

  if (!total) return (
    <div className="page"><h1>Dashboard</h1>
      <Empty icon={<ShieldCheck size={30} />} title="Votre coffre est prêt"><p>Ajoutez un premier compte. KEYGUARD évalue son mot de passe et vous propose un rythme de renouvellement.</p>
        <Button kind="primary" onClick={() => nav.go('vault')}><Plus size={16} />Ajouter un compte</Button></Empty></div>
  );

  const figures: [string, number, () => void][] = [
    ['Comptes enregistrés', total, () => nav.go('vault')],
    ['Mots de passe robustes', h.strong, () => nav.go('security')],
    ['Mots de passe faibles', h.weak, () => nav.go('security')],
    ['Demandent votre attention', h.attention.length, () => nav.go('security')],
    ['Rotations programmées', h.scheduled, () => nav.go('rotation')],
  ];
  return (
    <div className="page">
      <h1>Dashboard</h1>
      <Tryout />
      <BackupReminder />
      <section className="overview" aria-labelledby="ov">
        <ScoreDial score={h.score} />
        <div className="overview-body">
          <h2 id="ov">Security Overview</h2>
          <p className="lead">{h.attention.length
            ? `${plural(h.attention.length, 'compte mérite', 'comptes méritent')} votre attention sur ${total}. Commencez par ${h.attention[0]!.account.name}.`
            : 'Aucun problème repéré sur vos comptes.'}</p>
          <StrengthBar h={h} />
          <details><summary>Comment ce score est calculé</summary><p>C’est la moyenne de vos comptes. Chacun part de la robustesse estimée de son mot de passe (0 à 100). La note est plafonnée à 40 s’il est réutilisé, à 5 s’il figure dans une fuite, à 15 si c’est le compte. Elle baisse de 15 points s’il a plus d’un an ou attend une vérification, de 10 après une rotation échouée. Un mot de passe non comparé aux fuites n’est pas pénalisé.</p></details>
        </div>
      </section>

      <div className="figures">{figures.map(([l, n, go]) => <button type="button" key={l} onClick={go}><strong>{n}</strong><span>{l}</span></button>)}</div>

      <section className="block">
        <header><div><h2>Prochaine rotation</h2>
          <p>{next ? <><b>{next.name}</b> {relative(next.rotation.nextAt!, now)}{registry.for(next).simulated ? ', simulée' : ''}{registry.for(next).mode === 'guided' ? ', avec votre aide' : ''}</> : 'Aucune rotation programmée.'}</p></div>
          <Button onClick={() => nav.go('rotation')}>Gérer<ArrowRight size={16} /></Button></header>
        {h.scheduled > 0 && <Horizon accounts={h.accounts.map(x => x.account)} now={now} onPick={nav.account} />}
      </section>

      <div className="cols">
        <section className="block">
          <header><h2>À traiter en premier</h2></header>
          {h.attention.length === 0 ? <p className="muted">Rien à traiter.</p> : <ul className="rows">{h.attention.slice(0, 5).map(x => (
            <li key={x.account.id}><button type="button" onClick={() => nav.account(x.account.id)}><Avatar name={x.account.name} /><span><b>{x.account.name}</b><small>{x.issues.slice(0, 2).map(i => ISSUES[i]).join(', ')}</small></span><ArrowRight size={16} /></button></li>))}</ul>}
        </section>
        <section className="block">
          <header><h2>Dernières opérations</h2></header>
          {ops.length === 0 ? <p className="muted">Aucune rotation pour l’instant.</p> : <ul className="rows">{ops.map(o => (
            <li key={o.id}><button type="button" onClick={() => nav.go('rotation')}><Avatar name={o.accountName} /><span><b>{o.accountName}</b><small>{dateTime(o.startedAt)}{o.sample ? ', exemple' : o.simulated ? ', simulation' : ''}</small></span><StatusBadge status={o.status} /></button></li>))}</ul>}
        </section>
      </div>
    </div>
  );
}
