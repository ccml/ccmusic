import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../../public/i18n/en.json';
import fr from '../../../../public/i18n/fr.json';
import italian from '../../../../public/i18n/it.json';
import { parseRichText } from '../glossary/rich-text';
import { LANGUAGES, Language } from '../i18n/language.service';
import { MODULE_KINDS } from '../instruments/modular/modular-defs';
import { SECTIONS } from '../instruments/subtractive/synth-params';
import { Block, CHAPTERS, Chapter, ChapterEntry, chapterUrl, readingLanguage } from './manual';
import { moduleRows, panelRows } from './settings';

const PUBLIC = resolve(process.cwd(), 'public');
const UI: Record<Language, unknown> = { fr, en, it: italian };
const entries: readonly ChapterEntry[] = CHAPTERS;

const read = (entry: ChapterEntry, language: Language): Chapter =>
  JSON.parse(readFileSync(resolve(PUBLIC, chapterUrl(entry.id as never, language)), 'utf8'));

const lookup = (language: Language, key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>((node, k) => (node as Record<string, unknown> | undefined)?.[k], UI[language]);

/** Adresses qu'un chapitre peut citer. */
const LINKS = [
  '/timbre',
  '/synthe/analogique',
  '/synthe/modulaire',
  '/partition',
  '/sons',
  ...entries.map((e) => `/manuel/${e.id}`),
];

const textsOf = (block: Block): readonly string[] => {
  switch (block.type) {
    case 'text':
    case 'note':
      return [block.text];
    case 'code':
      return [];
    case 'settings':
    case 'module':
      return [...(block.text ? [block.text] : []), ...Object.values(block.settings)];
    case 'steps':
    case 'list':
      return block.items;
    case 'terms':
      return block.items.flatMap(({ name, text }) => [name, text]);
    case 'figure':
      return block.legend ?? [];
  }
};

/** Commandes, termes du lexique et adresses cités par un texte : les mêmes dans chaque langue. */
const references = (text: string): readonly string[] =>
  parseRichText(text)
    .flatMap(({ label, link, term }) => [label, link, term])
    .filter((ref) => ref !== undefined)
    .sort();

/** Ce qui doit être pareil d'une langue à l'autre : tout, sauf les mots. */
const shape = (chapter: Chapter) =>
  chapter.sections.map(({ id, blocks }) => ({
    id,
    blocks: blocks.map((block) => ({
      type: block.type,
      figure: block.type === 'figure' ? block.id : undefined,
      settings:
        block.type === 'settings' || block.type === 'module'
          ? [block.of, ...Object.keys(block.settings)]
          : undefined,
      references: textsOf(block).map(references),
    })),
  }));

describe('manuel', () => {
  for (const entry of entries) {
    for (const language of entry.languages) {
      it(`${entry.id} (${language}) : renvois au lexique, commandes et adresses valides`, () => {
        const chapter = read(entry, language);
        const texts = [
          chapter.intro,
          ...chapter.sections.flatMap((s) => s.blocks.flatMap(textsOf)),
        ];
        for (const text of texts) {
          expect(text.trim()).not.toBe('');
          for (const { label, link } of parseRichText(text)) {
            if (label) {
              for (const ui of LANGUAGES) {
                expect(lookup(ui, label), `${ui} : ${label}`).toBeTypeOf('string');
              }
              // Un nom de commande s'écrit d'un bloc : pas de paramètre à remplir.
              expect(lookup('fr', label)).not.toContain('{{');
            }
            if (link) {
              expect(LINKS).toContain(link);
            }
          }
        }
        const ids = chapter.sections.map((s) => s.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids.every((id) => /^[a-z][a-z-]*$/.test(id))).toBe(true);
      });
    }

    it(`${entry.id} : même structure dans chaque langue écrite`, () => {
      const reference = shape(read(entry, 'fr'));
      for (const language of entry.languages) {
        expect(shape(read(entry, language)), language).toEqual(reference);
      }
    });

    it(`${entry.id} : aucune phrase restée en français`, () => {
      const sentences = (chapter: Chapter) => [
        chapter.intro,
        ...chapter.sections.flatMap((s) => [s.title, ...s.blocks.flatMap(textsOf)]),
        ...chapter.sections.flatMap((s) =>
          s.blocks.flatMap((b) => (b.type === 'figure' ? [b.caption] : [])),
        ),
      ];
      const french = sentences(read(entry, 'fr'));
      for (const language of entry.languages.filter((l) => l !== 'fr')) {
        // Trois mots de suite en minuscules : une phrase, pas un nom gravé ni une commande citée.
        const left = sentences(read(entry, language)).filter(
          (text) => french.includes(text) && /[a-zà-ÿ]+ [a-zà-ÿ]+ [a-zà-ÿ]+/.test(text),
        );
        expect(left, language).toEqual([]);
      }
    });

    it(`${entry.id} : titres traduits`, () => {
      for (const ui of LANGUAGES) {
        for (const key of [
          entry.title,
          `seo.manuel.${entry.id}.titre`,
          `seo.manuel.${entry.id}.description`,
        ]) {
          expect(lookup(ui, key), `${ui} : ${key}`).toBeTypeOf('string');
        }
      }
    });
  }

  it('nomme les modules du rack comme le rack, dans chaque langue', () => {
    for (const ui of LANGUAGES) {
      for (const kind of MODULE_KINDS) {
        expect(lookup(ui, `synthe.modules.${kind}.titre`), `${ui} : ${kind}`).toBeTypeOf('string');
      }
    }
  });

  const blocks = (id: string) =>
    read(
      entries.find((e) => e.id === id)!,
      'fr',
    ).sections.flatMap((s) => s.blocks);

  it('explique tous les réglages du synthé analogique, et eux seuls', () => {
    const sheets = blocks('analogique').filter((b) => b.type === 'settings');
    for (const sheet of sheets) {
      expect(Object.keys(sheet.settings).sort(), sheet.of).toEqual(
        panelRows(sheet.of, 'fr')
          .map((r) => r.id)
          .sort(),
      );
    }
    const documented = sheets.flatMap((s) => (s.of === 'vco' ? ['vco1', 'vco2', 'vco3'] : [s.of]));
    expect(documented.sort()).toEqual(SECTIONS.map((s) => s.id).sort());
  });

  it('explique tous les modules du rack et leurs réglages, et eux seuls', () => {
    const sheets = blocks('modulaire').filter((b) => b.type === 'module');
    for (const sheet of sheets) {
      expect(Object.keys(sheet.settings).sort(), sheet.of).toEqual(
        moduleRows(sheet.of, 'fr')
          .map((r) => r.id)
          .sort(),
      );
    }
    expect(sheets.map((s) => s.of).sort()).toEqual([...MODULE_KINDS].sort());
  });

  it('regroupe les réglages numérotés et tire plages et départs des descripteurs', () => {
    expect(moduleRows('mixer', 'fr')[0]).toMatchObject({
      id: 'level',
      label: 'IN 1 – 4',
      initial: '0,80',
    });
    expect(moduleRows('seq', 'fr')[0]).toMatchObject({
      id: 'step',
      label: 'STEP 1 – 8',
      initial: undefined,
    });
    expect(panelRows('vco', 'fr').map((r) => r.initial)).toEqual([
      'SAW / SAW / SQR',
      '0 / 0 / -1',
      '0 ct / 7 ct / 0 ct',
      '0,80 / 0,60 / 0,40',
    ]);
  });

  it('annonce toutes les langues écrites, et elles seules', () => {
    for (const language of LANGUAGES) {
      const folder = resolve(PUBLIC, 'assets/manuel', language);
      const written = existsSync(folder) ? readdirSync(folder).sort() : [];
      const announced = entries.filter((e) => e.languages.includes(language));
      expect(written, language).toEqual(announced.map((e) => `${e.id}.json`).sort());
    }
  });

  it('se lit en français là où il n’est pas traduit', () => {
    const entry: ChapterEntry = { id: 'x', title: '', languages: ['fr', 'it'] };
    expect(readingLanguage(entry, 'it')).toBe('it');
    expect(readingLanguage(entry, 'en')).toBe('fr');
  });
});
