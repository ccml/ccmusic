import { Component, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { NoteGamme, Solfege, ToucheClavier } from '../../../../music/solfege';
import { ClavierComponent } from '../../../../core/ui/clavier/clavier.component';
import { EcouterComponent } from '../../../../core/ui/ecouter/ecouter.component';
import { NoteNamePipe } from '../../../../core/i18n/note-name.pipe';

@Component({
    selector: 'app-theorie-notes',
    templateUrl: './theorie-notes.component.html',
    styleUrls: ['./theorie-notes.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NoteNamePipe, TranslatePipe, ClavierComponent, EcouterComponent]
})
export class TheorieNotesComponent implements OnInit {

  public solfege = inject(Solfege);

  public clavierPiano: ToucheClavier[] = [];

  /** Hauteurs MIDI utilisées par les boutons d'écoute (DO3 = 48, début du clavier affiché). */
  public readonly sons = {
    gammeDo: [48, 50, 52, 53, 55, 57, 59, 60],
    doRe: [48, 50],
    miFa: [52, 53],
    chromatique: [48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60],
    octaveDo: [48, 60],
    octaveFa: [53, 65]
  };

  public readonly notesPures = [ Solfege.NOTE_C, Solfege.NOTE_D, Solfege.NOTE_E, Solfege.NOTE_F, Solfege.NOTE_G, Solfege.NOTE_A, Solfege.NOTE_B ];

  /** Les 12 notes dans l'ordre ; une touche noire a deux noms. */
  public readonly ordreNotes: readonly (readonly string[])[] = [
    ['C'], ['C#', 'Db'], ['D'], ['D#', 'Eb'], ['E'], ['F'],
    ['F#', 'Gb'], ['G'], ['G#', 'Ab'], ['A'], ['A#', 'Bb'], ['B']
  ];

  ngOnInit(): void {
    //
    this.refreshClavierPiano();
  }

  refreshClavierPiano() {
    let note_do = {
      noteNonAlteree: Solfege.NOTE_C,
      alteration: null,
      nbrAlteration: 0,
      fonctionNote: Solfege.FONCTION_NOTE_FONDAMENTALE
    } as NoteGamme;
    this.clavierPiano = this.solfege.getClavierPiano(note_do);
  }

}
