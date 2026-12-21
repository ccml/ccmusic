import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NOISE_PARAMS, Noise, NoiseParam } from '../core/timbre/timbre';
import { TranslatePipe } from '@ngx-translate/core';
import { ParamSliderComponent } from './param-slider.component';

export interface NoiseChange {
  readonly param: NoiseParam;
  readonly value: number;
}

/** Part de bruit : choc du début et souffle continu. */
@Component({
  selector: 'app-noise-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ParamSliderComponent, TranslatePipe],
  template: `
    @for (group of groups; track group.title) {
      <div role="group" [attr.aria-label]="group.title | translate">
        <p>
          <strong>{{ group.title | translate }}</strong> {{ group.hint | translate }}
        </p>
        @for (param of group.params; track param.key) {
          <app-param-slider
            [param]="param"
            [value]="noise()[param.key]"
            (valueChange)="noiseChange.emit({ param, value: $event })"
          />
        }
      </div>
    }
  `,
  styleUrl: './noise-editor.component.scss',
})
export class NoiseEditorComponent {
  readonly noise = input.required<Noise>();
  readonly noiseChange = output<NoiseChange>();

  protected readonly groups = [
    {
      title: 'timbre.bruit.choc',
      hint: 'timbre.bruit.chocAide',
      params: NOISE_PARAMS.filter(({ group }) => group === 'attack'),
    },
    {
      title: 'timbre.bruit.souffle',
      hint: 'timbre.bruit.souffleAide',
      params: NOISE_PARAMS.filter(({ group }) => group === 'breath'),
    },
  ];
}
