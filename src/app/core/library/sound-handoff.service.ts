import { Injectable } from '@angular/core';
import type { Timbre } from '../../music/timbre/timbre';

/**
 * Passage de relais d'un son entre sections, sans passer par la bibliothèque : la section
 * Timbre dépose le timbre en cours d'édition, le synthé le reprend à son arrivée.
 * Une section ne dépend jamais d'une autre : elles se rejoignent ici.
 */
@Injectable({ providedIn: 'root' })
export class SoundHandoff {
  private pending: Timbre | null = null;

  /** Dépose un timbre (copie) pour la prochaine section qui le prendra. */
  offer(timbre: Timbre): void {
    this.pending = structuredClone(timbre);
  }

  /** Reprend le timbre déposé, une seule fois. */
  take(): Timbre | null {
    const timbre = this.pending;
    this.pending = null;
    return timbre;
  }
}
