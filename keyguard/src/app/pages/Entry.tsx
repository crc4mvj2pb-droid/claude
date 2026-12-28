import { ArrowRight, Copy, Download, Fingerprint, FlaskConical, Lock, MonitorSmartphone, RefreshCw, Upload } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { UnlockMethod } from '../../core/crypto/keyring';
import { levelOf, strengthOf } from '../../core/security/strength';
import { canDownload, download } from '../../platform/web/browser';
import { errorText } from '../messages';
import { session, useSession } from '../session';
import { Button, Field, Logo, Note, PasswordInput, StrengthMeter, useNow } from '../ui/kit';

export function Entry() {
  const s = useSession();
  const [creating, setCreating] = useState(false);
  const [pairing, setPairing] = useState(false);
  if (s.phase === 'loading' || s.phase === 'open') return <div className="entry"><p className="muted">Ouverture de KEYGUARD…</p></div>;
  if (s.phase === 'recovery') return <Frame><RecoveryKit /></Frame>;
  if (s.phase === 'totp') return <Frame><Totp /></Frame>;
  if (s.phase === 'locked') return <Frame><Unlock /></Frame>;
  if (pairing) return <Frame><Pair onBack={() => setPairing(false)} /></Frame>;
  return <Frame wide={!creating}>{creating ? <Create onBack={() => setCreating(false)} /> : <Welcome onCreate={() => setCreating(true)} onPair={() => setPairing(true)} />}</Frame>;
}

const Frame = ({ children, wide }: { children: ReactNode; wide?: boolean }) => <div className="entry"><div className={wide ? 'entry-in wide' : 'entry-in'}><div className="brand"><Logo size={34} /><b>KEYGUARD</b></div>{children}</div></div>;

function useSubmit(fn: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true); setError(null);
    // Laisse l'indicateur s'afficher : la dérivation de clé occupe le processeur un instant.
    await new Promise(ok => setTimeout(ok, 30));
    try { await fn(); } catch (x) { setError(errorText(x)); }
    setBusy(false);
  };
  return { busy, error, run };
}

function Pair({ onBack }: { onBack: () => void }) {
  const [code, setCode] = useState('');
  const { busy, error, run } = useSubmit(() => session.pairDevice(code));
  return (
    <form className="stack" onSubmit={e => void run(e)}>
      <h1>Relier cet appareil</h1>
      <p className="lead">Sur l’appareil déjà configuré, ouvrez Paramètres, puis Appareils et synchronisation, et copiez le code d’appairage.</p>
      <Field label="Code d’appairage" error={error} hint="Votre mot de passe maître sera demandé ensuite.">{id => <textarea id={id} className="mono" rows={4} value={code} onChange={e => setCode(e.target.value)} autoComplete="off" spellCheck={false} />}</Field>
      <div className="row"><Button onClick={onBack}>Retour</Button><Button kind="primary" type="submit" busy={busy} disabled={!code.trim()}>Relier</Button></div>
    </form>
  );
}

function Welcome({ onCreate, onPair }: { onCreate: () => void; onPair: () => void }) {
  const demo = useSubmit(() => session.startDemo());
  const restore = async (f: File | undefined) => { if (f) await session.attempt(async () => session.importBackup(await f.text())); };
  return (
    <>
      <h1>Vos mots de passe se renouvellent. Vos accès restent.</h1>
      <p className="lead">KEYGUARD range vos identifiants dans un coffre chiffré et remplace les mots de passe à votre rythme. L’ancien n’est jamais retiré avant que le nouveau ait fait ses preuves.</p>
      <div className="promises">
        <div><Lock size={20} /><h3>Illisible sans vous</h3><p>Tout est chiffré sur cet appareil. Personne, pas même KEYGUARD, ne peut lire votre coffre.</p></div>
        <div><RefreshCw size={20} /><h3>Une réussite se prouve</h3><p>Une rotation n’est réussie qu’après une connexion avec le nouveau mot de passe, ou votre confirmation.</p></div>
      </div>
      <div className="row wrap">
        <Button kind="primary" className="big" busy={demo.busy} onClick={() => void demo.run()}><FlaskConical size={18} />Explorer la démo</Button>
        <Button className="big" onClick={onCreate}>Créer mon coffre<ArrowRight size={18} /></Button>
      </div>
      {demo.error && <p className="error" role="alert">{demo.error}</p>}
      <div className="row wrap links"><Button kind="ghost" onClick={onPair}><MonitorSmartphone size={15} />Relier à un autre appareil</Button>
      <label className="link-file"><Upload size={15} />Restaurer une sauvegarde<input type="file" accept="application/json,.json" onChange={e => { void restore(e.target.files?.[0]); e.target.value = ''; }} /></label></div>
      <p className="fine">Prototype non audité. N’y mettez pas encore vos mots de passe les plus importants.</p>
    </>
  );
}

function Create({ onBack }: { onBack: () => void }) {
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const strong = pw.length >= 12 && levelOf(strengthOf(pw, [name, 'keyguard'])) !== 'weak';
  const { busy, error, run } = useSubmit(() => session.createVault(pw, name.trim()));
  return (
    <form className="stack" onSubmit={e => void run(e)}>
      <h1>Choisissez votre mot de passe maître</h1>
      <p className="lead">C’est le seul à retenir. Une phrase de quatre ou cinq mots sans rapport entre eux fonctionne très bien.</p>
      <Field label="Prénom ou pseudo (facultatif)">{id => <input id={id} value={name} onChange={e => setName(e.target.value)} autoComplete="given-name" />}</Field>
      <Field label="Mot de passe maître" hint="12 caractères au minimum.">{id => <PasswordInput id={id} value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" autoFocus />}</Field>
      <StrengthMeter password={pw} inputs={[name, 'keyguard']} />
      <Field label="Saisissez-le à nouveau" error={again && again !== pw ? 'Les deux saisies sont différentes.' : error}>{id => <PasswordInput id={id} value={again} onChange={e => setAgain(e.target.value)} autoComplete="new-password" />}</Field>
      <Note>KEYGUARD ne connaît pas ce mot de passe et ne peut pas le réinitialiser. L’étape suivante vous donne un code de secours.</Note>
      <div className="row"><Button onClick={onBack}>Retour</Button><Button kind="primary" type="submit" busy={busy} disabled={!strong || again !== pw}>Créer le coffre</Button></div>
    </form>
  );
}

export function CodeCard({ code }: { code: string }) {
  return (
    <>
      <code className="recovery mono">{code.split('-').map((g, i) => <span key={i}>{g}</span>)}</code>
      <div className="row wrap">
        <Button onClick={() => void session.copy(code, 'Code de récupération')}><Copy size={16} />Copier</Button>
        {canDownload && <Button onClick={() => download('keyguard-code-de-recuperation.txt', `KEYGUARD - code de récupération\n\n${code}\n\nÀ conserver hors de cet appareil. Il ouvre votre coffre sans le mot de passe maître.\n`)}><Download size={16} />Télécharger</Button>}
      </div>
    </>
  );
}

function RecoveryKit() {
  const s = useSession();
  const [check, setCheck] = useState('');
  const { busy, error, run } = useSubmit(() => session.finishCreation());
  if (!s.recoveryCode) return null;
  const last = s.recoveryCode.slice(-4);
  return (
    <form className="stack" onSubmit={e => void run(e)}>
      <h1>Votre code de secours</h1>
      <p className="lead">Il ouvre le coffre si vous oubliez le mot de passe maître. Notez-le sur papier ou rangez-le ailleurs que sur cet appareil. Il ne sera plus affiché.</p>
      <CodeCard code={s.recoveryCode} />
      <Field label="Recopiez les 4 derniers caractères pour confirmer" error={error}>{id => <input id={id} className="mono" value={check} maxLength={4} onChange={e => setCheck(e.target.value.toUpperCase())} autoComplete="off" />}</Field>
      <Button kind="primary" type="submit" busy={busy} disabled={check !== last}>Ouvrir mon coffre</Button>
    </form>
  );
}

function Wait({ until }: { until: number }) {
  const now = useNow(500);
  const left = Math.ceil((until - now) / 1000);
  return left > 0 ? <Note tone="warn">Trop d’essais. Nouvel essai possible dans {left} s.</Note> : null;
}

function Unlock() {
  const s = useSession();
  const [mode, setMode] = useState<'master' | 'recovery'>('master');
  const [value, setValue] = useState('');
  const { busy, error, run } = useSubmit(async () => {
    const m: UnlockMethod = mode === 'master' ? { type: 'master', password: value } : { type: 'recovery', code: value };
    await session.unlock(m);
    if (mode === 'recovery') session.toast('warn', 'Ouvert avec le code de récupération. Changez votre mot de passe maître dans Paramètres.');
  });
  const pass = useSubmit(() => session.unlockPasskey());
  const demo = useSubmit(() => session.unlock({ type: 'demo' }));
  if (s.demo) return (
    <div className="stack">
      <h1>Démo verrouillée</h1>
      <p className="lead">Avec un vrai coffre, KEYGUARD demanderait ici votre mot de passe maître.</p>
      {demo.error && <p className="error" role="alert">{demo.error}</p>}
      <div className="row wrap"><Button kind="primary" busy={demo.busy} onClick={() => void demo.run()}>Rouvrir la démo</Button><Button onClick={() => void s.leaveDemo()}>Quitter la démo</Button></div>
    </div>
  );
  return (
    <form className="stack" onSubmit={e => void run(e)}>
      <h1>Bon retour</h1>
      <p className="lead">{mode === 'master' ? 'Saisissez votre mot de passe maître pour ouvrir le coffre.' : 'Saisissez le code de secours noté à la création du coffre.'}</p>
      <Field key={mode} label={mode === 'master' ? 'Mot de passe maître' : 'Code de récupération'} error={error}>
        {id => mode === 'master'
          ? <PasswordInput id={id} value={value} onChange={e => setValue(e.target.value)} autoComplete="current-password" autoFocus />
          : <input id={id} className="mono" value={value} onChange={e => setValue(e.target.value)} autoComplete="off" autoFocus placeholder="XXXX-XXXX-…" />}
      </Field>
      <Wait until={s.blockedUntil} />
      <Button kind="primary" type="submit" busy={busy} disabled={!value}>Déverrouiller</Button>
      {s.hasPasskey && <Button busy={pass.busy} onClick={() => void pass.run()}><Fingerprint size={17} />Utiliser la biométrie</Button>}
      {pass.error && <p className="error" role="alert">{pass.error}</p>}
      <div className="row between wrap">
        <Button kind="ghost" onClick={() => { setMode(mode === 'master' ? 'recovery' : 'master'); setValue(''); }}>{mode === 'master' ? 'Mot de passe oublié ?' : 'Revenir au mot de passe maître'}</Button>
        <Button kind="ghost" onClick={() => void session.attempt(() => session.startDemo())}>Explorer la démo</Button>
      </div>
    </form>
  );
}

function Totp() {
  const s = useSession();
  const [code, setCode] = useState('');
  const { busy, error, run } = useSubmit(() => session.submitTotp(code));
  return (
    <form className="stack" onSubmit={e => void run(e)}>
      <h1>Deuxième vérification</h1>
      <p className="lead">Saisissez le code à 6 chiffres de votre application d’authentification.</p>
      <Field label="Code à 6 chiffres" error={error && 'Code incorrect ou expiré.'} hint="Téléphone perdu ? Revenez en arrière et utilisez votre code de récupération.">
        {id => <input id={id} className="mono otp" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={e => setCode(e.target.value)} autoFocus />}</Field>
      <Wait until={s.blockedUntil} />
      <div className="row"><Button onClick={() => void session.cancelTotp()}>Retour</Button><Button kind="primary" type="submit" busy={busy} disabled={code.replace(/\s/g, '').length !== 6}>Vérifier</Button></div>
    </form>
  );
}
