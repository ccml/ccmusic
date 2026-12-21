import { Timbre, parseTimbre } from '../../../music/timbre/timbre';
import { PARAMS, SynthPatch, clampParam } from './synth-params';

/**
 * Patch du synthé analogique tel qu'il est enregistré (bibliothèque « Mes sons ») :
 * réglages et, s'il y en a un, copie du timbre de la source TIMBRE.
 * TypeScript pur : ni Angular, ni DOM, ni Web Audio.
 */
export const SYNTH_PATCH_VERSION = 1;

export interface SynthPatchData {
  readonly version: typeof SYNTH_PATCH_VERSION;
  readonly params: SynthPatch;
  readonly timbre?: Timbre;
}

export function synthPatchData(params: SynthPatch, timbre: Timbre | null): SynthPatchData {
  return {
    version: SYNTH_PATCH_VERSION,
    params: { ...params },
    ...(timbre && { timbre: structuredClone(timbre) }),
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Valide un patch relu ; undefined s'il est inutilisable ou d'une version plus récente.
 * Un réglage absent (ajouté depuis l'enregistrement) prend sa valeur par défaut : c'est
 * la migration des versions à venir tant que le sens des réglages ne change pas.
 */
export function parseSynthPatch(raw: unknown): SynthPatchData | undefined {
  if (!isRecord(raw) || raw['version'] !== SYNTH_PATCH_VERSION || !isRecord(raw['params'])) {
    return undefined;
  }
  const stored = raw['params'];
  const params = Object.fromEntries(
    PARAMS.map((desc) => {
      const v = stored[desc.key];
      return [
        desc.key,
        typeof v === 'number' && Number.isFinite(v) ? clampParam(desc, v) : desc.defaultValue,
      ];
    }),
  ) as SynthPatch;
  const timbre = raw['timbre'] === undefined ? undefined : parseTimbre(raw['timbre']);
  if (raw['timbre'] !== undefined && !timbre) {
    return undefined;
  }
  return { version: SYNTH_PATCH_VERSION, params, ...(timbre && { timbre }) };
}
