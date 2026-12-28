import { useState } from 'react';
import { readExport, type ImportPreview } from '../../core/import/csv';
import { errorText, plural } from '../messages';
import { session, useOpen } from '../session';
import { Button, Modal, Note } from './kit';

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const { vault, accounts } = useOpen();
  const [p, setP] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const read = async (f: File | undefined) => {
    if (!f) return;
    setError(null); setP(null);
    try { setP(readExport(await f.text(), vault.list('accounts'))); } catch (e) { setError(errorText(e)); }
  };
  const n = p?.accounts.length ?? 0;
  return (
    <Modal title="Importer des mots de passe" onClose={onClose}>
      <div className="stack">
        <p>Exportez vos mots de passe en CSV depuis Chrome, Edge, Firefox, Safari, Bitwarden ou 1Password, puis choisissez le fichier. Il est lu ici, sans être envoyé.</p>
        <label className="btn file-btn">Choisir un fichier CSV<input type="file" accept=".csv,text/csv" onChange={e => void read(e.target.files?.[0])} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        {p && <p><b>{plural(n, 'compte à importer', 'comptes à importer')}</b>{p.duplicates ? `, ${plural(p.duplicates, 'doublon ignoré', 'doublons ignorés')}` : ''}{p.withoutPassword ? `, ${plural(p.withoutPassword, 'ligne sans mot de passe ignorée', 'lignes sans mot de passe ignorées')}` : ''}.</p>}
        <Note tone="warn">Ce fichier contient vos mots de passe en clair. Supprimez-le, corbeille comprise, dès que l’import est terminé.</Note>
      </div>
      <footer><Button onClick={onClose}>Annuler</Button><Button kind="primary" busy={busy} disabled={!n} onClick={async () => {
        setBusy(true);
        const done = await session.attempt(() => accounts.addMany(p!.accounts));
        setBusy(false);
        if (done) { session.toast('good', `${plural(done, 'compte importé', 'comptes importés')}. Pensez à supprimer le fichier CSV.`); onClose(); }
      }}>{n ? `Importer ${plural(n, 'compte', 'comptes')}` : 'Importer'}</Button></footer>
    </Modal>
  );
}
