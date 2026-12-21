import { describe, expect, it } from 'vitest';
import { letterName, midiName, noteName, octaveOf, parseNote } from './note-names';

describe('noms de notes', () => {
  it('suivent la langue', () => {
    expect(letterName('D', '', 'fr')).toBe('Ré');
    expect(letterName('D', '', 'it')).toBe('Re');
    expect(letterName('D', '', 'en')).toBe('D');
    expect(letterName('G', '#', 'fr')).toBe('Sol♯');
    expect(letterName('B', 'b', 'en')).toBe('B♭');
  });

  it('nomment une note MIDI avec son octave (Do central = 4)', () => {
    expect(octaveOf(60)).toBe(4);
    expect(midiName(60, 'fr')).toBe('Do4');
    expect(midiName(61, 'en')).toBe('C♯4');
    expect(midiName(61, 'it', { flats: true })).toBe('Re♭4');
    expect(midiName(69, 'fr', { octave: false })).toBe('La');
    expect(midiName(21, 'en')).toBe('A0');
  });

  it('lisent les noms internes', () => {
    expect(parseNote('Eb')).toEqual({ letter: 'E', accidental: 'b' });
    expect(parseNote('H')).toBeUndefined();
    expect(noteName('F#', 'fr')).toBe('Fa♯');
    expect(noteName('?', 'fr')).toBe('?');
  });
});
