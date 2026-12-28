/** Application installable et protection du stockage. Sans effet dans l'extension et dans la page de démonstration. */
import { isExtension } from './extension';

export function registerOffline() {
  if (import.meta.env.MODE !== 'production' || isExtension || !('serviceWorker' in navigator) || window.self !== window.top) return;
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => undefined); // au pire : pas de mode hors ligne
}

/** Sans cela, un navigateur à court de place peut effacer le coffre. Il reste libre de refuser. */
export async function keepStorage(ask: boolean): Promise<boolean | null> {
  try { return await navigator.storage.persisted() || (ask ? await navigator.storage.persist() : false); } catch { return null; }
}
