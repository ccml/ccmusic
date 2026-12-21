/**
 * Synthèse additive polyphonique : chaque voix somme les partiels du timbre
 * (une table de sinus lue à la fréquence de chacun), chacun sous sa propre
 * enveloppe ADSR. S'y ajoutent deux bruits filtrés : un choc au début de la
 * note et un souffle qui suit l'enveloppe globale.
 *
 * Messages reçus :
 *   { type: 'timbre', partials: [{ ratio, level, attack, decay, sustain, release }],
 *     attackNoise?: { level, duration, color },
 *     breath?: { level, color, attack, decay, sustain, release } }
 *   { type: 'noteOn', note, frequency, velocity, time? }
 *   { type: 'noteOff', note, time? }
 *   { type: 'cut', note, time? } : extinction rapide, sans le relâchement du timbre
 *   { type: 'panic' }
 *
 * `note` identifie la voix (la hauteur vient de `frequency`). `time`, en secondes
 * sur l'horloge du contexte, planifie l'événement : il prend effet à la trame
 * exacte, au milieu d'un bloc s'il le faut. Sans `time` (ou s'il est passé),
 * l'événement s'applique tout de suite.
 *
 * Mode piloté par tension (`processorOptions: { cv: true }`, trois entrées
 * mono) : une seule note, commandée comme un module de synthé modulaire.
 *   entrée 0 : hauteur en V/oct (0 = do central, 1 = une octave) ;
 *   entrée 1 : gate (ouverte au-dessus de 0,5) — front montant = attaque,
 *              front descendant = relâchement du timbre ;
 *   entrée 2 : vélocité 0..1, lue à l'attaque (non câblée : 1).
 * La hauteur est suivie pendant la note (glissando, vibrato), à chaque bloc.
 *
 * process() n'alloue rien : tout est réservé dans le constructeur, file
 * d'événements comprise.
 */

const MAX_VOICES = 12;
/** Doit rester égal à MAX_PARTIALS dans src/app/music/timbre/timbre.ts. */
const MAX_PARTIALS = 32;
/** Marge pour les accords ; le limiteur du graphe tient le reste. */
// Doit rester égal à VOICE_GAIN dans src/app/sections/timbre/core/dsp/loudness.ts.
const VOICE_GAIN = 0.2;
const SILENCE = 1e-4;
/** Constante de temps du lissage des niveaux, en secondes. */
const SMOOTHING = 0.01;
/** Extinction rapide d'une voix réutilisée, en secondes. */
const STEAL_TIME = 0.005;

/** Le souffle range son enveloppe à la suite de celles des partiels. */
const BREATH = MAX_PARTIALS;
/** Montée du choc, en secondes : franche, mais sans clic numérique. */
const BURST_RISE = 0.001;

/** Événements planifiés en attente : une partition en prépare ~1,2 s d'avance. */
const QUEUE_SIZE = 1024;
const EVENT_ON = 1;
const EVENT_OFF = 2;
const EVENT_CUT = 3;
/** Mode piloté par tension : identifiant de l'unique note. */
const CV_NOTE = 0;
/** Do central (V/oct = 0). */
const C4 = 261.6256;
const GATE_THRESHOLD = 0.5;

const TABLE_SIZE = 4096;
const TABLE = new Float32Array(TABLE_SIZE + 1);
for (let i = 0; i <= TABLE_SIZE; i++) {
  TABLE[i] = Math.sin((2 * Math.PI * i) / TABLE_SIZE);
}

/** Rapproche un niveau lissé de sa cible, et l'y pose quand il en est tout près. */
const approach = (from, target, smoothing) => {
  const to = from + (target - from) * smoothing;
  return Math.abs(target - to) < 1e-6 ? target : to;
};

/** Coefficient d'approche exponentielle : ~99 % de la cible en `seconds`. */
const coefficient = (seconds) => 1 - Math.exp(-4.6 / Math.max(1, seconds * sampleRate));

/**
 * Passe-bande très large (Q = 1/2) autour de `color`, suivi d'un passe-bas une
 * octave plus haut : les bruits d'instruments ont peu d'aigus. Réglé pour qu'un
 * bruit blanc uniforme en ressorte avec un niveau moyen (RMS) de 1.
 * Réponse répétée dans filterPower() (src/app/sections/timbre/core/dsp/noise.ts).
 */
class NoiseFilter {
  constructor() {
    this.set(1000);
  }

  set(color) {
    if (color === this.color) {
      return;
    }
    this.color = color;
    const g = Math.tan((Math.PI * Math.min(color, 0.45 * sampleRate)) / sampleRate);
    this.g = g;
    this.a = 1 / (1 + 2 * g + g * g);
    this.smooth = (2 * g) / (1 + 2 * g);
    // Énergie de la réponse à une impulsion = gain en puissance d'un bruit blanc.
    const state = new Float64Array(3);
    let energy = 0;
    const length = Math.ceil((3 * sampleRate) / color);
    for (let i = 0; i < length; i++) {
      energy += this.run(state, i === 0 ? 1 : 0) ** 2;
    }
    // La variance d'un bruit uniforme entre -1 et 1 vaut 1/3.
    this.scale = Math.sqrt(3 / energy);
  }

  run(state, input) {
    const { g, a } = this;
    const band = a * (state[0] + g * (input - state[1]));
    const low = state[1] + g * band;
    state[0] = 2 * band - state[0];
    state[1] = 2 * low - state[1];
    const step = this.smooth * (band - state[2]);
    const out = state[2] + step;
    state[2] = out + step;
    return out;
  }
}

const createVoice = () => ({
  /** 'idle' | 'held' | 'release' | 'steal' */
  stage: 'idle',
  note: -1,
  frequency: 0,
  velocity: 0,
  /** Vélocité lissée : une note rejouée plus fort ne claque pas. */
  gain: 0,
  /** Plus forte amplitude parmi les partiels, pour choisir la voix à voler. */
  loudness: 0,
  age: 0,
  phases: new Float64Array(MAX_PARTIALS),
  levels: new Float32Array(MAX_PARTIALS),
  /** Enveloppe de chaque partiel, 0..1, puis du souffle. */
  envelopes: new Float64Array(MAX_PARTIALS + 1),
  /** 1 quand le partiel a fini son attaque. */
  decaying: new Uint8Array(MAX_PARTIALS + 1),
  breathLevel: 0,
  breathFilter: new Float64Array(3),
  burstLevel: 0,
  burstEnvelope: 0,
  burstRising: false,
  burstFilter: new Float64Array(3),
  /** Note en attente pendant l'extinction d'une voix volée. */
  nextNote: -1,
  nextFrequency: 0,
  nextVelocity: 0,
});

class AdditiveProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.cv = !!options?.processorOptions?.cv;
    this.gateOpen = false;
    this.count = 0;
    this.ratios = new Float64Array(MAX_PARTIALS).fill(1);
    this.targets = new Float32Array(MAX_PARTIALS);
    this.attackSteps = new Float64Array(MAX_PARTIALS + 1).fill(1);
    this.decayCoefs = new Float64Array(MAX_PARTIALS + 1).fill(1);
    this.sustains = new Float64Array(MAX_PARTIALS + 1);
    this.releaseCoefs = new Float64Array(MAX_PARTIALS + 1).fill(1);
    this.breathTarget = 0;
    this.breathFilter = new NoiseFilter();
    this.burstTarget = 0;
    this.burstCoef = 1;
    this.burstRise = 1 / (BURST_RISE * sampleRate);
    this.burstFilter = new NoiseFilter();
    this.seed = 1;
    /** Cible, coefficient et pente du tronçon d'enveloppe en cours. */
    this.goal = 0;
    this.coef = 0;
    this.rise = 0;
    this.voices = Array.from({ length: MAX_VOICES }, createVoice);
    this.gains = new Float32Array(2048);
    this.clock = 0;
    this.stealCoef = coefficient(STEAL_TIME);
    this.gainCoef = coefficient(SMOOTHING);
    // File triée par trame, de qHead (inclus) à qLength (exclu).
    this.qType = new Uint8Array(QUEUE_SIZE);
    this.qNote = new Float64Array(QUEUE_SIZE);
    this.qFrequency = new Float64Array(QUEUE_SIZE);
    this.qVelocity = new Float64Array(QUEUE_SIZE);
    this.qFrame = new Float64Array(QUEUE_SIZE);
    this.qHead = 0;
    this.qLength = 0;
    this.port.onmessage = ({ data }) => this.handle(data);
  }

  handle(message) {
    switch (message.type) {
      case 'timbre':
        this.setPartials(message.partials);
        this.setNoise(message.attackNoise, message.breath);
        break;
      case 'noteOn':
        this.schedule(EVENT_ON, message);
        break;
      case 'noteOff':
        this.schedule(EVENT_OFF, message);
        break;
      case 'cut':
        this.schedule(EVENT_CUT, message);
        break;
      case 'panic':
        this.qHead = this.qLength = 0;
        for (const voice of this.voices) {
          if (voice.stage !== 'idle') {
            voice.stage = 'steal';
            voice.nextNote = -1;
          }
        }
        break;
    }
  }

  /** Applique l'événement maintenant, ou le range dans la file s'il est à venir. */
  schedule(type, { note, frequency = 0, velocity = 0, time }) {
    const frame = typeof time === 'number' ? Math.round(time * sampleRate) : -1;
    if (frame <= currentFrame) {
      this.apply(type, note, frequency, velocity);
      return;
    }
    if (this.qHead > 0) {
      this.qType.copyWithin(0, this.qHead, this.qLength);
      this.qNote.copyWithin(0, this.qHead, this.qLength);
      this.qFrequency.copyWithin(0, this.qHead, this.qLength);
      this.qVelocity.copyWithin(0, this.qHead, this.qLength);
      this.qFrame.copyWithin(0, this.qHead, this.qLength);
      this.qLength -= this.qHead;
      this.qHead = 0;
    }
    if (this.qLength === QUEUE_SIZE) {
      // File pleine (ne devrait pas arriver) : mieux vaut un peu d'avance qu'une note perdue.
      this.apply(type, note, frequency, velocity);
      return;
    }
    // Insertion stable : à trame égale, l'ordre d'arrivée est gardé (une note finie
    // avant que la suivante, sur la même hauteur, ne commence).
    let i = this.qLength;
    while (i > 0 && this.qFrame[i - 1] > frame) {
      this.qType[i] = this.qType[i - 1];
      this.qNote[i] = this.qNote[i - 1];
      this.qFrequency[i] = this.qFrequency[i - 1];
      this.qVelocity[i] = this.qVelocity[i - 1];
      this.qFrame[i] = this.qFrame[i - 1];
      i--;
    }
    this.qType[i] = type;
    this.qNote[i] = note;
    this.qFrequency[i] = frequency;
    this.qVelocity[i] = velocity;
    this.qFrame[i] = frame;
    this.qLength++;
  }

  apply(type, note, frequency, velocity) {
    if (type === EVENT_ON) {
      this.noteOn(note, frequency, velocity);
    } else if (type === EVENT_OFF) {
      this.noteOff(note);
    } else {
      // Coupée : ce qui restait prévu pour cette note (son attaque même, si elle n'a pas
      // encore commencé) est oublié.
      this.dropQueued(note);
      for (const voice of this.voices) {
        if (voice.note === note && voice.stage !== 'idle' && voice.stage !== 'steal') {
          voice.stage = 'steal';
          voice.nextNote = -1;
        } else if (voice.stage === 'steal' && voice.nextNote === note) {
          voice.nextNote = -1;
        }
      }
    }
  }

  /** Retire de la file les événements de `note`, sans rien allouer. */
  dropQueued(note) {
    let kept = this.qHead;
    for (let i = this.qHead; i < this.qLength; i++) {
      if (this.qNote[i] === note) {
        continue;
      }
      if (kept !== i) {
        this.qType[kept] = this.qType[i];
        this.qNote[kept] = this.qNote[i];
        this.qFrequency[kept] = this.qFrequency[i];
        this.qVelocity[kept] = this.qVelocity[i];
        this.qFrame[kept] = this.qFrame[i];
      }
      kept++;
    }
    this.qLength = kept;
  }

  setPartials(partials) {
    this.count = Math.min(partials.length, MAX_PARTIALS);
    // Les partiels disparus gardent leur enveloppe, le temps de s'éteindre.
    this.targets.fill(0);
    for (let p = 0; p < this.count; p++) {
      this.ratios[p] = partials[p].ratio;
      this.targets[p] = partials[p].level;
      this.setEnvelope(p, partials[p]);
    }
  }

  setEnvelope(p, { attack, decay, sustain, release }) {
    this.attackSteps[p] = 1 / Math.max(1, attack * sampleRate);
    this.decayCoefs[p] = coefficient(decay);
    this.sustains[p] = sustain;
    this.releaseCoefs[p] = coefficient(release);
  }

  /** Comme pour les partiels, un bruit retiré garde ses réglages pour s'éteindre. */
  setNoise(attackNoise, breath) {
    this.burstTarget = attackNoise?.level ?? 0;
    if (attackNoise) {
      this.burstCoef = coefficient(attackNoise.duration);
      this.burstFilter.set(attackNoise.color);
    }
    this.breathTarget = breath?.level ?? 0;
    if (breath) {
      this.setEnvelope(BREATH, breath);
      this.breathFilter.set(breath.color);
    }
  }

  noteOn(note, frequency, velocity) {
    const voices = this.voices;
    // Même note rejouée : la voix repart de son niveau actuel, sans clic.
    // (Boucles plutôt que find/filter : appelé depuis process(), rien n'est alloué.)
    let voice = null;
    for (const v of voices) {
      if (v.note === note && (v.stage === 'held' || v.stage === 'release')) {
        voice = v;
        break;
      }
    }
    if (voice) {
      voice.stage = 'held';
      voice.decaying.fill(0);
      voice.burstRising = true;
      voice.velocity = velocity;
      voice.age = ++this.clock;
      return;
    }
    for (const v of voices) {
      if (v.stage === 'idle') {
        this.startVoice(v, note, frequency, velocity);
        return;
      }
    }
    // Plus de voix libre : on prend la plus faible en relâchement, sinon la
    // plus ancienne, et on l'éteint rapidement avant de jouer la nouvelle note.
    let weakest = null;
    let oldest = voices[0];
    for (const v of voices) {
      if (v.stage === 'release' && (!weakest || v.loudness < weakest.loudness)) weakest = v;
      if (v.age < oldest.age) oldest = v;
    }
    voice = weakest ?? oldest;
    voice.stage = 'steal';
    voice.age = ++this.clock;
    voice.nextNote = note;
    voice.nextFrequency = frequency;
    voice.nextVelocity = velocity;
  }

  noteOff(note) {
    for (const voice of this.voices) {
      if (voice.stage === 'steal') {
        if (voice.nextNote === note) {
          voice.nextNote = -1;
        }
      } else if (voice.stage === 'held' && voice.note === note) {
        voice.stage = 'release';
      }
    }
  }

  startVoice(voice, note, frequency, velocity) {
    voice.stage = 'held';
    voice.note = note;
    voice.frequency = frequency;
    voice.velocity = velocity;
    voice.gain = velocity;
    voice.age = ++this.clock;
    voice.phases.fill(0);
    voice.envelopes.fill(0);
    voice.decaying.fill(0);
    for (let p = 0; p < MAX_PARTIALS; p++) {
      voice.levels[p] = this.audibleLevel(frequency, p);
    }
    voice.breathLevel = this.breathTarget;
    voice.breathFilter.fill(0);
    voice.burstLevel = this.burstTarget;
    voice.burstEnvelope = 0;
    voice.burstRising = true;
    voice.burstFilter.fill(0);
  }

  /** Niveau visé, nul au-dessus de Nyquist (sinon repliement). */
  audibleLevel(frequency, p) {
    return frequency * this.ratios[p] < sampleRate / 2 ? this.targets[p] : 0;
  }

  /** Ajoute la voix à `out`, de `from` à `to` ; renvoie true quand elle s'est tue. */
  renderVoice(voice, out, from, to) {
    const length = to - from;
    const gains = this.gains;
    for (let i = from; i < to; i++) {
      voice.gain += (voice.velocity - voice.gain) * this.gainCoef;
      gains[i] = voice.gain * VOICE_GAIN;
    }
    const smoothing = 1 - Math.exp(-length / (SMOOTHING * sampleRate));
    const held = voice.stage === 'held';
    let finished = true;
    voice.loudness = 0;
    for (let p = 0; p < MAX_PARTIALS; p++) {
      const start = voice.levels[p];
      const end = approach(start, this.audibleLevel(voice.frequency, p), smoothing);
      voice.levels[p] = end;
      if (start === 0 && end === 0) {
        // Muet : l'enveloppe avance quand même, on peut monter le partiel
        // pendant la note.
        if (held && p < this.count) {
          this.skipEnvelope(voice, p, length);
          finished = this.hasFaded(voice, p) && finished;
        }
        continue;
      }
      this.renderPartial(voice, p, out, start, (end - start) / length, from, to);
      voice.loudness = Math.max(voice.loudness, voice.envelopes[p] * end);
      finished = (held ? this.hasFaded(voice, p) : voice.envelopes[p] < SILENCE) && finished;
    }
    const breathDone = this.renderBreath(voice, out, smoothing, from, to);
    const burstDone = this.renderBurst(voice, out, smoothing, from, to);
    return finished && breathDone && burstDone;
  }

  /** Bruit blanc uniforme entre -1 et 1 (xorshift). */
  white() {
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x;
    return x / 2147483648;
  }

  /** Souffle : même enveloppe qu'un partiel sans facteurs. Renvoie true s'il s'est tu. */
  renderBreath(voice, out, smoothing, from, to) {
    const length = to - from;
    const held = voice.stage === 'held';
    const start = voice.breathLevel;
    const end = approach(start, this.breathTarget, smoothing);
    voice.breathLevel = end;
    if (start === 0 && end === 0) {
      // Muet : avance quand même, on peut monter le souffle pendant la note.
      // Il n'empêche jamais la voix de s'arrêter.
      if (held) {
        this.skipEnvelope(voice, BREATH, length);
      }
      return true;
    }
    const filter = this.breathFilter;
    const gains = this.gains;
    const slope = (end - start) / length;
    let level = start;
    let env = voice.envelopes[BREATH];
    let i = from;
    while (i < to) {
      const stop = i + this.nextSegment(voice, BREATH, env, to - i);
      const { goal, coef, rise } = this;
      for (; i < stop; i++) {
        env += (goal - env) * coef + rise;
        out[i] +=
          filter.run(voice.breathFilter, this.white()) * filter.scale * level * env * gains[i];
        level += slope;
      }
      env = Math.min(1, env);
    }
    voice.envelopes[BREATH] = env;
    voice.loudness = Math.max(voice.loudness, env * end);
    return held ? this.hasFaded(voice, BREATH) : env < SILENCE;
  }

  /** Choc : montée franche puis extinction, sans attendre le relâchement. */
  renderBurst(voice, out, smoothing, from, to) {
    const length = to - from;
    const start = voice.burstLevel;
    const end = approach(start, this.burstTarget, smoothing);
    voice.burstLevel = end;
    let env = voice.burstEnvelope;
    if (!voice.burstRising && env < SILENCE) {
      return true;
    }
    const filter = this.burstFilter;
    const gains = this.gains;
    const slope = (end - start) / length;
    const coef = voice.stage === 'steal' ? this.stealCoef : this.burstCoef;
    let level = start;
    for (let i = from; i < to; i++) {
      if (voice.burstRising && voice.stage !== 'steal') {
        env += this.burstRise;
        if (env >= 1) {
          env = 1;
          voice.burstRising = false;
        }
      } else {
        env -= env * coef;
      }
      out[i] += filter.run(voice.burstFilter, this.white()) * filter.scale * level * env * gains[i];
      level += slope;
    }
    if (voice.stage === 'steal') {
      voice.burstRising = false;
    }
    voice.burstEnvelope = env;
    voice.loudness = Math.max(voice.loudness, env * end);
    return !voice.burstRising && (env < SILENCE || end === 0);
  }

  /** Note tenue : le partiel s'est éteint et ne se maintient pas (cloche). */
  hasFaded(voice, p) {
    return voice.decaying[p] === 1 && voice.envelopes[p] < SILENCE && this.sustains[p] < SILENCE;
  }

  skipEnvelope(voice, p, length) {
    if (voice.decaying[p] === 0) {
      voice.envelopes[p] = Math.min(1, voice.envelopes[p] + this.attackSteps[p] * length);
      voice.decaying[p] = voice.envelopes[p] >= 1 ? 1 : 0;
    } else {
      const goal = this.sustains[p];
      const remaining = Math.pow(1 - this.decayCoefs[p], length);
      voice.envelopes[p] = goal + (voice.envelopes[p] - goal) * remaining;
    }
  }

  /**
   * Prépare goal, coef et rise pour la suite de l'enveloppe ; renvoie le nombre
   * d'échantillons où ils valent. L'attaque est une droite, le reste une approche
   * exponentielle : une même boucle sert aux deux, coupée à la fin de l'attaque.
   */
  nextSegment(voice, p, env, remaining) {
    this.goal = 0;
    this.coef = 0;
    this.rise = 0;
    if (voice.stage === 'steal') {
      this.coef = this.stealCoef;
    } else if (voice.stage === 'release') {
      this.coef = this.releaseCoefs[p];
    } else if (voice.decaying[p] === 1) {
      this.goal = this.sustains[p];
      this.coef = this.decayCoefs[p];
    } else {
      this.rise = this.attackSteps[p];
      const rising = Math.ceil((1 - env) / this.rise);
      if (rising <= remaining) {
        voice.decaying[p] = 1;
        return rising;
      }
    }
    return remaining;
  }

  renderPartial(voice, p, out, startLevel, slope, from, to) {
    const gains = this.gains;
    const step = (voice.frequency * this.ratios[p] * TABLE_SIZE) / sampleRate;
    let phase = voice.phases[p];
    let level = startLevel;
    let env = voice.envelopes[p];
    let i = from;
    while (i < to) {
      const stop = i + this.nextSegment(voice, p, env, to - i);
      const { goal, coef, rise } = this;
      for (; i < stop; i++) {
        env += (goal - env) * coef + rise;
        const index = phase | 0;
        const a = TABLE[index];
        out[i] += (a + (TABLE[index + 1] - a) * (phase - index)) * level * env * gains[i];
        level += slope;
        phase += step;
        while (phase >= TABLE_SIZE) {
          phase -= TABLE_SIZE;
        }
      }
      env = Math.min(1, env);
    }
    voice.phases[p] = phase;
    voice.envelopes[p] = env;
  }

  process(inputs, outputs) {
    const out = outputs[0][0];
    if (!out) {
      return true;
    }
    if (this.cv) {
      this.processCv(inputs, out);
      for (let c = 1; c < outputs[0].length; c++) {
        outputs[0][c].set(out);
      }
      return true;
    }
    // Le bloc est rendu par tronçons, coupés aux trames des événements planifiés.
    const length = out.length;
    let position = 0;
    while (this.qHead < this.qLength) {
      const at = this.qFrame[this.qHead] - currentFrame;
      if (at >= length) {
        break;
      }
      if (at > position) {
        this.renderAll(out, position, at);
        position = at;
      }
      const h = this.qHead++;
      this.apply(this.qType[h], this.qNote[h], this.qFrequency[h], this.qVelocity[h]);
    }
    if (this.qHead === this.qLength) {
      this.qHead = this.qLength = 0;
    }
    if (position < length) {
      this.renderAll(out, position, length);
    }
    // Les autres canaux éventuels reprennent le même signal.
    for (let c = 1; c < outputs[0].length; c++) {
      outputs[0][c].set(out);
    }
    return true;
  }

  /** Mode piloté par tension : coupe le bloc aux fronts de la gate. */
  processCv(inputs, out) {
    const pitch = inputs[0]?.[0];
    const gate = inputs[1]?.[0];
    const velocity = inputs[2]?.[0];
    const length = out.length;
    let position = 0;
    if (gate) {
      for (let i = 0; i < length; i++) {
        const open = gate[i] > GATE_THRESHOLD;
        if (open === this.gateOpen) {
          continue;
        }
        if (i > position) {
          this.renderCv(out, position, i, pitch);
          position = i;
        }
        this.gateOpen = open;
        if (open) {
          const v = velocity ? Math.min(1, Math.max(0, velocity[i])) : 1;
          this.noteOn(CV_NOTE, this.cvFrequency(pitch, i), v);
        } else {
          this.noteOff(CV_NOTE);
        }
      }
    } else if (this.gateOpen) {
      // Câble de gate retiré : la note se relâche.
      this.gateOpen = false;
      this.noteOff(CV_NOTE);
    }
    if (position < length) {
      this.renderCv(out, position, length, pitch);
    }
  }

  /** Fréquence lue sur l'entrée V/oct, bornée sous Nyquist (do central sans câble). */
  cvFrequency(pitch, i) {
    const f = pitch ? C4 * Math.pow(2, pitch[i]) : C4;
    return Math.min(sampleRate / 2, Math.max(1, f || C4));
  }

  renderCv(out, from, to, pitch) {
    const frequency = this.cvFrequency(pitch, from);
    for (const voice of this.voices) {
      if (voice.note === CV_NOTE && voice.stage !== 'idle') {
        voice.frequency = frequency;
      }
    }
    this.renderAll(out, from, to);
  }

  renderAll(out, from, to) {
    for (const voice of this.voices) {
      if (voice.stage === 'idle' || !this.renderVoice(voice, out, from, to)) {
        continue;
      }
      if (voice.stage === 'steal' && voice.nextNote >= 0) {
        this.startVoice(voice, voice.nextNote, voice.nextFrequency, voice.nextVelocity);
        voice.nextNote = -1;
      } else {
        voice.stage = 'idle';
        voice.note = -1;
      }
    }
  }
}

registerProcessor('additive-processor', AdditiveProcessor);
