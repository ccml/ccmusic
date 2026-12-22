import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

/** Cadre des pages de Théorie : la barre « Accords · Gammes · Solfège », fixe en haut de page. */
@Component({
  selector: 'app-theorie-section',
  templateUrl: './theorie-section.component.html',
  styleUrl: './theorie-section.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, TranslatePipe],
})
export class TheorieSectionComponent {
  protected readonly liens = [
    { path: '/theorie/accords', cle: 'theorie.accueil.liens.accords' },
    { path: '/theorie/gammes', cle: 'theorie.accueil.liens.gammes' },
    { path: '/theorie/lecons', cle: 'theorie.accueil.liens.solfege' },
  ];
}
