import { Timbre, parseTimbre } from '../../music/timbre/timbre';
import { SynthPatchData, parseSynthPatch } from '../instruments/subtractive/synth-patch-format';
import { ModularPatch, parsePatch, serializePatch } from '../instruments/modular/modular-patch';

/**
 * Bibliothèque de sons : ce qu'une section fabrique et qu'une autre peut jouer.
 * TypeScript pur : ni Angular, ni DOM, ni Web Audio.
 */

/** Sortes de sons : un timbre (section Timbre), un patch du synthé analogique ou du rack. */
export type SoundKind = 'timbre' | 'synth' | 'modular';
export const SOUND_KINDS: readonly SoundKind[] = ['timbre', 'synth', 'modular'];

/** Version de l'enveloppe d'un son (pas de son contenu, qui a la sienne : `TIMBRE_VERSION`…). */
export const SOUND_VERSION = 1;

export interface Sound {
  readonly id: string;
  readonly kind: SoundKind;
  readonly name: string;
  /** Le son lui-même, dans le format de sa sorte (un `Timbre` pour 'timbre'). */
  readonly data: unknown;
  readonly version: typeof SOUND_VERSION;
  /** Millisecondes depuis l'époque Unix. */
  readonly updatedAt: number;
}

/** Fichier d'export : un son, ou toute la bibliothèque. */
export interface SoundFile {
  readonly app: 'ccmusic';
  readonly type: 'sons';
  readonly version: typeof SOUND_VERSION;
  readonly sounds: readonly Sound[];
}

export const MAX_NAME = 80;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Valide le contenu d'un son de la sorte donnée ; undefined s'il est inutilisable. */
export function parseSoundData(kind: SoundKind, data: unknown): unknown {
  switch (kind) {
    case 'timbre':
      return parseTimbre(data);
    case 'synth':
      return parseSynthPatch(data);
    case 'modular': {
      // Enregistré avec sa version (`serializePatch`) ; un rack vide ne joue rien.
      const patch = parsePatch(data);
      return patch?.modules.length ? serializePatch(patch) : undefined;
    }
  }
}

/**
 * Remonte un son enregistré par une version antérieure de CCMusic, puis le valide
 * (y compris son contenu) ; undefined s'il est inutilisable.
 */
export function migrateSound(stored: unknown): Sound | undefined {
  if (!isRecord(stored)) return undefined;
  // Version 1 : format actuel. Les suivantes s'ajouteront ici, de proche en proche.
  const { id, kind, name, data, version, updatedAt } = stored;
  if (
    version !== SOUND_VERSION ||
    typeof id !== 'string' || !id ||
    !SOUND_KINDS.includes(kind as SoundKind) ||
    typeof name !== 'string' ||
    typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)
  ) {
    return undefined;
  }
  const parsed = parseSoundData(kind as SoundKind, data);
  if (parsed === undefined) return undefined;
  return {
    id, kind: kind as SoundKind, name: name.slice(0, MAX_NAME), data: parsed,
    version: SOUND_VERSION, updatedAt,
  };
}

/** Un nouveau son, d'identifiant neuf. */
export function newSound(kind: SoundKind, name: string, data: unknown, now = Date.now()): Sound {
  return {
    id: newSoundId(), kind, name: name.trim().slice(0, MAX_NAME) || '—', data,
    version: SOUND_VERSION, updatedAt: now,
  };
}

export function newSoundId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `son-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const timbreOf = (sound: Sound): Timbre | undefined =>
  sound.kind === 'timbre' ? (sound.data as Timbre) : undefined;

/** Fichier d'export (JSON) de quelques sons. */
export function exportSounds(sounds: readonly Sound[]): string {
  const file: SoundFile = { app: 'ccmusic', type: 'sons', version: SOUND_VERSION, sounds };
  return JSON.stringify(file, null, 2);
}

/**
 * Relit un fichier d'export : les sons valides, et le nombre de ceux écartés.
 * Lève une erreur si ce n'est pas un fichier de sons CCMusic.
 */
export function importSounds(text: string): { sounds: Sound[]; rejected: number } {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('json');
  }
  if (!isRecord(file) || file['app'] !== 'ccmusic' || file['type'] !== 'sons'
    || !Array.isArray(file['sounds'])) {
    throw new Error('format');
  }
  if (typeof file['version'] !== 'number' || file['version'] > SOUND_VERSION) {
    throw new Error('version');
  }
  const sounds = (file['sounds'] as unknown[]).map(migrateSound);
  const valid = sounds.filter((s): s is Sound => !!s);
  return { sounds: valid, rejected: sounds.length - valid.length };
}

/** Le patch d'un son de sorte 'synth' ; undefined pour une autre sorte. */
export function synthPatchOf(sound: Sound): SynthPatchData | undefined {
  return sound.kind === 'synth' ? (sound.data as SynthPatchData) : undefined;
}

/** Le patch d'un son de sorte 'modular' ; undefined pour une autre sorte. */
export function modularPatchOf(sound: Sound): ModularPatch | undefined {
  return sound.kind === 'modular' ? (parsePatch(sound.data) ?? undefined) : undefined;
}
