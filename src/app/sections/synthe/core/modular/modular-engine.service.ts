import { Injectable, effect, inject, signal } from '@angular/core';
import { SynthAudioService } from '../audio/synth-audio.service';
import type { NoteEngine } from '../input/note-performer';
import { ModularGraph } from '../../../../core/instruments/modular/modular-graph';
import { ModularPatchStore } from './modular-patch.store';
import { MidiRuntime } from './modular-runtimes';

/**
 * Moteur Web Audio du synthé modulaire : instancie un runtime par module
 * (un jeu de noeuds par voix) et réalise les câbles du patch. Les modules
 * dont la polyphonie change sont reconstruits ; les autres ne reçoivent que
 * leurs nouveaux réglages.
 */
@Injectable({ providedIn: 'root' })
export class ModularEngine implements NoteEngine {
  private readonly store = inject(ModularPatchStore);
  private readonly audio = inject(SynthAudioService);

  private master?: GainNode;
  private graph?: ModularGraph;
  private readonly _steps = signal<Readonly<Record<string, number>>>({});
  /** Pas courant de chaque séquenceur. */
  readonly steps = this._steps.asReadonly();
  private readonly _ready = signal(false);
  readonly ready = this._ready.asReadonly();

  constructor() {
    effect(() => {
      const patch = this.store.patch();
      if (this._ready()) {
        this.graph?.sync(patch);
      }
    });
  }

  /** Doit être appelé suite à un geste utilisateur (politique autoplay). */
  async start(): Promise<void> {
    const ctx = await this.audio.start();
    if (this.master || !this.audio.workletsReady()) {
      return;
    }
    const limiter = new DynamicsCompressorNode(ctx, {
      threshold: -6,
      knee: 6,
      ratio: 12,
      attack: 0.003,
      release: 0.15,
    });
    this.master = new GainNode(ctx, { gain: 1 });
    this.master.connect(limiter).connect(this.audio.mixBus!);
    this.graph = new ModularGraph(
      { ctx, master: this.master, analogBus: this.audio.analogBus! },
      (id, step) => this._steps.update((s) => ({ ...s, [id]: step })),
      (captured) => this.audio.setAnalogDirect(!captured),
    );
    this._ready.set(true);
  }

  analyser(moduleId: string): AnalyserNode | undefined {
    return this.graph?.analyser(moduleId);
  }

  // --- Jeu (tous les modules MIDI → CV) --------------------------------------

  noteOn(note: number, velocity: number): void {
    this.midi().forEach((m) => m.noteOn(note, velocity));
  }

  noteOff(note: number): void {
    this.midi().forEach((m) => m.noteOff(note));
  }

  setPitchBend(value: number): void {
    this.midi().forEach((m) => m.setPitchBend(value));
  }

  setModWheel(value: number): void {
    this.midi().forEach((m) => m.setModWheel(value));
  }

  setSustain(down: boolean): void {
    this.midi().forEach((m) => m.setSustain(down));
  }

  allNotesOff(): void {
    this.midi().forEach((m) => m.allNotesOff());
  }

  private midi(): MidiRuntime[] {
    return this.graph?.midi() ?? [];
  }
}
