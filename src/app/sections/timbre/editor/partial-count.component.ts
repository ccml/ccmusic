import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { MAX_PARTIALS } from '../core/timbre/timbre';

/** Nombre de partiels : un de plus, un de moins, ou un nombre tapé. */
@Component({
  selector: 'app-partial-count',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      [attr.aria-label]="'timbre.partiels.retirer' | translate"
      [title]="'timbre.partiels.retirer' | translate"
      [disabled]="count() <= 1"
      (click)="countChange.emit(count() - 1)"
    >
      −
    </button>
    <input
      type="number"
      inputmode="numeric"
      [attr.aria-label]="'timbre.partiels.nombre' | translate"
      [title]="'timbre.partiels.nombreAide' | translate: { max }"
      min="1"
      [max]="max"
      step="1"
      [value]="count()"
      (change)="onChange($event)"
      (keydown.enter)="leave($event)"
    />
    <button
      type="button"
      [attr.aria-label]="'timbre.partiels.ajouter' | translate"
      [title]="'timbre.partiels.ajouterAide' | translate"
      [disabled]="count() >= max"
      (click)="countChange.emit(count() + 1)"
    >
      +
    </button>
  `,
  imports: [TranslatePipe],
  styleUrl: './partial-count.component.scss',
})
export class PartialCountComponent {
  readonly count = input.required<number>();
  readonly countChange = output<number>();
  protected readonly max = MAX_PARTIALS;

  /** Valide la saisie et rend les touches au clavier musical. */
  protected leave(event: Event): void {
    (event.target as HTMLInputElement).blur();
  }

  protected onChange(event: Event): void {
    const field = event.target as HTMLInputElement;
    const typed = Math.round(field.valueAsNumber);
    const count = Number.isNaN(typed) ? this.count() : Math.min(this.max, Math.max(1, typed));
    // Une saisie vide ou hors bornes peut laisser le réglage inchangé, et donc
    // l'affichage : on le remet à jour ici.
    field.value = String(count);
    if (count !== this.count()) {
      this.countChange.emit(count);
    }
  }
}
