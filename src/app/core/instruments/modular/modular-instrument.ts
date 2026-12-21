import { signal } from '@angular/core';
import { AdditiveHost } from '../additive-instrument';
import { Instrument, InstrumentState, NoteRequest, Voice } from '../instrument';
import { ModularGraph } from './modular-graph';
import { ModularPatch } from './modular-patch';
import { MidiRuntime } from './modular-runtimes';

const MODULAR_URL = 'worklets/modular-processors.js';
const ADDITIVE_URL = 'worklets/additive-processor.js';
/** Volume du lecteur (~0,26 pour une note de partition) vers la vélocité MIDI → CV (0..1). */
const VELOCITY_PER_VOLUME = 3;
/**
 * Gain de sortie : le rack sort près de 0 dBFS après son limiteur ; ×0,5 le ramène au niveau
 * des autres instruments de la partition (même réglage que le synthé analogique). À l'oreille.
 */
const OUTPUT_LEVEL = 0.5;
/** Marge ajoutée au plus long relâchement des ADSR (échos, réverbération). */
const TAIL_MARGIN = 0.5;
const HOLD_LIMIT = 30;

/** Une note posée sur un canal d'un module MIDI → CV. */
interface Planned {
  readonly midi: number;
  readonly velocity: number;
  readonly start: number;
  end: number;
  cancelled: boolean;
}

/**
 * Un patch du rack modulaire, joué par la partition : son propre `ModularGraph` (modules,
 * câbles, limiteur), les notes entrant par ses modules MIDI → CV, planifiées à l'heure.
 *
 * Les canaux sont attribués ici, pas par MIDI → CV : la partition annonce ses notes jusqu'à
 * 1,2 s d'avance, il faut savoir qu'un canal sera libre, pas seulement qu'il l'est.
 * Une coupure (`cut`) ferme la gate : le son s'éteint avec le relâchement des ADSR du patch.
 */
export class ModularInstrument implements Instrument {
  private readonly _state = signal<InstrumentState>('absent');
  readonly state = this._state.asReadonly();
  readonly strum = 0;
  readonly holdLimit = HOLD_LIMIT;
  private graph: ModularGraph | null = null;
  private master: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private output: GainNode | null = null;
  private silent: GainNode | null = null;
  private connectedTo: AudioNode | null = null;
  private loading: Promise<void> | null = null;
  /** Notes planifiées, par module MIDI → CV puis par canal. */
  private readonly plans = new Map<MidiRuntime, Planned[][]>();
  private readonly tail: number;

  constructor(
    readonly id: string,
    private readonly patch: ModularPatch,
    private readonly host: AdditiveHost,
  ) {
    const releases = patch.modules
      .filter((m) => m.kind === 'adsr')
      .map((m) => m.params['release'] ?? 0);
    this.tail = Math.max(0.05, ...releases) + TAIL_MARGIN;
  }

  load(): void {
    const ctx = this.host.ctx;
    if (this.loading || !ctx) return;
    this._state.set('loading');
    const urls = [MODULAR_URL];
    if (this.patch.modules.some((m) => m.kind === 'additive')) urls.push(ADDITIVE_URL);
    this.loading = Promise.all(urls.map((u) => this.host.loadWorklet(u))).then((loaded) => {
      if (!loaded.every(Boolean)) {
        this._state.set('unavailable');
        return;
      }
      try {
        this.output = new GainNode(ctx, { gain: OUTPUT_LEVEL });
        this.limiter = new DynamicsCompressorNode(ctx, {
          threshold: -6,
          knee: 6,
          ratio: 12,
          attack: 0.003,
          release: 0.15,
        });
        this.master = new GainNode(ctx, { gain: 1 });
        this.master.connect(this.limiter).connect(this.output);
        // ANALOG IN n'a rien à capter ici : une entrée muette.
        this.silent = new GainNode(ctx, { gain: 0 });
        this.graph = new ModularGraph({ ctx, master: this.master, analogBus: this.silent });
        this.graph.sync(this.patch);
        this._state.set('ready');
      } catch (e) {
        console.warn(`[Audio] patch modulaire ${this.id} injouable`, e);
        this._state.set('unavailable');
      }
    });
  }

  ready(): Promise<void> {
    this.load();
    return this.loading ?? Promise.resolve();
  }

  play(ctx: AudioContext, out: AudioNode, note: NoteRequest, ended: () => void): Voice {
    if (this.connectedTo !== out) {
      this.output!.disconnect();
      this.output!.connect(out);
      this.connectedTo = out;
    }
    const velocity = Math.min(1, Math.max(0, note.volume * VELOCITY_PER_VOLUME));
    const placed: { midi: MidiRuntime; channel: number; planned: Planned }[] = [];
    for (const midi of this.graph!.midi()) {
      const planned: Planned = {
        midi: note.midi,
        velocity,
        start: note.start,
        end: note.start + note.duration,
        cancelled: false,
      };
      const channel = this.place(ctx, midi, planned);
      placed.push({ midi, channel, planned });
    }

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
    finish(note.start + note.duration + this.tail);
    const stop = (t: number) => {
      for (const { midi, channel, planned } of placed) this.shorten(midi, channel, planned, t);
      finish(Math.max(t, ctx.currentTime) + this.tail);
    };
    return { cut: stop, release: stop };
  }

  dispose(): void {
    this.graph?.dispose();
    const nodes = [this.master, this.limiter, this.output, this.silent];
    this.graph = this.master = this.limiter = this.output = this.silent = null;
    this.connectedTo = null;
    this.loading = null;
    this.plans.clear();
    this._state.set('absent');
    setTimeout(() => nodes.forEach((n) => n?.disconnect()), 100);
  }

  /**
   * Pose la note sur le canal qui se libère le plus tôt (relâchement compris). Les notes
   * arrivent dans l'ordre de leur début : si le canal est encore pris, la note précédente
   * est écourtée.
   */
  private place(ctx: AudioContext, midi: MidiRuntime, note: Planned): number {
    let plans = this.plans.get(midi);
    if (!plans || plans.length !== midi.channels) {
      plans = Array.from({ length: midi.channels }, () => []);
      this.plans.set(midi, plans);
    }
    const now = ctx.currentTime;
    const freeAt = (channel: Planned[]) => {
      // Oubli des notes éteintes depuis longtemps.
      while (channel.length && channel[0].end + this.tail < now) channel.shift();
      const last = channel.filter((p) => !p.cancelled).at(-1);
      return last ? last.end + this.tail : -Infinity;
    };
    let best = 0;
    let bestAt = Infinity;
    plans.forEach((channel, i) => {
      const at = freeAt(channel);
      if (at < bestAt) {
        best = i;
        bestAt = at;
      }
    });
    const channel = plans[best];
    const last = channel.filter((p) => !p.cancelled).at(-1);
    if (last && last.end > note.start) {
      last.end = Math.max(last.start, note.start);
      midi.clearSchedule(best, note.start);
    }
    channel.push(note);
    midi.scheduleNote(best, note.midi, note.velocity, note.start, note.end);
    return best;
  }

  /** Avance la fin d'une note (ou l'annule si elle n'a pas commencé), puis replanifie la suite. */
  private shorten(midi: MidiRuntime, index: number, note: Planned, t: number): void {
    const channel = this.plans.get(midi)?.[index];
    if (!channel || note.cancelled || t >= note.end) return;
    const from = Math.max(t, note.start);
    if (t <= note.start) note.cancelled = true;
    else note.end = t;
    midi.clearSchedule(index, from);
    for (const p of channel) {
      if (!p.cancelled && p !== note && p.start >= from) {
        midi.scheduleNote(index, p.midi, p.velocity, p.start, p.end);
      }
    }
  }
}
