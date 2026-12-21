import { Component, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Alteration, NoteGamme, NoteNonAlteree, Solfege, ToucheClavier } from '../../../../music/solfege';
import { ClavierComponent } from '../../../../core/ui/clavier/clavier.component';
import { EcouterComponent } from '../../../../core/ui/ecouter/ecouter.component';
import { FONCTIONS_TABLE } from '../../fonctions-table';

function fondamentale(note: NoteNonAlteree, alteration: Alteration = null): NoteGamme {
  return {
    noteNonAlteree: note,
    alteration,
    nbrAlteration: alteration ? 1 : 0,
    fonctionNote: Solfege.FONCTION_NOTE_FONDAMENTALE
  };
}

@Component({
    selector: 'app-theorie-fonctions-notes',
    templateUrl: './theorie-fonctions-notes.component.html',
    styleUrls: ['./theorie-fonctions-notes.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [TranslatePipe, ClavierComponent, EcouterComponent]
})
export class TheorieFonctionsNotesComponent implements OnInit {

  public solfege = inject(Solfege);

  public readonly fonctionsTable = FONCTIONS_TABLE;

  /** DO4 (= 60), première touche du clavier d'une octave. */
  public readonly do4 = 60;
  /** RE♯3 / MI♭3 : la même touche sur les claviers commençant à DO3. */
  public readonly reDiese3 = [51];

  public clavierOctave: ToucheClavier[] = [];
  public clavierDo: ToucheClavier[] = [];
  public clavierDo3: ToucheClavier[] = [];
  public clavierLa: ToucheClavier[] = [];
  public clavierSiBemol: ToucheClavier[] = [];
  public clavierReDiese: ToucheClavier[] = [];
  public clavierMiBemol: ToucheClavier[] = [];

  ngOnInit(): void {
    //
    this.refreshClavierPiano();
  }

  refreshClavierPiano() {
    const noteDo = fondamentale(Solfege.NOTE_C);
    this.clavierOctave = this.solfege.getClavierPianoFromTo(noteDo, 4, 4);
    this.clavierDo = this.solfege.getClavierPianoFromTo(noteDo, 3, 4);
    this.clavierDo3 = this.solfege.getClavierPianoFromTo(noteDo, 3, 5);
    this.clavierLa = this.solfege.getClavierPianoFromTo(fondamentale(Solfege.NOTE_A), 3, 5);
    this.clavierSiBemol = this.solfege.getClavierPianoFromTo(fondamentale(Solfege.NOTE_B, Solfege.ALTERATION_BEMOL), 3, 5);
    this.clavierReDiese = this.solfege.getClavierPianoFromTo(fondamentale(Solfege.NOTE_D, Solfege.ALTERATION_DIESE), 3, 5);
    this.clavierMiBemol = this.solfege.getClavierPianoFromTo(fondamentale(Solfege.NOTE_E, Solfege.ALTERATION_BEMOL), 3, 5);
  }

}
