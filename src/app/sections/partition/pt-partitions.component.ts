import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../core/i18n/language.service';
import { Partition } from './partition.modele';

/** Liste des partitions enregistrées dans le navigateur : enregistrement, ouverture, suppression. */
@Component({
  selector: 'app-pt-partitions',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [TranslatePipe],
  template: `
    <div class="save">
      <input class="pg-name field" [value]="nom()" (input)="nom.set($any($event.target).value)"
             (keydown.enter)="enregistrer.emit(nomPropre())"
             [attr.aria-label]="'partition.stock.nom' | translate"
             [attr.placeholder]="'partition.stock.nom' | translate" />
      <button type="button" class="chip on" [disabled]="!nomPropre()" (click)="enregistrer.emit(nomPropre())">
        {{ (courant() ? 'partition.stock.enregistrer' : 'partition.stock.enregistrerNouvelle') | translate }}
      </button>
      @if (courant()) {
        <button type="button" class="chip" [disabled]="!nomPropre()" (click)="copier.emit(nomPropre())">
          {{ 'partition.stock.copie' | translate }}
        </button>
      }
      @if (message(); as m) {
        <span class="muted msg" role="status">{{ m | translate }}</span>
      }
    </div>

    @if (!disponible()) {
      <p class="muted msg">{{ 'partition.stock.indisponible' | translate }}</p>
    } @else if (partitions().length) {
      <ul class="list">
        @for (p of partitions(); track p.id) {
          <li [class.current]="p.id === courant()">
            <div class="info">
              <span class="strong">{{ p.titre }}</span>
              <span class="muted mono">
                {{ 'partition.stock.resume' | translate: { n: p.mesures.length, date: date(p.maj) } }}
              </span>
            </div>
            @if (aSupprimer() === p.id) {
              <span class="muted">{{ 'partition.stock.confirmer' | translate }}</span>
              <button type="button" class="mini on" (click)="supprimer.emit(p); aSupprimer.set(null)">
                {{ 'partition.stock.oui' | translate }}
              </button>
              <button type="button" class="mini" (click)="aSupprimer.set(null)">{{ 'partition.stock.non' | translate }}</button>
            } @else {
              <button type="button" class="mini" (click)="ouvrir.emit(p)">{{ 'partition.stock.ouvrir' | translate }}</button>
              <button type="button" class="mini" (click)="aSupprimer.set(p.id)">{{ 'partition.stock.supprimer' | translate }}</button>
            }
          </li>
        }
      </ul>
    } @else {
      <p class="muted msg">{{ 'partition.stock.aucune' | translate }}</p>
    }
  `,
  styles: `
    :host { display: block; margin-top: 22px; }
    .save { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .field { flex: 0 1 280px; border-color: var(--line); background: var(--bg); padding: 8px 10px; }
    .chip:disabled { opacity: .5; cursor: default; }
    .msg { font-size: 13px; }
    p.msg { margin-top: 18px; }
    .list { list-style: none; margin: 18px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; max-width: 760px; }
    li {
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 10px 14px;
      border: 1px solid var(--line); border-radius: 12px; background: var(--bg);
      &.current { border-color: var(--accent); background: var(--accentSoft); }
    }
    .info { flex: 1 1 220px; display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: 15px; }
    .info .mono { font-size: 11px; }
  `
})
export class PtPartitionsComponent {
  private readonly langue = inject(LanguageService);
  private readonly formatDate = computed(
    () => new Intl.DateTimeFormat(this.langue.current(), { dateStyle: 'medium', timeStyle: 'short' }));

  partitions = input.required<Partition[]>();
  disponible = input(true);
  /** Identifiant de la partition ouverte (ou null si le travail n'est pas encore enregistré). */
  courant = input<string | null>(null);
  nomCourant = input('');
  message = input<string | null>(null);

  enregistrer = output<string>();
  copier = output<string>();
  ouvrir = output<Partition>();
  supprimer = output<Partition>();

  protected nom = linkedSignal(() => this.nomCourant());
  protected nomPropre = computed(() => this.nom().trim());
  protected aSupprimer = signal<string | null>(null);

  protected date(ms: number): string {
    return this.formatDate().format(ms);
  }
}
