import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LANGUAGES, Language, LanguageService } from './language.service';

/** Sélecteur de langue de la coque : FR · EN · IT. */
@Component({
  selector: 'app-language-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <div class="langs" role="group" [attr.aria-label]="'langue.choisir' | translate">
      @for (lang of languages; track lang) {
        <button
          type="button"
          class="lang"
          [class.on]="language.current() === lang"
          [attr.aria-pressed]="language.current() === lang"
          [attr.lang]="lang"
          [title]="'langue.' + lang | translate"
          (click)="choose(lang)"
        >
          {{ lang.toUpperCase() }}
        </button>
      }
    </div>
  `,
  styles: `
    .langs {
      display: inline-flex;
      gap: 2px;
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 2px;
    }
    .lang {
      border: 0;
      background: transparent;
      color: var(--ink2);
      font: 600 11px/1 var(--mono);
      letter-spacing: 0.08em;
      padding: 6px 9px;
      border-radius: 999px;
      cursor: pointer;
    }
    .lang:hover {
      color: var(--ink);
    }
    .lang.on {
      background: var(--accent);
      color: #fff;
    }
  `,
})
export class LanguagePickerComponent {
  protected readonly language = inject(LanguageService);
  protected readonly languages = LANGUAGES;

  protected choose(lang: Language): void {
    void this.language.use(lang);
  }
}
