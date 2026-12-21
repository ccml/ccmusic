import {
  LfoWaveform,
  OSC_WAVEFORMS,
  OCTAVE_SHIFTS,
  SynthPatch,
  TIMBRE_ENV_MODES,
  TimbreEnvMode,
  VcoIndex,
} from './synth-params';

/** Noeuds globaux partagés par toutes les voix. */
export interface GlobalGraph {
  readonly ctx: AudioContext;
  /** Somme des voix. */
  readonly mix: GainNode;
  /** Modulation d'amplitude (LFO -> VCA). */
  readonly tremolo: GainNode;
  readonly master: GainNode;
  readonly lfo: OscillatorNode;
  /** Sortie LFO en cents vers la hauteur des oscillateurs. */
  readonly lfoToPitch: GainNode;
  /** Sortie LFO en cents vers la fréquence de coupure. */
  readonly lfoToFilter: GainNode;
  readonly lfoToAmp: GainNode;
  /** Pitch bend en cents. */
  readonly bend: ConstantSourceNode;
  readonly rampDownWave: PeriodicWave;
}

/**
 * Un processeur additif en mode piloté par tension (`additive-processor.js`), prêté à une voix
 * le temps d'une note : la source TIMBRE. Hauteur, gate et vélocité sont des tensions
 * (ConstantSource) automatisées comme les autres paramètres.
 */
export interface TimbreSlot {
  readonly node: AudioWorkletNode;
  readonly pitch: ConstantSourceNode;
  readonly gate: ConstantSourceNode;
  readonly velocity: ConstantSourceNode;
  /** Voix qui l'utilise (null : libre). */
  owner: Voice | null;
  /** Dernière attribution, pour prêter d'abord le plus anciennement utilisé. */
  usedAt: number;
}

/** Ce que la voix reçoit pour jouer la source TIMBRE. */
export interface TimbreSource {
  readonly slot: TimbreSlot;
  /** Relâchement le plus long du timbre (secondes). */
  readonly tail: number;
}

const VCOS: readonly VcoIndex[] = [1, 2, 3];
/** Do central : V/oct = 0 pour le processeur additif. */
const C4 = 261.6256;
/** Une voix additive sort à ~0,2 × vélocité : ×3 la ramène au niveau d'un VCO. */
const TIMBRE_GAIN = 3;
/** Gate refermée puis rouverte : le processeur voit un nouveau front montant. */
const RETRIGGER_GAP = 0.003;
/** Excursion max de l'enveloppe de filtre, en octaves au-dessus de la coupure. */
const FILTER_ENV_OCTAVES = 5;
const MAX_CUTOFF = 20000;
const MIN_TIME_CONSTANT = 0.001;

export const midiToFrequency = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

/**
 * Fige le paramètre à l'heure `time` (les événements suivants sont oubliés). Sans
 * `cancelAndHoldAtTime` (Firefox), une heure à venir garde la courbe déjà planifiée jusque-là.
 */
export function holdParam(param: AudioParam, time: number, now = time): void {
  if (typeof param.cancelAndHoldAtTime === 'function') {
    param.cancelAndHoldAtTime(time);
  } else if (time > now) {
    param.cancelScheduledValues(time);
  } else {
    const current = param.value;
    param.cancelScheduledValues(time);
    param.setValueAtTime(current, time);
  }
}

export function createRampDownWave(ctx: BaseAudioContext): PeriodicWave {
  const harmonics = 64;
  const real = new Float32Array(harmonics);
  const imag = new Float32Array(harmonics);
  for (let n = 1; n < harmonics; n++) {
    // Série de Fourier d'une dent de scie montante, inversée.
    imag[n] = -((n % 2 === 1 ? 1 : -1) * 2) / (Math.PI * n);
  }
  return ctx.createPeriodicWave(real, imag);
}

export function applyLfoWaveform(
  osc: OscillatorNode,
  wave: LfoWaveform,
  rampDown: PeriodicWave,
): void {
  if (wave === 'ramp-down') {
    osc.setPeriodicWave(rampDown);
  } else {
    osc.type = wave;
  }
}

/**
 * Une voix de polyphonie : 3 VCO -> VCA -> VCF (lowpass), et la source TIMBRE -> son VCA -> VCF.
 * Le VCA est posé avant le filtre (linéaire : le résultat est le même) pour que la source
 * TIMBRE puisse garder sa propre enveloppe (mode OWN) tout en passant par le filtre.
 */
export class Voice {
  readonly startedAt: number;
  released = false;
  /** Heure du relâchement planifié (Infinity : note tenue). */
  private releaseTime = Infinity;

  private readonly oscs: OscillatorNode[] = [];
  private readonly oscLevels: GainNode[] = [];
  private readonly filter: BiquadFilterNode;
  private readonly vca: GainNode;
  private readonly baseFrequency: number;
  /** Source TIMBRE, si son niveau n'est pas nul au départ de la note. */
  private readonly slot: TimbreSlot | null = null;
  private readonly timbreLevel: GainNode | null = null;
  private readonly timbreVca: GainNode | null = null;
  private readonly timbreTail: number = 0;
  private readonly timbreMode: TimbreEnvMode;

  constructor(
    private readonly graph: GlobalGraph,
    readonly note: number,
    private readonly velocity: number,
    patch: SynthPatch,
    private readonly onEnded: (voice: Voice) => void,
    timbre: TimbreSource | null = null,
    /** Heure de départ sur l'horloge du contexte (partition) ; par défaut, tout de suite. */
    when?: number,
  ) {
    const { ctx } = graph;
    const now = Math.max(ctx.currentTime, when ?? 0);
    this.startedAt = now;
    this.baseFrequency = midiToFrequency(note);
    this.timbreMode = TIMBRE_ENV_MODES[patch['timbre.env']] ?? 'amp';

    this.filter = new BiquadFilterNode(ctx, { type: 'lowpass', Q: patch['vcf.resonance'] });
    this.vca = new GainNode(ctx, { gain: 0 });
    this.vca.connect(this.filter).connect(graph.mix);
    graph.lfoToFilter.connect(this.filter.detune);

    if (timbre) {
      const { slot } = timbre;
      this.slot = slot;
      this.timbreTail = timbre.tail;
      slot.owner = this;
      slot.usedAt = now;
      this.timbreLevel = new GainNode(ctx, { gain: patch['timbre.level'] * TIMBRE_GAIN });
      this.timbreVca = new GainNode(ctx, { gain: 0 });
      slot.node.connect(this.timbreLevel).connect(this.timbreVca).connect(this.filter);
      slot.pitch.offset.cancelScheduledValues(now);
      slot.pitch.offset.setValueAtTime(this.timbreVolts(patch), now);
      // Mode AMP : la vélocité passe par le VCA, comme pour les VCO.
      const velocity = this.timbreMode === 'amp' ? 1 : 0.25 + 0.75 * this.velocity;
      slot.velocity.offset.cancelScheduledValues(now);
      slot.velocity.offset.setValueAtTime(velocity, now);
      slot.gate.offset.cancelScheduledValues(now);
      slot.gate.offset.setValueAtTime(0, now);
      slot.gate.offset.setValueAtTime(1, now + RETRIGGER_GAP);
    }

    for (const n of VCOS) {
      const osc = new OscillatorNode(ctx, {
        type: OSC_WAVEFORMS[patch[`vco${n}.wave`]],
        frequency: this.frequencyFor(patch[`vco${n}.octave`]),
        detune: patch[`vco${n}.detune`],
      });
      const level = new GainNode(ctx, { gain: patch[`vco${n}.level`] });
      graph.lfoToPitch.connect(osc.detune);
      graph.bend.connect(osc.detune);
      osc.connect(level).connect(this.filter);
      osc.start(now);
      this.oscs.push(osc);
      this.oscLevels.push(level);
    }
    this.oscs[0].onended = () => this.dispose();

    this.triggerEnvelopes(patch, now);
  }

  private frequencyFor(octaveIndex: number): number {
    return this.baseFrequency * Math.pow(2, OCTAVE_SHIFTS[octaveIndex] ?? 0);
  }

  /** Hauteur de la source TIMBRE en V/oct (0 = do central). */
  private timbreVolts(patch: SynthPatch): number {
    return Math.log2(this.frequencyFor(patch['timbre.octave']) / C4);
  }

  private filterRange(patch: SynthPatch) {
    const base = patch['vcf.cutoff'];
    const peak = Math.min(
      MAX_CUTOFF,
      base * Math.pow(2, patch['vcf.envAmount'] * FILTER_ENV_OCTAVES),
    );
    return { base, peak, sustain: base + (peak - base) * patch['fenv.sustain'] };
  }

  private triggerEnvelopes(patch: SynthPatch, now: number): void {
    const peakGain = 0.25 + 0.75 * this.velocity;
    const a = patch['aenv.attack'];
    const d = Math.max(MIN_TIME_CONSTANT, patch['aenv.decay'] / 3);
    const amps = [this.vca.gain];
    if (this.timbreVca) {
      if (this.timbreMode === 'amp') {
        amps.push(this.timbreVca.gain);
      } else {
        this.timbreVca.gain.setValueAtTime(1, now);
      }
    }
    for (const amp of amps) {
      amp.setValueAtTime(0, now);
      amp.linearRampToValueAtTime(peakGain, now + a);
      amp.setTargetAtTime(peakGain * patch['aenv.sustain'], now + a, d);
    }

    const { base, peak, sustain } = this.filterRange(patch);
    const fa = patch['fenv.attack'];
    const fd = Math.max(MIN_TIME_CONSTANT, patch['fenv.decay'] / 3);
    const freq = this.filter.frequency;
    freq.setValueAtTime(base, now);
    freq.linearRampToValueAtTime(peak, now + fa);
    freq.setTargetAtTime(sustain, now + fa, fd);
  }

  /**
   * Relâche la note à l'heure `at` (par défaut, tout de suite). Un relâchement déjà planifié
   * peut être avancé (fin de lecture, coupure) ; `fast` coupe en 10 ms.
   */
  release(patch: SynthPatch, fast = false, at?: number): void {
    const current = this.graph.ctx.currentTime;
    const now = Math.max(current, this.startedAt, at ?? 0);
    if (!fast && now >= this.releaseTime) {
      return;
    }
    this.released = true;
    this.releaseTime = now;
    const ampRelease = fast ? 0.01 : patch['aenv.release'];
    const filterRelease = fast ? 0.01 : patch['fenv.release'];

    const amps = [this.vca.gain];
    if (this.timbreVca && (fast || this.timbreMode === 'amp')) {
      amps.push(this.timbreVca.gain);
    }
    for (const amp of amps) {
      holdParam(amp, now, current);
      amp.setTargetAtTime(0, now, Math.max(MIN_TIME_CONSTANT, ampRelease / 3));
    }
    let tail = (ampRelease / 3) * 5;
    if (this.slot?.owner === this) {
      // Gate fermée : le timbre joue son propre relâchement.
      holdParam(this.slot.gate.offset, now, current);
      this.slot.gate.offset.setValueAtTime(0, now);
      if (!fast && this.timbreMode === 'own') {
        tail = Math.max(tail, this.timbreTail);
      }
    }
    holdParam(this.filter.frequency, now, current);
    this.filter.frequency.setTargetAtTime(
      patch['vcf.cutoff'],
      now,
      Math.max(MIN_TIME_CONSTANT, filterRelease / 3),
    );

    // ~5 constantes de temps : le signal est sous -60 dB.
    const stopAt = now + tail + 0.05;
    for (const osc of this.oscs) {
      osc.stop(stopAt);
    }
  }

  /** Mise à jour à chaud d'un paramètre pendant que la note est tenue. */
  update(key: keyof SynthPatch, patch: SynthPatch): void {
    const now = this.graph.ctx.currentTime;
    const smooth = 0.01;
    const vcoMatch = /^vco([123])\.(\w+)$/.exec(key);
    if (vcoMatch) {
      const i = Number(vcoMatch[1]) - 1;
      const n = (i + 1) as VcoIndex;
      switch (vcoMatch[2]) {
        case 'wave':
          this.oscs[i].type = OSC_WAVEFORMS[patch[`vco${n}.wave`]];
          break;
        case 'octave':
          this.oscs[i].frequency.setTargetAtTime(
            this.frequencyFor(patch[`vco${n}.octave`]),
            now,
            smooth,
          );
          break;
        case 'detune':
          this.oscs[i].detune.setTargetAtTime(patch[`vco${n}.detune`], now, smooth);
          break;
        case 'level':
          this.oscLevels[i].gain.setTargetAtTime(patch[`vco${n}.level`], now, smooth);
          break;
      }
      return;
    }
    switch (key) {
      case 'timbre.level':
        this.timbreLevel?.gain.setTargetAtTime(patch['timbre.level'] * TIMBRE_GAIN, now, smooth);
        break;
      case 'timbre.octave':
        if (this.slot?.owner === this) {
          this.slot.pitch.offset.setTargetAtTime(this.timbreVolts(patch), now, smooth);
        }
        break;
      case 'vcf.resonance':
        this.filter.Q.setTargetAtTime(patch['vcf.resonance'], now, smooth);
        break;
      case 'vcf.cutoff':
      case 'vcf.envAmount':
      case 'fenv.sustain':
        if (!this.released) {
          holdParam(this.filter.frequency, now);
          this.filter.frequency.setTargetAtTime(this.filterRange(patch).sustain, now, 0.02);
        }
        break;
    }
  }

  private dispose(): void {
    for (const osc of this.oscs) {
      osc.disconnect();
      this.graph.lfoToPitch.disconnect(osc.detune);
      this.graph.bend.disconnect(osc.detune);
    }
    this.graph.lfoToFilter.disconnect(this.filter.detune);
    this.vca.disconnect();
    this.filter.disconnect();
    this.releaseTimbre();
    this.onEnded(this);
  }

  /** Rend le processeur prêté (déjà repris par une autre voix : rien à faire). */
  releaseTimbre(): void {
    if (!this.slot || !this.timbreLevel) {
      return;
    }
    try {
      this.slot.node.disconnect(this.timbreLevel);
    } catch {
      /* déjà débranché */
    }
    this.timbreVca?.disconnect();
    if (this.slot.owner === this) {
      this.slot.owner = null;
    }
  }
}
