import { Component, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { NoteGamme, Solfege, ToucheClavier } from '../../../../music/solfege';
import { ClavierComponent } from '../../../../core/ui/clavier/clavier.component';
import { EcouterComponent } from '../../../../core/ui/ecouter/ecouter.component';

@Component({
    selector: 'app-theorie-accords',
    templateUrl: './theorie-accords.component.html',
    styleUrls: ['./theorie-accords.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [RouterLink, TranslatePipe, ClavierComponent, EcouterComponent]
})
export class TheorieAccordsComponent implements OnInit {

  public solfege = inject(Solfege);

  /** Hauteurs MIDI (DO3 = 48, début du clavier affiché). */
  public readonly doMajeur = [48, 52, 55];
  public readonly doMineur = [48, 51, 55];

  public clavierPiano: ToucheClavier[] = [];
  public selectedTouches: ToucheClavier[] = [];

  ngOnInit(): void {
    //
    this.refreshClavierPiano();
  }

  refreshClavierPiano() {
    const noteDo = {
      noteNonAlteree: Solfege.NOTE_C,
      alteration: null,
      nbrAlteration: 0,
      fonctionNote: Solfege.FONCTION_NOTE_FONDAMENTALE
    } as NoteGamme;
    this.clavierPiano = this.solfege.getClavierPianoFromTo(noteDo, 3, 4);
    // DO majeur : DO (1), MI (3), SOL (5) sur la première octave
    this.selectedTouches = [
      this.clavierPiano[0],
      this.clavierPiano[4],
      this.clavierPiano[7]
    ];
  }

  isInchord = (touche: ToucheClavier): boolean => this.selectedTouches.indexOf(touche) !== -1;

}
