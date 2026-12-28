import { useSyncExternalStore } from 'react';

const IDS = ['dashboard', 'vault', 'rotation', 'generator', 'security', 'preferences'] as const;
export type Page = (typeof IDS)[number];
interface NavState { page: Page; account: string | null; rotating: string | null; draftPassword: string | null }

const fromHash = (): Page => IDS.find(p => `#${p}` === location.hash) ?? 'dashboard';
let state: NavState = { page: fromHash(), account: null, rotating: null, draftPassword: null };
const listeners = new Set<() => void>();
const set = (p: Partial<NavState>) => { state = { ...state, ...p }; for (const l of listeners) l(); };
addEventListener('hashchange', () => set({ page: fromHash(), rotating: null }));

export const nav = {
  current: () => state,
  go: (page: Page) => { location.hash = page; },
  account: (id: string | null) => { set({ account: id, rotating: null }); if (id) location.hash = 'vault'; },
  rotate: (id: string | null) => set({ rotating: id }),
  /** Passe un mot de passe généré au formulaire d'ajout, en mémoire seulement. */
  draft: (p: string | null) => { set({ draftPassword: p }); if (p) location.hash = 'vault'; },
};
export const useNav = () => useSyncExternalStore(f => { listeners.add(f); return () => { listeners.delete(f); }; }, () => state);
