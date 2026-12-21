/**
 * Le manche d'une guitare classique, accordage standard, 19 cases.
 * Fonctions pures : où une hauteur MIDI se trouve sur le manche.
 */

/** Cordes à vide, de la 1re (Mi aigu, en haut du dessin) à la 6e (Mi grave). */
export const CORDES: readonly number[] = [64, 59, 55, 50, 45, 40];
export const NB_CASES = 19;

/** Note la plus grave et la plus aiguë que le manche sait placer (Mi 2 et Si 5). */
export const MIDI_MIN = CORDES[CORDES.length - 1];
export const MIDI_MAX = CORDES[0] + NB_CASES;

/** Une place sur le manche : corde 1 à 6, case 0 (corde à vide) à 19. */
export interface Place {
  corde: number;
  case: number;
}

/** Toutes les places d'une hauteur, de la plus proche du sillet à la plus lointaine. */
export function places(midi: number): Place[] {
  return CORDES
    .map((vide, i) => ({ corde: i + 1, case: midi - vide }))
    .filter(p => p.case >= 0 && p.case <= NB_CASES)
    .sort((a, b) => a.case - b.case);
}

/**
 * La place montrée pendant la lecture : la plus basse sur le manche (la plus proche du sillet).
 * Ce n'est pas un doigté : le site illustre où se trouve la note, il ne dit pas comment la jouer.
 */
export function placeMontree(midi: number): Place | null {
  return places(midi)[0] ?? null;
}

/** 'grave' ou 'aigu' si la hauteur n'a aucune place sur le manche, sinon null. */
export function horsTessiture(midi: number): 'grave' | 'aigu' | null {
  return midi < MIDI_MIN ? 'grave' : midi > MIDI_MAX ? 'aigu' : null;
}
