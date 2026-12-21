import { Signal } from '@angular/core';

/** Où en est un instrument : rien demandé, en chargement, prêt, ou indisponible pour de bon. */
export type InstrumentState = 'absent' | 'loading' | 'ready' | 'unavailable';

/** Une note à jouer : heures sur l'horloge du contexte audio, volume de 0 à 1 (~0,26 d'ordinaire). */
export interface NoteRequest {
  readonly midi: number;
  readonly start: number;
  /** Durée tenue avant l'extinction ; une touche tenue passe la borne `holdLimit` et `release`. */
  readonly duration: number;
  readonly volume: number;
}

/** Une note en train de sonner. */
export interface Voice {
  /** Coupe vite et sans clic (fin de lecture, stop). */
  cut(time: number): void;
  /** Étouffe comme une touche relâchée : l'extinction propre à l'instrument. */
  release(time: number): void;
}

/**
 * Contrat commun des sons joués par un lecteur (partition, théorie, clavier MIDI) :
 * échantillons, petit synthé de repli, timbre additif, et demain patchs du synthé.
 *
 * Le lecteur ne connaît que ce contrat. La note est demandée avec son heure et sa durée,
 * et l'instrument rend une `Voice` : deux notes de même hauteur qui se chevauchent
 * (une par main) restent ainsi deux voix distinctes.
 */
export interface Instrument {
  readonly id: string;
  readonly state: Signal<InstrumentState>;
  /** Écart entre les attaques des notes d'un accord (guitare : de la plus grave à la plus aiguë). */
  readonly strum: number;
  /** Durée maximale d'une note tenue sans fin connue (touche de clavier MIDI). */
  readonly holdLimit: number;
  /** Prépare l'instrument (téléchargement, décodage, processeur audio). Sans effet si c'est fait. */
  load(): void;
  /** Résolue quand l'instrument est prêt ou définitivement indisponible. */
  ready(): Promise<void>;
  /** Joue une note sur `out`. `ended` est appelé quand la voix s'est tue. N'appeler que prêt. */
  play(ctx: AudioContext, out: AudioNode, note: NoteRequest, ended: () => void): Voice;
  /** Libère ce que l'instrument a créé (nœuds audio). */
  dispose(): void;
}

/** Fréquence d'une hauteur MIDI (La 4 = 69 = 440 Hz). */
export const midiFrequency = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);
