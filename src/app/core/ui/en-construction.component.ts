import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/** Page provisoire d'une section pas encore intégrée. */
@Component({
  selector: 'app-en-construction',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <section class="wrap page-head">
      <span class="eyebrow accent">{{ 'commun.enConstruction' | translate }}</span>
      <h1>{{ titre() | translate }}</h1>
    </section>
  `,
})
export class EnConstructionComponent {
  readonly titre = input.required<string>();
}
