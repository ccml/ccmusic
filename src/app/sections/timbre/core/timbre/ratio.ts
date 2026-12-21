import { numberFormat } from '../../../../core/i18n/number-format';
import { Partial, Timbre, clamp, withPartial } from './timbre';

/** Fréquence d'un partiel, en multiple de la note. */
export const MIN_RATIO = 0.1;
export const MAX_RATIO = 64;

const FULL = { maximumFractionDigits: 3, useGrouping: false } as const;
const SHORT = { maximumFractionDigits: 1, useGrouping: false } as const;
const PRECISE = { maximumFractionDigits: 2, useGrouping: false } as const;
/** Au-delà, les décimales se chevaucheraient sous les barres. */
const MAX_PRECISE_LABELS = 12;

export const formatRatio = (ratio: number, locale: string): string =>
  numberFormat(locale, FULL).format(ratio);

/** Nombre affiché sous une barre, raccourci quand elles sont nombreuses. */
export const ratioLabel = (ratio: number, count: number, locale: string): string =>
  numberFormat(locale, count > MAX_PRECISE_LABELS ? SHORT : PRECISE).format(ratio);

/** Lit « 2,5 », « 2.5 » ou « ×2,5 » ; undefined si ce n'est pas une fréquence. */
export function parseRatio(text: string): number | undefined {
  const cleaned = text.replace(/[×x\s]/gi, '').replace(',', '.');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(cleaned)) {
    return undefined;
  }
  const value = Number(cleaned);
  return value > 0 ? limitRatio(value) : undefined;
}

/** Borne et arrondit : 0,1 ajouté dix fois doit donner 1 tout rond. */
export const limitRatio = (value: number): number =>
  Math.round(clamp(value, MIN_RATIO, MAX_RATIO) * 1000) / 1000;

/** Sans arrondi : annuler une saisie doit rendre la fréquence exacte (× 2,0007 au piano). */
export function withRatio(timbre: Timbre, index: number, ratio: number): Timbre {
  const partial: Partial | undefined = timbre.partials[index];
  return partial
    ? withPartial(timbre, index, { ...partial, ratio: clamp(ratio, MIN_RATIO, MAX_RATIO) })
    : timbre;
}

/** Largeur d'un chiffre, en fraction de la taille du texte (chiffres à chasse fixe). */
const DIGIT_EM = 0.62;

/** Largeur estimée d'un nombre sous les barres, en pixels. */
export const labelWidth = (label: string, fontSize: number): number =>
  label.length * fontSize * DIGIT_EM;

/**
 * Montre un nombre sur `step` sous les barres, le plus petit pas qui évite tout
 * chevauchement : chaque nombre est centré sous sa barre, de largeur `slot`.
 */
export function labelStep(widths: readonly number[], slot: number, gap = 4): number {
  for (let step = 1; step < widths.length; step *= 2) {
    let fits = true;
    for (let i = step; i < widths.length && fits; i += step) {
      fits = (widths[i] + widths[i - step]) / 2 + gap <= slot * step;
    }
    if (fits) {
      return step;
    }
  }
  return Math.max(1, widths.length);
}
