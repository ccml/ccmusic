import { signal } from '@angular/core';
import { AdditiveHost } from '../additive-instrument';
import { Instrument, InstrumentState, NoteRequest, Voice } from '../instrument';
import { SubtractiveSynth } from './subtractive-synth';
import { SynthPatchData } from './synth-patch-format';

const ADDITIVE_URL = 'worklets/additive-processor.js';
/** Volume du lecteur (~0,26 pour une note de partition) vers la vélocité du synthé (0..1). */
const VELOCITY_PER_VOLUME = 3;
/**
 * Gain de sortie : le synthé sort près de 0 dBFS après son limiteur (~0,8 en crête mesurés sur
 * la basse) ; ×0,5 le ramène au niveau du piano et des timbres dans la partition. À régler à
 * l'oreille.
 */
const OUTPUT_LEVEL = 0.5;
/** Le patch peut tenir indéfiniment (SUSTAIN) : borne d'une note sans fin connue. */
const HOLD_LIMIT = 30;

/**
 * Un patch du synthé analogique, joué par la partition : son propre `SubtractiveSynth`
 * (graphe, LFO, limiteur, source TIMBRE), des voix planifiées à l'heure de chaque note.
 */
export class SubtractiveInstrument implements Instrument {
  private readonly _state = signal<InstrumentState>('absent');
  readonly state = this._state.asReadonly();
  readonly strum = 0;
  readonly holdLimit = HOLD_LIMIT;
  private synth: SubtractiveSynth | null = null;
  private output: GainNode | null = null;
  private connectedTo: AudioNode | null = null;
  private loading: Promise<void> | null = null;

  constructor(
    readonly id: string,
    private readonly data: SynthPatchData,
    private readonly host: AdditiveHost,
  ) {}

  load(): void {
    const ctx = this.host.ctx;
    if (this.loading || !ctx) return;
    this._state.set('loading');
    // Le moteur additif n'est utile qu'à la source TIMBRE ; sans lui, les VCO jouent seuls.
    const additive =
      this.data.params['timbre.level'] > 0
        ? this.host.loadWorklet(ADDITIVE_URL)
        : Promise.resolve(false);
    this.loading = additive.then((ok) => {
      try {
        this.output = new GainNode(ctx, { gain: OUTPUT_LEVEL });
        const synth = new SubtractiveSynth(ctx, this.output, () => ok);
        synth.setTimbre(this.data.timbre ?? null);
        synth.apply(this.data.params, true);
        this.synth = synth;
        this._state.set('ready');
      } catch (e) {
        console.warn(`[Audio] patch ${this.id} injouable`, e);
        this._state.set('unavailable');
      }
    });
  }

  ready(): Promise<void> {
    this.load();
    return this.loading ?? Promise.resolve();
  }

  play(_ctx: AudioContext, out: AudioNode, note: NoteRequest, ended: () => void): Voice {
    const synth = this.synth!;
    if (this.connectedTo !== out) {
      this.output!.disconnect();
      this.output!.connect(out);
      this.connectedTo = out;
    }
    const params = this.data.params;
    const velocity = Math.min(1, Math.max(0, note.volume * VELOCITY_PER_VOLUME));
    const voice = synth.voice(note.midi, velocity, params, () => ended(), note.start);
    voice.release(params, false, note.start + note.duration);
    return {
      cut: (t: number) => voice.release(params, true, t),
      release: (t: number) => voice.release(params, false, t),
    };
  }

  dispose(): void {
    this.synth?.dispose();
    const output = this.output;
    this.synth = this.output = this.connectedTo = null;
    this.loading = null;
    this._state.set('absent');
    setTimeout(() => output?.disconnect(), 100);
  }
}
