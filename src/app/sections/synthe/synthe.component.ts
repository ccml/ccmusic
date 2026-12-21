import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
} from '@angular/core';
import { Router } from '@angular/router';
import { SoundHandoff } from '../../core/library/sound-handoff.service';
import { SynthPatchStore } from './core/synth/synth-patch.store';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioInputService } from './core/audio/audio-input.service';
import { SynthAudioService } from './core/audio/synth-audio.service';
import { ComputerKeyboardService } from '../../core/input/computer-keyboard.service';
import { PerformanceService } from './core/input/performance.service';
import { ModularPerformanceService } from './core/modular/modular-performance.service';
import { LooperService } from './core/looper/looper.service';
import { MidiInputService } from '../../core/midi/midi-input.service';
import { MIDI_OWNER, MidiRoutingService } from './core/midi/midi-routing.service';
import { ModularEngine } from './core/modular/modular-engine.service';
import { SynthEngine } from './core/synth/synth-engine.service';
import { SynthId, WorkspaceService } from './core/workspace/workspace.service';
import { SynthPanel2dComponent } from './flat/synth-panel-2d.component';
import { ModularScreenComponent } from './modular/modular-screen.component';
import { ControlBarComponent } from './ui/control-bar.component';

@Component({
  selector: 'app-synthe',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SynthPanel2dComponent, ModularScreenComponent, ControlBarComponent, TranslatePipe],
  templateUrl: './synthe.component.html',
  styleUrl: './synthe.component.scss',
})
/**
 * Section Synthé (ex-CCSynth) : synthé analogique et synthé modulaire, qui tournent ensemble ;
 * l'écran affiché suit l'adresse (/synthe/analogique, /synthe/modulaire).
 */
export class SyntheComponent {
  protected readonly audio = inject(SynthAudioService);
  protected readonly workspace = inject(WorkspaceService);
  private readonly router = inject(Router);
  private readonly performance = inject(PerformanceService);
  private readonly modularPerformance = inject(ModularPerformanceService);
  private readonly engine = inject(SynthEngine);
  private readonly modular = inject(ModularEngine);
  private readonly midi = inject(MidiInputService);
  private readonly looper = inject(LooperService);
  private readonly audioInput = inject(AudioInputService);
  private readonly patch = inject(SynthPatchStore);

  /** Écran demandé par la route (data.ecran). */
  readonly ecran = input<SynthId>('analog');

  constructor() {
    // L'écran affiché suit la route ; les onglets de la barre naviguent.
    effect(() => this.workspace.show(this.ecran()));
    // Quitter la section coupe ses notes et la rend muette ; y revenir lui rend la parole.
    this.audio.setActive(true);
    this.midi.claim(MIDI_OWNER);
    // Clavier d'ordinateur : il joue le synthé de l'écran affiché au moment de l'attaque.
    inject(ComputerKeyboardService).claim(
      {
        minOctave: 0,
        maxOctave: 8,
        press: (note, velocity) => {
          const performer =
            this.workspace.screen() === 'modular' ? this.modularPerformance : this.performance;
          performer.noteOn(note, velocity, 'computer');
          return () => performer.noteOff(note, 'computer');
        },
      },
      inject(DestroyRef),
    );
    inject(DestroyRef).onDestroy(() => {
      this.performance.panic();
      this.modularPerformance.panic();
      this.audio.setActive(false);
    });
    this.workspace.navigate = (screen) =>
      void this.router.navigate(['/synthe', screen === 'modular' ? 'modulaire' : 'analogique']);
    // Écoute du clavier d'ordinateur et aiguillage MIDI dès le démarrage.
    inject(MidiRoutingService);
    // Arrivée depuis la section Timbre (« Ouvrir dans le synthé ») : le timbre seul, à filtrer.
    const timbre = inject(SoundHandoff).take();
    if (timbre) {
      this.patch.setTimbre(timbre);
      for (const n of [1, 2, 3] as const) {
        this.patch.set(`vco${n}.level`, 0);
      }
      this.patch.set('timbre.level', 0.8);
      this.patch.set('timbre.octave', 2);
    }
  }

  protected async powerOn(): Promise<void> {
    await Promise.all([this.engine.start(), this.midi.connect()]);
    await Promise.all([this.modular.start(), this.looper.start()]);
    // Entrée audio : réactivée si elle l'était (l'accès micro est déjà accordé).
    void this.audioInput.restore();
  }
}
