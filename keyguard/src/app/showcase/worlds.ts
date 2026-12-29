/** Couleurs et disposition de l'accueil, partagées entre la page et la scène 3D. */
export interface World { bg: string; body: string }
export const WORLDS: World[] = [{ bg: '#1c4ded', body: '#0a2fd6' }, { bg: '#cf3217', body: '#d62304' }, { bg: '#08734a', body: '#058a52' }];
/** Place de chaque touche : horizontale et verticale (en part de l'écran), profondeur, taille. Le bas est laissé au texte. */
export const CAPS = [
  [-.8, .62, 0, 1], [-.5, .6, -1.5, .9], [-.93, .12, 1, 1.05], [-.62, .02, -.6, .8], [-.31, .74, .8, .8], [-.27, .02, 2.2, .95], [-.45, -.13, .4, .8],
  [.3, .66, -1, .85], [.53, .44, 1.2, 1.1], [.82, .7, -.5, .85], [.66, .02, -1.6, .8], [.92, .16, .8, 1], [.26, -.1, 2.4, .8], [.5, -.26, .2, .95],
] as const;
/** Même chose quand la place est étroite : les touches encadrent le mot au lieu de le couvrir. */
export const CAPS_TIGHT = [
  [-.86, .6, .2, .62], [-.6, .82, -.6, .6], [-.36, .78, .4, .5], [-.84, -.42, .5, .66], [-.56, -.5, -.4, .52], [-.8, -.84, -.2, .55], [-.5, -.86, .6, .58],
  [.35, .82, -.4, .55], [.6, .76, .5, .62], [.88, .62, -.3, .58], [.58, -.44, -.5, .52], [.86, -.46, .4, .64], [.52, -.84, .4, .56], [.8, -.85, -.2, .6],
] as const;
export const CAP_COUNT = CAPS.length;
