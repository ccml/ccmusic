import type { Language } from '../i18n/language.service';
import type { ModuleKind } from '../instruments/modular/modular-defs';
import type { DiagramId } from './diagrams';
import type { PanelGroup } from './settings';

/**
 * Manuel utilisateur. Les textes sont dans `public/assets/manuel/<langue>/<chapitre>.json`,
 * hors des fichiers de traduction, et chargés à la demande. Ils suivent la syntaxe de
 * `core/glossary/rich-text.ts` (mots du lexique, liens, noms des commandes).
 */
export type FigureId =
  'timbre-page' | 'partition-page' | 'envelope' | 'filter' | 'signals' | DiagramId;

/** Une explication par réglage, rangée par identifiant ; le reste vient des descripteurs. */
type SettingTexts = Readonly<Record<string, string>>;

/** Une section du panneau analogique. */
export interface SettingsBlock {
  readonly type: 'settings';
  readonly of: PanelGroup;
  readonly text?: string;
  readonly settings: SettingTexts;
}

/** Un module du rack. */
export interface ModuleBlock {
  readonly type: 'module';
  readonly of: ModuleKind;
  readonly text: string;
  readonly settings: SettingTexts;
}

export type Block =
  | SettingsBlock
  | ModuleBlock
  /** `code` : à recopier tel quel, sans mise en forme. */
  | { readonly type: 'text' | 'note' | 'code'; readonly text: string }
  | { readonly type: 'steps' | 'list'; readonly items: readonly string[] }
  | {
      readonly type: 'terms';
      readonly items: readonly { readonly name: string; readonly text: string }[];
    }
  | {
      readonly type: 'figure';
      readonly id: FigureId;
      readonly caption: string;
      /** Légende des repères numérotés de la figure, dans l'ordre. */
      readonly legend?: readonly string[];
    };

export interface ChapterSection {
  /** Ancre dans l'adresse : ne plus la changer une fois publiée. */
  readonly id: string;
  readonly title: string;
  readonly blocks: readonly Block[];
}

export interface Chapter {
  readonly intro: string;
  readonly sections: readonly ChapterSection[];
}

export interface ChapterEntry {
  readonly id: string;
  /** Clé de traduction. */
  readonly title: string;
  /** Langues dans lesquelles le chapitre est écrit ; ailleurs, il s'affiche en français. */
  readonly languages: readonly Language[];
}

/** Chapitres publiés, dans l'ordre du manuel. */
export const CHAPTERS = [
  { id: 'demarrer', title: 'manuel.chapitres.demarrer', languages: ['fr', 'en', 'it'] },
  { id: 'timbre', title: 'manuel.chapitres.timbre', languages: ['fr', 'en', 'it'] },
  { id: 'analogique', title: 'manuel.chapitres.analogique', languages: ['fr', 'en', 'it'] },
  { id: 'modulaire', title: 'manuel.chapitres.modulaire', languages: ['fr', 'en', 'it'] },
  { id: 'looper', title: 'manuel.chapitres.looper', languages: ['fr', 'en', 'it'] },
  { id: 'partition', title: 'manuel.chapitres.partition', languages: ['fr', 'en', 'it'] },
  { id: 'circuler', title: 'manuel.chapitres.circuler', languages: ['fr', 'en', 'it'] },
] as const satisfies readonly ChapterEntry[];

export type ChapterId = (typeof CHAPTERS)[number]['id'];

export const chapterEntry = (id: ChapterId): ChapterEntry => CHAPTERS.find((c) => c.id === id)!;

/** Langue dans laquelle on peut lire le chapitre. */
export const readingLanguage = (entry: ChapterEntry, wanted: Language): Language =>
  entry.languages.includes(wanted) ? wanted : 'fr';

export const chapterUrl = (id: ChapterId, language: Language): string =>
  `assets/manuel/${language}/${id}.json`;
