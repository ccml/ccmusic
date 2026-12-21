import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

interface Carte {
  readonly path: string;
  readonly cle: string;
  readonly numero: string;
}

/** Accueil : les quatre sections de CCMusic, et les outils qui les relient. */
@Component({
  selector: 'app-accueil',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe],
  templateUrl: './accueil.component.html',
  styleUrl: './accueil.component.scss',
})
export class AccueilComponent {
  protected readonly cartes: readonly Carte[] = [
    { path: '/theorie', cle: 'theorie', numero: '01' },
    { path: '/timbre', cle: 'timbre', numero: '02' },
    { path: '/synthe', cle: 'synthe', numero: '03' },
    { path: '/partition', cle: 'partition', numero: '04' },
  ];
}
