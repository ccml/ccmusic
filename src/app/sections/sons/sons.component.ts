import {
  ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PianoAudioService } from '../../core/audio/piano-audio.service';
import { LanguageService } from '../../core/i18n/language.service';
import { Message, message } from '../../core/i18n/message';
import { MessagePipe } from '../../core/i18n/message.pipe';
import { Sound, exportSounds } from '../../core/library/sound';
import { SoundInstruments } from '../../core/library/sound-instruments.service';
import { SoundLibrary } from '../../core/library/sound-library.service';
import { ManualButtonComponent } from '../../core/manual/manual-button.component';

/** Source des notes jouées depuis cette page. */
const SOURCE = 'sons';
/** Arpège d'écoute : Do 4, Mi, Sol, Do 5, puis l'accord. */
const ECOUTE = [60, 64, 67, 72];

/** « Mes sons » : la bibliothèque de sons de l'utilisateur, sur cet appareil. */
@Component({
  selector: 'app-sons',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ManualButtonComponent, TranslatePipe, MessagePipe],
  templateUrl: './sons.component.html',
})
export class SonsComponent {
  protected readonly library = inject(SoundLibrary);
  private readonly instruments = inject(SoundInstruments);
  private readonly audio = inject(PianoAudioService);
  private readonly language = inject(LanguageService);

  /** Son en cours de renommage, et celui dont la suppression attend confirmation. */
  protected readonly renaming = signal<string | null>(null);
  protected readonly confirming = signal<string | null>(null);
  protected readonly status = signal<Message | null>(null);
  protected readonly playing = computed(() => this.audio.lecture() === SOURCE);
  protected readonly dates = computed(() => {
    const format = new Intl.DateTimeFormat(this.language.current(), {
      dateStyle: 'medium', timeStyle: 'short',
    });
    return new Map(this.library.sounds().map((s) => [s.id, format.format(s.updatedAt)]));
  });

  constructor() {
    void this.library.load();
    inject(DestroyRef).onDestroy(() => {
      this.audio.stop();
      this.audio.utiliserInstrument(SOURCE, null);
    });
  }

  protected listen(sound: Sound): void {
    const instrument = this.instruments.of(sound);
    if (!instrument) return;
    this.audio.utiliserInstrument(SOURCE, instrument);
    const pas = 0.3;
    this.audio.jouer([
      ...ECOUTE.map((midi, i) => ({ midi, debut: i * pas, duree: pas * 0.9 })),
      ...ECOUTE.map((midi) => ({ midi, debut: ECOUTE.length * pas, duree: 1.6, volume: 0.16 })),
    ], SOURCE);
  }

  protected stop(): void {
    this.audio.stop();
  }

  protected async rename(sound: Sound, name: string): Promise<void> {
    this.renaming.set(null);
    await this.library.rename(sound.id, name);
  }

  protected async remove(sound: Sound): Promise<void> {
    this.confirming.set(null);
    this.instruments.forget(sound.id);
    await this.library.remove(sound.id);
    this.status.set(message('sons.supprime', { name: sound.name }));
  }

  protected exportOne(sound: Sound): void {
    this.download(exportSounds([sound]), sound.name);
  }

  protected exportAll(): void {
    this.download(exportSounds(this.library.sounds()), 'ccmusic-sons');
  }

  protected async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const { added, rejected } = await this.library.importFile(await file.text());
      this.status.set(
        rejected
          ? message('sons.importEcartes', { added, rejected })
          : message('sons.importe', { added }),
      );
    } catch (e) {
      const reason = (e as Error).message;
      this.status.set(
        message(reason === 'version' ? 'sons.erreurVersion' : 'sons.erreurFichier'),
      );
    }
  }

  private download(json: string, name: string): void {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'son'}.ccmusic.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
