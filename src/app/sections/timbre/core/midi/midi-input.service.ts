import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  MidiEvent,
  MidiInputService as CoreMidiInputService,
  MidiStatus,
} from '../../../../core/midi/midi-input.service';
import { CC, MidiMessage } from '../../../../core/midi/midi-message';
import { AudioEngine } from '../audio/audio-engine.service';
import { NoteSource, PerformanceService } from '../input/performance.service';

export type { MidiStatus };

/** Nom sous lequel la section Timbre réclame le MIDI. */
export const MIDI_OWNER = 'timbre';

const sourceOf = (inputId: string): NoteSource => `midi:${inputId}`;

/**
 * Claviers MIDI dans la section Timbre : tous ceux qui sont branchés jouent le timbre
 * en cours, tant que la section a la main. L'accès lui-même est celui de CCMusic
 * (`core/midi`), partagé avec les autres sections.
 */
@Injectable({ providedIn: 'root' })
export class MidiInputService {
  private readonly core = inject(CoreMidiInputService);
  private readonly performance = inject(PerformanceService);
  private readonly engine = inject(AudioEngine);

  readonly status = this.core.status;
  /** Claviers branchés. */
  readonly inputs = computed(() =>
    this.core
      .inputs()
      .filter((input) => input.connected)
      .map(({ id, name }) => ({ id, name: name || 'clavier sans nom' })),
  );
  private readonly _needsGesture = signal(false);
  /** Une note est arrivée avant tout clic : le navigateur interdit encore le son. */
  readonly needsGesture = this._needsGesture.asReadonly();

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.core.events$.pipe(takeUntilDestroyed(destroyRef)).subscribe((event) => {
      if (this.core.owner() === MIDI_OWNER) {
        this.handle(event);
      }
    });
    // Un clavier débranché n'enverra jamais ses relâchements.
    this.core.inputGone$
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe((id) => this.performance.releaseSource(sourceOf(id)));
  }

  /** Demande l'accès au MIDI. À appeler sur un clic, qui autorise aussi le son. */
  async connect(): Promise<void> {
    const sound = this.engine.whenReady();
    await Promise.all([this.core.connect(), sound]);
  }

  /** La section prend la main jusqu'à la destruction de `destroyRef`. */
  claim(destroyRef: DestroyRef): void {
    this.core.claim(MIDI_OWNER, destroyRef);
  }

  private handle({ inputId, message }: MidiEvent): void {
    this.play(message, sourceOf(inputId));
  }

  private play(message: MidiMessage, source: NoteSource): void {
    switch (message.type) {
      case 'noteOn': {
        // Une touche MIDI ne compte pas comme un geste dans la page.
        const blocked = navigator.userActivation?.hasBeenActive === false;
        this._needsGesture.set(blocked);
        if (!blocked) {
          this.performance.noteOn(message.note, message.velocity, source);
        }
        break;
      }
      case 'noteOff':
        this.performance.noteOff(message.note, source);
        break;
      case 'controlChange':
        if (message.controller === CC.SUSTAIN) {
          this.performance.setPedal(message.value >= 64, source);
        } else if (
          message.controller === CC.ALL_NOTES_OFF ||
          message.controller === CC.ALL_SOUND_OFF
        ) {
          this.performance.releaseSource(source);
        }
        break;
    }
  }
}
