import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MidiEvent, MidiInputService } from './midi-input.service';

interface FakeInput {
  id: string;
  name: string;
  manufacturer: string;
  state: string;
  onmidimessage?: ((event: { data: number[]; timeStamp: number }) => void) | null;
}

describe('MidiInputService (commun)', () => {
  let inputs: Map<string, FakeInput>;
  let access: { inputs: Map<string, FakeInput>; onstatechange?: (() => void) | null };

  const create = () => {
    vi.stubGlobal('navigator', {
      requestMIDIAccess: async () => access,
      permissions: { query: async () => ({ state: 'granted' }) },
    });
    return TestBed.inject(MidiInputService);
  };

  beforeEach(() => {
    localStorage.clear();
    inputs = new Map([
      ['a', { id: 'a', name: 'Clavier A', manufacturer: 'X', state: 'connected' }],
    ]);
    access = { inputs };
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('décode les messages des entrées et retient l’activation', async () => {
    const service = create();
    const events: MidiEvent[] = [];
    service.events$.subscribe((e) => events.push(e));
    await service.connect();
    expect(service.status()).toBe('ready');
    inputs.get('a')!.onmidimessage!({ data: [0x90, 60, 127], timeStamp: 5 });
    expect(events).toEqual([
      { inputId: 'a', time: 5, message: { type: 'noteOn', channel: 1, note: 60, velocity: 1 } },
    ]);
    expect(service.activity()).toBe(1);
    expect(localStorage.getItem('ccmusic.midi.actif')).toBe('1');
  });

  it('donne la main à la section qui la réclame, et la rend à sa destruction', () => {
    const service = create();
    let destroy = () => {};
    const ref = {
      onDestroy: (f: () => void) => ((destroy = f), () => {}),
    } as unknown as DestroyRef;
    expect(service.owner()).toBeNull();
    service.claim('synthe', ref);
    expect(service.owner()).toBe('synthe');
    destroy();
    expect(service.owner()).toBeNull();
  });

  it('ne rend pas la main prise entre-temps par une autre section', () => {
    const service = create();
    const destroys: (() => void)[] = [];
    const ref = {
      onDestroy: (f: () => void) => (destroys.push(f), () => {}),
    } as unknown as DestroyRef;
    service.claim('synthe', ref);
    service.claim('timbre', ref);
    destroys[0]();
    expect(service.owner()).toBe('timbre');
  });

  it('signale une entrée débranchée', async () => {
    const service = create();
    const gone: string[] = [];
    service.inputGone$.subscribe((id) => gone.push(id));
    await service.connect();
    inputs.get('a')!.state = 'disconnected';
    access.onstatechange!();
    expect(gone).toEqual(['a']);
    expect(inputs.get('a')!.onmidimessage).toBeNull();
  });

  it('se rebranche seul à la visite suivante si l’accès est accordé', async () => {
    localStorage.setItem('ccmusic.midi.actif', '1');
    const service = create();
    await new Promise((resolve) => setTimeout(resolve));
    expect(service.status()).toBe('ready');
  });
});
