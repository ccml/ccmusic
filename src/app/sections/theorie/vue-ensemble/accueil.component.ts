import { Component, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { NoteGamme, Solfege, ToucheClavier } from '../../../music/solfege';
import { ClavierComponent } from '../../../core/ui/clavier/clavier.component';

@Component({
    selector: 'app-accueil',
    templateUrl: './accueil.component.html',
    styleUrls: ['./accueil.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [RouterLink, TranslatePipe, ClavierComponent]
})
export class AccueilComponent implements OnInit {

  private solfege = inject(Solfege);

  public readonly entries = [
    {
      path: '/theorie/accords',
      titleKey: 'menu.accords',
      body: 'theorie.accueil.accords'
    },
    {
      path: '/theorie/gammes',
      titleKey: 'menu.gammes',
      body: 'theorie.accueil.gammes'
    },
    {
      path: '/theorie/lecons',
      titleKey: 'menu.theorie',
      body: 'theorie.accueil.lecons'
    }
  ];

  /** Surtitre : un lien par page de la théorie. */
  protected readonly liens = [
    { path: '/theorie/accords', cle: 'theorie.accueil.liens.accords' },
    { path: '/theorie/gammes', cle: 'theorie.accueil.liens.gammes' },
    { path: '/theorie/lecons', cle: 'theorie.accueil.liens.solfege' },
  ];

  public clavierPiano: ToucheClavier[] = [];

  ngOnInit(): void {
    //
    this.clavierPiano = this.solfege.getClavierPiano({
      noteNonAlteree: Solfege.NOTE_C,
      alteration: null,
      nbrAlteration: 0,
      fonctionNote: Solfege.FONCTION_NOTE_FONDAMENTALE
    } as NoteGamme);
  }

}
