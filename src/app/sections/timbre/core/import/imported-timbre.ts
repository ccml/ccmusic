import { Message, message } from '../../../../core/i18n/message';
import { AnalysisFailure, NoteAnalysis } from '../dsp/analyze-note';
import { TIMBRE_VERSION, Timbre } from '../timbre/timbre';

const MAX_NAME = 40;

/** D'où vient le son : un fichier choisi ou le micro. */
export type SoundSource = 'file' | 'microphone';

/** Clé de traduction de l'échec d'une analyse. */
export const failureMessage = (source: SoundSource, reason: AnalysisFailure): string =>
  `timbre.import.echec.${source}.${reason}`;

/** Remarque ajoutée quand le son s'arrête avant la fin de la note (clé de traduction). */
export const noReleaseMessage = (source: SoundSource): string =>
  `timbre.import.sansRelachement.${source}`;

/** « Micro 21 h 05 » : l'heure distingue deux enregistrements. */
export function recordingName(date: Date): Message {
  return message('timbre.import.nomMicro', {
    hours: date.getHours(),
    minutes: String(date.getMinutes()).padStart(2, '0'),
  });
}

/**
 * Explique un refus d'ouvrir le micro (nom de l'erreur de getUserMedia).
 * @param forbidden le micro est interdit par la politique du site (en-tête du serveur).
 */
export function microphoneError(name: string | undefined, forbidden: boolean): string {
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return forbidden ? 'timbre.micro.erreur.interdit' : 'timbre.micro.erreur.refuse';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'timbre.micro.erreur.absent';
    case 'NotReadableError':
    case 'AbortError':
      return 'timbre.micro.erreur.occupe';
    default:
      return 'timbre.micro.erreur.autre';
  }
}

/**
 * « Flûte la3.wav » -> « Flûte la3 ».
 * @param fallback nom donné à un fichier sans nom (« .wav »).
 */
export function nameFromFile(fileName: string, fallback: string): string {
  const name = fileName.replace(/\.[^.]+$/, '').trim() || fallback;
  return name.length > MAX_NAME ? `${name.slice(0, MAX_NAME - 1)}…` : name;
}

export function toTimbre(name: string, analysis: Extract<NoteAnalysis, { ok: true }>): Timbre {
  return {
    version: TIMBRE_VERSION,
    name,
    partials: analysis.partials,
    envelope: analysis.envelope,
    noise: analysis.noise,
  };
}

/** Mélange les voies en une seule. */
export function toMono(channels: readonly Float32Array[]): Float32Array {
  const mono = new Float32Array(channels[0]?.length ?? 0);
  for (const channel of channels) {
    for (let i = 0; i < mono.length; i++) {
      mono[i] += channel[i] / channels.length;
    }
  }
  return mono;
}
