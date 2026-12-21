import { signal } from '@angular/core';
import { Timbre } from '../../music/timbre/timbre';
import { timbreMessage } from '../../music/timbre/timbre-message';
import { Instrument, InstrumentState, NoteRequest, Voice, midiFrequency } from './instrument';

const WORKLET_URL = 'worklets/additive-processor.js';
/**
 * Gain de sortie : la voix additive sort à ~0,2 × vélocité (VOICE_GAIN du processeur) avant ce
 * gain. Mesuré sur la flûte : ~0,4 en crête pour une note, ~1 pour un accord de quatre notes,
 * l'ordre de grandeur du piano échantillonné. Le limiteur général tient le reste ; l'équilibre
 * fin reste à régler à l'oreille.
 */
const OUTPUT_LEVEL = 1.5;
/** Volume du lecteur (~0,26 pour une note de partition) vers la vélocité du processeur (0..1). */
const VELOCITY_PER_VOLUME = 3;
/** Marge après la fin estimée d'une voix avant de la déclarer éteinte. */
const MARGIN = 0.1;
/** Une note tenue sans fin connue : le timbre peut se maintenir indéfiniment (orgue). */
const HOLD_LIMIT = 30;

/** Ce dont l'instrument a besoin du contexte partagé (voir `AudioContextService`). */
export interface AdditiveHost {
  readonly ctx: AudioContext | undefined;
  loadWorklet(url: string): Promise<boolean>;
}

/**
 * Un timbre de la section Timbre, joué par le vrai moteur additif (`additive-processor.js`) :
 * partiels avec leurs enveloppes, inharmonicité, bruits. Un processeur par instrument, chacun
 * avec son timbre ; polyphonie et vol de voix sont ceux du processeur.
 *
 * Les notes sont planifiées (champ `time`) : le processeur les démarre à la trame exacte.
 */
export class AdditiveInstrument implements Instrument {
  private readonly _state = signal<InstrumentState>('absent');
  readonly state = this._state.asReadonly();
  readonly strum = 0;
  readonly holdLimit = HOLD_LIMIT;
  private node: AudioWorkletNode | null = null;
  private output: GainNode | null = null;
  private connectedTo: AudioNode | null = null;
  private loading: Promise<void> | null = null;
  /** Identifiant de voix pour le processeur : chaque note a le sien. */
  private nextNote = 1;
  /** Relâchement le plus long du timbre : borne la durée de vie d'une voix. */
  private readonly tail: number;

  constructor(
    readonly id: string,
    private readonly timbre: Timbre,
    private readonly host: AdditiveHost,
  ) {
    const message = timbreMessage(timbre);
    this.tail = Math.max(
      message.breath.release,
      ...message.partials.map(p => p.release),
      0.05,
    );
  }

  /** Il faut un contexte (donc un geste) : avant, l'instrument reste « absent ». */
  load(): void {
    const ctx = this.host.ctx;
    if (this.loading || !ctx) return;
    this._state.set('loading');
    this.loading = this.host.loadWorklet(WORKLET_URL).then(ok => {
      if (!ok) {
        this._state.set('unavailable');
        return;
      }
      try {
        const node = new AudioWorkletNode(ctx, 'additive-processor', {
          numberOfInputs: 0,
          outputChannelCount: [1],
        });
        node.port.postMessage(timbreMessage(this.timbre));
        this.output = new GainNode(ctx, { gain: OUTPUT_LEVEL });
        node.connect(this.output);
        this.node = node;
        this._state.set('ready');
      } catch (e) {
        console.warn(`[Audio] timbre ${this.id} injouable`, e);
        this._state.set('unavailable');
      }
    });
  }

  ready(): Promise<void> {
    this.load();
    return this.loading ?? Promise.resolve();
  }

  play(ctx: AudioContext, out: AudioNode, note: NoteRequest, ended: () => void): Voice {
    const node = this.node!;
    if (this.connectedTo !== out) {
      this.output!.disconnect();
      this.output!.connect(out);
      this.connectedTo = out;
    }
    const id = this.nextNote++;
    const velocity = Math.min(1, Math.max(0, note.volume * VELOCITY_PER_VOLUME));
    node.port.postMessage({
      type: 'noteOn', note: id, frequency: midiFrequency(note.midi), velocity, time: note.start,
    });
    node.port.postMessage({ type: 'noteOff', note: id, time: note.start + note.duration });

    // Le processeur ne prévient pas quand une voix se tait : on l'estime d'après le timbre.
    let timer: ReturnType<typeof setTimeout> | null = null;
    let done = false;
    const finish = (at: number) => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        if (done) return;
        done = true;
        ended();
      }, Math.max(0, (at - ctx.currentTime) * 1000));
    };
    finish(note.start + note.duration + this.tail + MARGIN);
    return {
      cut: (t: number) => {
        node.port.postMessage({ type: 'cut', note: id, time: t });
        finish(t + MARGIN);
      },
      release: (t: number) => {
        node.port.postMessage({ type: 'noteOff', note: id, time: t });
        finish(t + this.tail + MARGIN);
      },
    };
  }

  dispose(): void {
    this.node?.port.postMessage({ type: 'panic' });
    const output = this.output;
    const node = this.node;
    this.node = this.output = this.connectedTo = null;
    this.loading = null;
    this._state.set('absent');
    // Le temps de laisser la panique éteindre les voix sans clic.
    setTimeout(() => {
      node?.disconnect();
      output?.disconnect();
    }, 100);
  }
}
