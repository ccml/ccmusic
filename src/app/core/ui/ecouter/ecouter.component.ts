import { Component, ChangeDetectionStrategy, computed, inject, input } from '@angular/core';
import { PianoAudioService } from '../../audio/piano-audio.service';

export type ModeEcoute = 'suite' | 'plaque' | 'arpege' | 'intervalle';

/**
 * Bouton « ▶ » qui joue des notes (hauteurs MIDI, DO3 = 48).
 * Si `audioId` est celui d'un clavier affiché, ses touches s'allument pendant la lecture.
 */
@Component({
  selector: 'app-ecouter',
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <button type="button" class="chip soft ecouter" [class.compact]="compact()" [class.on]="enCours()"
            [attr.aria-label]="ariaLabel()" [attr.title]="ariaLabel()" (click)="jouer()">
      <span aria-hidden="true">▶</span> <ng-content />
    </button>
  `
})
export class EcouterComponent {
  private audio = inject(PianoAudioService);

  notes = input.required<number[]>();
  mode = input<ModeEcoute>('suite');
  audioId = input('ecouter');
  /** Écart entre deux notes d'une suite (secondes). */
  pas = input(0.36);
  compact = input(false);
  ariaLabel = input<string | null>(null);

  enCours = computed(() => this.audio.lecture() === this.cle());

  /** Identifiant unique de ce bouton (pour l'état « en cours »), les touches restent celles de `audioId`. */
  private cle = computed(() => `${this.audioId()}|${this.mode()}|${this.notes().join(',')}`);

  jouer(): void {
    if (this.enCours()) {
      this.audio.stop();
      return;
    }
    const notes = this.notes();
    switch (this.mode()) {
      case 'plaque': this.audio.jouerAccord(notes, this.audioId(), false); break;
      case 'arpege': this.audio.jouerAccord(notes, this.audioId(), true); break;
      case 'intervalle': this.audio.jouerIntervalle(notes[0], notes[notes.length - 1], this.audioId()); break;
      default: this.audio.jouerSuite(notes, this.audioId(), this.pas());
    }
    this.audio.lecture.set(this.cle());
  }
}
