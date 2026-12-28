let clearTimer: ReturnType<typeof setTimeout> | undefined;

/** Copie puis efface. L'effacement est « au mieux » : le navigateur l'autorise seulement si l'onglet a le focus. */
export async function copySecret(text: string, clearAfterSeconds: number): Promise<void> {
  await navigator.clipboard.writeText(text);
  clearTimeout(clearTimer);
  if (clearAfterSeconds > 0) {
    const clear = () => navigator.clipboard.writeText('').catch(() => window.addEventListener('focus', () => void clear(), { once: true }));
    clearTimer = setTimeout(() => void clear(), clearAfterSeconds * 1000);
  }
}

/** Un seul onglet ouvre le coffre à la fois : deux copies en mémoire finiraient par s'écraser. */
export async function acquireTabLock(): Promise<(() => void) | null> {
  if (!navigator.locks) return () => {};
  try {
    return await new Promise<(() => void) | null>((ok, ko) => {
      navigator.locks.request('keyguard-vault', { ifAvailable: true }, lock => {
        if (!lock) { ok(null); return; }
        return new Promise<void>(release => ok(release));
      }).catch(ko);
    });
  } catch { return () => {}; }
}

/** Une page intégrée dans un cadre isolé ne peut pas télécharger : on ne propose alors que la copie. */
export const canDownload = window.self === window.top;

export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /Windows/.test(ua) ? 'Windows' : /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Appareil';
  const b = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navigateur';
  return `${b} sur ${os}`;
}

/** Préférences non sensibles, lisibles coffre fermé. Le stockage local peut être indisponible. */
export const prefs = {
  get(k: string): string | null { try { return localStorage.getItem(`keyguard.${k}`); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(`keyguard.${k}`, v); } catch { /* ignoré */ } },
};
