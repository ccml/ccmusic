import { describe, expect, it } from 'vitest';
import { parseRichText } from './rich-text';

describe('texte enrichi', () => {
  it('distingue mots du lexique, liens et noms de commandes', () => {
    expect(parseRichText('Un [timbre|timbre], {timbre.ui.micro} et [vos sons|/sons].')).toEqual([
      { text: 'Un ' },
      { text: 'timbre', term: 'timbre' },
      { text: ', ' },
      { text: '', label: 'timbre.ui.micro' },
      { text: ' et ' },
      { text: 'vos sons', link: '/sons' },
      { text: '.' },
    ]);
  });

  it('refuse un terme inconnu', () => {
    expect(() => parseRichText('[mot|inconnu]')).toThrow();
    expect(() => parseRichText('[mot]')).toThrow();
  });
});
