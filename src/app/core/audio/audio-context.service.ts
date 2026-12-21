import { Injectable, signal } from '@angular/core';

/**
 * AudioContext unique de CCMusic, partagé par toutes les sections.
 *
 * Il n'est créé qu'au premier geste de l'utilisateur (politique d'autoplay des
 * navigateurs). Changer de section ne le ferme pas.
 *
 * Routage final :
 *   sources des sections ─► mixBus ─► outputBus ─► limiteur ─► haut-parleurs
 *
 * `mixBus` est le signal sec de tout ce qui joue (capté par le looper, l'oscilloscope…) ;
 * `outputBus` reçoit en plus ce qui ne doit pas être réenregistré (relecture du looper).
 *
 * Les processeurs AudioWorklet sont chargés **à la demande** par chaque section
 * (`loadWorklet`), une seule fois chacun.
 */
@Injectable({ providedIn: 'root' })
export class AudioContextService {
  private context?: AudioContext;
  private mix?: GainNode;
  private output?: GainNode;
  private starting?: Promise<AudioContext>;
  private readonly worklets = new Map<string, Promise<boolean>>();

  private readonly _running = signal(false);
  /** Le contexte tourne (un geste a eu lieu). */
  readonly running = this._running.asReadonly();

  /** Contexte déjà créé (undefined avant le premier geste utilisateur). */
  get ctx(): AudioContext | undefined {
    return this.context;
  }

  /** Somme sèche de toutes les sources. */
  get mixBus(): GainNode | undefined {
    return this.mix;
  }

  /** Entrée de la sortie générale (limiteur puis haut-parleurs). */
  get outputBus(): GainNode | undefined {
    return this.output;
  }

  /** Doit être appelé suite à un geste utilisateur (politique autoplay). */
  start(): Promise<AudioContext> {
    if (!this.starting) {
      // Création synchrone : `ensure()` doit pouvoir rendre le contexte aussitôt.
      try {
        this.starting = Promise.resolve(this.create());
      } catch (error) {
        return Promise.reject(error);
      }
    }
    return this.starting.then(async (ctx) => {
      if (ctx.state !== 'running') {
        try {
          await ctx.resume();
        } catch {
          /* resume refusé sans geste : on réessaiera au prochain */
        }
      }
      this._running.set(ctx.state === 'running');
      return ctx;
    });
  }

  /**
   * Crée le contexte s'il n'existe pas et lance sa reprise **sans l'attendre** : sur écran
   * tactile, la reprise reste en suspens jusqu'au premier relâchement du doigt, et les
   * nœuds peuvent être construits entre-temps. À appeler pendant un geste.
   */
  ensure(): AudioContext {
    void this.start().catch(() => undefined);
    if (!this.context) {
      throw new Error('Web Audio indisponible');
    }
    return this.context;
  }

  /**
   * Charge un processeur AudioWorklet (une fois). Rend false si le chargement échoue :
   * l'appelant doit alors se passer du module concerné.
   */
  loadWorklet(url: string): Promise<boolean> {
    let loading = this.worklets.get(url);
    if (!loading) {
      const ctx = this.ensure();
      loading = Promise.resolve(
        ctx.audioWorklet.addModule(url).then(
          () => true,
          (error: unknown) => {
            console.error(`Chargement de l'AudioWorklet ${url} impossible`, error);
            this.worklets.delete(url);
            return false;
          },
        ),
      );
      this.worklets.set(url, loading);
    }
    return loading;
  }

  private create(): AudioContext {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.context = ctx;
    // Limiteur général : plusieurs sources jouées ensemble ne doivent pas saturer.
    const limiter = new DynamicsCompressorNode(ctx, {
      threshold: -3,
      knee: 3,
      ratio: 20,
      attack: 0.002,
      release: 0.15,
    });
    this.output = new GainNode(ctx, { gain: 1 });
    this.output.connect(limiter).connect(ctx.destination);
    this.mix = new GainNode(ctx, { gain: 1 });
    this.mix.connect(this.output);
    ctx.addEventListener('statechange', () => this._running.set(ctx.state === 'running'));
    return ctx;
  }
}
