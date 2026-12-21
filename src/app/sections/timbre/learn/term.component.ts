import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { GLOSSARY, TermKey } from '../core/lessons/glossary';

let count = 0;

/** Mot du lexique : un clic ouvre sa définition. Sans texte, un simple « ? ». */
@Component({
  selector: 'app-term',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button
      type="button"
      [class.mark]="!text()"
      [attr.popovertarget]="id"
      [attr.aria-label]="
        text()
          ? null
          : ('timbre.lexique.definitionDe' | translate: { term: entry().title | translate })
      "
    >
      {{ text() || '?' }}</button
    ><span popover class="definition" [id]="id"
      ><strong>{{ entry().title | translate }}</strong> {{ entry().definition | translate }}</span
    >`,
  imports: [TranslatePipe],
  styleUrl: './term.component.scss',
})
export class TermComponent {
  readonly term = input.required<TermKey>();
  readonly text = input('');

  protected readonly id = `definition-${++count}`;
  protected readonly entry = computed(() => GLOSSARY[this.term()]);
}
