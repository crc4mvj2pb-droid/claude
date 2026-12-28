/** Exclure un appareil perdu, et relier de nouveau ceux que l'on garde. */
import { Copy } from 'lucide-react';
import { useState } from 'react';
import { Prove } from '../pages/Settings';
import { session, useOpen, useSession } from '../session';
import { plural } from '../messages';
import { Button, Field, Modal, Note } from './kit';
import { CodeCard } from '../pages/Entry';

export function RekeyDialog({ onClose }: { onClose: () => void }) {
  return (
    <Prove title="Exclure un appareil perdu" action="Changer la clé du coffre" onClose={onClose} run={p => session.rekey(p.type === 'master' ? p.password : '')}>
      <p>Tout le coffre est rechiffré avec une nouvelle clé, et l’accès au serveur change. Les autres appareils ne reçoivent plus rien.</p>
      <ul className="plain-steps dots">
        <li>Les appareils que vous gardez devront être reliés de nouveau.</li>
        <li>Un nouveau code de récupération remplace l’ancien.</li>
        <li>La biométrie sera à réactiver sur cet appareil.</li>
      </ul>
      <Note tone="warn">L’appareil perdu garde la copie chiffrée qu’il avait déjà. Si quelqu’un peut l’ouvrir, renouvelez aussi vos mots de passe.</Note>
    </Prove>
  );
}

/** Affiché dès que la clé a changé, même si la réponse du serveur n'est arrivée qu'à l'ouverture suivante. */
export function RekeyDone() {
  const s = useSession();
  const { vault } = useOpen();
  const [step, setStep] = useState<'code' | 'next'>('code');
  const ids = vault.list('accounts').filter(a => !a.deletedAt && a.rotation.state === 'idle').map(a => a.id);
  const close = () => { s.newRecoveryCode = null; s.refresh(); };
  if (step === 'code') return <Modal title="Nouveau code de récupération" onClose={() => setStep('next')}><div className="stack"><Note tone="good">La clé du coffre a changé. Le serveur l’a confirmé.</Note><p>Notez ce code maintenant, il ne sera plus affiché. L’ancien n’ouvre plus que les anciennes copies.</p><CodeCard code={s.newRecoveryCode!} /></div><footer><Button kind="primary" onClick={() => setStep('next')}>Je l’ai noté</Button></footer></Modal>;
  return (
    <Modal title="Appareils gardés et mots de passe" onClose={close}>
      <div className="stack">
        <p>Sur chaque appareil que vous gardez, ouvrez Paramètres, « Relier de nouveau », et collez ce code.</p>
        <textarea className="mono code" rows={5} readOnly aria-label="Code d’appairage" value={s.pairingCode()} onFocus={e => e.target.select()} />
        <div className="row"><Button onClick={() => void s.copy(s.pairingCode(), 'Code d’appairage')}><Copy size={16} />Copier</Button></div>
        {ids.length > 0 && <Note tone="warn">Si l’appareil perdu a pu être ouvert, ses mots de passe sont connus. Vous pouvez ajouter {plural(ids.length, 'compte', 'comptes')} à la prochaine rotation.</Note>}
      </div>
      <footer><Button onClick={close}>Terminer</Button>{ids.length > 0 && <Button kind="primary" onClick={() => { void s.joinNextCycle(ids); close(); }}>Ajouter tout à la prochaine rotation</Button>}</footer>
    </Modal>
  );
}

export function RejoinDialog({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState('');
  return (
    <Prove title="Relier de nouveau cet appareil" action="Relier" extra={!!code.trim()} onClose={onClose} run={async p => { await session.rejoin(code, p); session.toast('good', 'Appareil relié. Vos changements locaux ont été conservés.'); }}>
      <p>Utile quand la clé du coffre a été changée depuis un autre appareil. Rien de ce qui est sur celui-ci n’est perdu.</p>
      <Field label="Code d’appairage" hint="Affiché par l’appareil qui a changé la clé.">{id => <textarea id={id} className="mono code" rows={4} value={code} onChange={e => setCode(e.target.value)} />}</Field>
    </Prove>
  );
}
