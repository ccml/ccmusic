/**
 * Noms des notes selon la langue de l'interface. Fonctions pures, sans Angular.
 *
 * La notation interne reste en lettres anglaises (C, D, E…) et en numéros MIDI ;
 * seul l'affichage change : solfège en français (Do, Ré, Mi…) et en italien
 * (Do, Re, Mi…), lettres en anglais.
 */

export type NoteLanguage = 'fr' | 'en' | 'it';
export type Letter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
/** '#' dièse, 'b' bémol, 'x' double dièse, 'bb' double bémol, 'n' bécarre. */
export type Accidental = '' | '#' | 'b' | 'x' | 'bb' | 'n';

const SYLLABLES: Record<NoteLanguage, Record<Letter, string>> = {
  fr: { C: 'Do', D: 'Ré', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' },
  it: { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' },
  en: { C: 'C', D: 'D', E: 'E', F: 'F', G: 'G', A: 'A', B: 'B' },
};

const SIGNS: Record<Accidental, string> = { '': '', '#': '♯', b: '♭', x: '𝄪', bb: '𝄫', n: '♮' };

/** Les douze demi-tons, épelés en dièses (pour les touches noires sans contexte tonal). */
const SHARP_SPELLING: readonly [Letter, Accidental][] = [
  ['C', ''],
  ['C', '#'],
  ['D', ''],
  ['D', '#'],
  ['E', ''],
  ['F', ''],
  ['F', '#'],
  ['G', ''],
  ['G', '#'],
  ['A', ''],
  ['A', '#'],
  ['B', ''],
];
const FLAT_SPELLING: readonly [Letter, Accidental][] = [
  ['C', ''],
  ['D', 'b'],
  ['D', ''],
  ['E', 'b'],
  ['E', ''],
  ['F', ''],
  ['G', 'b'],
  ['G', ''],
  ['A', 'b'],
  ['A', ''],
  ['B', 'b'],
  ['B', ''],
];

/** Nom d'une note écrite (lettre + altération) : « Ré♯ », « Re♯ », « D♯ ». */
export function letterName(letter: Letter, accidental: Accidental, lang: NoteLanguage): string {
  return SYLLABLES[lang][letter] + SIGNS[accidental];
}

/**
 * Octave affichée d'une note MIDI. Convention scientifique (Do central = C4 = MIDI 60) dans
 * les trois langues : c'est celle des sources reprises (MyPianoTool, ccsynth).
 */
export const octaveOf = (midi: number): number => Math.floor(midi / 12) - 1;

/** Nom d'une note MIDI, sans contexte tonal : « Do♯4 », « C♯4 » ; `flats` épelle en bémols. */
export function midiName(
  midi: number,
  lang: NoteLanguage,
  options: { octave?: boolean; flats?: boolean } = {},
): string {
  const pc = ((Math.round(midi) % 12) + 12) % 12;
  const [letter, accidental] = (options.flats ? FLAT_SPELLING : SHARP_SPELLING)[pc];
  const name = letterName(letter, accidental, lang);
  return options.octave === false ? name : `${name}${octaveOf(Math.round(midi))}`;
}

/** Lettre anglaise et altération d'un nom interne comme « C# », « Eb », « F ». */
export function parseNote(note: string): { letter: Letter; accidental: Accidental } | undefined {
  const match = /^([A-G])(#|b|x|bb|n)?$/.exec(note.trim());
  if (!match) return undefined;
  return { letter: match[1] as Letter, accidental: (match[2] ?? '') as Accidental };
}

/** Nom affiché d'une note interne (« C# » → « Do♯ » / « C♯ » / « Do♯ »). */
export function noteName(note: string, lang: NoteLanguage): string {
  const parsed = parseNote(note);
  return parsed ? letterName(parsed.letter, parsed.accidental, lang) : note;
}
