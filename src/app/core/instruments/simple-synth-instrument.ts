import { signal } from '@angular/core';
import { Instrument, NoteRequest, Voice, midiFrequency } from './instrument';

/**
 * Le petit synthétiseur d'origine de MyPianoTool : quelques harmoniques filtrées sous une
 * enveloppe percussive. Toujours prêt : c'est le repli de tous les autres instruments.
 */
export class SimpleSynthInstrument implements Instrument {
  readonly id = 'synthese';
  readonly state = signal('ready' as const).asReadonly();
  readonly strum = 0;
  /** Le son décroît en quelques secondes, comme une corde. */
  readonly holdLimit = 5;

  load(): void {
    /* rien à charger */
  }

  ready(): Promise<void> {
    return Promise.resolve();
  }

  play(ctx: AudioContext, out: AudioNode, note: NoteRequest, ended: () => void): Voice {
    const { start: debut, duration: duree, volume } = note;
    const f = midiFrequency(note.midi);
    const fin = debut + duree;
    const env = ctx.createGain();
    const filtre = ctx.createBiquadFilter();
    filtre.type = 'lowpass';
    filtre.Q.value = 0.7;
    filtre.frequency.setValueAtTime(Math.min(f * 9, 14000), debut);
    filtre.frequency.exponentialRampToValueAtTime(Math.max(f * 2, 400), fin);

    env.gain.setValueAtTime(0.0001, debut);
    env.gain.exponentialRampToValueAtTime(volume, debut + 0.006);
    env.gain.exponentialRampToValueAtTime(volume * 0.4, debut + 0.35);
    env.gain.exponentialRampToValueAtTime(0.0001, fin);

    filtre.connect(env).connect(out);

    const harmoniques: [number, OscillatorType, number][] = [
      [1, 'triangle', 1], [2, 'sine', 0.3], [3, 'sine', 0.1], [1.003, 'sine', 0.25]
    ];
    const oscs = harmoniques.map(([mult, type, gain]) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      // Jamais au-dessus de Nyquist : l'harmonique est simplement omise.
      osc.frequency.value = Math.min(f * mult, ctx.sampleRate / 2 - 1);
      const g = ctx.createGain();
      g.gain.value = f * mult < ctx.sampleRate / 2 ? gain : 0;
      osc.connect(g).connect(filtre);
      osc.start(debut);
      osc.stop(fin + 0.05);
      return osc;
    });

    oscs[0].onended = () => {
      env.disconnect();
      ended();
    };
    return {
      cut: (t: number) => {
        env.gain.cancelScheduledValues(t);
        env.gain.setValueAtTime(Math.max(env.gain.value, 0.0001), t);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
        oscs.forEach(o => { try { o.stop(t + 0.1); } catch { /* déjà arrêté */ } });
      },
      release: (t: number) => {
        env.gain.cancelScheduledValues(t);
        env.gain.setValueAtTime(Math.max(env.gain.value, 0.0001), t);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
        oscs.forEach(o => { try { o.stop(t + 0.2); } catch { /* déjà arrêté */ } });
      }
    };
  }

  dispose(): void {
    /* aucun nœud permanent */
  }
}
