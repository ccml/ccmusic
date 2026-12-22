import type { PortKind } from '../instruments/modular/modular-defs';

/** Schémas en boîtes et en câbles du manuel. Les noms viennent de l'interface (clé) ou des façades. */
export interface DiagramBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  /** Nom gravé sur la façade, le même dans toutes les langues. */
  readonly label?: string;
  /** Clé de traduction. */
  readonly key?: string;
}

export interface Diagram {
  readonly height: number;
  readonly boxes: readonly DiagramBox[];
  readonly wires: readonly { readonly d: string; readonly kind: PortKind }[];
}

export const BOX_HEIGHT = 34;

export const DIAGRAMS = {
  /** Trajet du son dans le synthé analogique. */
  'analog-path': {
    height: 196,
    boxes: [
      { x: 6, y: 6, w: 84, label: 'VCO 1·2·3' },
      { x: 6, y: 56, w: 84, label: 'TIMBRE' },
      { x: 142, y: 30, w: 66, label: 'VCF' },
      { x: 236, y: 30, w: 66, label: 'AMP' },
      { x: 328, y: 30, w: 66, label: 'OUTPUT' },
      { x: 126, y: 100, w: 98, label: 'FILTER ENV' },
      { x: 230, y: 100, w: 78, label: 'AMP ENV' },
      { x: 6, y: 156, w: 84, label: 'LFO' },
      { x: 142, y: 156, w: 130, label: 'VCO, VCF, VCA' },
    ],
    wires: [
      { d: 'M90 23 H116 V42 H142', kind: 'audio' },
      { d: 'M90 73 H116 V52 H142', kind: 'audio' },
      { d: 'M208 47 H236', kind: 'audio' },
      { d: 'M302 47 H328', kind: 'audio' },
      { d: 'M175 100 V64', kind: 'cv' },
      { d: 'M269 100 V64', kind: 'cv' },
      { d: 'M90 173 H142', kind: 'cv' },
    ],
  },
  /** Le patch le plus simple qui sonne comme un synthé. */
  'basic-patch': {
    height: 150,
    boxes: [
      { x: 6, y: 20, w: 78, label: 'MIDI → CV' },
      { x: 106, y: 20, w: 56, label: 'VCO' },
      { x: 184, y: 20, w: 56, label: 'VCF' },
      { x: 262, y: 20, w: 56, label: 'VCA' },
      { x: 338, y: 20, w: 58, label: 'OUTPUT' },
      { x: 106, y: 100, w: 56, label: 'ADSR' },
    ],
    wires: [
      { d: 'M84 37 H106', kind: 'pitch' },
      { d: 'M45 54 V117 H106', kind: 'gate' },
      { d: 'M162 37 H184', kind: 'audio' },
      { d: 'M240 37 H262', kind: 'audio' },
      { d: 'M318 37 H338', kind: 'audio' },
      { d: 'M162 110 H212 V54', kind: 'cv' },
      { d: 'M162 124 H290 V54', kind: 'cv' },
    ],
  },
  /** Comment un son passe d'une page à l'autre. */
  'sound-flow': {
    height: 176,
    boxes: [
      { x: 6, y: 20, w: 104, key: 'menu.timbre' },
      { x: 6, y: 120, w: 104, key: 'menu.synthe' },
      { x: 152, y: 70, w: 104, key: 'menu.sons' },
      { x: 292, y: 70, w: 102, key: 'menu.partition' },
    ],
    wires: [
      { d: 'M58 54 V120', kind: 'audio' },
      { d: 'M110 37 H186 V70', kind: 'audio' },
      { d: 'M110 130 H186 V104', kind: 'audio' },
      { d: 'M222 104 V144 H110', kind: 'audio' },
      { d: 'M256 87 H292', kind: 'audio' },
    ],
  },
} as const satisfies Record<string, Diagram>;

export type DiagramId = keyof typeof DIAGRAMS;
export const isDiagram = (id: string): id is DiagramId => id in DIAGRAMS;
