import { ArrowLeft, Copy, ExternalLink, FileUp, PlugZap, History, KeyRound, Pencil, Plus, RefreshCw, Search, Star, Trash2, Undo2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { REAL_CONNECTORS, realConnector } from '../../core/rotation/connectors';
import { isExtension, requestOrigin } from '../../platform/web/extension';
import { ImportDialog } from '../ui/import';
import { generatePassword } from '../../core/generator';
import type { Issue } from '../../core/security/analysis';
import type { Account, Category } from '../../core/types';
import { normalizeUrl, TRASH_DAYS, type AccountInput } from '../../core/vault/accounts';
import { isUnresolved } from '../../core/vault/guard';
import { KeyguardError } from '../../core/errors';
import { ago, CATEGORIES, date, dateTime, errorText, ISSUES, relative } from '../messages';
import { nav, useNav } from '../nav';
import { session, useOpen, useSession } from '../session';
import { Avatar, Button, Confirm, Empty, Field, IconButton, LevelBadge, Modal, Note, PasswordInput, SecretValue, StrengthMeter, useNow } from '../ui/kit';
import { otpText, parseOtp } from '../../core/crypto/otp';
import { OtpValue } from '../ui/otp';
import { ExposurePanel } from '../ui/exposure';
import { BehaviorPicker, ResolvePanel, verifiedText } from '../ui/rotation';
import { ScheduleControl } from '../ui/schedule';

type Filter = 'all' | 'favorite' | 'attention' | 'trash' | Category;

export function VaultPage() {
  const s = useSession();
  const { vault } = useOpen();
  const { account, draftPassword } = useNav();
  const [q, setQ] = useState('');
  const [importing, setImporting] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Account | 'new' | null>(draftPassword ? 'new' : null);
  const health = new Map(s.health().accounts.map(h => [h.account.id, h]));
  const all = vault.list('accounts');
  const live = all.filter(a => !a.deletedAt), trash = all.filter(a => a.deletedAt);
  const fold = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const list = (filter === 'trash' ? trash : live).filter(a => {
    if (filter === 'favorite' && !a.favorite) return false;
    if (filter === 'attention' && !health.get(a.id)?.issues.length) return false;
    if (filter in CATEGORIES && a.category !== filter) return false;
    return !q || fold(`${a.name} ${a.username} ${a.url}`).includes(fold(q.trim()));
  }).sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name, 'fr'));
  const selected = account ? vault.get('accounts', account) : undefined;
  const used = Object.keys(CATEGORIES).filter(c => live.some(a => a.category === c)) as Category[];
  const filters: [Filter, string][] = [['all', 'Tous'], ['favorite', 'Favoris'], ['attention', 'À traiter'], ...used.map(c => [c, CATEGORIES[c]] as [Filter, string]), ...(trash.length ? [['trash', `Corbeille (${trash.length})`] as [Filter, string]] : [])];
  const close = () => { setEditing(null); nav.draft(null); };

  return (
    <div className={selected ? 'page vault has-detail' : 'page vault'}>
      <div className="vault-list">
        <header className="page-head"><h1>My Vault</h1><div className="row"><Button onClick={() => setImporting(true)}><FileUp size={16} />Importer</Button><Button kind="primary" onClick={() => setEditing('new')}><Plus size={16} />Ajouter</Button></div></header>
        <div className="search"><Search size={17} /><input id="vault-search" type="search" aria-label="Rechercher un compte" placeholder="Rechercher un service, un identifiant…" value={q} onChange={e => setQ(e.target.value)} /></div>
        <div className="chips">{filters.map(([f, l]) => <button type="button" key={f} aria-pressed={f === filter} onClick={() => setFilter(f)}>{l}</button>)}</div>
        {list.length === 0 ? <Empty icon={<KeyRound size={26} />} title={live.length ? 'Aucun compte ne correspond' : 'Votre coffre est vide'}><p>{live.length ? 'Modifiez la recherche ou le filtre.' : 'Ajoutez un premier compte pour commencer.'}</p></Empty>
          : <ul className="rows accounts">{list.map(a => {
            const h = health.get(a.id);
            return <li key={a.id} className={a.id === account ? 'on' : ''}>
              <button type="button" onClick={() => nav.account(a.id)}><Avatar name={a.name} /><span><b>{a.name}{a.favorite && <Star size={13} fill="currentColor" aria-label="Favori" />}</b><small>{a.username || 'Sans identifiant'}</small></span>
                {isUnresolved(a) ? <span className="level weak">{a.rotation.state === 'failed' ? 'Échec' : 'En attente'}</span> : h && <LevelBadge level={h.level} />}</button>
              {!a.deletedAt && <IconButton label={`Copier le mot de passe de ${a.name}`} onClick={() => void session.copy(a.current.value, 'Mot de passe')}><Copy size={16} /></IconButton>}
            </li>;
          })}</ul>}
      </div>
      {selected ? <Detail key={selected.id} a={selected} issues={health.get(selected.id)?.issues ?? []} onEdit={() => setEditing(selected)} />
        : <div className="detail blank"><KeyRound size={28} /><p>Choisissez un compte pour voir sa fiche.</p></div>}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
      {editing && <Editor account={editing === 'new' ? null : editing} initial={draftPassword} onClose={close} />}
    </div>
  );
}

function Detail({ a, issues, onEdit }: { a: Account; issues: Issue[]; onEdit: () => void }) {
  const { vault, accounts, registry, engine } = useOpen();
  const s = useSession();
  const now = useNow(30_000);
  const [ask, setAsk] = useState<'trash' | 'purge' | 'history' | 'otp' | null>(null);
  const h = s.health().accounts.find(x => x.account.id === a.id);
  const [testing, setTesting] = useState(false);
  const test = async () => {
    setTesting(true);
    const r = await session.attempt(() => engine.checkCurrent(a.id));
    setTesting(false);
    if (r) session.toast(r === 'valid' ? 'good' : 'warn', r === 'valid' ? `${a.name} : connexion réussie avec ce mot de passe.` : r === 'invalid' ? `${a.name} refuse ce mot de passe.` : `${a.name} n’a pas donné de réponse claire. S’il utilise la 2FA, seule la procédure sur son site fonctionne.`);
  };
  const open = isUnresolved(a), running = a.rotation.state === 'in_progress';
  const c = registry.for(a), real = realConnector(a.connectorId);
  const ops = vault.list('operations').filter(o => o.accountId === a.id).sort((x, y) => y.startedAt - x.startedAt).slice(0, 5);

  return (
    <article className="detail" aria-label={`Fiche ${a.name}`}>
      <div className="detail-bar">
        <button type="button" className="btn ghost back" onClick={() => nav.account(null)}><ArrowLeft size={17} />Coffre</button>
        <div className="row">
          {a.deletedAt ? <>
            <Button onClick={() => void session.attempt(() => accounts.restore(a.id))}><Undo2 size={16} />Restaurer</Button>
            <Button kind="danger" onClick={() => setAsk('purge')}>Supprimer</Button></>
            : <>
              <IconButton label={a.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} onClick={() => void session.attempt(() => accounts.toggleFavorite(a.id))}><Star size={17} fill={a.favorite ? 'currentColor' : 'none'} /></IconButton>
              <IconButton label="Modifier" onClick={onEdit}><Pencil size={17} /></IconButton>
              <IconButton label="Supprimer" onClick={() => setAsk('trash')}><Trash2 size={17} /></IconButton></>}
        </div>
      </div>
      <header className="detail-head"><Avatar name={a.name} size={56} /><div><h2>{a.name}</h2><p>{CATEGORIES[a.category]}{c.simulated ? ', service fictif' : ''}</p></div></header>
      {a.deletedAt && <Note tone="warn">Dans la corbeille. Suppression définitive {relative(a.deletedAt + TRASH_DAYS * 86400000, now)}{open ? ', sauf tant qu’une vérification est en attente' : ''}.</Note>}

      {open && !running && !a.deletedAt ? <section><h3>Quel mot de passe fonctionne ?</h3><ResolvePanel account={a} /></section>
        : <dl className="fields">
          <div><dt>Mot de passe</dt><dd><SecretValue value={a.current.value} /></dd></div>
        </dl>}
      <dl className="fields">
        <div><dt>Identifiant</dt><dd><div className="secret"><span>{a.username || 'Non renseigné'}</span>{a.username && <IconButton label="Copier l’identifiant" onClick={() => void session.copy(a.username, 'Identifiant')}><Copy size={17} /></IconButton>}</div></dd></div>
        {a.otp && <div><dt>Code 2FA</dt><dd><OtpValue otp={a.otp} /></dd></div>}
        {a.url && <div><dt>Site web</dt><dd>{c.simulated ? <span>{new URL(a.url).hostname}</span> : <a href={a.url} target="_blank" rel="noopener noreferrer">{new URL(a.url).hostname}<ExternalLink size={14} /></a>}</dd></div>}
        {a.notes && <div><dt>Notes</dt><dd className="pre">{a.notes}</dd></div>}
        {h && <div><dt>Robustesse</dt><dd><LevelBadge level={h.level} /></dd></div>}
        <div><dt>Dernier changement</dt><dd>{a.passwordChangedAt > a.createdAt ? `${date(a.passwordChangedAt)} (${ago(a.passwordChangedAt, now)})` : `Inconnu, ajouté le ${date(a.createdAt)}`}</dd></div>
        <div><dt>État connu</dt><dd>{verifiedText(a.current)}</dd></div>
      </dl>
      {issues.includes('old') && <Note tone="warn">{ISSUES.old}.</Note>}
      {h && !a.deletedAt && <ExposurePanel h={h} />}

      {!a.deletedAt && <section><h3>Rotation</h3>
        <p className="muted">{real && c.mode === 'guided' ? `Compte ${real.label} : la rotation automatique fonctionne dans l’extension KEYGUARD. Ici, procédure guidée.` : c.mode === 'guided' ? 'Procédure guidée : KEYGUARD prépare le mot de passe, vous le changez sur le site.' : c.simulated ? 'Automatique, simulée avec un service fictif.' : `Automatique, par l’API officielle de ${c.label}.`}</p>
        <ScheduleControl account={a} />
        {!open && <Button onClick={() => nav.rotate(a.id)}><RefreshCw size={16} />Renouveler maintenant</Button>}
        {!open && c.mode === 'automatic' && !c.simulated && <Button busy={testing} onClick={() => void test()}><PlugZap size={16} />Tester la connexion</Button>}
        {running && <Button onClick={() => nav.rotate(a.id)}>Suivre la rotation en cours</Button>}
        <BehaviorPicker account={a} />
      </section>}

      {ops.length > 0 && <section><h3>Opérations</h3><ul className="log">{ops.map(o => <li key={o.id}><span>{o.status === 'success' ? 'Renouvelé' : o.resolvedWith === 'old' ? 'Ancien conservé' : o.status === 'failed' ? 'Échec' : o.status === 'in_progress' ? 'En cours' : 'En attente de vous'}{o.sample ? ' (exemple)' : ''}</span><time>{dateTime(o.startedAt)}</time></li>)}</ul></section>}
      {a.history.length > 0 && <section><h3><History size={16} /> Anciens mots de passe</h3>
        {a.history.map(x => <div className="old" key={x.id}><SecretValue value={x.value} label="Ancien mot de passe" /><small>Créé le {date(x.createdAt)}</small></div>)}
        {!open && <Button kind="ghost" onClick={() => setAsk('history')}>Effacer cet historique</Button>}</section>}

      {!!a.otpOld?.length && <section><h3>Anciennes clés 2FA</h3>
        {a.otpOld.map(o => <div className="old" key={o.secret}><SecretValue value={otpText(o)} label="Ancienne clé 2FA" /></div>)}
        <Button kind="ghost" onClick={() => setAsk('otp')}>Effacer ces clés</Button></section>}

      {ask === 'otp' && <Confirm title="Effacer les anciennes clés 2FA ?" action="Effacer" danger onClose={() => setAsk(null)} onConfirm={() => accounts.clearOldOtp(a.id)}><p>Vérifiez d’abord que le site accepte les codes de la clé actuelle.</p></Confirm>}
      {ask === 'trash' && <Confirm title={`Supprimer ${a.name} ?`} action="Mettre à la corbeille" danger onClose={() => setAsk(null)} onConfirm={() => accounts.trash(a.id)}>
        <p>Le compte reste {TRASH_DAYS} jours dans la corbeille, avec tous ses mots de passe. Cela ne ferme pas votre compte sur le site.</p></Confirm>}
      {ask === 'purge' && <Confirm title="Supprimer définitivement ?" action="Supprimer définitivement" danger onClose={() => setAsk(null)} onConfirm={async () => { await accounts.purge(a.id); nav.account(null); }}>
        <p>Le mot de passe de <b>{a.name}</b> sera perdu. Cette action est irréversible.</p>{open && <Note tone="warn">Une vérification est en attente : restaurez le compte et indiquez quel mot de passe fonctionne avant de le supprimer.</Note>}</Confirm>}
      {ask === 'history' && <Confirm title="Effacer les anciens mots de passe ?" action="Effacer" danger onClose={() => setAsk(null)} onConfirm={() => accounts.clearHistory(a.id)}><p>Seul le mot de passe actuel sera conservé.</p></Confirm>}
    </article>
  );
}

function Editor({ account, initial, onClose }: { account: Account | null; initial: string | null; onClose: () => void }) {
  const { vault, accounts } = useOpen();
  const [f, setF] = useState<AccountInput>(() => account
    ? { name: account.name, url: account.url, username: account.username, password: account.current.value, category: account.category, notes: account.notes, connectorId: account.connectorId }
    : { name: '', url: '', username: '', password: initial ?? '', category: 'other', notes: '', connectorId: 'manual' });
  const [otp, setOtp] = useState(account?.otp ? otpText(account.otp) : '');
  const parsed = useMemo(() => { if (!otp.trim()) return null; try { return parseOtp(otp); } catch { return undefined; } }, [otp]);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<AccountInput>) => setF(x => ({ ...x, ...p }));
  const url = normalizeUrl(f.url);
  const blocked = !!account && isUnresolved(account);
  const real = realConnector(f.connectorId);
  const unsafe = !!real && !!url && !real.base(url);
  const changed = !!account && f.password !== account.current.value;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (url === null || unsafe || parsed === undefined) return;
    setBusy(true);
    if (real && isExtension && !(await requestOrigin(url))) {
      setBusy(false);
      session.toast('warn', 'Sans accès à cette adresse, KEYGUARD ne peut pas changer le mot de passe tout seul.');
      return;
    }
    const ok = await session.attempt(async () => {
      if (account) await accounts.update(account.id, { ...f, url, otp: parsed });
      else nav.account((await accounts.add({ ...f, url, otp: parsed })).id);
      return true;
    });
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal title={account ? `Modifier ${account.name}` : 'Ajouter un compte'} onClose={onClose}>
      <form onSubmit={e => void submit(e)}>
        <div className="stack">
          <Field label="Nom du service">{id => <input id={id} required value={f.name} onChange={e => set({ name: e.target.value })} autoFocus autoComplete="off" />}</Field>
          <Field label="Site web" error={url === null ? 'Adresse non valide. Exemple : https://exemple.fr' : null}>{id => <input id={id} inputMode="url" value={f.url} onChange={e => set({ url: e.target.value })} placeholder="exemple.fr" autoComplete="off" />}</Field>
          <Field label="Nom d’utilisateur ou e-mail">{id => <input id={id} value={f.username} onChange={e => set({ username: e.target.value })} autoComplete="off" />}</Field>
          <Field label="Mot de passe" hint={blocked ? 'Une rotation est en attente : résolvez-la avant de modifier le mot de passe.' : changed ? 'Cela modifie seulement votre coffre, pas le site. L’ancien reste visible dans la fiche.' : undefined}>
            {id => <PasswordInput id={id} required disabled={blocked} value={f.password} onChange={e => set({ password: e.target.value })} />}</Field>
          <div className="row between wrap"><StrengthMeter password={f.password} inputs={[f.name, f.username]} />
            <Button kind="ghost" disabled={blocked} onClick={() => set({ password: generatePassword(vault.settings.rotation.generator) })}><RefreshCw size={15} />Générer</Button></div>
          <Field label="Catégorie">{id => <select id={id} value={f.category} onChange={e => set({ category: e.target.value as Category })}>{Object.entries(CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</Field>
          {!session.demo && (isExtension || real) && <Field label="Rotation" error={unsafe ? 'Il faut une adresse https://.' : null} hint={real ? (isExtension ? `KEYGUARD change le mot de passe par l’API officielle, puis se connecte pour vérifier. ${real.hint}` : 'Automatique dans l’extension KEYGUARD seulement. Ici, la procédure reste guidée.') : 'Convient à tous les sites.'}>{id => <select id={id} disabled={blocked} value={f.connectorId} onChange={e => set({ connectorId: e.target.value })}><option value="manual">Guidée</option>{REAL_CONNECTORS.map(x => <option key={x.id} value={x.id}>Automatique : {x.label}</option>)}</select>}</Field>}
          <Field label="Clé 2FA (facultatif)" error={parsed === undefined ? errorText(new KeyguardError('invalid_otp')) : null} hint="Pour afficher ici les codes à usage unique. C’est pratique, mais le mot de passe et le second facteur se trouvent alors au même endroit : pour vos comptes les plus sensibles, gardez une application séparée.">{id => <input id={id} className="mono" value={otp} onChange={e => setOtp(e.target.value)} autoComplete="off" spellCheck={false} />}</Field>
          <Field label="Notes (chiffrées aussi)">{id => <textarea id={id} rows={3} value={f.notes} onChange={e => set({ notes: e.target.value })} />}</Field>
        </div>
        <footer><Button onClick={onClose}>Annuler</Button><Button kind="primary" type="submit" busy={busy} disabled={!f.name.trim() || !f.password || url === null || unsafe || parsed === undefined || (!!real && !url)}>{account ? 'Enregistrer' : 'Ajouter au coffre'}</Button></footer>
      </form>
    </Modal>
  );
}
