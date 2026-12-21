import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ClavierMidiService } from '../../midi/clavier-midi.service';

/**
 * Bouton « Clavier MIDI » de l'en-tête : active le clavier branché (le clic sert aussi à autoriser
 * le son), dit où l'on en est, et permet de débrancher le site du clavier.
 */
@Component({
  selector: 'app-bouton-clavier-midi',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [TranslatePipe],
  template: `
    @switch (midi.etat()) {
      @case ('pret') {
        <span class="midi-pret" role="status">
          <i class="voyant" [class.joue]="midi.enfoncees().size > 0" aria-hidden="true"></i>
          <span class="nom">{{ nomClavier() || ('midi.aucun' | translate) }}</span>
          <button type="button" class="fermer" (click)="midi.desactiver()"
                  [attr.aria-label]="'midi.desactiver' | translate" [attr.title]="'midi.desactiver' | translate">×</button>
        </span>
      }
      @case ('demande') {
        <span class="chip petit midi" role="status">{{ 'midi.demande' | translate }}</span>
      }
      @case ('non-supporte') {
        <span class="chip petit midi indispo" [attr.title]="'midi.nonSupporteAide' | translate">{{ 'midi.nonSupporte' | translate }}</span>
      }
      @default {
        <button type="button" class="chip petit midi" [class.alerte]="midi.etat() === 'refuse' || midi.etat() === 'erreur'"
                [attr.title]="aide() | translate" (click)="midi.activer()">
          {{ (midi.etat() === 'refuse' ? 'midi.refuse' : midi.etat() === 'erreur' ? 'midi.erreur' : 'midi.activer') | translate }}
        </button>
      }
    }
  `,
  styles: [`
    :host { display: inline-flex; align-items: center; }
    .chip.petit { padding: 6px 12px; font-size: 12px; }
    .midi.indispo { opacity: .6; cursor: help; }
    .midi.alerte { border-color: var(--accent); color: var(--accent); }
    .midi-pret {
      display: inline-flex; align-items: center; gap: 8px;
      padding: 4px 6px 4px 12px; border: 1px solid var(--line); border-radius: 999px;
      font-size: 12px; color: var(--ink2);
    }
    .nom { max-width: 18ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .voyant {
      width: 8px; height: 8px; border-radius: 50%; background: #3fa66b;
      box-shadow: 0 0 0 3px rgba(63, 166, 107, .18); transition: background .08s;
    }
    .voyant.joue { background: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 30%, transparent); }
    .fermer {
      border: 0; background: transparent; color: var(--ink2); font-size: 16px; line-height: 1;
      width: 22px; height: 22px; border-radius: 50%; cursor: pointer;
      &:hover { background: var(--line); color: var(--ink); }
    }
  `]
})
export class BoutonClavierMidiComponent {
  protected readonly midi = inject(ClavierMidiService);

  /** Nom du (premier) clavier branché ; « + n » s'il y en a plusieurs. */
  protected nomClavier = computed(() => {
    const e = this.midi.entrees();
    if (!e.length) return '';
    const nom = e[0].nom || e[0].fabricant || 'MIDI';
    return e.length > 1 ? `${nom} + ${e.length - 1}` : nom;
  });

  protected aide = computed(() => {
    switch (this.midi.etat()) {
      case 'refuse': return 'midi.refuseAide';
      case 'erreur': return 'midi.erreurAide';
      default: return 'midi.aide';
    }
  });
}
