import { DestroyRef, Injectable, PLATFORM_ID, computed, effect, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PianoAudioService } from '../audio/piano-audio.service';
import { MidiInputService, MidiStatus } from './midi-input.service';
import { CC, MidiMessage } from './midi-message';

/**
 * Où en est le clavier MIDI : le navigateur ne sait pas faire (Safari), rien n'est encore demandé,
 * l'autorisation est en cours, c'est prêt, l'utilisateur a refusé, ou une autre erreur.
 */
export type EtatClavierMidi = 'non-supporte' | 'inactif' | 'demande' | 'pret' | 'refuse' | 'erreur';

/** Un clavier (ou tout autre appareil) branché qui envoie des notes. */
export interface EntreeMidi {
  id: string;
  nom: string;
  fabricant: string;
}

/** Ce qu'une page reçoit quand on joue : une touche enfoncée ou relâchée. */
export interface EvenementClavier {
  type: 'note' | 'relache';
  midi: number;
  /** Force de frappe, de 0 à 1 (0 pour un relâché). */
  velocite: number;
  /** Instant du message, en millisecondes (horloge de performance.now()). */
  temps: number;
  /** Identifiant de l'entrée qui l'a envoyé. */
  entree: string;
}

/** Un message MIDI ramené à ce qui compte pour jouer. */
export type MessageClavier =
  | { type: 'note'; midi: number; velocite: number }
  | { type: 'relache'; midi: number }
  | { type: 'pedale'; baissee: boolean }
  | { type: 'silence' };

/**
 * Lit un message MIDI brut. Note-on (vélocité nulle = relâché), note-off, pédale de sustain
 * (contrôleur 64) et « tout éteindre » (contrôleurs 120 et 123) ; le reste (horloge, molettes,
 * sysex…) est ignoré. Tous les canaux sont écoutés : un clavier n'en utilise d'ordinaire qu'un.
 */
export function lireMessage(d: ArrayLike<number>): MessageClavier | null {
  if (!d || d.length < 2) return null;
  const statut = d[0] & 0xf0;
  const note = d[1] & 0x7f;
  if (statut === 0x90 && d.length >= 3) {
    return d[2] > 0 ? { type: 'note', midi: note, velocite: (d[2] & 0x7f) / 127 } : { type: 'relache', midi: note };
  }
  if (statut === 0x80) return { type: 'relache', midi: note };
  if (statut === 0xb0 && d.length >= 3) {
    if (d[1] === 64) return { type: 'pedale', baissee: d[2] >= 64 };
    if (d[1] === 120 || d[1] === 123) return { type: 'silence' };
  }
  return null;
}

/** Le même message, décodé par `core/midi`. */
export function versMessageClavier(m: MidiMessage): MessageClavier | null {
  switch (m.type) {
    case 'noteOn':
      return { type: 'note', midi: m.note, velocite: m.velocity };
    case 'noteOff':
      return { type: 'relache', midi: m.note };
    case 'controlChange':
      if (m.controller === CC.SUSTAIN) return { type: 'pedale', baissee: m.value >= 64 };
      if (m.controller === CC.ALL_SOUND_OFF || m.controller === CC.ALL_NOTES_OFF) return { type: 'silence' };
      return null;
    default:
      return null;
  }
}

const ETATS: Record<MidiStatus, EtatClavierMidi> = {
  unsupported: 'non-supporte',
  idle: 'inactif',
  pending: 'demande',
  ready: 'pret',
  denied: 'refuse',
  error: 'erreur',
};

/**
 * Clavier MIDI joué avec le son du site (le piano, ou le timbre choisi). Une fois activé, ce
 * qu'on joue sonne et s'allume sur tous les claviers à l'écran ; les pages qui veulent juger le
 * jeu (entraînement, saisie) s'abonnent avec `ecouter`.
 *
 * L'accès MIDI est celui de CCMusic (`MidiInputService`) : ce service ne joue que lorsque aucune
 * section n'a réclamé la main (théorie, partition, accueil…). Il faut un geste pour activer : le
 * navigateur demande l'autorisation, et c'est aussi ce geste qui autorise le son.
 */
@Injectable({ providedIn: 'root' })
export class ClavierMidiService {

  private readonly platformId = inject(PLATFORM_ID);
  private readonly audio = inject(PianoAudioService);
  private readonly midi = inject(MidiInputService);
  private readonly navigateur = isPlatformBrowser(this.platformId);

  readonly etat = computed<EtatClavierMidi>(() => ETATS[this.midi.status()]);
  /** Appareils branchés qui envoient des notes. */
  readonly entrees = computed<EntreeMidi[]>(() =>
    this.midi.inputs().filter(i => i.connected).map(i => ({ id: i.id, nom: i.name, fabricant: i.manufacturer })));
  /** Touches enfoncées en ce moment (hauteurs MIDI, DO3 = 48). */
  readonly enfoncees = signal<ReadonlySet<number>>(new Set<number>());
  readonly pedaleBaissee = signal(false);
  /** Faire sonner ce qu'on joue. Une page peut le couper (par exemple pour ne pas doubler une lecture). */
  readonly sonore = signal(true);
  /** Le piano a la main : aucune section (synthé, timbre) ne l'a réclamée. */
  readonly aLaMain = computed(() => this.midi.owner() === null);

  private readonly auditeurs = new Set<(e: EvenementClavier) => void>();

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.midi.events$.pipe(takeUntilDestroyed(destroyRef)).subscribe(({ inputId, message, time }) => {
      if (!this.aLaMain()) return;
      const m = versMessageClavier(message);
      if (m) this.traiter(m, inputId, time);
    });
    // Un clavier débranché touche enfoncée ne dira jamais qu'elle est remontée.
    this.midi.inputGone$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      if (!this.entrees().length && this.enfoncees().size) this.toutRelacher();
    });
    // Une section prend la main : ce qui était tenu au piano se relâche.
    effect(() => {
      if (!this.aLaMain() && this.enfoncees().size) this.toutRelacher();
    });
  }

  /** Demande l'accès au clavier. À appeler depuis un clic (bouton « Clavier MIDI »). */
  async activer(): Promise<void> {
    const etat = this.etat();
    if (etat === 'non-supporte' || etat === 'pret' || etat === 'demande') return;
    if (this.aLaMain()) {
      // Dans le geste de l'utilisateur : l'audio s'ouvre, le piano se charge.
      this.audio.maintenant();
      this.audio.precharger();
    }
    await this.midi.connect();
  }

  /** Débranche le site du clavier (le clavier lui-même reste branché à l'ordinateur). */
  desactiver(): void {
    this.midi.disconnect();
    this.toutRelacher();
  }

  /** S'abonner aux touches jouées. Renvoie de quoi se désabonner (à appeler dans ngOnDestroy). */
  ecouter(auditeur: (e: EvenementClavier) => void): () => void {
    this.auditeurs.add(auditeur);
    return () => { this.auditeurs.delete(auditeur); };
  }

  /** Un message brut reçu d'une entrée. Public pour les tests, et pour brancher un autre émetteur. */
  recevoir(data: ArrayLike<number>, entree = '', temps = this.navigateur ? performance.now() : 0): void {
    const m = lireMessage(data);
    if (m) this.traiter(m, entree, temps);
  }

  // ---------- Interne ----------

  private traiter(m: MessageClavier, entree: string, temps: number): void {
    switch (m.type) {
      case 'note': {
        const s = new Set(this.enfoncees());
        s.add(m.midi);
        this.enfoncees.set(s);
        if (this.sonore()) this.audio.attaquer(m.midi, m.velocite);
        this.diffuser({ type: 'note', midi: m.midi, velocite: m.velocite, temps, entree });
        break;
      }
      case 'relache': {
        if (!this.enfoncees().has(m.midi)) return;
        const s = new Set(this.enfoncees());
        s.delete(m.midi);
        this.enfoncees.set(s);
        this.audio.relacher(m.midi);
        this.diffuser({ type: 'relache', midi: m.midi, velocite: 0, temps, entree });
        break;
      }
      case 'pedale':
        this.pedaleBaissee.set(m.baissee);
        this.audio.pedale(m.baissee);
        break;
      case 'silence':
        this.toutRelacher();
        break;
    }
  }

  private toutRelacher(): void {
    const avant = [...this.enfoncees()];
    this.enfoncees.set(new Set());
    this.pedaleBaissee.set(false);
    this.audio.relacherTout();
    const temps = this.navigateur ? performance.now() : 0;
    avant.forEach(midi => this.diffuser({ type: 'relache', midi, velocite: 0, temps, entree: '' }));
  }

  private diffuser(e: EvenementClavier): void {
    this.auditeurs.forEach(a => {
      try { a(e); } catch (err) { console.error(err); }
    });
  }
}
