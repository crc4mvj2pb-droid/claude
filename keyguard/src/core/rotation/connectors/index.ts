import type { AutomaticConnector } from '../connector';
import { grafanaBase, grafanaConnector } from './grafana';
import { matrixBase, matrixConnector } from './matrix';
import { nextcloudBase, nextcloudConnector } from './nextcloud';

/** Connecteurs réels, chacun éprouvé contre un vrai serveur. `base` : null si l'adresse n'est pas sûre. */
export const REAL_CONNECTORS: { id: string; label: string; hint: string; base: (url: string) => string | null; make: () => AutomaticConnector }[] = [
  { id: 'nextcloud', label: 'Nextcloud', hint: 'Indiquez l’adresse de votre instance.', base: nextcloudBase, make: nextcloudConnector },
  { id: 'matrix', label: 'Matrix', hint: 'Indiquez l’adresse du serveur (homeserver), pas celle d’Element.', base: matrixBase, make: matrixConnector },
  { id: 'grafana', label: 'Grafana', hint: 'Indiquez l’adresse de votre instance.', base: grafanaBase, make: grafanaConnector },
];
export const realConnector = (id: string | undefined) => REAL_CONNECTORS.find(c => c.id === id);
