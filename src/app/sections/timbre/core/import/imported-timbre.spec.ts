import { describe, expect, it } from 'vitest';
import { noteName } from '../dsp/waveform';
import { NEUTRAL_FACTORS, NO_NOISE, parseTimbre } from '../timbre/timbre';
import fr from '../../../../../../public/i18n/fr.json';
import {
  failureMessage,
  microphoneError,
  nameFromFile,
  recordingName,
  toMono,
  toTimbre,
} from './imported-timbre';

describe('import d’un son', () => {
  it('nomme le timbre d’après le fichier', () => {
    expect(nameFromFile('Flûte la3.wav', 'Son importé')).toBe('Flûte la3');
    expect(nameFromFile('.wav', 'Son importé')).toBe('Son importé');
    expect(nameFromFile(`${'a'.repeat(80)}.mp3`, '')).toHaveLength(40);
  });

  it('nomme un enregistrement d’après l’heure', () => {
    expect(recordingName(new Date(2026, 11, 20, 21, 5)).params).toEqual({
      hours: 21,
      minutes: '05',
    });
    expect(recordingName(new Date(2026, 11, 20, 9, 30)).params).toEqual({
      hours: 9,
      minutes: '30',
    });
  });

  it('ne parle pas de fichier pour un enregistrement', () => {
    const texts = fr.timbre.import.echec.microphone;
    for (const reason of ['silence', 'too-short', 'no-pitch'] as const) {
      expect(failureMessage('microphone', reason)).toBe(`timbre.import.echec.microphone.${reason}`);
      expect(texts[reason]).not.toMatch(/fichier/);
    }
  });

  it('explique pourquoi le micro ne s’ouvre pas', () => {
    expect(microphoneError('NotAllowedError', false)).toBe('timbre.micro.erreur.refuse');
    expect(microphoneError('NotAllowedError', true)).toBe('timbre.micro.erreur.interdit');
    expect(microphoneError('NotFoundError', false)).toBe('timbre.micro.erreur.absent');
    expect(microphoneError(undefined, false)).toBe('timbre.micro.erreur.autre');
  });

  it('nomme la note la plus proche', () => {
    expect(noteName(440)).toBe('A4');
    expect(noteName(259)).toBe('C4');
  });

  it('mélange les voies', () => {
    const mono = toMono([Float32Array.of(1, 0), Float32Array.of(0, -1)]);
    expect([...mono]).toEqual([0.5, -0.5]);
  });

  it('produit un timbre que le stockage accepte', () => {
    const timbre = toTimbre('Essai', {
      ok: true,
      frequency: 220,
      partials: [{ ratio: 1, level: 1, factors: NEUTRAL_FACTORS }],
      envelope: { attack: 0.01, decay: 1, sustain: 0, release: 0.2 },
      noise: { ...NO_NOISE, breathLevel: 0.02 },
      releaseMeasured: true,
      start: 0,
      end: 48000,
      held: 1,
    });
    expect(parseTimbre(timbre)).toEqual(timbre);
  });
});
