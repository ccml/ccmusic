import { NoteNamePipe } from '../../../../core/i18n/note-name.pipe';
import { Component, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { NoteGamme, Solfege, ToucheClavier } from '../../../../music/solfege';
import { ClavierComponent } from '../../../../core/ui/clavier/clavier.component';
import { EcouterComponent } from '../../../../core/ui/ecouter/ecouter.component';
import { FONCTIONS_TABLE } from '../../fonctions-table';

@Component({
    selector: 'app-theorie-gammes',
    templateUrl: './theorie-gammes.component.html',
    styleUrls: ['./theorie-gammes.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [RouterLink, TranslatePipe, NoteNamePipe, ClavierComponent, EcouterComponent]
})
export class TheorieGammesComponent implements OnInit {

  public solfege = inject(Solfege);

  public readonly fonctionsTable = FONCTIONS_TABLE;

  public readonly degres = [
    { degre: 'I', demiTons: 0, nom: 'theorie.lecons.gammes.degres.1', note: 'C', fonction: '1' },
    { degre: 'II', demiTons: 2, nom: 'theorie.lecons.gammes.degres.2', note: 'D', fonction: '2' },
    { degre: 'III', demiTons: 4, nom: 'theorie.lecons.gammes.degres.3', note: 'E', fonction: '3' },
    { degre: 'IV', demiTons: 5, nom: 'theorie.lecons.gammes.degres.4', note: 'F', fonction: '4' },
    { degre: 'V', demiTons: 7, nom: 'theorie.lecons.gammes.degres.5', note: 'G', fonction: '5' },
    { degre: 'VI', demiTons: 9, nom: 'theorie.lecons.gammes.degres.6', note: 'A', fonction: '6' },
    { degre: 'VII', demiTons: 11, nom: 'theorie.lecons.gammes.degres.7', note: 'B', fonction: '7' },
    { degre: 'VIII', demiTons: 12, nom: 'theorie.lecons.gammes.degres.8', note: 'C', fonction: '8' }
  ];

  /** Hauteurs MIDI (DO3 = 48, début des claviers affichés). */
  public readonly sons = {
    doMajeur: [48, 50, 52, 53, 55, 57, 59, 60],
    siBemolMajeur: [58, 60, 62, 63, 65, 67, 69, 70],
    doMineur: [48, 50, 51, 53, 55, 56, 58, 60]
  };

  public clavierDo: ToucheClavier[] = [];
  public clavierSiBemol: ToucheClavier[] = [];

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
    const noteSiBemol = {
      noteNonAlteree: Solfege.NOTE_B,
      alteration: Solfege.ALTERATION_BEMOL,
      nbrAlteration: 1,
      fonctionNote: Solfege.FONCTION_NOTE_FONDAMENTALE
    } as NoteGamme;
    this.clavierDo = this.solfege.getClavierPianoFromTo(noteDo, 3, 5);
    this.clavierSiBemol = this.solfege.getClavierPianoFromTo(noteSiBemol, 3, 5);
  }

  /** Gamme majeure : toutes les fonctions non bémolisées. */
  isInGamme = (touche: ToucheClavier): boolean => touche.note.fonctionNote[0] != 'b';
}
