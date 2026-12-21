import { Injectable, inject, signal } from '@angular/core';
import { AudioContextService } from '../../../../core/audio/audio-context.service';

/** Processeurs AudioWorklet du synthé (modulaire, looper, moteur additif), servis depuis public/. */
const WORKLET_URLS = [
  'worklets/modular-processors.js',
  'worklets/looper-processor.js',
  'worklets/additive-processor.js',
];

/**
 * Bus audio propres au synthé, posés sur le contexte unique de CCMusic (`core/audio`).
 * Le synthé analogique sort dans `analogBus` ; ce bus va directement au bus de mixage,
 * sauf quand le synthé modulaire le capte (module « Analog In » câblé).
 *
 *   analogBus ─┐
 *              ├─► mixBus (section) ─► mixBus (core) ─► outputBus ─► limiteur ─► HP
 *   modulaire ─┘      └─► looper ─► outputBus (section) ─┘
 *   entrée audio ─► externalBus ─┘ (enregistrée par le looper, jamais
 *                                    envoyée directement aux haut-parleurs)
 */
@Injectable({ providedIn: 'root' })
export class SynthAudioService {
  private readonly audio = inject(AudioContextService);
  private bus?: GainNode;
  private external?: GainNode;
  /** Sorties de la section : coupées en fondu quand on la quitte (voir setActive). */
  private sectionMix?: GainNode;
  private sectionOut?: GainNode;
  private active = true;
  private starting?: Promise<AudioContext>;
  private analogDirect = true;

  /** Le contexte tourne (un geste a eu lieu). */
  readonly running = this.audio.running;

  private readonly _workletsReady = signal(false);
  /** Les processeurs AudioWorklet du synthé sont chargés (ADSR, S&H, séquenceur, looper). */
  readonly workletsReady = this._workletsReady.asReadonly();

  get ctx(): AudioContext | undefined {
    return this.audio.ctx;
  }

  /** Sortie du synthé analogique. */
  get analogBus(): GainNode | undefined {
    return this.bus;
  }

  /** Somme sèche de ce que joue le synthé (captée par le looper), vers le mix commun. */
  get mixBus(): GainNode | undefined {
    return this.sectionMix;
  }

  /** Ce qui ne doit pas être réenregistré (relecture du looper), vers la sortie générale. */
  get outputBus(): GainNode | undefined {
    return this.sectionOut;
  }

  /**
   * La section est-elle affichée ? Quittée, tout ce qu'elle produit (rack, looper,
   * retour d'entrée) est coupé en fondu, sans rien arrêter : on la retrouve en l'état.
   */
  setActive(active: boolean): void {
    this.active = active;
    const ctx = this.audio.ctx;
    if (!ctx || !this.sectionMix || !this.sectionOut) {
      return;
    }
    const target = active ? 1 : 0;
    for (const gain of [this.sectionMix.gain, this.sectionOut.gain]) {
      gain.cancelScheduledValues(ctx.currentTime);
      gain.setValueAtTime(gain.value, ctx.currentTime);
      gain.linearRampToValueAtTime(target, ctx.currentTime + 0.05);
    }
  }

  /** Entrée audio externe (micro, carte son), destinée au looper. */
  get externalBus(): GainNode | undefined {
    return this.external;
  }

  /** Doit être appelé suite à un geste utilisateur (politique autoplay). */
  start(): Promise<AudioContext> {
    this.starting ??= this.create();
    return this.starting.then(() => this.audio.start());
  }

  /** Le synthé analogique sort-il directement sur les haut-parleurs ? */
  setAnalogDirect(direct: boolean): void {
    this.analogDirect = direct;
    const bus = this.bus;
    const mix = this.sectionMix;
    if (!bus || !mix) {
      return;
    }
    try {
      bus.disconnect(mix);
    } catch {
      /* pas connecté */
    }
    if (direct) {
      bus.connect(mix);
    }
  }

  private async create(): Promise<AudioContext> {
    const ctx = await this.audio.start();
    this.sectionMix = new GainNode(ctx, { gain: this.active ? 1 : 0 });
    this.sectionMix.connect(this.audio.mixBus!);
    this.sectionOut = new GainNode(ctx, { gain: this.active ? 1 : 0 });
    this.sectionOut.connect(this.audio.outputBus!);
    this.external = new GainNode(ctx, { gain: 1 });
    this.bus = new GainNode(ctx, { gain: 1 });
    this.setAnalogDirect(this.analogDirect);
    const loaded = await Promise.all(WORKLET_URLS.map((url) => this.audio.loadWorklet(url)));
    this._workletsReady.set(loaded.every(Boolean));
    return ctx;
  }
}
