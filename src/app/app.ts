import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, map } from 'rxjs';
import { LanguagePickerComponent } from './core/i18n/language-picker.component';
import { AppUpdateService } from './core/pwa/app-update.service';
import { OfflineSamplesService } from './core/pwa/offline-samples.service';
import { LanguageService } from './core/i18n/language.service';
import { numberFormat } from './core/i18n/number-format';
import { ManualPanelComponent } from './core/manual/manual-panel.component';
import { ManualService } from './core/manual/manual.service';
import { BoutonClavierMidiComponent } from './core/ui/clavier-midi/bouton-clavier-midi.component';

interface Page {
  readonly path: string;
  readonly label: string;
}

interface Section extends Page {
  /** Tracé SVG (24×24, trait) de l'icône, seule visible quand le menu est replié. */
  readonly icone: string;
  readonly pages: readonly Page[];
}

/** Sous cette largeur : barre en haut et menu en tiroir (même seuil que app.scss). */
const MOBILE = '(max-width: 900px)';
const CLE_REPLIE = 'ccmusic.menu.replie';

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
    ManualPanelComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  host: { '(document:keydown.escape)': 'fermer()' },
})
export class App {
  /** Vérifie dès le lancement si une nouvelle version est disponible. */
  protected readonly update = inject(AppUpdateService);
  /** Application installée : les échantillons d'instruments se téléchargent pour le hors ligne. */
  protected readonly echantillons = inject(OfflineSamplesService);
  protected readonly manuel = inject(ManualService);
  private readonly langue = inject(LanguageService);
  protected readonly pourcentEchantillons = computed(() => {
    const s = this.echantillons.status();
    if (s?.state !== 'loading') return '';
    return numberFormat(this.langue.current(), { style: 'percent' }).format(s.done / s.total);
  });
  private readonly router = inject(Router);

  private readonly entete = viewChild.required<ElementRef<HTMLElement>>('entete');
  private readonly boutonMenu = viewChild<ElementRef<HTMLButtonElement>>('boutonMenu');
  private readonly boutonFermer = viewChild<ElementRef<HTMLButtonElement>>('boutonFermer');

  /** Menu en colonne (ordinateur) ou en tiroir (téléphone). */
  protected readonly mobile = signal(false);
  /** Tiroir ouvert (téléphone seulement). */
  protected readonly ouvert = signal(false);
  /** Colonne réduite aux icônes (ordinateur), retenue d'une visite à l'autre. */
  protected readonly replie = signal(lireReplie());
  /** Le repli ne s'applique pas au tiroir du téléphone. */
  protected readonly replieVisible = computed(() => this.replie() && !this.mobile());

  protected readonly sections: readonly Section[] = [
    {
      path: '/theorie',
      label: 'menu.theorie',
      icone: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
      pages: [
        { path: '/theorie/accords', label: 'menu.accords' },
        { path: '/theorie/gammes', label: 'menu.gammes' },
        { path: '/theorie/lecons', label: 'menu.solfege' },
      ],
    },
    {
      path: '/timbre',
      label: 'menu.timbre',
      icone: 'M2 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0',
      pages: [],
    },
    {
      path: '/synthe',
      label: 'menu.synthe',
      icone: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
      pages: [
        { path: '/synthe/analogique', label: 'menu.analogique' },
        { path: '/synthe/modulaire', label: 'menu.modulaire' },
      ],
    },
    {
      path: '/partition',
      label: 'menu.partition',
      icone: 'M3 6h18M3 10h18M3 14h18M3 18h18M15 18V6',
      pages: [],
    },
    {
      path: '/sons',
      label: 'menu.sons',
      icone: 'M4 4h6v16H4zM14 4l6 1.5-3.5 15-6-1.5z',
      pages: [],
    },
    {
      path: '/manuel',
      label: 'menu.manuel',
      icone: 'M12 6c-2-1.6-5-2-9-2v14c4 0 7 .4 9 2 2-1.6 5-2 9-2V4c-4 0-7 .4-9 2zM12 6v14',
      pages: [],
    },
    // « Pratique » n'est pas au menu : pages cachées, joignables par leur adresse seulement.
  ];

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** Où l'on est, pour la barre du téléphone : section, et page de la section s'il y en a une. */
  protected readonly lieu = computed(() => {
    const url = this.url().split(/[?#]/)[0];
    const dans = (path: string) => url === path || url.startsWith(path + '/');
    const section = this.sections.find((s) => dans(s.path));
    if (!section) return null;
    return { section: section.label, page: section.pages.find((p) => dans(p.path))?.label };
  });

  constructor() {
    const document = inject(DOCUMENT);
    const destroyRef = inject(DestroyRef);

    // Le tiroir se ferme quand on change de page.
    const sub = this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => this.ouvert.set(false));
    destroyRef.onDestroy(() => sub.unsubscribe());

    afterNextRender(() => {
      const media = window.matchMedia(MOBILE);
      const suivre = () => {
        this.mobile.set(media.matches);
        if (!media.matches) this.ouvert.set(false);
      };
      suivre();
      media.addEventListener('change', suivre);
      destroyRef.onDestroy(() => media.removeEventListener('change', suivre));

      // Hauteur de la barre du haut (0 sur ordinateur), en variable CSS : les instruments
      // plein écran (synthé, rack, timbre) occupent exactement la hauteur restante.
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

  protected ouvrir(): void {
    this.ouvert.set(true);
    // Le focus passe dans le tiroir, sur son bouton de fermeture.
    setTimeout(() => this.boutonFermer()?.nativeElement.focus());
  }

  protected fermer(): void {
    if (!this.ouvert()) return;
    this.ouvert.set(false);
    this.boutonMenu()?.nativeElement.focus();
  }

  protected basculer(): void {
    const replie = !this.replie();
    this.replie.set(replie);
    try {
      localStorage.setItem(CLE_REPLIE, replie ? '1' : '0');
    } catch {
      /* stockage refusé : le choix vaut pour cette visite */
    }
  }
}

function lireReplie(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(CLE_REPLIE) === '1';
  } catch {
    return false;
  }
}
