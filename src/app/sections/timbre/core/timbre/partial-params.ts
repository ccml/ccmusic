import { numberFormat } from '../../../../core/i18n/number-format';
import { FLOOR_DB, formatLevel, heightToLevel, levelToHeight } from '../dsp/levels';
import { EnvelopeFactors, MAX_TIME_FACTOR, Partial, clamp } from './timbre';

/** Réglage propre à chaque partiel, affiché et modifié sous forme de barres. */
/** Ce qu'il faut pour écrire une valeur : la langue, et le mot pour « muet ». */
export interface ValueFormat {
  readonly locale: string;
  readonly muted: string;
}

export interface PartialParam {
  readonly id: 'level' | keyof EnvelopeFactors;
  readonly label: string;
  readonly hint: string;
  /** Position d'où partent les barres : 0 = bas, 0,5 = milieu (×1). */
  readonly origin: 0 | 0.5;
  /** Nombre d'intervalles du quadrillage. */
  readonly divisions: number;
  /** Pas du clavier (flèches, puis Page ↑/↓), en position. */
  readonly step: number;
  readonly pageStep: number;
  /** Position de la barre, 0..1. */
  position(partial: Partial): number;
  withPosition(partial: Partial, position: number): Partial;
  text(partial: Partial, format: ValueFormat): string;
}

const FACTOR = { maximumSignificantDigits: 2 } as const;
const OCTAVES = 2 * Math.log2(MAX_TIME_FACTOR);

function timeParam(id: 'attack' | 'decay' | 'release'): PartialParam {
  return {
    id,
    label: `timbre.reglages.${id}.nom`,
    hint: `timbre.reglages.${id}.aide`,
    origin: 0.5,
    divisions: OCTAVES,
    step: 1 / (4 * OCTAVES),
    pageStep: 1 / OCTAVES,
    position: ({ factors }) => 0.5 + Math.log2(factors[id]) / OCTAVES,
    withPosition: (partial, position) => {
      const factor = Math.pow(2, (clamp(position, 0, 1) - 0.5) * OCTAVES);
      // Arrondi : revenir au milieu doit redonner exactement × 1.
      return withFactor(partial, id, Math.round(factor * 1e4) / 1e4);
    },
    text: ({ factors }, { locale }) => `× ${numberFormat(locale, FACTOR).format(factors[id])}`,
  };
}

const withFactor = (partial: Partial, key: keyof EnvelopeFactors, value: number): Partial => ({
  ...partial,
  factors: { ...partial.factors, [key]: value },
});

const DB_STEP = 1 / -FLOOR_DB;

export const PARTIAL_PARAMS: readonly PartialParam[] = [
  {
    id: 'level',
    label: 'timbre.reglages.level.nom',
    hint: 'timbre.reglages.level.aide',
    origin: 0,
    divisions: -FLOOR_DB / 20,
    step: DB_STEP,
    pageStep: 6 * DB_STEP,
    position: ({ level }) => levelToHeight(level),
    // Sous un demi-décibel du plancher, le partiel est franchement muet.
    withPosition: (partial, position) => ({
      ...partial,
      level: position < DB_STEP / 2 ? 0 : heightToLevel(position),
    }),
    text: ({ level }, { muted }) => formatLevel(level, muted),
  },
  timeParam('attack'),
  timeParam('decay'),
  {
    id: 'sustain',
    label: 'timbre.reglages.sustain.nom',
    hint: 'timbre.reglages.sustain.aide',
    origin: 0,
    divisions: 4,
    step: 0.01,
    pageStep: 0.1,
    position: ({ factors }) => factors.sustain,
    withPosition: (partial, position) =>
      withFactor(partial, 'sustain', Math.round(clamp(position, 0, 1) * 100) / 100),
    text: ({ factors }, { locale }) =>
      numberFormat(locale, { style: 'percent' }).format(Math.round(factors.sustain * 100) / 100),
  },
  timeParam('release'),
];
