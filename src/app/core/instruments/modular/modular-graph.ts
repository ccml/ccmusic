import { DEFAULT_TIMBRE } from '../subtractive/default-timbre';
import { ModularPatch, channelPairs, computeChannels, findModule } from './modular-patch';
import {
  AdditiveRuntime,
  MidiRuntime,
  ModuleRuntime,
  RUNTIMES,
  RuntimeEnv,
  ScopeRuntime,
} from './modular-runtimes';

interface Wire {
  readonly from: AudioNode;
  readonly to: AudioNode;
}

/**
 * Le graphe Web Audio d'un patch modulaire : un runtime par module (un jeu de noeuds par voix)
 * et les câbles. Les modules dont la polyphonie change sont reconstruits ; les autres ne
 * reçoivent que leurs nouveaux réglages. Instanciable plusieurs fois : l'écran du rack en a
 * un (`ModularEngine`), chaque instrument de partition le sien.
 */
export class ModularGraph {
  readonly runtimes = new Map<string, ModuleRuntime>();
  private wires: Wire[] = [];
  private structure = '';

  /**
   * @param onStep pas courant d'un séquenceur (affichage)
   * @param onAnalogCaptured ANALOG IN est-il câblé ? (le synthé analogique ne sort plus seul)
   */
  constructor(
    private readonly env: Omit<RuntimeEnv, 'onStep'>,
    private readonly onStep: (moduleId: string, step: number) => void = () => {},
    private readonly onAnalogCaptured: (captured: boolean) => void = () => {},
  ) {}

  /** Modules MIDI → CV : c'est par eux qu'entrent les notes. */
  midi(): MidiRuntime[] {
    return [...this.runtimes.values()].filter((r): r is MidiRuntime => r instanceof MidiRuntime);
  }

  analyser(moduleId: string): AnalyserNode | undefined {
    const runtime = this.runtimes.get(moduleId);
    return runtime instanceof ScopeRuntime ? runtime.analyser : undefined;
  }

  sync(patch: ModularPatch): void {
    const channels = computeChannels(patch);

    // Modules retirés.
    for (const [id, runtime] of this.runtimes) {
      if (!findModule(patch, id)) {
        runtime.dispose();
        this.runtimes.delete(id);
      }
    }

    // Modules nouveaux ou dont la polyphonie a changé : (re)construits.
    let rebuilt = false;
    for (const module of patch.modules) {
      const count = channels.get(module.id) ?? 1;
      const existing = this.runtimes.get(module.id);
      if (existing && existing.channels === count) {
        existing.setParams({ ...module.params });
        if (existing instanceof AdditiveRuntime) {
          existing.setTimbre(module.timbre ?? DEFAULT_TIMBRE);
        }
        continue;
      }
      existing?.dispose();
      const Runtime = RUNTIMES[module.kind];
      const onStep = (step: number) => this.onStep(module.id, step);
      const runtime = new Runtime({ ...this.env, onStep }, count, { ...module.params });
      if (runtime instanceof AdditiveRuntime) {
        runtime.setTimbre(module.timbre ?? DEFAULT_TIMBRE);
      }
      this.runtimes.set(module.id, runtime);
      rebuilt = true;
    }

    // Câbles : refaits seulement si la structure a changé.
    const structure = JSON.stringify([
      patch.cables.map((c) => c.id),
      patch.modules.map((m) => [m.id, channels.get(m.id)]),
    ]);
    if (rebuilt || structure !== this.structure) {
      this.structure = structure;
      this.rewire(patch);
    }
  }

  dispose(): void {
    this.unwire();
    for (const runtime of this.runtimes.values()) {
      runtime.dispose();
    }
    this.runtimes.clear();
    this.structure = '';
  }

  private unwire(): void {
    for (const { from, to } of this.wires) {
      try {
        from.disconnect(to);
      } catch {
        /* noeud déjà libéré avec son module */
      }
    }
    this.wires = [];
  }

  private rewire(patch: ModularPatch): void {
    this.unwire();
    const connected = new Map<string, Set<string>>();

    for (const cable of patch.cables) {
      const source = this.runtimes.get(cable.from.module);
      const dest = this.runtimes.get(cable.to.module);
      if (!source || !dest) {
        continue;
      }
      for (const [i, j] of channelPairs(source.channels, dest.channels)) {
        const from = source.output(cable.from.port, i);
        const to = dest.input(cable.to.port, j);
        if (from && to) {
          from.connect(to);
          this.wires.push({ from, to });
        }
      }
      const ports = connected.get(cable.to.module) ?? new Set<string>();
      ports.add(cable.to.port);
      connected.set(cable.to.module, ports);
    }

    for (const [id, runtime] of this.runtimes) {
      runtime.setConnectedInputs(connected.get(id) ?? new Set());
    }

    // Le synthé analogique ne sort directement que s'il n'est pas capté.
    this.onAnalogCaptured(
      patch.cables.some((c) => findModule(patch, c.from.module)?.kind === 'analog'),
    );
  }
}
