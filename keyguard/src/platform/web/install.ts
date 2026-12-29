/** Application installable et protection du stockage. Sans effet dans l'extension et dans la page de démonstration. */
import { isExtension } from './extension';

/** `onUpdate` : une autre version vient de s'installer. La page ouverte garde l'ancienne jusqu'à son rechargement. */
export function registerOffline(onUpdate: () => void) {
  if (import.meta.env.MODE !== 'production' || isExtension || !('serviceWorker' in navigator) || window.self !== window.top) return;
  let known = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (known) onUpdate(); known = true; });
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(r => {
    // Un onglet peut rester ouvert des jours : on regarde en y revenant, une fois par heure au plus.
    let last = Date.now();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 3_600_000) { last = Date.now(); r.update().catch(() => undefined); } });
  }).catch(() => undefined); // au pire : pas de mode hors ligne
}

/** Sans cela, un navigateur à court de place peut effacer le coffre. Il reste libre de refuser. */
export async function keepStorage(ask: boolean): Promise<boolean | null> {
  try { return await navigator.storage.persisted() || (ask ? await navigator.storage.persist() : false); } catch { return null; }
}
