import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslatePipe } from '@ngx-translate/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { testProviders } from '../../../testing/providers';
import { MessagePipe } from '../../core/i18n/message.pipe';
import { Sound, newSound } from '../../core/library/sound';
import { SoundLibrary } from '../../core/library/sound-library.service';
import { IMPORTED_ID } from './core/storage/draft-repository';
import { TimbreStore } from './core/storage/timbre-store.service';
import { PARTIAL_PARAMS } from './core/timbre/partial-params';
import { PRESETS } from './core/timbre/presets';
import { TimbreComponent } from './timbre.component';

describe('TimbreComponent, liste des sons', () => {
  let fixture: ComponentFixture<TimbreComponent>;
  let store: TimbreStore;
  let saved: Sound;
  const root = () => fixture.nativeElement as HTMLElement;
  const select = () => root().querySelector<HTMLSelectElement>('select.sound')!;
  const reset = () => root().querySelectorAll<HTMLButtonElement>('.tools .icon')[1];
  const choose = async (value: string) => {
    select().value = value;
    select().dispatchEvent(new Event('change'));
    await fixture.whenStable();
  };

  beforeEach(async () => {
    saved = newSound('timbre', 'Mon son', PRESETS[3].timbre);
    const sounds = signal([saved]);
    TestBed.configureTestingModule({
      providers: [
        ...testProviders(),
        {
          provide: SoundLibrary,
          useValue: {
            sounds,
            available: signal(true),
            load: () => Promise.resolve(),
            get: (id: string) => sounds().find((s) => s.id === id),
          },
        },
      ],
    });
    // Les éditeurs dessinent sur un canevas : ils ne sont pas l'objet de ce test.
    TestBed.overrideComponent(TimbreComponent, {
      set: { imports: [TranslatePipe, MessagePipe], schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    store = TestBed.inject(TimbreStore);
    fixture = TestBed.createComponent(TimbreComponent);
    await fixture.whenStable();
  });

  it('réunit les timbres fournis et la bibliothèque', async () => {
    expect(select().value).toBe(PRESETS[0].id);
    await choose('son:' + saved.id);
    expect(store.timbre()).toEqual(PRESETS[3].timbre);
    expect(select().selectedOptions[0].textContent?.trim()).toBe('Mon son');
    await choose(PRESETS[1].id);
    expect(store.origin()).toBe(PRESETS[1].timbre);
    expect(store.timbre()).toBe(PRESETS[1].timbre);
    expect(select().value).toBe(PRESETS[1].id);
  });

  it('réinitialise un son de la bibliothèque à sa version enregistrée', async () => {
    await choose('son:' + saved.id);
    expect(reset().disabled).toBe(true);
    // C'est lui que « Départ » fait entendre.
    expect(store.origin()).toEqual(PRESETS[3].timbre);
    store.setPartialParam(PARTIAL_PARAMS[0], 0, 0.3);
    await fixture.whenStable();
    expect(reset().disabled).toBe(false);
    reset().click();
    await fixture.whenStable();
    expect(store.timbre()).toEqual(PRESETS[3].timbre);
    expect(select().value).toBe('son:' + saved.id);
  });

  it('quitte le son de la bibliothèque quand un autre est importé', async () => {
    await choose('son:' + saved.id);
    store.loadImported(PRESETS[2].timbre, {
      samples: new Float32Array(1),
      sampleRate: 48000,
      frequency: 440,
      held: 1,
    });
    await fixture.whenStable();
    expect(select().value).toBe(IMPORTED_ID);
  });
});
