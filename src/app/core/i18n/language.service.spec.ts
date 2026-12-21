import { describe, expect, it } from 'vitest';
import { DEFAULT_LANGUAGE, LANGUAGE_KEY, isLanguage, storedLanguage } from './language.service';

const storage = (value: string | null) => ({
  getItem: (key: string) => (key === LANGUAGE_KEY ? value : null),
});

describe('langue retenue', () => {
  it('est le français par défaut', () => {
    expect(DEFAULT_LANGUAGE).toBe('fr');
    expect(storedLanguage(storage(null))).toBe('fr');
    expect(storedLanguage(undefined)).toBe('fr');
  });

  it('reprend le choix enregistré', () => {
    expect(storedLanguage(storage('it'))).toBe('it');
    expect(storedLanguage(storage('en'))).toBe('en');
  });

  it('ignore une valeur inconnue ou un stockage inaccessible', () => {
    expect(storedLanguage(storage('de'))).toBe('fr');
    expect(
      storedLanguage({
        getItem: () => {
          throw new Error('bloqué');
        },
      }),
    ).toBe('fr');
  });

  it('reconnaît les trois langues', () => {
    expect(['fr', 'en', 'it'].every(isLanguage)).toBe(true);
    expect(isLanguage('FR')).toBe(false);
  });
});
