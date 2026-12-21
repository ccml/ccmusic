import { DOCUMENT, DestroyRef, Injectable, inject, signal } from '@angular/core';

/**
 * Disposition "tracker" basée sur event.code (position physique) :
 * fonctionne à l'identique en AZERTY, QWERTY (anglais) et QWERTY italien.
 * Rangée du bas = octave courante, rangée du haut = octave suivante.
 */
const KEY_OFFSETS: Readonly<Record<string, number>> = {
  KeyZ: 0,
  KeyS: 1,
  KeyX: 2,
  KeyD: 3,
  KeyC: 4,
  KeyV: 5,
  KeyG: 6,
  KeyB: 7,
  KeyH: 8,
  KeyN: 9,
  KeyJ: 10,
  KeyM: 11,
  Comma: 12,
  KeyQ: 12,
  Digit2: 13,
  KeyW: 14,
  Digit3: 15,
  KeyE: 16,
  KeyR: 17,
  Digit5: 18,
  KeyT: 19,
  Digit6: 20,
  KeyY: 21,
  Digit7: 22,
  KeyU: 23,
  KeyI: 24,
};

const VELOCITY = 0.8;
const DEFAULT_OCTAVE = 3;

/** Instrument joué au clavier d'ordinateur : `press` attaque une note et rend son relâchement. */
export interface KeyboardTarget {
  press(note: number, velocity: number): () => void;
  /** Octaves permises pour la rangée du bas (par défaut 0 à 8). */
  readonly minOctave?: number;
  readonly maxOctave?: number;
}

/**
 * Clavier d'ordinateur de CCMusic (repris de CCSynth et TimbreExplorer) : un seul écouteur
 * pour tout le site. Seule la section affichée qui le réclame (`claim`) joue ; ailleurs, les
 * touches gardent leur usage normal. Flèches gauche/droite : octave.
 */
@Injectable({ providedIn: 'root' })
export class ComputerKeyboardService {
  private target?: KeyboardTarget;
  /** Touche -> relâchement de la note qu'elle joue. */
  private readonly pressed = new Map<string, () => void>();
  private readonly _octave = signal(DEFAULT_OCTAVE);
  /** Octave de la rangée du bas (3 => la touche Z/W joue C3 = MIDI 48). */
  readonly octave = this._octave.asReadonly();

  constructor() {
    const win = inject(DOCUMENT).defaultView;
    if (!win) {
      return;
    }
    const down = (e: KeyboardEvent) => this.onKeyDown(e);
    const up = (e: KeyboardEvent) => this.onKeyUp(e);
    const blur = () => this.releaseAll();
    win.addEventListener('keydown', down);
    win.addEventListener('keyup', up);
    win.addEventListener('blur', blur);
    inject(DestroyRef).onDestroy(() => {
      win.removeEventListener('keydown', down);
      win.removeEventListener('keyup', up);
      win.removeEventListener('blur', blur);
    });
  }

  /** La section affichée joue au clavier d'ordinateur, jusqu'à la destruction de `destroyRef`. */
  claim(target: KeyboardTarget, destroyRef: DestroyRef): void {
    this.releaseAll();
    this.target = target;
    this._octave.update((o) => this.clamp(o));
    destroyRef.onDestroy(() => {
      if (this.target === target) {
        this.releaseAll();
        this.target = undefined;
      }
    });
  }

  shiftOctave(delta: number): void {
    this.releaseAll();
    this._octave.update((o) => this.clamp(o + delta));
  }

  private clamp(octave: number): number {
    const min = this.target?.minOctave ?? 0;
    const max = this.target?.maxOctave ?? 8;
    return Math.min(max, Math.max(min, octave));
  }

  private onKeyDown(e: KeyboardEvent): void {
    // Personne ne joue ; ou déjà traitée par un composant (flèches sur une barre de partiel).
    if (!this.target || e.defaultPrevented || isEditable(e.target)) {
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) {
      return;
    }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      // Un curseur garde ses flèches.
      if (isRange(e.target)) {
        return;
      }
      e.preventDefault();
      if (!e.repeat) {
        this.shiftOctave(e.code === 'ArrowLeft' ? -1 : 1);
      }
      return;
    }
    const offset = KEY_OFFSETS[e.code];
    if (offset === undefined) {
      return;
    }
    e.preventDefault();
    if (e.repeat || this.pressed.has(e.code)) {
      return;
    }
    const note = (this._octave() + 1) * 12 + offset;
    this.pressed.set(e.code, this.target.press(note, VELOCITY));
  }

  private onKeyUp(e: KeyboardEvent): void {
    const release = this.pressed.get(e.code);
    if (release) {
      this.pressed.delete(e.code);
      release();
    }
  }

  private releaseAll(): void {
    for (const release of this.pressed.values()) {
      release();
    }
    this.pressed.clear();
  }
}

/** Un curseur garde ses flèches, mais n'empêche pas de jouer avec les lettres. */
const isRange = (target: EventTarget | null): boolean =>
  target instanceof HTMLInputElement && target.type === 'range';

const isEditable = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  !isRange(target) &&
  (target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName));
