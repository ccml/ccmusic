import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ChapterId } from './manual';
import { ManualService } from './manual.service';

/** Bouton « ? » d'un instrument : ouvre son chapitre du manuel à côté de lui. */
@Component({
  selector: 'app-manual-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `<button
    type="button"
    [title]="'manuel.ouvrir' | translate"
    [attr.aria-label]="'manuel.ouvrir' | translate"
    [attr.aria-expanded]="manual.chapter() === chapter()"
    #button
    (click)="manual.toggle(chapter(), button)"
  >
    ?
  </button>`,
  styles: `
    button {
      min-width: 36px;
      min-height: 32px;
      font: inherit;
      font-weight: 700;
      color: inherit;
      background: transparent;
      border: 1px solid color-mix(in srgb, currentColor 35%, transparent);
      border-radius: 8px;
    }
    button[aria-expanded='true'] {
      border-color: currentColor;
    }
  `,
})
export class ManualButtonComponent {
  readonly chapter = input.required<ChapterId>();
  protected readonly manual = inject(ManualService);
}
