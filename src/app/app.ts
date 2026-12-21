import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  viewChild,
} from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguagePickerComponent } from './core/i18n/language-picker.component';
import { AppUpdateService } from './core/pwa/app-update.service';
import { BoutonClavierMidiComponent } from './core/ui/clavier-midi/bouton-clavier-midi.component';

interface Section {
  readonly path: string;
  readonly label: string;
}

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    TranslatePipe,
    LanguagePickerComponent,
    BoutonClavierMidiComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  /** Vérifie dès le lancement si une nouvelle version est disponible. */
  protected readonly update = inject(AppUpdateService);

  private readonly entete = viewChild.required<ElementRef<HTMLElement>>('entete');

  constructor() {
    // Hauteur de l'en-tête, en variable CSS : les instruments plein écran (synthé, rack)
    // occupent exactement la hauteur restante.
    const document = inject(DOCUMENT);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const header = this.entete().nativeElement;
      let hauteur = -1;
      const poser = () => {
        if (header.offsetHeight === hauteur) return;
        hauteur = header.offsetHeight;
        document.documentElement.style.setProperty('--entete-h', `${hauteur}px`);
      };
      poser();
      // Hors du rappel de l'observateur : changer la mise en page pendant celui-ci
      // déclencherait « ResizeObserver loop completed with undelivered notifications ».
      const observer = new ResizeObserver(() => requestAnimationFrame(poser));
      observer.observe(header);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected readonly sections: readonly Section[] = [
    { path: '/theorie', label: 'menu.theorie' },
    { path: '/timbre', label: 'menu.timbre' },
    { path: '/synthe', label: 'menu.synthe' },
    { path: '/partition', label: 'menu.partition' },
    { path: '/sons', label: 'menu.sons' },
    // « Pratique » n'est pas au menu : pages cachées, joignables par leur adresse seulement.
  ];
}
