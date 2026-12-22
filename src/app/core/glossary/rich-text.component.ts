import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { parseRichText } from './rich-text';
import { TermComponent } from './term.component';

/** Texte enrichi : mots du lexique, liens vers une page, noms des commandes à l'écran. */
@Component({
  selector: 'app-rich-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TermComponent, TranslatePipe],
  template: `@for (segment of segments(); track $index) {
    @if (segment.term; as term) {
      <app-term [term]="term" [text]="segment.text" />
    } @else if (segment.link; as link) {
      <a [routerLink]="link">{{ segment.text }}</a>
    } @else if (segment.label; as label) {
      <strong>{{ label | translate }}</strong>
    } @else {
      <ng-container>{{ segment.text }}</ng-container>
    }
  }`,
  preserveWhitespaces: false,
})
export class RichTextComponent {
  readonly source = input.required<string>();
  protected readonly segments = computed(() => parseRichText(this.source()));
}
