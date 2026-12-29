import { Copy, Download, Fingerprint, MonitorSmartphone, Smartphone } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { UnlockMethod } from '../../core/crypto/keyring';
import { newTotpSecret, totpUri, verifyTotp } from '../../core/crypto/totp';
import { KeyguardError } from '../../core/errors';
import { levelOf, strengthOf } from '../../core/security/strength';
import type { Settings } from '../../core/types';
import { canDownload, download } from '../../platform/web/browser';
import { isExtension } from '../../platform/web/extension';
import { keepStorage } from '../../platform/web/install';
import { passkeyAvailable, registerPasskey } from '../../platform/web/passkey';
import { date, errorText } from '../messages';
import { session, useOpen, useSession } from '../session';
import { Button, Confirm, Field, Modal, Note, PasswordInput, Segmented, StrengthMeter, Switch } from '../ui/kit';
import { SyncRows } from '../ui/sync';
import { MonitorRows } from '../ui/monitor';
import { FrequencyPicker } from '../ui/schedule';
import { CodeCard } from './Entry';
import { GeneratorControls } from './Generator';

export const Row = ({ title, hint, children }: { title: string; hint?: ReactNode; children?: ReactNode }) =>
  <div className="set-row"><div><b>{title}</b>{hint && <p>{hint}</p>}</div>{children}</div>;
const Group = ({ title, children }: { title: string; children: ReactNode }) => <section className="set"><h2>{title}</h2><div>{children}</div></section>;

type Dialog = 'master' | 'recovery' | 'passkey' | 'totp' | 'totp-off' | 'passkey-off' | 'erase' | 'copy-backup' | null;

export function SettingsPage() {
  const s = useSession();
  const { vault } = useOpen();
  const st = vault.settings;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [bio, setBio] = useState<boolean | null>(null);
  const [profile, setProfile] = useState(st.profile);
  const [backup, setBackup] = useState('');
  const [kept, setKept] = useState<boolean | null>(null);
  useEffect(() => { void passkeyAvailable().then(setBio); void keepStorage(false).then(setKept); }, []);
  const save = (p: (x: Settings) => void) => void session.attempt(() => vault.updateSettings(p));
  const devices = vault.list('devices').sort((a, b) => b.lastSeen - a.lastSeen);
  const demo = s.demo;
  const onlyReal = demo ? 'Disponible avec un vrai coffre, pas dans la démo.' : undefined;

  const system = async (v: boolean) => {
    if (v) {
      const p = 'Notification' in window ? await Notification.requestPermission().catch(() => 'denied') : 'denied';
      if (p !== 'granted') { session.toast('warn', 'Votre navigateur refuse les notifications pour cette page.'); return; }
    }
    save(x => { x.notifications.system = v; });
  };
  const makeBackup = () => session.attempt(async () => {
    const text = await session.exportBackup();
    await vault.mutate(tx => tx.event('backup_exported'));
    setBackup(text); setDialog('copy-backup');
  });

  return (
    <div className="page narrow">
      <h1>Paramètres</h1>
      <Group title="Profil">
        <form className="stack" onSubmit={e => { e.preventDefault(); save(x => { x.profile = profile; }); session.toast('good', 'Profil enregistré.'); }}>
          <Field label="Nom affiché">{id => <input id={id} value={profile.name} onChange={e => setProfile({ ...profile, name: e.target.value })} autoComplete="off" />}</Field>
          <Field label="E-mail" hint="Chiffré dans le coffre. Aucun compte en ligne n’est créé.">{id => <input id={id} type="email" value={profile.email} onChange={e => setProfile({ ...profile, email: e.target.value })} autoComplete="off" />}</Field>
          <Button type="submit" disabled={profile.name === st.profile.name && profile.email === st.profile.email}>Enregistrer</Button>
        </form>
      </Group>

      <Group title="Apparence">
        <Row title="Thème"><Segmented label="Thème" value={st.theme} onChange={t => { session.setTheme(t); save(x => { x.theme = t; }); }} options={[['dark', 'Sombre'], ['light', 'Clair'], ['system', 'Système']]} /></Row>
      </Group>

      <Group title="Accès au coffre">
        <Row title="Verrouillage automatique" hint="Après une période sans activité."><select aria-label="Verrouillage automatique" value={st.autoLockMinutes} onChange={e => save(x => { x.autoLockMinutes = Number(e.target.value); })}>{[1, 5, 15, 30, 60].map(m => <option key={m} value={m}>{m} min</option>)}</select></Row>
        <Row title="Vider le presse-papiers" hint="Après la copie d’un mot de passe."><select aria-label="Vider le presse-papiers" value={st.clipboardClearSeconds} onChange={e => save(x => { x.clipboardClearSeconds = Number(e.target.value); })}>{[15, 30, 60].map(m => <option key={m} value={m}>{m} s</option>)}<option value={0}>Jamais</option></select></Row>
        <Row title="Mot de passe maître" hint={onlyReal}><Button disabled={demo} onClick={() => setDialog('master')}>Changer</Button></Row>
        <Row title="Code de récupération" hint={onlyReal ?? 'En créer un nouveau rend l’ancien inutilisable.'}><Button disabled={demo} onClick={() => setDialog('recovery')}>Renouveler</Button></Row>
        <Row title="Biométrie" hint={onlyReal ?? (bio === false && !vault.header.wraps.passkey ? 'Aucun capteur compatible détecté sur cet appareil.' : 'Empreinte, visage ou code de l’appareil pour déverrouiller.')}>
          {vault.header.wraps.passkey ? <Button onClick={() => setDialog('passkey-off')}>Désactiver</Button> : <Button disabled={demo || !bio} onClick={() => setDialog('passkey')}><Fingerprint size={16} />Activer</Button>}</Row>
        <Row title="Authentification à deux facteurs" hint={onlyReal ?? 'Demande un code temporaire à l’ouverture de l’application. Ne protège pas une copie volée du coffre : seul le mot de passe maître le fait.'}>
          {st.totpSecret ? <Button onClick={() => setDialog('totp-off')}>Désactiver</Button> : <Button disabled={demo} onClick={() => setDialog('totp')}><Smartphone size={16} />Configurer</Button>}</Row>
      </Group>

      <Group title="Règles de rotation">
        <Row title="Fréquence par défaut" hint="Proposée aux nouveaux comptes."><FrequencyPicker label="Fréquence par défaut" days={st.rotation.defaultDays} onChange={d => save(x => { x.rotation.defaultDays = d; })} /></Row>
        <Row title="Lancer automatiquement à l’échéance" hint="Sinon, KEYGUARD vous prévient et attend."><Switch label="Lancer automatiquement" checked={st.rotation.autoRun} onChange={v => save(x => { x.rotation.autoRun = v; })} /></Row>
        <Row title="Garder les anciens mots de passe" hint="Après une rotation confirmée, l’ancien reste dans la fiche du compte."><Switch label="Garder les anciens" checked={st.rotation.keepHistory} onChange={v => save(x => { x.rotation.keepHistory = v; })} /></Row>
        <details><summary>Format des mots de passe créés par rotation</summary><GeneratorControls min={14} value={st.rotation.generator} onChange={g => save(x => { x.rotation.generator = g; })} /></details>
      </Group>

      <Group title="Surveillance des fuites"><MonitorRows Row={Row} /></Group>

      <Group title="Notifications">
        <Row title="Rotations réussies"><Switch label="Rotations réussies" checked={st.notifications.rotationSuccess} onChange={v => save(x => { x.notifications.rotationSuccess = v; })} /></Row>
        <Row title="Fuites et essais de déverrouillage"><Switch label="Fuites et essais de déverrouillage" checked={st.notifications.security} onChange={v => save(x => { x.notifications.security = v; })} /></Row>
        <Row title="Notifications du système" hint="Sans nom de service, quand KEYGUARD est en arrière-plan."><Switch label="Notifications du système" checked={st.notifications.system} onChange={v => void system(v)} /></Row>
        <Row title="Échecs et vérifications en attente" hint="Toujours actives : elles protègent vos accès."><Switch label="Échecs et vérifications" checked disabled onChange={() => undefined} /></Row>
      </Group>

      <Group title="Appareils et synchronisation">
        {devices.map(d => <Row key={d.id} title={d.label + (d.id === s.deviceId ? ' (cet appareil)' : '')} hint={`Première ouverture le ${date(d.firstSeen)}, dernière le ${date(d.lastSeen)}`}>
          {d.id === s.deviceId ? <MonitorSmartphone size={18} /> : <Button onClick={() => void session.attempt(() => vault.mutate(tx => tx.delete('devices', d.id)))}>Retirer de la liste</Button>}</Row>)}
        <SyncRows demo={demo} />
        {!demo && kept !== null && !isExtension && <Row title="Protection du stockage" hint={kept ? 'Le navigateur s’est engagé à ne pas effacer ce coffre pour gagner de la place.' : 'Le navigateur peut effacer ce coffre s’il manque de place. Installer l’application ou l’ajouter aux favoris aide à l’obtenir. Gardez une sauvegarde.'}>{kept ? <span className="level strong">Active</span> : <Button onClick={() => void keepStorage(true).then(setKept)}>Demander</Button>}</Row>}
        <Row title="Sauvegarde chiffrée" hint={onlyReal ?? 'Un fichier illisible sans votre mot de passe maître. Il sert aussi à passer sur un autre appareil. Attention : une sauvegarde ancienne contient d’anciens mots de passe.'}><Button disabled={demo} onClick={() => void makeBackup()}><Download size={16} />Exporter</Button></Row>
        {!demo && <Row title="Effacer ce coffre" hint={st.sync ? 'Supprime les données de cet appareil. Le serveur et les autres appareils gardent les leurs.' : 'Supprime toutes les données de cet appareil.'}><Button kind="danger" onClick={() => setDialog('erase')}>Effacer</Button></Row>}
      </Group>
      <p className="fine">KEYGUARD {__VERSION__}. Aucun audit de sécurité indépendant n’a encore eu lieu.</p>

      {dialog === 'master' && <MasterDialog onClose={() => setDialog(null)} />}
      {dialog === 'recovery' && <RecoveryDialog onClose={() => setDialog(null)} />}
      {dialog === 'passkey' && <Prove title="Activer la biométrie" action="Continuer" onClose={() => setDialog(null)} run={async proof => {
        await vault.prove(proof);
        await vault.enablePasskey(proof, await registerPasskey(st.profile.name || 'KEYGUARD'));
        session.toast('good', 'Biométrie activée pour ce coffre.');
      }}><p>Votre empreinte ou votre visage ne quitte pas l’appareil. Le mot de passe maître reste utilisable.</p></Prove>}
      {dialog === 'passkey-off' && <Confirm title="Désactiver la biométrie ?" action="Désactiver" onClose={() => setDialog(null)} onConfirm={() => vault.disablePasskey()}><p>Vous ouvrirez le coffre avec le mot de passe maître. Vous pourrez aussi supprimer la clé d’accès KEYGUARD dans les réglages de votre appareil.</p></Confirm>}
      {dialog === 'totp' && <TotpDialog onClose={() => setDialog(null)} />}
      {dialog === 'totp-off' && <Prove title="Désactiver la 2FA" action="Désactiver" onClose={() => setDialog(null)} run={async proof => {
        await vault.prove(proof);
        await vault.mutate(tx => { const x = tx.get('settings', 'settings'); x.totpSecret = null; tx.put('settings', x); tx.event('totp_disabled'); });
      }}><p>Le code à 6 chiffres ne sera plus demandé.</p></Prove>}
      {dialog === 'copy-backup' && <Modal title="Sauvegarde prête" onClose={() => { setDialog(null); setBackup(''); }}>
        <div className="stack"><p>Le contenu est chiffré. Sans votre mot de passe maître ou votre code de récupération, il est inutilisable, y compris pour vous.</p></div>
        <footer><Button onClick={() => void session.copy(backup, 'Sauvegarde')}><Copy size={16} />Copier le texte</Button>{canDownload && <Button kind="primary" onClick={() => download(`keyguard-${new Date().toLocaleDateString('sv')}.json`, backup)}><Download size={16} />Télécharger</Button>}</footer></Modal>}
      {dialog === 'erase' && <Confirm title="Effacer ce coffre ?" action="Tout effacer" danger typed="EFFACER" onClose={() => setDialog(null)} onConfirm={() => session.eraseVault()}>
        <Note tone="bad">Tous les mots de passe de cet appareil seront perdus. Exportez d’abord une sauvegarde si vous en avez encore besoin.</Note></Confirm>}
    </div>
  );
}

export function Prove({ title, action, children, run, onClose, extra = true }: { title: string; action: string; children?: ReactNode; run: (p: UnlockMethod) => Promise<unknown>; onClose: () => void; extra?: boolean }) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={async e => {
        e.preventDefault(); setBusy(true); setError(null);
        try { if ((await run({ type: 'master', password: pw })) !== 'keep-open') onClose(); }
        catch (x) { setError(x instanceof KeyguardError && x.code === 'bad_credentials' ? 'Mot de passe maître incorrect.' : errorText(x)); setBusy(false); }
      }}>
        <div className="stack">{children}<Field label="Mot de passe maître actuel" error={error}>{id => <PasswordInput id={id} value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" autoFocus />}</Field></div>
        <footer><Button onClick={onClose}>Annuler</Button><Button kind="primary" type="submit" busy={busy} disabled={!pw || !extra}>{action}</Button></footer>
      </form>
    </Modal>
  );
}

function MasterDialog({ onClose }: { onClose: () => void }) {
  const { vault } = useOpen();
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const ok = next.length >= 12 && levelOf(strengthOf(next, ['keyguard'])) !== 'weak' && next === again;
  const fields = <>
    <Field label="Nouveau mot de passe maître" hint="12 caractères au minimum.">{id => <PasswordInput id={id} value={next} onChange={e => setNext(e.target.value)} autoComplete="new-password" />}</Field>
    <StrengthMeter password={next} inputs={['keyguard']} />
    <Field label="Saisissez-le à nouveau" error={again && again !== next ? 'Les deux saisies sont différentes.' : null}>{id => <PasswordInput id={id} value={again} onChange={e => setAgain(e.target.value)} autoComplete="new-password" />}</Field>
  </>;
  const done = () => session.toast('good', 'Mot de passe maître changé. Les anciennes sauvegardes gardent l’ancien.');
  const swap = <Button kind="ghost" onClick={() => setRecovery(!recovery)}>{recovery ? 'J’ai le mot de passe actuel' : 'J’ai oublié le mot de passe actuel'}</Button>;
  if (!recovery) return <Prove title="Changer le mot de passe maître" action="Changer" extra={ok} onClose={onClose} run={async p => { await vault.changeMaster(p, next); done(); }}>{fields}{swap}</Prove>;
  return (
    <Modal title="Changer le mot de passe maître" onClose={onClose}>
      <div className="stack">{fields}{swap}<Field label="Code de récupération">{id => <input id={id} className="mono" value={code} onChange={e => setCode(e.target.value)} autoComplete="off" />}</Field></div>
      <footer><Button onClick={onClose}>Annuler</Button><Button kind="primary" disabled={!ok || !code} onClick={async () => { if (await session.attempt(async () => { await vault.changeMaster({ type: 'recovery', code }, next); return true; })) { done(); onClose(); } }}>Changer</Button></footer>
    </Modal>
  );
}

function RecoveryDialog({ onClose }: { onClose: () => void }) {
  const { vault } = useOpen();
  const [code, setCode] = useState<string | null>(null);
  if (code) return <Modal title="Nouveau code de récupération" onClose={onClose}><div className="stack"><p>Notez-le maintenant, il ne sera plus affiché. L’ancien ne fonctionne plus sur ce coffre.</p><CodeCard code={code} /></div><footer><Button kind="primary" onClick={onClose}>Je l’ai noté</Button></footer></Modal>;
  return <Prove title="Renouveler le code de récupération" action="Créer un nouveau code" onClose={onClose} run={async p => { setCode(await vault.renewRecovery(p)); return 'keep-open'; }} />;
}
function TotpDialog({ onClose }: { onClose: () => void }) {
  const { vault } = useOpen();
  const [secret] = useState(newTotpSecret);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const cells = useMemo(() => {
    const q = qrcode(0, 'M'); q.addData(totpUri(secret, vault.settings.profile.email || 'coffre')); q.make();
    const n = q.getModuleCount(); let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { n, d };
  }, [secret, vault]);
  return (
    <Modal title="Configurer la 2FA" onClose={onClose}>
      <form onSubmit={async e => {
        e.preventDefault();
        if (!(await verifyTotp(secret, code, Date.now()))) { setError('Code incorrect. Vérifiez l’heure de votre téléphone.'); return; }
        await session.attempt(() => vault.mutate(tx => { const x = tx.get('settings', 'settings'); x.totpSecret = secret; tx.put('settings', x); tx.event('totp_enabled'); }));
        session.toast('good', '2FA activée.'); onClose();
      }}>
        <div className="stack">
          <p>Scannez ce code avec une application d’authentification, puis saisissez le code affiché.</p>
          <svg className="qr" viewBox={`-3 -3 ${cells.n + 6} ${cells.n + 6}`} role="img" aria-label="QR code de configuration"><rect x="-3" y="-3" width="100%" height="100%" fill="#fff" /><path d={cells.d} fill="#000" /></svg>
          <Field label="Ou saisissez cette clé">{id => <input id={id} className="mono" readOnly value={secret} onFocus={e => e.target.select()} />}</Field>
          <Field label="Code à 6 chiffres" error={error}>{id => <input id={id} className="mono" inputMode="numeric" maxLength={7} value={code} onChange={e => setCode(e.target.value)} autoComplete="one-time-code" />}</Field>
        </div>
        <footer><Button onClick={onClose}>Annuler</Button><Button kind="primary" type="submit" disabled={code.replace(/\s/g, '').length !== 6}>Activer</Button></footer>
      </form>
    </Modal>
  );
}
