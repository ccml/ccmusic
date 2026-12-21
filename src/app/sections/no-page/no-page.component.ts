import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-no-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe],
  template: `
    <section class="wrap page-head">
      <span class="eyebrow accent">404</span>
      <h1>{{ 'introuvable.titre' | translate }}</h1>
      <p class="muted mt-3">{{ 'introuvable.texte' | translate }}</p>
      <p class="mt-4">
        <a class="chip on" routerLink="/">{{ 'introuvable.retour' | translate }}</a>
      </p>
    </section>
  `,
})
export class NoPageComponent {}
