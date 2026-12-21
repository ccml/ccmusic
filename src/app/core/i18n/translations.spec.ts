import { describe, expect, it } from 'vitest';
import en from '../../../../public/i18n/en.json';
import fr from '../../../../public/i18n/fr.json';
import it_ from '../../../../public/i18n/it.json';

type Tree = { [key: string]: string | Tree };

/** Toutes les clés « a.b.c » d'un fichier de traduction. */
function keys(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [prefix + key] : keys(value, `${prefix}${key}.`),
  );
}

describe('fichiers de traduction', () => {
  const reference = keys(fr as Tree).sort();

  it('ont les mêmes clés en français, anglais et italien', () => {
    expect(keys(en as Tree).sort()).toEqual(reference);
    expect(keys(it_ as Tree).sort()).toEqual(reference);
  });

  it("n'ont de texte vide que là où le français en a un (suffixe d'accord majeur…)", () => {
    const lookup = (tree: Tree, key: string) =>
      key.split('.').reduce<string | Tree>((node, k) => (node as Tree)[k], tree) as string;
    const emptyIn = (tree: Tree) => reference.filter((key) => lookup(tree, key).trim() === '');
    const expected = emptyIn(fr as Tree);
    expect(emptyIn(en as Tree)).toEqual(expected);
    expect(emptyIn(it_ as Tree)).toEqual(expected);
  });

  it('gardent les mêmes paramètres {{…}} dans chaque langue', () => {
    const params = (s: string) =>
      (s.match(/\{\{\s*\w+\s*\}\}/g) ?? []).map((p) => p.replace(/\s/g, '')).sort();
    const lookup = (tree: Tree, key: string) =>
      key.split('.').reduce<string | Tree>((node, k) => (node as Tree)[k], tree) as string;
    for (const key of reference) {
      const expected = params(lookup(fr as Tree, key));
      expect(params(lookup(en as Tree, key)), `en: ${key}`).toEqual(expected);
      expect(params(lookup(it_ as Tree, key)), `it: ${key}`).toEqual(expected);
    }
  });
});
