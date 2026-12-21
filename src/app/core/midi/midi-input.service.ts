import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { MidiMessage, parseMidiMessage } from './midi-message';

export type MidiStatus = 'idle' | 'pending' | 'ready' | 'denied' | 'error' | 'unsupported';

export interface MidiInputInfo {
  readonly id: string;
  readonly name: string;
  readonly manufacturer: string;
  readonly connected: boolean;
}

/** Message MIDI, entrée (clavier) qui l'a émis et instant de réception (horloge de performance.now()). */
export interface MidiEvent {
  readonly inputId: string;
  readonly message: MidiMessage;
  readonly time: number;
}

/** Préférence gardée d'une visite à l'autre : le MIDI avait été activé. */
const ACTIVE_KEY = 'ccmusic.midi.actif';

/**
 * Accès Web MIDI unique de CCMusic (repris de CCSynth) : énumération des claviers,
 * branchement à chaud, décodage. Toutes les entrées sont écoutées.
 *
 * **Section qui a la main** : la section affichée qui sait jouer du MIDI (synthé,
 * timbre) le réclame avec `claim()` ; ailleurs (`owner()` nul), c'est le piano du site
 * qui joue (`ClavierMidiService`). Chaque consommateur ne traite que les messages qui
 * lui reviennent, et relâche ses notes quand il perd la main.
 *
 * L'accès est demandé sur un geste ; s'il avait été accordé lors d'une visite
 * précédente, il est rouvert au démarrage sans rien demander.
 */
@Injectable({ providedIn: 'root' })
export class MidiInputService {
  private access?: MIDIAccess;
  private readonly eventsSubject = new Subject<MidiEvent>();
  private readonly goneSubject = new Subject<string>();

  private readonly _status = signal<MidiStatus>(
    typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator ? 'idle' : 'unsupported',
  );
  private readonly _inputs = signal<readonly MidiInputInfo[]>([]);
  private readonly _activity = signal(0);
  private readonly _owner = signal<string | null>(null);

  readonly status = this._status.asReadonly();
  /** Entrées connues (branchées ou non). */
  readonly inputs = this._inputs.asReadonly();
  /** Compteur incrémenté à chaque message reçu (LED d'activité). */
  readonly activity = this._activity.asReadonly();
  /** Section qui reçoit le MIDI ; null : le piano du site. */
  readonly owner = this._owner.asReadonly();
  readonly events$: Observable<MidiEvent> = this.eventsSubject.asObservable();
  /** Identifiant d'une entrée qui vient d'être débranchée : ses notes ne seront jamais relâchées. */
  readonly inputGone$: Observable<string> = this.goneSubject.asObservable();

  constructor() {
    if (this._status() === 'idle' && readActive()) {
      void this.reconnect();
    }
  }

  /** Demande l'accès au MIDI. À appeler sur un clic, qui autorise aussi le son. */
  async connect(): Promise<void> {
    const status = this._status();
    if (status === 'unsupported' || status === 'pending') {
      return;
    }
    if (this.access) {
      this.refresh();
      return;
    }
    this._status.set('pending');
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
    } catch (error) {
      const refused =
        error instanceof DOMException &&
        (error.name === 'SecurityError' || error.name === 'NotAllowedError');
      this._status.set(refused ? 'denied' : 'error');
      return;
    }
    this.access.onstatechange = () => this.refresh();
    this._status.set('ready');
    this.refresh();
    writeActive(true);
  }

  /** Débranche le site des claviers (les claviers restent branchés à l'ordinateur). */
  disconnect(): void {
    if (this.access) {
      this.access.inputs.forEach((input) => (input.onmidimessage = null));
      this.access.onstatechange = null;
    }
    this.access = undefined;
    for (const { id } of this._inputs()) {
      this.goneSubject.next(id);
    }
    this._inputs.set([]);
    if (this._status() !== 'unsupported') {
      this._status.set('idle');
    }
    writeActive(false);
  }

  /**
   * La section affichée prend la main (jusqu'à la destruction de `destroyRef`, ou
   * jusqu'à l'appel de la fonction rendue).
   */
  claim(owner: string, destroyRef?: DestroyRef): () => void {
    this._owner.set(owner);
    const release = () => {
      if (this._owner() === owner) {
        this._owner.set(null);
      }
    };
    (destroyRef ?? inject(DestroyRef)).onDestroy(release);
    return release;
  }

  /** Un message brut reçu d'une entrée. Public pour les tests et pour un autre émetteur. */
  receive(inputId: string, data: ArrayLike<number> | null | undefined, time = now()): void {
    const message = parseMidiMessage(data);
    if (message) {
      this._activity.update((n) => n + 1);
      this.eventsSubject.next({ inputId, message, time });
    }
  }

  private async reconnect(): Promise<void> {
    try {
      const { state } = await navigator.permissions.query({ name: 'midi' as PermissionName });
      if (state === 'granted') {
        await this.connect();
      }
    } catch {
      /* permission non interrogeable : on attend le clic */
    }
  }

  private refresh(): void {
    if (!this.access) {
      return;
    }
    const before = this._inputs();
    const inputs = [...this.access.inputs.values()].map((input) => ({
      id: input.id,
      name: input.name ?? '',
      manufacturer: input.manufacturer ?? '',
      connected: input.state === 'connected',
    }));
    for (const input of this.access.inputs.values()) {
      input.onmidimessage =
        input.state === 'connected'
          ? (event) => this.receive(input.id, event.data, event.timeStamp)
          : null;
    }
    this._inputs.set(inputs);
    for (const old of before) {
      if (old.connected && !inputs.some((input) => input.id === old.id && input.connected)) {
        this.goneSubject.next(old.id);
      }
    }
  }
}

function now(): number {
  return typeof performance === 'undefined' ? 0 : performance.now();
}

function readActive(): boolean {
  try {
    return localStorage.getItem(ACTIVE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeActive(active: boolean): void {
  try {
    localStorage.setItem(ACTIVE_KEY, active ? '1' : '0');
  } catch {
    /* navigation privée */
  }
}
