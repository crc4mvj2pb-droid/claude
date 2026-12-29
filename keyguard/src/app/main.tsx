import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { registerOffline } from '../platform/web/install';
import { session } from './session';
import { Boundary, Stop } from './ui/boundary';
import './styles.css';

const root = createRoot(document.getElementById('root')!);
// Hors HTTPS, le navigateur retire les fonctions de chiffrement : mieux vaut le dire que d'échouer plus loin.
if (!globalThis.crypto?.subtle || !globalThis.indexedDB) root.render(<Stop title="KEYGUARD ne peut pas s’ouvrir ici"><p className="lead">Le chiffrement du navigateur est indisponible. Ouvrez KEYGUARD à une adresse en https, dans une version récente de Chrome, Edge, Firefox ou Safari.</p></Stop>);
else {
  root.render(<StrictMode><Boundary><App /></Boundary></StrictMode>);
  void session.boot();
  registerOffline(() => session.updateFound());
}
