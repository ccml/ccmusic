import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Message, message } from '../../../core/i18n/message';
import { MessagePipe } from '../../../core/i18n/message.pipe';
import { modularPatchOf, synthPatchOf } from '../../../core/library/sound';
import { serializePatch } from '../core/modular/modular-patch';
import { SoundLibrary } from '../../../core/library/sound-library.service';
import { injectTranslate } from '../../../core/i18n/translate';
import { ComputerKeyboardService } from '../../../core/input/computer-keyboard.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { midiName } from '../../../music/note-names';
import { PerformanceService } from '../core/input/performance.service';
import { MidiInputService } from '../../../core/midi/midi-input.service';
import { MidiMappingService } from '../core/midi/midi-mapping.service';
import { MIDI_ROUTES, isMidiRoute } from '../core/midi/midi-routing';
import { MidiRoutingService } from '../core/midi/midi-routing.service';
import { MODULE_DEFS, MODULE_KINDS, isModuleKind } from '../core/modular/modular-defs';
import { ModularPatchStore } from '../core/modular/modular-patch.store';
import { MODULAR_PRESETS } from '../core/modular/modular-presets';
import { ModularPerformanceService } from '../core/modular/modular-performance.service';
import { SynthId, WorkspaceService } from '../core/workspace/workspace.service';
import { SynthPatchStore } from '../core/synth/synth-patch.store';
import { PRESETS } from '../core/synth/synth-presets';
import { LooperComponent } from './looper.component';
import { version } from '../../../../../package.json';
import { ManualButtonComponent } from '../../../core/manual/manual-button.component';

const COLLAPSED_KEY = 'ccmusic.synthe.toolbar.collapsed';

function loadCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}


@Component({
  selector: 'app-control-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './control-bar.component.html',
  styleUrl: './control-bar.component.scss',
  imports: [LooperComponent, ManualButtonComponent, TranslatePipe, MessagePipe],
  host: { '(window:keydown.escape)': 'mapping.setLearning(false)' },
})
export class ControlBarComponent {
  protected readonly midi = inject(MidiInputService);
  protected readonly keyboard = inject(ComputerKeyboardService);
  private readonly language = inject(LanguageService);
  protected readonly mapping = inject(MidiMappingService);
  private readonly performance = inject(PerformanceService);
  protected readonly store = inject(SynthPatchStore);
  protected readonly presets = PRESETS;
  protected readonly workspace = inject(WorkspaceService);
  protected readonly routing = inject(MidiRoutingService);
  protected readonly modular = inject(ModularPatchStore);
  private readonly modularPerformance = inject(ModularPerformanceService);
  protected readonly routes = MIDI_ROUTES;
  /** Version du projet (package.json). */
  protected readonly version = version;
  protected readonly modularPresets = MODULAR_PRESETS;
  protected readonly moduleDefs = MODULE_KINDS.map((kind) => MODULE_DEFS[kind]);
  /** Barre repliée : seuls le choix du synthé et Panic restent visibles (mémorisé). */
  protected readonly collapsed = signal(loadCollapsed());

  protected toggleCollapsed(): void {
    const next = !this.collapsed();
    this.collapsed.set(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0');
    } catch {
      /* stockage indisponible */
    }
  }

  private readonly t = injectTranslate();
  protected readonly statusLabel = computed(() => {
    const status = this.midi.status();
    if (status !== 'ready') {
      return this.t('synthe.midi.etat.' + status);
    }
    const count = this.midi.inputs().filter((i) => i.connected).length;
    return count === 0
      ? this.t('synthe.midi.aucunClavier')
      : this.t(count > 1 ? 'synthe.midi.entrees' : 'synthe.midi.uneEntree', { count });
  });

  protected readonly octaveRange = computed(() => {
    const octave = this.keyboard.octave();
    const lang = this.language.current();
    return `${midiName((octave + 1) * 12, lang)} – ${midiName((octave + 3) * 12, lang)}`;
  });

  protected connectMidi(): void {
    void this.midi.connect();
  }

  protected show(screen: SynthId): void {
    this.mapping.setLearning(false);
    this.workspace.navigate(screen);
  }

  protected setRoute(inputId: string, event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (isMidiRoute(value)) {
      this.routing.setRoute(inputId, value);
    }
  }

  protected addModule(event: Event): void {
    const select = event.target as HTMLSelectElement;
    if (isModuleKind(select.value)) {
      this.modular.addModule(select.value);
    }
    select.value = '';
    select.blur();
  }

  protected loadModularPreset(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.modularPerformance.panic();
    this.modular.loadPreset(select.value);
    select.value = '';
    // Rend le focus à la page : les touches du clavier PC rejouent des notes.
    select.blur();
  }

  protected panic(): void {
    this.performance.panic();
    this.modularPerformance.panic();
  }

  protected selectPreset(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.store.loadPreset(select.value);
    // Rend le focus à la page : les touches du clavier PC rejouent des notes.
    select.blur();
  }

  protected resetPatch(): void {
    this.store.resetAll();
    this.setOpened(null);
  }

  // --- Bibliothèque « Mes sons » -----------------------------------------------

  private readonly library = inject(SoundLibrary);
  private readonly libraryLoaded = this.library.load();
  /** Sorte de son de l'écran affiché : patch analogique ou patch du rack. */
  private readonly kind = computed(() =>
    this.workspace.screen() === 'modular' ? ('modular' as const) : ('synth' as const),
  );
  protected readonly patches = computed(() =>
    this.library.sounds().filter((s) => s.kind === this.kind()),
  );
  /** Son de la bibliothèque ouvert sur chaque écran (mis à jour par « Mettre à jour »). */
  private readonly opened = signal<Partial<Record<'synth' | 'modular', string>>>({});
  protected readonly libraryId = computed(() => this.opened()[this.kind()] ?? null);
  protected readonly saving = signal(false);
  protected readonly saveName = signal('');
  protected readonly libraryMessage = signal<Message | null>(null);

  protected openFromLibrary(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const sound = this.library.get(select.value);
    const data = sound && synthPatchOf(sound);
    const rack = sound && modularPatchOf(sound);
    if (sound && (data || rack)) {
      if (data) this.store.loadPatch(data);
      if (rack) this.modular.loadPatch(rack);
      this.setOpened(sound.id);
      this.libraryMessage.set(null);
    }
    select.blur();
  }

  private setOpened(id: string | null): void {
    this.opened.update((o) => ({ ...o, [this.kind()]: id ?? undefined }));
  }

  protected openSave(): void {
    const opened = this.libraryId() && this.library.get(this.libraryId()!);
    const preset = this.kind() === 'synth' ? this.store.preset() : null;
    this.saveName.set(
      opened
        ? opened.name
        : preset
          ? this.t('synthe.presets.' + preset.id)
          : this.t('synthe.bibliotheque.sansNom'),
    );
    this.saving.set(true);
  }

  protected async save(name: string, asCopy: boolean): Promise<void> {
    if (!this.library.available()) {
      this.libraryMessage.set(message('synthe.bibliotheque.indisponible'));
      return;
    }
    const data =
      this.kind() === 'modular' ? serializePatch(this.modular.patch()) : this.store.snapshot();
    const id = this.libraryId();
    let sound;
    if (id && !asCopy) {
      await this.library.update(id, data, name);
      sound = this.library.get(id);
    } else {
      sound = await this.library.add(this.kind(), name, data);
    }
    this.saving.set(false);
    if (sound) {
      this.setOpened(sound.id);
      this.libraryMessage.set(message('synthe.bibliotheque.enregistre', { name: sound.name }));
    }
  }
}
