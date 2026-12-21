import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { HELD, NotePlayer } from '../core/audio/note-player.service';
import { TranslatePipe } from '@ngx-translate/core';
import { injectTranslate } from '../../../core/i18n/translate';
import { ChallengeService, HINT_COST, MYSTERY, VERSION } from '../core/lessons/challenge.service';
import { PRESETS } from '../core/timbre/presets';

const VERDICTS: readonly (readonly [number, string])[] = [
  [95, 'timbre.defi.verdict.parfait'],
  [80, 'timbre.defi.verdict.proche'],
  [55, 'timbre.defi.verdict.essentiel'],
  [0, 'timbre.defi.verdict.loin'],
];

/** Panneau du défi « Retrouve le timbre ». */
@Component({
  selector: 'app-challenge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  templateUrl: './challenge.component.html',
  styleUrl: './guided-panel.scss',
})
export class ChallengeComponent {
  protected readonly challenge = inject(ChallengeService);
  protected readonly playing = inject(NotePlayer).playing;
  protected readonly HELD = HELD;
  protected readonly MYSTERY = MYSTERY;
  protected readonly VERSION = VERSION;
  protected readonly hintCost = HINT_COST;
  private readonly t = injectTranslate();
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly hintText = computed(() => {
    const hint = this.challenge.hint();
    if (!hint) {
      return '';
    }
    return hint === 'close'
      ? this.t('timbre.defi.indiceProche')
      : this.t(hint.tooLoud ? 'timbre.defi.indiceFort' : 'timbre.defi.indiceFaible', {
          partial: hint.partial,
        });
  });

  protected readonly verdict = computed(() => {
    const result = this.challenge.result();
    if (!result) {
      return '';
    }
    const { furthest } = result;
    const text = this.t(VERDICTS.find(([min]) => result.score >= min)![1]);
    return furthest
      ? `${text} ${this.t(furthest.tooLoud ? 'timbre.defi.ecartFort' : 'timbre.defi.ecartFaible', { partial: furthest.partial })}`
      : text;
  });

  /** Instrument caché, dans la langue du site. */
  protected readonly instrument = computed(() => {
    const name = this.challenge.result()?.name;
    const preset = PRESETS.find(({ timbre }) => timbre.name === name);
    return preset ? this.t(`timbre.presets.${preset.id}`) : (name ?? '');
  });

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus({ preventScroll: true }));
  }
}
