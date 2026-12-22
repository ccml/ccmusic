import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RichTextComponent } from '../glossary/rich-text.component';
import { LanguageService } from '../i18n/language.service';
import { Chapter, ChapterId, chapterEntry, chapterUrl, readingLanguage } from './manual';
import { ManualFigureComponent } from './manual-figure.component';
import { ManualSettingsComponent } from './manual-settings.component';

/** Un chapitre du manuel, le même dans la page « Manuel » et dans le panneau. */
@Component({
  selector: 'app-chapter-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ManualFigureComponent, ManualSettingsComponent, RichTextComponent, TranslatePipe],
  templateUrl: './chapter-view.component.html',
  styleUrl: './chapter-view.component.scss',
  host: { '[class.wide]': 'wide()' },
})
export class ChapterViewComponent {
  readonly chapter = input.required<ChapterId>();
  /** Page entière : sommaire dans une colonne à gauche. */
  readonly wide = input(false);
  /** Section à montrer à l'ouverture (ancre de l'adresse). */
  readonly start = input<string | null>(null);
  /** Section choisie dans le sommaire. */
  readonly sectionChange = output<string>();

  protected readonly language = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly textLanguage = computed(() =>
    readingLanguage(chapterEntry(this.chapter()), this.language.current()),
  );
  protected readonly translated = computed(() => this.textLanguage() === this.language.current());
  protected readonly content = httpResource<Chapter>(() =>
    chapterUrl(this.chapter(), this.textLanguage()),
  );

  private started = false;

  constructor() {
    afterRenderEffect(() => {
      const id = this.start();
      if (this.started || !this.content.hasValue()) {
        return;
      }
      this.started = true;
      if (id) {
        this.show(id);
      }
    });
  }

  /** Un clic ordinaire reste sur place ; Ctrl/Cmd + clic garde son usage. */
  protected onLink(event: MouseEvent, id: string): void {
    if (event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    event.preventDefault();
    this.show(id);
    this.sectionChange.emit(id);
  }

  private show(id: string): void {
    // Un identifiant venu de l'adresse n'est pas forcément un sélecteur valide.
    const heading = [...this.host.nativeElement.querySelectorAll<HTMLElement>('h2[id]')].find(
      (h) => h.id === id,
    );
    if (!heading) {
      return;
    }
    const box = heading.closest('[data-manual-scroll]');
    if (box) {
      // Panneau : lui seul défile, la page de l'instrument ne bouge pas.
      box.scrollTop += heading.getBoundingClientRect().top - box.getBoundingClientRect().top - 12;
    } else {
      // Bootstrap anime le défilement de la page : un long saut se perdrait en route.
      heading.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    heading.focus({ preventScroll: true });
  }
}
