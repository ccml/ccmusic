import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { injectTranslate } from '../i18n/translate';
import { ChapterViewComponent } from './chapter-view.component';
import { ChapterId, chapterEntry } from './manual';
import { ManualService } from './manual.service';

const pathOf = (url: string) => url.split(/[?#]/)[0];

/**
 * Chapitre ouvert à côté de l'instrument, qui reste jouable : pas de voile ni de focus
 * enfermé. Il se referme quand on change de page.
 */
@Component({
  selector: 'app-manual-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChapterViewComponent, RouterLink, TranslatePipe],
  template: `
    <header>
      <h2 #title tabindex="-1">{{ entry().title | translate }}</h2>
      <a [routerLink]="['/manuel', chapter()]">{{ 'manuel.pageEntiere' | translate }}</a>
      <button
        type="button"
        [title]="'manuel.fermer' | translate"
        [attr.aria-label]="'manuel.fermer' | translate"
        (click)="manual.close()"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </header>
    <div class="body" data-manual-scroll>
      <app-chapter-view [chapter]="chapter()" />
    </div>
  `,
  styleUrl: './manual-panel.component.scss',
  host: {
    role: 'complementary',
    '[attr.aria-label]': 'label()',
    '(keydown.escape)': 'onEscape($event)',
  },
})
export class ManualPanelComponent {
  readonly chapter = input.required<ChapterId>();
  protected readonly manual = inject(ManualService);
  protected readonly entry = computed(() => chapterEntry(this.chapter()));
  private readonly t = injectTranslate();
  protected readonly label = computed(() => this.t('manuel.titre'));
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  constructor() {
    const router = inject(Router);
    const openedAt = pathOf(router.url);
    router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationEnd && pathOf(event.urlAfterRedirects) !== openedAt) {
        this.manual.close();
      }
    });
    afterNextRender(() => this.title().nativeElement.focus());
  }

  /** Échap ferme d'abord la définition ouverte, s'il y en a une. */
  protected onEscape(event: Event): void {
    if (!(event.currentTarget as HTMLElement).querySelector(':popover-open')) {
      this.manual.close();
    }
  }
}
