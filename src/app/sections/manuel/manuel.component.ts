import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ChapterViewComponent } from '../../core/manual/chapter-view.component';
import { CHAPTERS, ChapterId, chapterEntry } from '../../core/manual/manual';

/** Page « Manuel » : un chapitre entier, à lire ou à imprimer. */
@Component({
  selector: 'app-manuel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChapterViewComponent, RouterLink, RouterLinkActive, TranslatePipe],
  template: `
    <div class="wrap">
      <header>
        <div>
          <span class="eyebrow accent">{{ 'manuel.titre' | translate }}</span>
          <h1>{{ entree().title | translate }}</h1>
        </div>
        <button type="button" class="btn btn-outline-secondary btn-sm" (click)="imprimer()">
          {{ 'manuel.imprimer' | translate }}
        </button>
      </header>
      @if (chapitres.length > 1) {
        <nav class="chips" [attr.aria-label]="'manuel.chapitresAria' | translate">
          @for (c of chapitres; track c.id) {
            <a class="chip" [routerLink]="['/manuel', c.id]" routerLinkActive="on">{{
              c.title | translate
            }}</a>
          }
        </nav>
      }
      <app-chapter-view
        [chapter]="chapitre()"
        [wide]="true"
        [start]="ancre"
        (sectionChange)="retenir($event)"
      />
    </div>
  `,
  styles: `
    .wrap {
      padding-top: 40px;
      padding-bottom: 80px;
    }
    header {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 32px;
    }
    h1 {
      margin-top: 8px;
      font-weight: 600;
      letter-spacing: -0.02em;
    }
    nav {
      margin-bottom: 32px;
    }
    @media print {
      button,
      nav {
        display: none;
      }
    }
  `,
})
export class ManuelComponent {
  /** Donnée de la route. */
  readonly chapitre = input.required<ChapterId>();
  protected readonly chapitres = CHAPTERS;
  protected readonly entree = computed(() => chapterEntry(this.chapitre()));
  protected readonly ancre = inject(ActivatedRoute).snapshot.fragment;
  private readonly location = inject(Location);

  /** L'adresse suit la section lue, pour pouvoir la partager. */
  protected retenir(section: string): void {
    this.location.replaceState(`/manuel/${this.chapitre()}#${section}`);
  }

  protected imprimer(): void {
    window.print();
  }
}
