import { describe, expect, it } from 'vitest';
import { NEUTRAL_FACTORS, NO_NOISE, TIMBRE_VERSION, Timbre } from '../../music/timbre/timbre';
import { SOUND_VERSION, exportSounds, importSounds, migrateSound, modularPatchOf, newSound, synthPatchOf } from './sound';
import { createDefaultPatch as defaultRack, serializePatch } from '../instruments/modular/modular-patch';
import { createDefaultPatch as defaultSynth } from '../instruments/subtractive/synth-params';
import { synthPatchData } from '../instruments/subtractive/synth-patch-format';

const timbre: Timbre = {
  version: TIMBRE_VERSION,
  name: 'Essai',
  partials: [{ ratio: 1, level: 1, factors: NEUTRAL_FACTORS }],
  envelope: { attack: 0.01, decay: 0.3, sustain: 0.5, release: 0.3 },
  noise: NO_NOISE,
};

describe('bibliothèque de sons (modèle)', () => {
  it('valide un son enregistré, contenu compris', () => {
    const sound = newSound('timbre', '  Ma flûte  ', timbre, 1000);
    expect(sound.name).toBe('Ma flûte');
    expect(migrateSound(JSON.parse(JSON.stringify(sound)))).toEqual(sound);
  });

  it('écarte un son illisible, d’une sorte inconnue ou d’une version future', () => {
    const sound = newSound('timbre', 'x', timbre, 1000);
    expect(migrateSound({ ...sound, data: { partials: [] } })).toBeUndefined();
    expect(migrateSound({ ...sound, kind: 'tambour' })).toBeUndefined();
    expect(migrateSound({ ...sound, version: SOUND_VERSION + 1 })).toBeUndefined();
    expect(migrateSound('n’importe quoi')).toBeUndefined();
  });

  it('relit ce qu’il exporte, et compte ce qu’il écarte', () => {
    const a = newSound('timbre', 'a', timbre, 1);
    const text = exportSounds([a, { ...a, id: 'b', data: null } as never]);
    const { sounds, rejected } = importSounds(text);
    expect(sounds).toEqual([a]);
    expect(rejected).toBe(1);
  });

  it('refuse un fichier qui n’est pas un export de sons', () => {
    expect(() => importSounds('pas du json')).toThrow('json');
    expect(() => importSounds('{"app":"autre"}')).toThrow('format');
    expect(() => importSounds('{"app":"ccmusic","type":"sons","version":99,"sounds":[]}')).toThrow('version');
  });

  it('garde les patchs du synthé et du rack, et refuse un rack vide', () => {
    const synth = migrateSound(newSound('synth', 's', synthPatchData(defaultSynth(), timbre), 1));
    expect(synth && synthPatchOf(synth)?.timbre).toEqual(timbre);
    const rack = migrateSound(newSound('modular', 'r', serializePatch(defaultRack()), 1));
    expect(rack && modularPatchOf(rack)?.modules.length).toBe(defaultRack().modules.length);
    expect(migrateSound(newSound('modular', 'vide', { modules: [], cables: [] }, 1))).toBeUndefined();
  });
});
