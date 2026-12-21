import { PianoAudioService } from './piano-audio.service';

describe('PianoAudioService.rapprocher', () => {
  // Échantillons de guitare : Mi 2 (40) à Si 5 (83).
  it('laisse une note proche des échantillons telle quelle, même hors tessiture', () => {
    expect(PianoAudioService.rapprocher(60, 40, 83)).toBe(60);
    expect(PianoAudioService.rapprocher(38, 40, 83)).toBe(38);
    expect(PianoAudioService.rapprocher(33, 40, 83)).toBe(33);
  });

  it('rapproche d\'octave en octave une note trop lointaine', () => {
    expect(PianoAudioService.rapprocher(21, 40, 83)).toBe(33);
    expect(PianoAudioService.rapprocher(100, 40, 83)).toBe(88);
  });
});
