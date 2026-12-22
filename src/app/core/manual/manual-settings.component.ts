import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RichTextComponent } from '../glossary/rich-text.component';
import { LanguageService } from '../i18n/language.service';
import { MODULE_DEFS, PORT_COLORS, PortDef } from '../instruments/modular/modular-defs';
import { ModuleBlock, SettingsBlock } from './manual';
import { moduleRows, panelRows, panelTitle } from './settings';

/** Fiche d'une section du synthé analogique ou d'un module du rack : prises et réglages. */
@Component({
  selector: 'app-manual-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RichTextComponent, TranslatePipe],
  template: `
    <h3>{{ title() | translate }}</h3>
    @if (block().text; as text) {
      <p><app-rich-text [source]="text" /></p>
    }
    @for (side of jacks(); track side.key) {
      <p class="jacks">
        <span class="muted">{{ side.key | translate }}</span>
        @for (port of side.ports; track port.id) {
          <span class="jack"><i [style.background]="colors[port.kind]"></i>{{ port.label }}</span>
        }
      </p>
    }
    <dl>
      @for (row of rows(); track row.id) {
        <dt>
          <span class="name">{{ row.label }}</span>
          <span class="range">
            @if (row.options; as options) {
              {{ options.join(' · ') }}
            } @else {
              {{ 'manuel.plage' | translate: { min: row.min, max: row.max } }}
            }
            @if (row.initial) {
              <span class="initial">{{
                'manuel.depart' | translate: { valeur: row.initial }
              }}</span>
            }
          </span>
        </dt>
        <dd><app-rich-text [source]="row.text" /></dd>
      }
    </dl>
  `,
  styles: `
    :host {
      display: block;
      margin: 0 0 16px;
      padding: 14px 16px 4px;
      border: 1px solid var(--line);
      border-radius: 10px;
      break-inside: avoid;
    }
    h3 {
      margin: 0 0 8px;
      font-size: 15px;
      font-weight: 700;
      letter-spacing: 0.02em;
    }
    p,
    dl {
      margin: 0 0 10px;
    }
    .muted,
    .range {
      color: var(--ink2);
    }
    .jacks {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 14px;
      font-size: 13px;
    }
    .jack {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    i {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      border: 1px solid var(--ink2);
    }
    dt {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 12px;
    }
    .name {
      font-weight: 700;
    }
    .range {
      font-size: 13px;
      font-weight: 400;
    }
    .initial::before {
      content: '— ';
    }
    dd {
      margin: 0 0 10px;
    }
  `,
})
export class ManualSettingsComponent {
  readonly block = input.required<SettingsBlock | ModuleBlock>();
  private readonly language = inject(LanguageService);
  protected readonly colors = PORT_COLORS;

  /** Le nom affiché dans le rack, traduit (ADDITIF, ADDITIVE…) ; les sections du panneau n'en ont qu'un. */
  protected readonly title = computed(() => {
    const block = this.block();
    return block.type === 'module' ? `synthe.modules.${block.of}.titre` : panelTitle(block.of);
  });

  protected readonly rows = computed(() => {
    const block = this.block();
    const locale = this.language.current();
    const rows =
      block.type === 'module' ? moduleRows(block.of, locale) : panelRows(block.of, locale);
    return rows.map((row) => ({ ...row, text: block.settings[row.id] ?? '' }));
  });

  protected readonly jacks = computed((): { key: string; ports: readonly PortDef[] }[] => {
    const block = this.block();
    if (block.type !== 'module') {
      return [];
    }
    const { inputs, outputs } = MODULE_DEFS[block.of];
    return [
      { key: 'manuel.entrees', ports: inputs },
      { key: 'manuel.sorties', ports: outputs },
    ].filter((side) => side.ports.length > 0);
  });
}
