import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { PARTIAL_PARAMS } from '../timbre/partial-params';
import { PRESETS } from '../timbre/presets';
import { MorphService } from '../morph/morph.service';
import { TimbreStore } from './timbre-store.service';

const RECORDING = { samples: new Float32Array(1), sampleRate: 48000, frequency: 440, held: 1 };

describe('TimbreStore, son de la bibliothèque', () => {
  const mine = { ...PRESETS[3].timbre, name: 'Mon son' };
  let store: TimbreStore;

  beforeEach(() => {
    store = TestBed.inject(TimbreStore);
  });

  it('devient le timbre de départ, même après un import', () => {
    store.loadImported(PRESETS[2].timbre, RECORDING);
    store.openSaved('a', mine);
    expect(store.original()).toBeUndefined();
    expect(store.origin()).toBe(mine);
    expect(store.modified()).toBe(false);
    store.setPartialParam(PARTIAL_PARAMS[0], 0, 0.3);
    expect(store.modified()).toBe(true);
    store.reset();
    expect(store.timbre()).toBe(mine);
    expect(store.opened()?.id).toBe('a');
  });

  it('garde l’enregistrement d’origine quand l’import est enregistré', () => {
    store.loadImported(PRESETS[2].timbre, RECORDING);
    store.markSaved('a', store.timbre());
    expect(store.original()).toBe(RECORDING);
    // Enregistré une seconde fois : toujours comparé au même original.
    store.markSaved('a', store.timbre());
    expect(store.original()).toBe(RECORDING);
  });

  it('laisse la place au timbre fourni ou importé suivant', () => {
    store.openSaved('a', mine);
    store.loadPreset(PRESETS[1].id);
    expect(store.opened()).toBeUndefined();
    expect(store.origin()).toBe(PRESETS[1].timbre);
    store.openSaved('a', mine);
    store.loadImported(PRESETS[2].timbre, RECORDING);
    expect(store.opened()).toBeUndefined();
    expect(store.original()).toBe(RECORDING);
  });

  it('donne son nom au départ du morphing', () => {
    store.openSaved('a', mine);
    const morph = TestBed.inject(MorphService);
    morph.open();
    expect(morph.sourceName()).toBe('Mon son');
    morph.close();
  });
});
