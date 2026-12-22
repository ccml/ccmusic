import { describe, expect, it } from 'vitest';
import { DEFAULT_LANGUAGE, LANGUAGE_KEY, isLanguage, storedLanguage } from './language.service';

const storage = (value: string | null) => ({
  getItem: (key: string) => (key === LANGUAGE_KEY ? value : null),
});

describe('langue retenue', () => {
  it("est l'anglais par défaut", () => {
    expect(DEFAULT_LANGUAGE).toBe('en');
    expect(storedLanguage(storage(null))).toBe('en');
    expect(storedLanguage(undefined)).toBe('en');
  });

  it('reprend le choix enregistré', () => {
    expect(storedLanguage(storage('it'))).toBe('it');
    expect(storedLanguage(storage('fr'))).toBe('fr');
  });

  it('ignore une valeur inconnue ou un stockage inaccessible', () => {
    expect(storedLanguage(storage('de'))).toBe('en');
    expect(
      storedLanguage({
        getItem: () => {
          throw new Error('bloqué');
        },
      }),
    ).toBe('en');
  });

  it('reconnaît les trois langues', () => {
    expect(['fr', 'en', 'it'].every(isLanguage)).toBe(true);
    expect(isLanguage('FR')).toBe(false);
  });
});
