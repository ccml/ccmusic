import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { injectTranslate } from '../../../core/i18n/translate';
import { MidiInputService } from '../core/midi/midi-input.service';

/** Connexion d'un clavier MIDI, et ce qui est branché. */
@Component({
  selector: 'app-midi-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @if (midi.status() === 'idle' || midi.status() === 'denied' || midi.status() === 'error') {
      <button type="button" (click)="midi.connect()">
        {{
          (midi.status() === 'idle' ? 'timbre.midi.connecter' : 'timbre.midi.reessayer') | translate
        }}
      </button>
    }
    <span role="status">{{ text() }}</span>
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    span {
      overflow-wrap: anywhere;
    }
  `,
})
export class MidiStatusComponent {
  protected readonly midi = inject(MidiInputService);
  private readonly t = injectTranslate();

  protected readonly text = computed(() => {
    switch (this.midi.status()) {
      case 'idle':
        return '';
      case 'pending':
        return this.t('timbre.midi.attente');
      case 'error':
      case 'denied':
        return this.t('timbre.midi.refuse');
      case 'unsupported':
        return this.t('timbre.midi.nonSupporte');
      case 'ready': {
        const names = this.midi.inputs().map(({ name }) => name);
        if (names.length === 0) {
          return this.t('timbre.midi.pret');
        }
        return this.midi.needsGesture()
          ? this.t('timbre.midi.geste')
          : this.t('timbre.midi.entrees', { names: names.join(', ') });
      }
    }
  });
}
