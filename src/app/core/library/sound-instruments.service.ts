import { Injectable, inject } from '@angular/core';
import { AudioContextService } from '../audio/audio-context.service';
import { AdditiveInstrument } from '../instruments/additive-instrument';
import { Instrument } from '../instruments/instrument';
import { SubtractiveInstrument } from '../instruments/subtractive/subtractive-instrument';
import { ModularInstrument } from '../instruments/modular/modular-instrument';
import { Sound, modularPatchOf, synthPatchOf, timbreOf } from './sound';

/**
 * Fabrique, et garde, l'`Instrument` qui joue un son de la bibliothèque. Un son modifié
 * (date de mise à jour différente) donne un nouvel instrument ; l'ancien est libéré.
 */
@Injectable({ providedIn: 'root' })
export class SoundInstruments {
  private readonly audio = inject(AudioContextService);
  private readonly cache = new Map<string, { updatedAt: number; instrument: Instrument }>();

  /** L'instrument d'un son, ou null si sa sorte ne se joue pas encore ainsi. */
  of(sound: Sound): Instrument | null {
    const cached = this.cache.get(sound.id);
    if (cached?.updatedAt === sound.updatedAt) return cached.instrument;
    cached?.instrument.dispose();
    this.cache.delete(sound.id);
    const id = `son:${sound.id}`;
    const timbre = timbreOf(sound);
    const patch = synthPatchOf(sound);
    const rack = modularPatchOf(sound);
    const instrument = timbre
      ? new AdditiveInstrument(id, timbre, this.audio)
      : patch
        ? new SubtractiveInstrument(id, patch, this.audio)
        : rack
          ? new ModularInstrument(id, rack, this.audio)
          : null;
    if (!instrument) return null;
    this.cache.set(sound.id, { updatedAt: sound.updatedAt, instrument });
    return instrument;
  }

  /** Libère l'instrument d'un son supprimé. */
  forget(id: string): void {
    this.cache.get(id)?.instrument.dispose();
    this.cache.delete(id);
  }
}
