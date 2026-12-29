import { Copy, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { isExtension } from '../../platform/web/extension';
import { ago, errorText } from '../messages';
import { Row } from '../pages/Settings';
import { session, useOpen, useSession } from '../session';
import { RejoinDialog, RekeyDialog } from './rekey';
import { Button, Confirm, Field, Modal, Note, useNow } from './kit';

export function SyncRows({ demo }: { demo: boolean }) {
  const s = useSession();
  const { vault } = useOpen();
  const now = useNow(15_000);
  const [dialog, setDialog] = useState<'on' | 'off' | 'pair' | 'rekey' | 'rejoin' | null>(null);
  const cfg = vault.settings.sync;
  const status = s.sync.state === 'error' ? s.sync.error : s.sync.at ? `À jour ${ago(s.sync.at, now)}` : 'En cours…';
  return (
    <>
      {!cfg ? <Row title="Synchronisation" hint={demo ? 'Disponible avec un vrai coffre, pas dans la démo.' : 'Désactivée : ce coffre n’existe que sur cet appareil. Avec votre propre serveur KEYGUARD, il est partagé entre vos appareils sans que le serveur puisse le lire.'}><Button disabled={demo} onClick={() => setDialog('on')}>Activer</Button></Row>
        : <>
          <Row title="Synchronisation" hint={`${new URL(cfg.url).host}. ${status}`}><Button onClick={() => void s.runSync()}><RefreshCw size={16} />Synchroniser</Button></Row>
          <Row title="Ajouter un appareil" hint="Affiche un code à coller sur l’autre appareil."><Button onClick={() => setDialog('pair')}>Afficher le code</Button></Row>
          <Row title="Relier de nouveau" hint="À faire ici si la clé du coffre a été changée depuis un autre appareil."><Button onClick={() => setDialog('rejoin')}>Relier</Button></Row>
          <Row title="Appareil perdu ou volé" hint="Change la clé du coffre : tous les autres appareils sont exclus, puis vous reliez ceux que vous gardez."><Button onClick={() => setDialog('rekey')}>Exclure</Button></Row>
          <Row title="Arrêter la synchronisation" hint="Efface la copie du serveur. Chaque appareil garde la sienne."><Button onClick={() => setDialog('off')}>Arrêter</Button></Row>
        </>}
      {dialog === 'on' && <EnableDialog onClose={() => setDialog(null)} />}
      {dialog === 'rekey' && <RekeyDialog onClose={() => setDialog(null)} />}
      {dialog === 'rejoin' && <RejoinDialog onClose={() => setDialog(null)} />}
      {dialog === 'off' && <Confirm title="Arrêter la synchronisation ?" action="Arrêter" onClose={() => setDialog(null)} onConfirm={() => s.disableSync()}><p>Le serveur oublie ce coffre. Les changements ne circuleront plus entre vos appareils, qui gardent chacun leur version actuelle.</p></Confirm>}
      {dialog === 'pair' && <Modal title="Code d’appairage" onClose={() => setDialog(null)}>
        <div className="stack"><p>Sur l’autre appareil, choisissez « Relier à un autre appareil » et collez ce code.</p>
          <textarea className="mono code" rows={5} readOnly aria-label="Code d’appairage" value={s.pairingCode()} onFocus={e => e.target.select()} />
          <Note tone="warn">Transmettez-le par un moyen privé. Il donne accès à la copie chiffrée du coffre : le mot de passe maître reste nécessaire pour la lire, mais ce code permet de l’effacer du serveur.</Note></div>
        <footer><Button kind="primary" onClick={() => void session.copy(s.pairingCode(), 'Code d’appairage')}><Copy size={16} />Copier</Button></footer></Modal>}
    </>
  );
}

function EnableDialog({ onClose }: { onClose: () => void }) {
  const [url, setUrl] = useState(isExtension ? '' : location.origin);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title="Activer la synchronisation" onClose={onClose}>
      <form onSubmit={async e => {
        e.preventDefault(); setBusy(true); setError(null);
        try { await session.enableSync(url, key); session.toast('good', 'Synchronisation activée.'); onClose(); } catch (x) { setError(errorText(x)); setBusy(false); }
      }}>
        <div className="stack">
          <p>Vos appareils passent par un serveur, qui ne reçoit que des données déjà chiffrées. Il demande une clé d’enregistrement, que seul son propriétaire peut vous donner.</p>
          <Field label="Adresse du serveur" hint={isExtension ? 'En https://, ou http://localhost pour un essai.' : 'Dans un navigateur, c’est forcément l’adresse qui sert cette page.'}>{id => <input id={id} value={url} readOnly={!isExtension} onChange={e => setUrl(e.target.value)} inputMode="url" />}</Field>
          <Field label="Clé d’enregistrement" hint="Choisie à l’installation du serveur." error={error}>{id => <input id={id} className="mono" value={key} onChange={e => setKey(e.target.value)} autoComplete="off" />}</Field>
        </div>
        <footer><Button onClick={onClose}>Annuler</Button><Button kind="primary" type="submit" busy={busy} disabled={!url || !key}>Activer</Button></footer>
      </form>
    </Modal>
  );
}
