import { CORDES, MIDI_MAX, MIDI_MIN, horsTessiture, placeMontree, places } from './manche';

describe('Manche de guitare', () => {
  it('accordage standard, Mi 2 à Si 5', () => {
    expect([...CORDES]).toEqual([64, 59, 55, 50, 45, 40]);
    expect(MIDI_MIN).toBe(40);
    expect(MIDI_MAX).toBe(83);
  });

  it('Mi 4 a cinq places, la plus basse est la 1re corde à vide', () => {
    expect(places(64)).toEqual([
      { corde: 1, case: 0 }, { corde: 2, case: 5 }, { corde: 3, case: 9 },
      { corde: 4, case: 14 }, { corde: 5, case: 19 }
    ]);
    expect(placeMontree(64)).toEqual({ corde: 1, case: 0 });
  });

  it('Do 3 se montre 5e corde case 3, Sol 3 sur la 3e corde à vide', () => {
    expect(placeMontree(48)).toEqual({ corde: 5, case: 3 });
    expect(placeMontree(55)).toEqual({ corde: 3, case: 0 });
  });

  it('les extrêmes n\'ont qu\'une place', () => {
    expect(places(40)).toEqual([{ corde: 6, case: 0 }]);
    expect(places(83)).toEqual([{ corde: 1, case: 19 }]);
  });

  it('hors tessiture : aucune place, et le côté', () => {
    expect(places(38)).toEqual([]);
    expect(placeMontree(38)).toBeNull();
    expect(horsTessiture(38)).toBe('grave');
    expect(horsTessiture(84)).toBe('aigu');
    expect(horsTessiture(60)).toBeNull();
  });
});
