import { Injectable, signal } from '@angular/core';

/** Les deux instruments de l'application. */
export type SynthId = 'analog' | 'modular';

const STORAGE_KEY = 'ccmusic.synthe.ecran';

/** Écran affiché : synthé analogique ou modulaire (persisté). */
@Injectable({ providedIn: 'root' })
export class WorkspaceService {
  private readonly _screen = signal<SynthId>(this.load());
  readonly screen = this._screen.asReadonly();

  /**
   * Changement d'écran demandé par l'interface (onglets de la barre) : la section le
   * remplace par une navigation, pour que l'adresse suive. Par défaut, affiche directement.
   */
  navigate: (screen: SynthId) => void = (screen) => this.show(screen);

  /** Dernier écran affiché (pour /synthe sans précision). */
  last(): SynthId {
    return this.load();
  }

  show(screen: SynthId): void {
    this._screen.set(screen);
    try {
      localStorage.setItem(STORAGE_KEY, screen);
    } catch {
      /* stockage indisponible */
    }
  }

  private load(): SynthId {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'modular' ? 'modular' : 'analog';
    } catch {
      return 'analog';
    }
  }
}
