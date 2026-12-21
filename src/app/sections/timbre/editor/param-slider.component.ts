import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { numberFormat } from '../../../core/i18n/number-format';
import { injectTranslate } from '../../../core/i18n/translate';
import { formatLevel } from '../core/dsp/levels';
import { Param, fromPosition, toPosition } from '../core/timbre/timbre';

const DECIMAL = { maximumSignificantDigits: 2 } as const;

function format({ unit }: Param<string>, value: number, locale: string, muted: string): string {
  const decimal = numberFormat(locale, DECIMAL);
  switch (unit) {
    case '%':
      return numberFormat(locale, { style: 'percent' }).format(value);
    case 'dB':
      return formatLevel(value, muted);
    case 'Hz':
      return value < 1000 ? `${Math.round(value)} Hz` : `${decimal.format(value / 1000)} kHz`;
    case 's':
      return value < 1 ? `${Math.round(value * 1000)} ms` : `${decimal.format(value)} s`;
  }
}

/** Curseur d'un réglage : nom, position selon sa courbe, valeur et unité. */
@Component({
  selector: 'app-param-slider',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label>
      <span>{{ param().label | translate }}</span>
      <input
        type="range"
        min="0"
        max="1"
        step="0.005"
        [value]="position()"
        [attr.aria-valuetext]="text()"
        (input)="onInput($event)"
      />
      <output>{{ text() }}</output>
    </label>
  `,
  imports: [TranslatePipe],
  styleUrl: './param-slider.component.scss',
})
export class ParamSliderComponent {
  readonly param = input.required<Param<string>>();
  readonly value = input.required<number>();
  readonly valueChange = output<number>();

  protected readonly position = computed(() => toPosition(this.param(), this.value()));
  private readonly language = inject(LanguageService);
  private readonly t = injectTranslate();
  protected readonly text = computed(() =>
    format(this.param(), this.value(), this.language.current(), this.t('timbre.reglages.muet')),
  );

  protected onInput(event: Event): void {
    const position = (event.target as HTMLInputElement).valueAsNumber;
    this.valueChange.emit(fromPosition(this.param(), position));
  }
}
