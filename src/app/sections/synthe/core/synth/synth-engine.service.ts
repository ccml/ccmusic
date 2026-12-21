import { Injectable, effect, inject, signal } from '@angular/core';
import { SubtractiveSynth } from '../../../../core/instruments/subtractive/subtractive-synth';
import { SynthAudioService } from '../audio/synth-audio.service';
import { SynthPatchStore } from './synth-patch.store';
import { SynthPatch } from './synth-params';
import { Voice } from './voice';

/** Polyphonie : au-delà, la note la plus ancienne est volée. */
const MAX_VOICES = 16;
const PITCH_BEND_RANGE = 200;

/**
 * Moteur de l'écran du synthé analogique : le jeu en direct (notes tenues, pédale, vol de
 * voix) sur un `SubtractiveSynth` (graphe, patch, source TIMBRE) piloté par le patch courant.
 */
@Injectable({ providedIn: 'root' })
export class SynthEngine {
  private readonly store = inject(SynthPatchStore);
  private readonly audio = inject(SynthAudioService);

  private synth?: SubtractiveSynth;
  /** Voix tenues (ou maintenues par la pédale), indexées par note. */
  private readonly held = new Map<number, Voice>();
  private readonly releasing = new Set<Voice>();
  private readonly sustained = new Set<number>();
  private sustainPedal = false;

  private readonly _running = signal(false);
  readonly running = this._running.asReadonly();

  constructor() {
    effect(() => {
      const patch = this.store.patch();
      if (this.synth) {
        this.applyPatch(patch);
      }
    });
    effect(() => {
      const timbre = this.store.timbre();
      this.synth?.setTimbre(timbre);
    });
  }

  /** Graphe du synthé (après `start`). */
  get graph() {
    return this.synth?.graph;
  }

  /** Doit être appelé suite à un geste utilisateur (politique autoplay). */
  async start(): Promise<void> {
    const ctx = await this.audio.start();
    if (!this.synth) {
      this.synth = new SubtractiveSynth(ctx, this.audio.analogBus!, () =>
        this.audio.workletsReady(),
      );
      this.synth.setTimbre(this.store.timbre());
      this.applyPatch(this.store.patch(), true);
    }
    this._running.set(ctx.state === 'running');
  }

  noteOn(note: number, velocity: number): void {
    const synth = this.synth;
    if (!synth || synth.graph.ctx.state !== 'running') {
      return;
    }
    const patch = this.store.patch();
    this.sustained.delete(note);
    const existing = this.held.get(note);
    if (existing) {
      this.releaseVoice(existing, patch, true);
    }
    if (this.held.size >= MAX_VOICES) {
      const oldest = [...this.held.values()].sort((a, b) => a.startedAt - b.startedAt)[0];
      this.releaseVoice(oldest, patch, true);
    }
    const voice = synth.voice(note, velocity, patch, (v) => this.releasing.delete(v));
    this.held.set(note, voice);
  }

  noteOff(note: number): void {
    if (this.sustainPedal) {
      if (this.held.has(note)) {
        this.sustained.add(note);
      }
      return;
    }
    const voice = this.held.get(note);
    if (voice) {
      this.releaseVoice(voice, this.store.patch());
    }
  }

  setSustain(down: boolean): void {
    this.sustainPedal = down;
    if (!down) {
      const patch = this.store.patch();
      for (const note of this.sustained) {
        const voice = this.held.get(note);
        if (voice) {
          this.releaseVoice(voice, patch);
        }
      }
      this.sustained.clear();
    }
  }

  /** @param value -1..1 */
  setPitchBend(value: number): void {
    this.synth?.setPitchBend(value * PITCH_BEND_RANGE);
  }

  /** @param value 0..1, s'ajoute à la profondeur du LFO. */
  setModWheel(value: number): void {
    this.synth?.setModWheel(value);
  }

  allNotesOff(): void {
    const patch = this.store.patch();
    this.sustained.clear();
    for (const voice of [...this.held.values()]) {
      this.releaseVoice(voice, patch, true);
    }
  }

  private releaseVoice(voice: Voice, patch: SynthPatch, fast = false): void {
    if (this.held.get(voice.note) === voice) {
      this.held.delete(voice.note);
    }
    this.releasing.add(voice);
    voice.release(patch, fast);
  }

  private applyPatch(patch: SynthPatch, force = false): void {
    for (const key of this.synth!.apply(patch, force)) {
      for (const voice of this.held.values()) {
        voice.update(key, patch);
      }
    }
  }
}
