import { Injectable, signal } from '@angular/core';
import { ChapterId } from './manual';

/** Panneau du manuel : le chapitre ouvert à côté de l'instrument. */
@Injectable({ providedIn: 'root' })
export class ManualService {
  private readonly _chapter = signal<ChapterId | undefined>(undefined);
  /** Chapitre affiché dans le panneau ; undefined quand il est fermé. */
  readonly chapter = this._chapter.asReadonly();
  /** Bouton qui a ouvert le panneau : le focus y revient à la fermeture. */
  private opener?: HTMLElement;

  toggle(chapter: ChapterId, opener?: HTMLElement): void {
    if (this._chapter() === chapter) {
      this.close();
      return;
    }
    this.opener = opener;
    this._chapter.set(chapter);
  }

  close(): void {
    this._chapter.set(undefined);
    // Après un changement de page, le bouton n'est plus là : focus() est sans effet.
    this.opener?.focus();
    this.opener = undefined;
  }
}
