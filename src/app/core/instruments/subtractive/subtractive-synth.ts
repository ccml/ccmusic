import { Timbre } from '../../../music/timbre/timbre';
import { timbreMessage } from '../../../music/timbre/timbre-message';
import { DEFAULT_TIMBRE } from './default-timbre';
import { LFO_DESTINATIONS, LFO_WAVEFORMS, ParamKey, SynthPatch } from './synth-params';
import {
  GlobalGraph,
  TimbreSlot,
  TimbreSource,
  Voice,
  applyLfoWaveform,
  createRampDownWave,
} from './voice';

/** Excursion max du LFO sur la hauteur (cents). */
const LFO_PITCH_RANGE = 200;
/** Excursion max du LFO sur la coupure (cents). */
const LFO_FILTER_RANGE = 2400;
/**
 * Atténuation du bus de voix pour garder de la marge en polyphonie (-6 dB) :
 * une voix seule sort au niveau d'une voix du modulaire à 3 dB près, les
 * accords sont tenus par le limiteur.
 */
const MIX_HEADROOM = 0.6;
/**
 * Processeurs additifs de la source TIMBRE, prêtés aux voix : plus que de voix tenues, pour
 * qu'une note nouvelle ne coupe pas le relâchement d'une autre.
 */
const TIMBRE_SLOTS = 24;

/**
 * Un synthé analogique (3 VCO, source TIMBRE, VCF, 2 ADSR, LFO) : le graphe commun à ses
 * voix et l'application du patch. Instanciable plusieurs fois sur le même contexte : l'écran
 * du synthé en a un (`SynthEngine`), chaque instrument de partition le sien.
 */
export class SubtractiveSynth {
  readonly graph: GlobalGraph;
  private readonly limiter: DynamicsCompressorNode;
  private applied?: SynthPatch;
  private modWheel = 0;
  private slots: TimbreSlot[] = [];
  private centsToVolts?: GainNode;
  private timbre: Timbre = DEFAULT_TIMBRE;
  private timbreTail = 0.05;

  /**
   * @param additiveReady le processeur additif est-il chargé ? (sinon : pas de source TIMBRE)
   */
  constructor(
    ctx: AudioContext,
    output: AudioNode,
    private readonly additiveReady: () => boolean,
  ) {
    const mix = new GainNode(ctx, { gain: MIX_HEADROOM });
    const tremolo = new GainNode(ctx, { gain: 1 });
    const master = new GainNode(ctx, { gain: 0 });
    // Limiteur rapide : un accord de 16 voix ne doit pas dépasser 0 dBFS.
    this.limiter = new DynamicsCompressorNode(ctx, {
      threshold: -6,
      knee: 3,
      ratio: 20,
      attack: 0,
      release: 0.15,
    });
    mix.connect(tremolo).connect(master).connect(this.limiter).connect(output);

    const lfo = new OscillatorNode(ctx, { frequency: 5 });
    const lfoToPitch = new GainNode(ctx, { gain: 0 });
    const lfoToFilter = new GainNode(ctx, { gain: 0 });
    const lfoToAmp = new GainNode(ctx, { gain: 0 });
    lfo.connect(lfoToPitch);
    lfo.connect(lfoToFilter);
    lfo.connect(lfoToAmp).connect(tremolo.gain);
    lfo.start();

    const bend = new ConstantSourceNode(ctx, { offset: 0 });
    bend.start();

    this.graph = {
      ctx,
      mix,
      tremolo,
      master,
      lfo,
      lfoToPitch,
      lfoToFilter,
      lfoToAmp,
      bend,
      rampDownWave: createRampDownWave(ctx),
    };
  }

  get patch(): SynthPatch | undefined {
    return this.applied;
  }

  /** Nouvelle voix ; la source TIMBRE n'est prise que si son niveau n'est pas nul. */
  voice(
    note: number,
    velocity: number,
    patch: SynthPatch,
    onEnded: (voice: Voice) => void,
    when?: number,
  ): Voice {
    const timbre = patch['timbre.level'] > 0 ? this.lendTimbre() : null;
    return new Voice(this.graph, note, velocity, patch, onEnded, timbre, when);
  }

  /** Timbre de la source TIMBRE (null : `DEFAULT_TIMBRE`). */
  setTimbre(timbre: Timbre | null): void {
    this.timbre = timbre ?? DEFAULT_TIMBRE;
    const message = timbreMessage(this.timbre);
    this.timbreTail = Math.max(
      message.breath.release,
      ...message.partials.map((p) => p.release),
      0.05,
    );
    this.slots.forEach((slot) => slot.node.port.postMessage(message));
  }

  /** Pitch bend, en cents. */
  setPitchBend(cents: number): void {
    this.graph.bend.offset.setTargetAtTime(cents, this.graph.ctx.currentTime, 0.005);
  }

  /** @param value 0..1, s'ajoute à la profondeur du LFO. */
  setModWheel(value: number): void {
    this.modWheel = value;
    if (this.applied) {
      this.updateLfoRouting(this.applied);
    }
  }

  /**
   * Applique le patch au graphe ; rend les réglages changés qui concernent les voix
   * (à leur transmettre par `Voice.update`).
   */
  apply(patch: SynthPatch, force = false): ParamKey[] {
    const previous = this.applied;
    this.applied = patch;
    const changed = (Object.keys(patch) as ParamKey[]).filter(
      (k) => force || !previous || previous[k] !== patch[k],
    );
    const graph = this.graph;
    const now = graph.ctx.currentTime;
    const forVoices: ParamKey[] = [];
    for (const key of changed) {
      switch (key) {
        case 'lfo.wave':
          applyLfoWaveform(graph.lfo, LFO_WAVEFORMS[patch['lfo.wave']], graph.rampDownWave);
          break;
        case 'lfo.rate':
          graph.lfo.frequency.setTargetAtTime(patch['lfo.rate'], now, 0.02);
          break;
        case 'lfo.depth':
        case 'lfo.dest':
          this.updateLfoRouting(patch);
          break;
        case 'out.volume':
          // Courbe quadratique : plus proche de la perception du volume.
          graph.master.gain.setTargetAtTime(patch['out.volume'] ** 2, now, 0.02);
          break;
        default:
          forVoices.push(key);
      }
    }
    return forVoices;
  }

  /** Débranche tout (les voix encore en jeu se taisent). */
  dispose(): void {
    const g = this.graph;
    for (const slot of this.slots) {
      slot.node.port.postMessage({ type: 'panic' });
    }
    setTimeout(() => {
      for (const slot of this.slots) {
        for (const node of [slot.pitch, slot.gate, slot.velocity]) {
          node.stop();
          node.disconnect();
        }
        slot.node.disconnect();
      }
      this.slots = [];
      g.lfo.stop();
      g.bend.stop();
      for (const node of [g.mix, g.tremolo, g.master, g.lfo, g.lfoToPitch, g.lfoToFilter, g.lfoToAmp, g.bend]) {
        node.disconnect();
      }
      this.centsToVolts?.disconnect();
      this.limiter.disconnect();
    }, 100);
  }

  private updateLfoRouting(patch: SynthPatch): void {
    const graph = this.graph;
    const now = graph.ctx.currentTime;
    const depth = Math.min(1, patch['lfo.depth'] + this.modWheel);
    const dest = LFO_DESTINATIONS[patch['lfo.dest']];
    const t = 0.02;
    graph.lfoToPitch.gain.setTargetAtTime(dest === 'pitch' ? depth * LFO_PITCH_RANGE : 0, now, t);
    graph.lfoToFilter.gain.setTargetAtTime(
      dest === 'filter' ? depth * LFO_FILTER_RANGE : 0,
      now,
      t,
    );
    // Trémolo : le gain oscille entre 1 - depth et 1.
    const ampDepth = dest === 'amp' ? depth / 2 : 0;
    graph.lfoToAmp.gain.setTargetAtTime(ampDepth, now, t);
    graph.tremolo.gain.setTargetAtTime(1 - ampDepth, now, t);
  }

  /**
   * Prête un processeur à une voix : un libre, sinon le plus anciennement prêté (sa voix le
   * rend). Null si le moteur additif n'a pas pu être chargé : la voix joue sans TIMBRE.
   */
  private lendTimbre(): TimbreSource | null {
    if (!this.slots.length && !this.createSlots()) {
      return null;
    }
    const slot =
      this.slots.find((s) => !s.owner) ??
      this.slots.reduce((a, b) => (b.usedAt < a.usedAt ? b : a));
    slot.owner?.releaseTimbre();
    return { slot, tail: this.timbreTail };
  }

  private createSlots(): boolean {
    if (!this.additiveReady()) {
      return false;
    }
    const { ctx, lfoToPitch, bend } = this.graph;
    // Le LFO et le pitch bend sont en cents (detune des VCO) : 1 200 cents = 1 V.
    const centsToVolts = new GainNode(ctx, { gain: 1 / 1200 });
    lfoToPitch.connect(centsToVolts);
    bend.connect(centsToVolts);
    this.centsToVolts = centsToVolts;
    const message = timbreMessage(this.timbre);
    try {
      this.slots = Array.from({ length: TIMBRE_SLOTS }, () => {
        const node = new AudioWorkletNode(ctx, 'additive-processor', {
          numberOfInputs: 3,
          numberOfOutputs: 1,
          outputChannelCount: [1],
          channelCount: 1,
          channelCountMode: 'explicit',
          processorOptions: { cv: true },
        });
        node.port.postMessage(message);
        const constant = (input: number) => {
          const source = new ConstantSourceNode(ctx, { offset: 0 });
          source.connect(node, 0, input);
          source.start();
          return source;
        };
        centsToVolts.connect(node, 0, 0);
        return {
          node,
          pitch: constant(0),
          gate: constant(1),
          velocity: constant(2),
          owner: null,
          usedAt: 0,
        };
      });
    } catch (e) {
      console.warn('[Synthé] moteur additif indisponible', e);
      this.slots = [];
      return false;
    }
    return true;
  }
}
