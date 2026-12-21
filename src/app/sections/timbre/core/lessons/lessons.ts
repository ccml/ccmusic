import { PRESETS } from '../timbre/presets';
import { NEUTRAL_FACTORS, NO_NOISE, TIMBRE_VERSION, Timbre } from '../timbre/timbre';

/** Son proposé par une étape : un clic affiche sa recette et le joue. */
export interface LessonSound {
  readonly id: string;
  readonly label: string;
  readonly timbre: Timbre;
}

/** Étape du parcours « Découvrir » : on écoute, on agit, puis on lit l'explication. */
export interface Lesson {
  readonly id: string;
  readonly title: string;
  /** Textes : « [mots affichés|terme] » renvoie au lexique. */
  readonly intro: string;
  readonly task: string;
  readonly explanation: string;
  /** Timbre à l'ouverture de l'étape. */
  readonly start: Timbre;
  readonly sounds: readonly LessonSound[];
  /** Seul réglage utile à l'étape ; absent s'il suffit d'écouter. */
  readonly edit?: 'bars' | 'envelope' | 'noise';
  /** @param heard sons de l'étape déjà écoutés. */
  isDone(timbre: Timbre, heard: ReadonlySet<string>): boolean;
}

/** En dessous (−34 dB), un partiel ne compte plus : inutile d'exiger zéro. */
const FAINT = 0.02;
/** Au-dessus (−30 dB), un partiel s'entend. */
const AUDIBLE = 0.03;

const preset = (id: string): Timbre => PRESETS.find((p) => p.id === id)!.timbre;

/** Son tenu, sans bruit, aux harmoniques 1, 2, 3… */
const steady = (name: string, levels: readonly number[]): Timbre => ({
  version: TIMBRE_VERSION,
  name,
  partials: levels.map((level, i) => ({ ratio: i + 1, level, factors: NEUTRAL_FACTORS })),
  envelope: { attack: 0.02, decay: 0.2, sustain: 1, release: 0.15 },
  noise: NO_NOISE,
});

const level = (timbre: Timbre, ratio: number): number =>
  timbre.partials.find((p) => p.ratio === ratio)?.level ?? 0;

const heardAll = (sounds: readonly LessonSound[]) => (_: Timbre, heard: ReadonlySet<string>) =>
  sounds.every(({ id }) => heard.has(id));

const COUNT = 8;
const series = (value: (n: number) => number) =>
  Array.from({ length: COUNT }, (_, i) => value(i + 1));

const PURE = steady(
  'Son pur',
  series((n) => (n === 1 ? 1 : 0)),
);
const SERIES = steady(
  'Série complète',
  series((n) => 1 / n),
);
const ODD = steady(
  'Impairs seuls',
  series((n) => (n % 2 ? 1 / n : 0)),
);
/** Partiels presque aussi forts que la fondamentale : on peut se passer d'elle. */
const RICH = steady(
  'Son complet',
  series((n) => 1 / Math.sqrt(n)),
);
const without = (timbre: Timbre, name: string, removed: (ratio: number) => boolean): Timbre => ({
  ...timbre,
  name,
  partials: timbre.partials.map((p) => (removed(p.ratio) ? { ...p, level: 0 } : p)),
});

/** Tous les partiels tiennent autant : seul le réglage global fait durer le son. */
const PIANO: Timbre = {
  ...preset('piano'),
  partials: preset('piano').partials.map((p) => ({
    ...p,
    factors: { ...p.factors, sustain: 1 },
  })),
};
const HELD_PIANO: Timbre = {
  ...PIANO,
  name: 'Piano tenu',
  envelope: { ...preset('orgue').envelope, attack: PIANO.envelope.attack },
};

const withoutNoise = (timbre: Timbre): Timbre => ({
  ...timbre,
  noise: { ...timbre.noise, attackLevel: 0, breathLevel: 0 },
});
/** Souffle grossi, pour qu'on l'entende aussi sur un petit haut-parleur. */
const BREATHY_FLUTE: Timbre = {
  ...preset('flute'),
  noise: { ...preset('flute').noise, breathLevel: 0.1 },
};

const BELL = preset('cloche');
/** Mêmes partiels, aux multiples entiers de la note. */
const ALIGNED_BELL: Timbre = {
  ...BELL,
  name: 'Cloche remise en série',
  partials: BELL.partials.map((p, i) => ({ ...p, ratio: i + 1 })),
};

const INSTRUMENTS: readonly LessonSound[] = [
  { id: 'flute', label: 'timbre.lecons.sons.flute', timbre: preset('flute') },
  { id: 'violon', label: 'timbre.lecons.sons.violon', timbre: preset('violon') },
  { id: 'piano', label: 'timbre.lecons.sons.piano', timbre: preset('piano') },
];
const BELLS: readonly LessonSound[] = [
  { id: 'orgue', label: 'timbre.lecons.sons.orgue', timbre: preset('orgue') },
  { id: 'cloche', label: 'timbre.lecons.sons.cloche', timbre: BELL },
  { id: 'serie', label: 'timbre.lecons.sons.clocheEnSerie', timbre: ALIGNED_BELL },
];

export const LESSONS: readonly Lesson[] = [
  {
    id: 'timbre',
    title: 'timbre.lecons.timbre.titre',
    intro: 'timbre.lecons.timbre.intro',
    task: 'timbre.lecons.timbre.tache',
    explanation: 'timbre.lecons.timbre.explication',
    start: INSTRUMENTS[0].timbre,
    sounds: INSTRUMENTS,
    isDone: heardAll(INSTRUMENTS),
  },
  {
    id: 'partiels',
    title: 'timbre.lecons.partiels.titre',
    intro: 'timbre.lecons.partiels.intro',
    task: 'timbre.lecons.partiels.tache',
    explanation: 'timbre.lecons.partiels.explication',
    start: PURE,
    sounds: [
      { id: 'pur', label: 'timbre.lecons.sons.sonPur', timbre: PURE },
      {
        id: 'riche',
        label: 'timbre.lecons.sons.montrez',
        timbre: { ...SERIES, name: 'Son enrichi' },
      },
    ],
    edit: 'bars',
    isDone: (timbre) => [1, 2, 3, 4].every((n) => level(timbre, n) > AUDIBLE),
  },
  {
    id: 'recette',
    title: 'timbre.lecons.recette.titre',
    intro: 'timbre.lecons.recette.intro',
    task: 'timbre.lecons.recette.tache',
    explanation: 'timbre.lecons.recette.explication',
    start: SERIES,
    sounds: [
      { id: 'serie', label: 'timbre.lecons.sons.serieComplete', timbre: SERIES },
      { id: 'impairs', label: 'timbre.lecons.sons.montrez', timbre: ODD },
      { id: 'clarinette', label: 'timbre.lecons.sons.clarinette', timbre: preset('clarinette') },
    ],
    edit: 'bars',
    isDone: (timbre) =>
      [1, 3, 5].every((n) => level(timbre, n) > AUDIBLE) &&
      [2, 4, 6, 8].every((n) => level(timbre, n) < FAINT),
  },
  {
    id: 'fantome',
    title: 'timbre.lecons.fantome.titre',
    intro: 'timbre.lecons.fantome.intro',
    task: 'timbre.lecons.fantome.tache',
    explanation: 'timbre.lecons.fantome.explication',
    start: RICH,
    sounds: [
      { id: 'complet', label: 'timbre.lecons.sons.sonComplet', timbre: RICH },
      {
        id: 'sans-1',
        label: 'timbre.lecons.sons.montrez',
        timbre: without(RICH, 'Sans fondamentale', (n) => n === 1),
      },
      {
        id: 'pairs',
        label: 'timbre.lecons.sons.pairs',
        timbre: without(RICH, 'Pairs seuls', (n) => n % 2 === 1),
      },
    ],
    edit: 'bars',
    isDone: (timbre) =>
      level(timbre, 1) < FAINT && [2, 3, 4].every((n) => level(timbre, n) > AUDIBLE),
  },
  {
    id: 'temps',
    title: 'timbre.lecons.temps.titre',
    intro: 'timbre.lecons.temps.intro',
    task: 'timbre.lecons.temps.tache',
    explanation: 'timbre.lecons.temps.explication',
    start: PIANO,
    sounds: [
      { id: 'piano', label: 'timbre.lecons.sons.piano', timbre: PIANO },
      { id: 'tenu', label: 'timbre.lecons.sons.montrez', timbre: HELD_PIANO },
      { id: 'orgue', label: 'timbre.lecons.sons.orgue', timbre: preset('orgue') },
    ],
    edit: 'envelope',
    isDone: ({ envelope, noise }) =>
      // Le bruit du piano le distingue de l'orgue, qui tient déjà la note.
      envelope.sustain >= 0.9 && noise.attackLevel === PIANO.noise.attackLevel,
  },
  {
    id: 'bruit',
    title: 'timbre.lecons.bruit.titre',
    intro: 'timbre.lecons.bruit.intro',
    task: 'timbre.lecons.bruit.tache',
    explanation: 'timbre.lecons.bruit.explication',
    start: preset('piano'),
    sounds: [
      { id: 'piano', label: 'timbre.lecons.sons.piano', timbre: preset('piano') },
      {
        id: 'piano-lisse',
        label: 'timbre.lecons.sons.montrez',
        timbre: withoutNoise(preset('piano')),
      },
      { id: 'flute', label: 'timbre.lecons.sons.fluteSoufflee', timbre: BREATHY_FLUTE },
      {
        id: 'flute-lisse',
        label: 'timbre.lecons.sons.fluteSansSouffle',
        timbre: withoutNoise(BREATHY_FLUTE),
      },
    ],
    edit: 'noise',
    isDone: ({ noise }) => noise.attackLevel < 0.005,
  },
  {
    id: 'cloche',
    title: 'timbre.lecons.cloche.titre',
    intro: 'timbre.lecons.cloche.intro',
    task: 'timbre.lecons.cloche.tache',
    explanation: 'timbre.lecons.cloche.explication',
    start: BELLS[0].timbre,
    sounds: BELLS,
    isDone: heardAll(BELLS),
  },
];
