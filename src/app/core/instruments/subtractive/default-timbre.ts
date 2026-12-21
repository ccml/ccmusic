import {
  NEUTRAL_FACTORS,
  NO_NOISE,
  TIMBRE_VERSION,
  Timbre,
} from '../../../music/timbre/timbre';

/**
 * Timbre joué par le synthé tant qu'on n'en a pas choisi un dans « Mes sons » : douze
 * harmoniques en 1/n (une dent de scie douce), enveloppe d'orgue — l'enveloppe du synthé
 * (ADSR du rack, AMP ENV du panneau) fait le reste.
 */
export const DEFAULT_TIMBRE: Timbre = {
  version: TIMBRE_VERSION,
  name: 'Additive',
  partials: Array.from({ length: 12 }, (_, i) => ({
    ratio: i + 1,
    level: 1 / (i + 1),
    factors: NEUTRAL_FACTORS,
  })),
  envelope: { attack: 0.002, decay: 0.3, sustain: 1, release: 0.05 },
  noise: NO_NOISE,
};
