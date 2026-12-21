import { vi } from 'vitest';
import { Envelope, Timbre } from '../timbre/timbre';
import { timbreMessage } from './timbre-message';

export const SAMPLE_RATE = 48000;
const BLOCK = 128;

interface Processor {
  port: { onmessage: (event: { data: unknown }) => void };
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}

let ProcessorClass: new (options?: unknown) => Processor;

/** Charge le vrai processeur servi au navigateur. À appeler dans beforeAll. */
export async function loadProcessor(): Promise<void> {
  vi.stubGlobal('sampleRate', SAMPLE_RATE);
  vi.stubGlobal('currentFrame', 0);
  vi.stubGlobal(
    'AudioWorkletProcessor',
    class {
      port = {};
    },
  );
  vi.stubGlobal('registerProcessor', (_name: string, type: new () => Processor) => {
    ProcessorClass = type;
  });
  // @ts-expect-error Fichier JavaScript servi tel quel, sans déclaration de types.
  await import('../../../../../../public/worklets/additive-processor.js');
}

export const ORGAN: Envelope = { attack: 0.002, decay: 0.01, sustain: 1, release: 0.05 };

/** Un partiel suit `envelope`, sauf pour les valeurs qu'il précise. */
export type TestPartial = { ratio: number; level: number } & { [K in keyof Envelope]?: number };

export function create(partials: readonly TestPartial[], envelope = ORGAN) {
  return start({ type: 'timbre', partials: partials.map((p) => ({ ...envelope, ...p })) });
}

/** Joue un timbre complet, bruit compris. */
export const createTimbre = (timbre: Timbre) => start(timbreMessage(timbre));

/** Tensions de commande, trame par trame (mode piloté par tension). */
export interface CvSignals {
  pitch?: (frame: number) => number;
  gate?: (frame: number) => number;
  velocity?: (frame: number) => number;
}

/** Un processeur en mode piloté par tension (`processorOptions.cv`). */
export function createCv(partials: readonly TestPartial[], envelope = ORGAN) {
  const processor = new ProcessorClass({ processorOptions: { cv: true } });
  processor.port.onmessage({
    data: { type: 'timbre', partials: partials.map((p) => ({ ...envelope, ...p })) },
  });
  let frame = 0;
  return {
    render(seconds: number, cv: CvSignals): Float32Array {
      const blocks = Math.ceil((seconds * SAMPLE_RATE) / BLOCK);
      const out = new Float32Array(blocks * BLOCK);
      const input = (signal?: (frame: number) => number) => {
        if (!signal) return [];
        const block = new Float32Array(BLOCK);
        for (let i = 0; i < BLOCK; i++) block[i] = signal(frame + i);
        return [block];
      };
      for (let b = 0; b < blocks; b++) {
        vi.stubGlobal('currentFrame', frame);
        processor.process(
          [input(cv.pitch), input(cv.gate), input(cv.velocity)],
          [[out.subarray(b * BLOCK, (b + 1) * BLOCK)]],
        );
        frame += BLOCK;
      }
      return out;
    },
  };
}

function start(message: unknown) {
  const processor = new ProcessorClass();
  /** Horloge propre à ce processeur, posée dans `currentFrame` avant chaque appel. */
  let frame = 0;
  const send = (data: unknown) => {
    vi.stubGlobal('currentFrame', frame);
    processor.port.onmessage({ data });
  };
  send(message);
  return {
    send,
    /** Trame du prochain bloc rendu. */
    frame: () => frame,
    noteOn: (note: number, frequency: number) =>
      send({ type: 'noteOn', note, frequency, velocity: 1 }),
    render(seconds: number): Float32Array {
      const blocks = Math.ceil((seconds * SAMPLE_RATE) / BLOCK);
      const out = new Float32Array(blocks * BLOCK);
      for (let b = 0; b < blocks; b++) {
        vi.stubGlobal('currentFrame', frame);
        processor.process([], [[out.subarray(b * BLOCK, (b + 1) * BLOCK)]]);
        frame += BLOCK;
      }
      return out;
    },
  };
}
