import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PORT_COLORS, PortKind } from '../instruments/modular/modular-defs';
import { BOX_HEIGHT, DIAGRAMS, Diagram, isDiagram } from './diagrams';
import { FigureId } from './manual';

/**
 * Schémas du manuel, dessinés plutôt que capturés : ils suivent la langue et le thème,
 * et ne sont pas à refaire à chaque retouche de l'interface.
 */
@Component({
  selector: 'app-manual-figure',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @if (diagram(); as diagram) {
      <svg [attr.viewBox]="'0 0 400 ' + diagram.height" role="img" [attr.aria-label]="caption()">
        <defs>
          @for (kind of kinds; track kind) {
            <marker
              [attr.id]="'fleche-' + id() + '-' + kind"
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M0 0 L8 4 L0 8 Z" [attr.fill]="colors[kind]" />
            </marker>
          }
        </defs>
        @for (wire of diagram.wires; track $index) {
          <path
            class="wire"
            [attr.d]="wire.d"
            [attr.stroke]="colors[wire.kind]"
            [attr.marker-end]="'url(#fleche-' + id() + '-' + wire.kind + ')'"
          />
        }
        @for (box of diagram.boxes; track $index) {
          <rect
            [attr.x]="box.x"
            [attr.y]="box.y"
            [attr.width]="box.w"
            [attr.height]="boxHeight"
            rx="5"
          />
          <text class="name" [attr.x]="box.x + box.w / 2" [attr.y]="box.y + 21">
            {{ box.key ? (box.key | translate) : box.label }}
          </text>
        }
      </svg>
    }
    @switch (id()) {
      @case ('signals') {
        <svg viewBox="0 0 400 74" role="img" [attr.aria-label]="caption()">
          @for (kind of kinds; track kind) {
            <circle
              class="jack"
              [attr.cx]="50 + $index * 100"
              cy="24"
              r="13"
              [attr.fill]="colors[kind]"
            />
            <text [attr.x]="50 + $index * 100" y="28">{{ $index + 1 }}</text>
          }
          <path class="line" d="M24 60 q6.5 -16 13 0 t13 0 t13 0 t13 0" />
          <path class="line" d="M124 66 H142 V58 H160 V50 H176" />
          <path class="line" d="M224 66 H236 V50 H262 V66 H276" />
          <path class="line" d="M324 66 Q336 46 350 54 T376 52" />
        </svg>
      }
      @case ('filter') {
        <svg viewBox="0 0 400 170" role="img" [attr.aria-label]="caption()">
          <path class="area" d="M10 60 H200 Q226 60 236 28 Q246 60 272 140 H10 Z" />
          <path class="line" d="M10 60 H200 Q226 60 236 28 Q246 60 272 140" />
          <path class="axis" d="M10 140 H392" />
          <path class="release" d="M236 14 V140" />
          <text class="name" x="236" y="160">CUTOFF</text>
          <text class="name" x="270" y="24">RESO</text>
        </svg>
      }
      @case ('partition-page') {
        <svg viewBox="0 0 400 270" role="img" [attr.aria-label]="caption()">
          @for (zone of scoreZones; track $index) {
            <rect
              [attr.x]="zone.x"
              [attr.y]="zone.y"
              [attr.width]="zone.w"
              [attr.height]="zone.h"
              rx="5"
            />
          }
          @for (y of staves; track y) {
            <path class="axis" [attr.d]="'M18 ' + y + ' H360'" />
          }
          @for (key of scoreKeys; track key) {
            <path class="key" [attr.d]="'M' + key + ' 196 V228'" />
          }
          @for (zone of scoreZones; track $index) {
            <circle [attr.cx]="zone.x + zone.w - 12" [attr.cy]="zone.y + 12" r="9" />
            <text [attr.x]="zone.x + zone.w - 12" [attr.y]="zone.y + 16">{{ $index + 1 }}</text>
          }
        </svg>
      }
      @case ('timbre-page') {
        <svg viewBox="0 0 400 262" role="img" [attr.aria-label]="caption()">
          @for (zone of zones; track $index) {
            <rect
              [attr.x]="zone.x"
              [attr.y]="zone.y"
              [attr.width]="zone.w"
              [attr.height]="zone.h"
              rx="5"
            />
          }
          @for (bar of bars; track $index) {
            <rect
              class="fill"
              [attr.x]="26 + $index * 27"
              [attr.y]="172 - bar"
              width="18"
              [attr.height]="bar"
            />
          }
          <path class="line" d="M272 97 q10 -26 20 0 t20 0 t20 0 t20 0 t20 0" />
          <path class="line" d="M272 170 L282 138 Q287 152 300 152 L340 152 Q346 170 372 170" />
          @for (key of keys; track key) {
            <path class="key" [attr.d]="'M' + key + ' 200 V252'" />
          }
          @for (zone of zones; track $index) {
            <circle [attr.cx]="zone.x + zone.w - 12" [attr.cy]="zone.y + 12" r="9" />
            <text [attr.x]="zone.x + zone.w - 12" [attr.y]="zone.y + 16">{{ $index + 1 }}</text>
          }
        </svg>
      }
      @case ('envelope') {
        <svg viewBox="0 0 400 170" role="img" [attr.aria-label]="caption()">
          <path class="axis" d="M10 140 H392" />
          <path class="area" d="M10 140 L80 20 Q100 70 160 70 L280 70 Q305 140 385 140 Z" />
          <path class="line" d="M10 140 L80 20 Q100 70 160 70 L280 70 Q305 140 385 140" />
          <path class="limit" d="M80 20 V140 M160 70 V140" />
          <path class="release" d="M280 10 V140" />
          <text class="name" x="45" y="160">{{ 'timbre.parametres.attack' | translate }}</text>
          <text class="name" x="120" y="160">{{ 'timbre.parametres.decay' | translate }}</text>
          <text class="name" x="220" y="160">{{ 'timbre.parametres.sustain' | translate }}</text>
          <text class="name" x="334" y="160">{{ 'timbre.parametres.release' | translate }}</text>
        </svg>
      }
    }
  `,
  styles: `
    svg {
      display: block;
      width: 100%;
      max-width: 560px;
    }
    rect {
      fill: var(--surface2);
      stroke: var(--line);
    }
    .fill {
      fill: var(--accentInk);
      stroke: none;
      opacity: 0.55;
    }
    .line {
      fill: none;
      stroke: var(--accentInk);
      stroke-width: 2;
    }
    .area {
      fill: var(--accentSoft);
    }
    .axis,
    .key {
      fill: none;
      stroke: var(--ink2);
      opacity: 0.6;
    }
    .limit {
      stroke: var(--line);
    }
    .release {
      stroke: var(--ink);
      stroke-dasharray: 4 4;
    }
    circle:not(.jack) {
      fill: var(--ink);
    }
    text {
      fill: var(--bg);
      font: 700 12px var(--font);
      text-anchor: middle;
    }
    .wire {
      fill: none;
      stroke-width: 2.5;
    }
    .jack {
      fill-opacity: 1;
      stroke: var(--ink2);
    }
    .jack + text {
      fill: #111;
    }
    .name {
      fill: var(--ink);
      font-weight: 400;
    }
  `,
})
export class ManualFigureComponent {
  readonly id = input.required<FigureId>();
  readonly caption = input.required<string>();

  protected readonly boxHeight = BOX_HEIGHT;
  protected readonly colors = PORT_COLORS;
  protected readonly kinds: readonly PortKind[] = ['audio', 'pitch', 'gate', 'cv'];
  protected readonly diagram = computed((): Diagram | null => {
    const id = this.id();
    return isDiagram(id) ? DIAGRAMS[id] : null;
  });

  /** Page Partition, de haut en bas. */
  protected readonly scoreZones = [
    { x: 6, y: 6, w: 388, h: 24 },
    { x: 6, y: 36, w: 388, h: 24 },
    { x: 6, y: 66, w: 388, h: 24 },
    { x: 6, y: 96, w: 388, h: 24 },
    { x: 6, y: 126, w: 388, h: 52 },
    { x: 6, y: 184, w: 254, h: 50 },
    { x: 268, y: 184, w: 126, h: 50 },
    { x: 6, y: 240, w: 388, h: 24 },
  ];
  protected readonly staves = [136, 142, 148, 158, 164, 170];
  protected readonly scoreKeys = Array.from({ length: 11 }, (_, i) => 22 + i * 19);

  /** Page Timbre sur un écran large, de haut en bas : l'ordre est celui de la légende. */
  protected readonly zones = [
    { x: 6, y: 6, w: 232, h: 24 },
    { x: 246, y: 6, w: 148, h: 24 },
    { x: 6, y: 36, w: 150, h: 24 },
    { x: 164, y: 36, w: 230, h: 24 },
    { x: 6, y: 68, w: 244, h: 112 },
    { x: 258, y: 68, w: 136, h: 52 },
    { x: 258, y: 128, w: 136, h: 52 },
    { x: 6, y: 190, w: 388, h: 66 },
  ];
  protected readonly bars = [88, 64, 72, 40, 48, 24, 30, 14];
  protected readonly keys = Array.from({ length: 17 }, (_, i) => 26 + i * 21);
}
