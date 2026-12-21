import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { midiName } from '../../../music/note-names';
import { LanguageService } from '../../i18n/language.service';

const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);
export const isBlackKey = (note: number) => BLACK_PITCH_CLASSES.has(((note % 12) + 12) % 12);

interface KeyLayout {
  readonly note: number;
  readonly black: boolean;
  /** Position et largeur en % de la largeur du clavier. */
  readonly left: number;
  readonly width: number;
  /** Repère sur les touches blanches de Do. */
  readonly marker: boolean;
}

function buildLayout(first: number, last: number): KeyLayout[] {
  let whiteCount = 0;
  for (let n = first; n <= last; n++) {
    if (!isBlackKey(n)) whiteCount++;
  }
  const whiteWidth = 100 / Math.max(1, whiteCount);
  const keys: KeyLayout[] = [];
  let whiteIndex = 0;
  for (let note = first; note <= last; note++) {
    const black = isBlackKey(note);
    if (black) {
      const width = whiteWidth * 0.58;
      keys.push({ note, black, left: whiteIndex * whiteWidth - width / 2, width, marker: false });
    } else {
      keys.push({
        note,
        black,
        left: whiteIndex * whiteWidth,
        width: whiteWidth,
        marker: note % 12 === 0,
      });
      whiteIndex++;
    }
  }
  // Les touches noires sont dessinées au-dessus des blanches.
  return [...keys.filter((k) => !k.black), ...keys.filter((k) => k.black)];
}

/**
 * Clavier jouable de CCMusic (repris de CCSynth et TimbreExplorer, qui en avaient deux
 * copies) : multi-touch et glissando, chaque pointeur tient une note qui suit le doigt ou
 * la souris d'une touche à l'autre. Noms de notes dans la langue du site.
 *
 * Habillage : la couleur des touches enfoncées suit `--keyboard-lit` (blanches) et
 * `--keyboard-lit-dark` (noires), à poser sur l'élément ou un parent.
 */
@Component({
  selector: 'app-keyboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <div
      class="keys"
      role="group"
      [attr.aria-label]="'clavier.aria' | translate"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="onPointerUp($event)"
      (pointercancel)="onPointerUp($event)"
      (lostpointercapture)="onPointerUp($event)"
    >
      @for (key of keys(); track key.note) {
        <div
          class="key"
          [class.black]="key.black"
          [class.white]="!key.black"
          [class.on]="activeNotes().has(key.note)"
          [style.left.%]="key.left"
          [style.width.%]="key.width"
          [attr.data-note]="key.note"
          [attr.aria-label]="name(key.note)"
          [attr.aria-pressed]="activeNotes().has(key.note)"
          role="button"
        >
          @if (key.marker) {
            <span class="marker">{{ name(key.note) }}</span>
          }
        </div>
      }
    </div>
  `,
  styleUrl: './keyboard.component.scss',
})
export class KeyboardComponent {
  readonly activeNotes = input.required<ReadonlySet<number>>();
  /** Première et dernière note (MIDI). Par défaut 4 octaves : C2 (36) à C6 (84). */
  readonly first = input(36);
  readonly last = input(84);
  readonly noteOn = output<number>();
  readonly noteOff = output<number>();

  private readonly language = inject(LanguageService);
  protected readonly keys = computed(() => buildLayout(this.first(), this.last()));
  /** pointerId -> note tenue. */
  private readonly pointers = new Map<number, number>();

  protected name(note: number): string {
    return midiName(note, this.language.current());
  }

  protected onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    const note = this.noteAt(event);
    if (note === undefined) {
      return;
    }
    event.preventDefault();
    // Capture : on continue de recevoir les événements hors des touches,
    // la note est retrouvée par elementFromPoint (glissando).
    capturePointer(event);
    this.pointers.set(event.pointerId, note);
    this.noteOn.emit(note);
  }

  protected onPointerMove(event: PointerEvent): void {
    const current = this.pointers.get(event.pointerId);
    if (current === undefined) {
      return;
    }
    const note = this.noteAt(event);
    if (note !== undefined && note !== current) {
      this.noteOff.emit(current);
      this.pointers.set(event.pointerId, note);
      this.noteOn.emit(note);
    }
  }

  protected onPointerUp(event: PointerEvent): void {
    const note = this.pointers.get(event.pointerId);
    if (note !== undefined) {
      this.pointers.delete(event.pointerId);
      this.noteOff.emit(note);
    }
  }

  private noteAt(event: PointerEvent): number | undefined {
    const el = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-note]');
    return el ? Number(el.dataset['note']) : undefined;
  }
}

function capturePointer(event: PointerEvent): void {
  try {
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
  } catch {
    /* pointeur déjà relâché */
  }
}
