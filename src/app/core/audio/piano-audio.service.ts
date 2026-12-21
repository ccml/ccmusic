import { Injectable, PLATFORM_ID, Signal, computed, inject, signal } from '@angular/core';
import { AudioContextService } from './audio-context.service';
import { isPlatformBrowser } from '@angular/common';
import { ToucheClavier } from '../../music/solfege';
import { Instrument, InstrumentState, Voice } from '../instruments/instrument';
import { SampledInstrument, rapprocher } from '../instruments/sampled-instrument';
import { SimpleSynthInstrument } from '../instruments/simple-synth-instrument';

/** Une note à jouer : hauteur MIDI, touche à allumer (par défaut la même), début et durée en secondes. */
export interface EvenementNote {
  midi: number;
  cle?: number;
  debut: number;
  duree: number;
  /** Durée pendant laquelle la touche reste allumée (par défaut : duree). */
  allume?: number;
  volume?: number;
  /** Clic de métronome : toujours synthétisé, jamais joué au piano. */
  clic?: boolean;
  /**
   * Source dont l'instrument joue cette note (`utiliserInstrument`), quand ce n'est pas celle de
   * la séquence : la main gauche d'une partition sur son propre son. Le clavier allumé reste
   * celui de la séquence.
   */
  instrument?: string;
}

/** Timbre des notes : le piano échantillonné, ou le petit synthétiseur d'origine. */
export type Sonorite = 'piano' | 'synthese';

/**
 * Instrument échantillonné qu'une page peut demander pour ses propres notes, en plus du timbre du
 * site : la guitare et le clavecin ne sont pas des préférences globales (voir `utiliserInstrument`).
 */
export type InstrumentEchantillonne = 'guitare' | 'clavecin' | 'accordeon' | 'pianoDroit' | 'pianoFm';

/** Où en sont les échantillons d'un instrument (piano, guitare ou clavecin). */
export type EtatPiano = 'absent' | 'chargement' | 'pret' | 'indisponible';
export type EtatEchantillons = EtatPiano;

/** Dossier des échantillons, rempli par `npm run piano:echantillons` (voir scripts/telecharger-piano.mjs). */
const DOSSIER_PIANO = 'assets/samples/piano/';
/** Dossier de la guitare, rempli par `npm run guitare:echantillons` (voir scripts/telecharger-guitare.mjs). */
const DOSSIER_GUITARE = 'assets/samples/guitare/';
/** Dossier du clavecin, rempli par `npm run clavecin:echantillons` (voir scripts/telecharger-clavecin.mjs). */
const DOSSIER_CLAVECIN = 'assets/samples/clavecin/';
/** Dossier de l'accordéon, rempli par `npm run accordeon:echantillons` (voir scripts/telecharger-accordeon.mjs). */
const DOSSIER_ACCORDEON = 'assets/samples/accordeon/';
/** Dossier du piano droit, rempli par `npm run piano-droit:echantillons`. */
const DOSSIER_PIANO_DROIT = 'assets/samples/piano-droit/';
/** Dossier du piano électrique FM, rempli par `npm run piano-fm:echantillons`. */
const DOSSIER_PIANO_FM = 'assets/samples/piano-fm/';
const CLE_SONORITE = 'ccmusic.audio.sonorite';
/** Gain appliqué aux échantillons pour que le piano sonne aussi fort que le synthétiseur. */
const NIVEAU_PIANO = 1.8;
/** Même rôle pour la guitare. Estimation : à régler à l'oreille avec les vrais échantillons. */
const NIVEAU_GUITARE = 1.8;
/**
 * Même rôle pour le clavecin. Le même que les autres, et ce n'est pas un hasard : le script de
 * téléchargement normalise chaque échantillon à −0,1 dBFS, comme le fait FreePats pour la guitare.
 */
const NIVEAU_CLAVECIN = 1.8;
/** Même rôle pour l'accordéon : ses échantillons FreePats sont déjà à 0 dBFS, comme ceux de la guitare. */
const NIVEAU_ACCORDEON = 1.8;
/** Les deux banques FreePats de piano sont aussi à 0 dBFS : même niveau que les autres. */
const NIVEAU_PIANO_DROIT = 1.8;
const NIVEAU_PIANO_FM = 1.8;
/** Temps d'étouffement quand la touche est relâchée (secondes). */
const RELACHEMENT = 0.35;
/** La corde étouffée par la main s'éteint plus vite que le feutre du piano. */
const RELACHEMENT_GUITARE = 0.2;
/**
 * Au clavecin, relâcher la touche repose l'étouffoir directement sur la corde : l'extinction est
 * plus franche encore qu'à la guitare, et c'est une bonne part de l'articulation de l'instrument.
 */
const RELACHEMENT_CLAVECIN = 0.12;
/**
 * Repli pour l'accordéon : son manifeste déclare 0,13 s, lu dans l'`ampeg_release` du SFZ, et c'est
 * cette valeur qui s'appliquera. Celle-ci ne sert que si les échantillons sont absents.
 */
const RELACHEMENT_ACCORDEON = 0.13;
/**
 * Replis pour les deux pianos FreePats ; leurs manifestes déclarent 0,6 s et 1,9 s, lus dans
 * l'`ampeg_release` du SFZ. Le DX7 a une queue bien plus longue qu'un piano à cordes.
 */
const RELACHEMENT_PIANO_DROIT = 0.6;
const RELACHEMENT_PIANO_FM = 1.9;
/**
 * À la guitare, les notes d'un accord ne partent pas ensemble : le pouce ou les doigts balaient
 * les cordes, de la plus grave à la plus aiguë. Écart entre deux cordes (secondes).
 */
const GRATTAGE = 0.018;
/**
 * Au tout premier son, si le piano finit de charger, on l'attend au plus ce délai (ms) plutôt que
 * de partir au synthétiseur. Au-delà (premier téléchargement lent), le synthé joue et le piano
 * prendra la main dès qu'il sera prêt.
 */
const ATTENTE_PIANO = 1500;

/** États d'un instrument, dans le vocabulaire historique des pages (clés `partition.son.*`). */
const ETAT: Record<InstrumentState, EtatEchantillons> = {
  absent: 'absent', loading: 'chargement', ready: 'pret', unavailable: 'indisponible'
};

/** Source des notes jouées sur un clavier MIDI branché (voir ClavierMidiService). */
export const SOURCE_CLAVIER_MIDI = 'clavier-midi';

/** Suivi d'une lecture longue : l'écran est prévenu au début et à la fin de chaque note. */
export interface OptionsSequence {
  /** La note d'index `i` (dans le tableau passé à lireSequence) commence à sonner. */
  debutNote?: (i: number) => void;
  /** La note d'index `i` s'éteint. */
  finNote?: (i: number) => void;
  /** La dernière note s'est éteinte. N'est pas appelé si la lecture est arrêtée avant. */
  termine?: () => void;
  /**
   * La lecture démarre vraiment : `t0` est l'heure de l'horloge audio (voir maintenant()) où tombe
   * l'instant 0 de la séquence. Sert à savoir où l'on en est, par exemple pour une pause.
   */
  demarre?: (t0: number) => void;
}

/**
 * Lecture longue : on ne crée les voix que pour les notes qui commencent dans les FENETRE
 * prochaines secondes, en regardant l'horloge audio toutes les PERIODE ms. Créer toutes les voix
 * d'un morceau d'un coup les branche toutes sur la sortie : sur un Canon de Pachelbel
 * (1 600 notes), le moteur audio ne tient plus que le quart du temps réel.
 */
const FENETRE = 1.2;
const PERIODE = 100;

/**
 * Son du site, sur la Web Audio API : piano échantillonné, guitare échantillonnée (page Partition),
 * et le petit synthétiseur d'origine en repli. Ne fait rien côté serveur.
 */
@Injectable({ providedIn: 'root' })
export class PianoAudioService {

  private readonly platformId = inject(PLATFORM_ID);
  /** Contexte audio unique de CCMusic. */
  private readonly audio = inject(AudioContextService);
  private ctx: AudioContext | null = null;
  private sortie: AudioNode | null = null;
  private voix = new Set<Voice>();
  private minuteries: ReturnType<typeof setTimeout>[] = [];
  /** Minuterie qui alimente une lecture longue (lireSequence). */
  private pompe: ReturnType<typeof setInterval> | null = null;

  private readonly _actives = signal<ReadonlySet<string>>(new Set());
  /** Touches en train de sonner, sous la forme "source:midi". */
  readonly actives = this._actives.asReadonly();
  /** Source de la lecture en cours (ou null). */
  readonly lecture = signal<string | null>(null);

  /** Timbre choisi (mémorisé d'une visite à l'autre). Le piano retombe sur le synthé tant qu'il n'est pas chargé. */
  readonly sonorite = signal<Sonorite>(this.lirePreference());

  /** Le petit synthétiseur d'origine : toujours prêt, repli de tous les autres. */
  private readonly synthese = new SimpleSynthInstrument();
  private readonly piano = this.banque('piano', DOSSIER_PIANO, NIVEAU_PIANO, RELACHEMENT);
  private readonly guitare = this.banque('guitare', DOSSIER_GUITARE, NIVEAU_GUITARE, RELACHEMENT_GUITARE, GRATTAGE);
  private readonly clavecin = this.banque('clavecin', DOSSIER_CLAVECIN, NIVEAU_CLAVECIN, RELACHEMENT_CLAVECIN);
  /**
   * Première banque à **son tenu** : son manifeste déclare des points de boucle, si bien qu'une
   * note dure ce qui est écrit au lieu de s'éteindre avec l'échantillon.
   */
  private readonly accordeon = this.banque('accordeon', DOSSIER_ACCORDEON, NIVEAU_ACCORDEON, RELACHEMENT_ACCORDEON);
  /**
   * Piano droit Kawai : les **88 touches**, comme le Steinway, donc rien n'est transposé d'octave.
   * Ses vingt notes graves sont bouclées — FreePats prolonge ainsi leur tenue au-delà des sept
   * secondes enregistrées —, ce qui en fait une banque à la fois frappée et bouclée.
   */
  private readonly pianoDroit = this.banque('pianoDroit', DOSSIER_PIANO_DROIT, NIVEAU_PIANO_DROIT, RELACHEMENT_PIANO_DROIT);
  /** Piano électrique FM (DX7) : un timbre de synthèse, à ne pas confondre avec le « Synthé » du site. */
  private readonly pianoFm = this.banque('pianoFm', DOSSIER_PIANO_FM, NIVEAU_PIANO_FM, RELACHEMENT_PIANO_FM);
  private readonly banquesParNom: Record<InstrumentEchantillonne, SampledInstrument> = {
    guitare: this.guitare, clavecin: this.clavecin, accordeon: this.accordeon,
    pianoDroit: this.pianoDroit, pianoFm: this.pianoFm
  };

  readonly etatPiano = this.etat(this.piano);
  /** État des échantillons de guitare (téléchargés seulement quand une page la choisit). */
  readonly etatGuitare = this.etat(this.guitare);
  /** Même chose pour le clavecin. */
  readonly etatClavecin = this.etat(this.clavecin);
  /** Même chose pour l'accordéon. */
  readonly etatAccordeon = this.etat(this.accordeon);
  /** Même chose pour le piano droit et le piano électrique FM. */
  readonly etatPianoDroit = this.etat(this.pianoDroit);
  readonly etatPianoFm = this.etat(this.pianoFm);

  /**
   * Instrument demandé par une source, quand ce n'est pas le timbre du site : un instrument
   * échantillonné (guitare, clavecin…), ou un timbre de la bibliothèque. Ce n'est pas une
   * préférence globale : c'est la page qui le choisit, pour ses propres notes.
   */
  private readonly instrumentParSource = new Map<string, Instrument>();
  /** Instruments déjà attendus une fois sans succès : on n'attend plus. */
  private readonly attenteEpuisee = new WeakSet<Instrument>();

  /** Notes tenues au clavier MIDI, par hauteur ; celles que seule la pédale fait encore sonner. */
  private readonly tenues = new Map<number, Voice>();
  private readonly sousPedale = new Set<number>();
  private pedaleBaissee = false;

  /** Incrémenté par stop() : une lecture différée devenue caduque ne démarre pas. */
  private generation = 0;

  /**
   * Hauteur à demander aux échantillons pour `midi` : elle-même, sauf si elle tombe à plus
   * d'ECART_TRANSPOSITION demi-tons des échantillons [bas, haut] — elle est alors rapprochée
   * d'octave en octave (un Do 1 de piano sonne en Do 2 à la guitare).
   */
  static rapprocher(midi: number, bas: number, haut: number): number {
    return rapprocher(midi, bas, haut);
  }

  /** Hauteur MIDI d'une touche du clavier (DO3 = 48). */
  static midi(touche: ToucheClavier, index: number): number {
    return 12 * (touche.note.octave + 1) + (index % 12);
  }

  /** Remonte chaque note d'octave si nécessaire pour obtenir une suite strictement ascendante. */
  static ascendant(midis: number[]): number[] {
    const res: number[] = [];
    midis.forEach(m => {
      let v = m;
      while (res.length && v <= res[res.length - 1]) v += 12;
      res.push(v);
    });
    return res;
  }

  estActive(source: string, midi: number): boolean {
    return this._actives().has(`${source}:${midi}`);
  }

  /** Joue une note isolée (clic sur une touche). Ne coupe pas les autres notes. */
  jouerNote(midi: number, source: string, duree = 1.6): void {
    this.jouer([{ midi, debut: 0, duree, allume: 0.35 }], source, false);
  }

  /** Joue un accord plaqué ou arpégé. `cles` : touches à allumer (même ordre que `midis`). */
  jouerAccord(midis: number[], source: string, arpege = false, cles?: number[]): void {
    const pas = arpege ? 0.22 : 0;
    const fin = midis.length * pas + 1.8;
    const volume = 0.32 / Math.sqrt(midis.length);
    this.jouer(midis.map((midi, i) => ({
      midi, cle: cles?.[i], debut: i * pas, duree: fin - i * pas, volume: arpege ? 0.26 : volume
    })), source);
  }

  /** Joue une suite de notes (gamme). */
  jouerSuite(midis: number[], source: string, pas = 0.36, cles?: number[]): void {
    this.jouer(midis.map((midi, i) => ({
      midi, cle: cles?.[i], debut: i * pas, duree: i === midis.length - 1 ? 1.6 : pas * 2.2, allume: pas * 0.9
    })), source);
  }

  /** Joue un intervalle : la note de départ, la note d'arrivée, puis les deux ensemble. */
  jouerIntervalle(depart: number, arrivee: number, source: string): void {
    this.jouer([
      { midi: depart, debut: 0, duree: 0.9, allume: 0.65 },
      { midi: arrivee, debut: 0.75, duree: 0.9, allume: 0.65 },
      { midi: depart, debut: 1.6, duree: 1.8, volume: 0.2 },
      { midi: arrivee, debut: 1.6, duree: 1.8, volume: 0.2 }
    ], source);
  }

  /**
   * Joue une longue suite de notes (une partition entière) sans saturer le moteur audio :
   * les voix sont créées au fil de la lecture, jamais plus d'une seconde environ à l'avance.
   * Pour quelques notes (gamme, accord, intervalle), `jouer` reste le bon outil.
   */
  lireSequence(evenements: EvenementNote[], source: string, o: OptionsSequence = {}): void {
    const sources = [source, ...new Set(evenements.flatMap(e => e.instrument ? [e.instrument] : []))];
    if (this.differer(sources, () => this.lireSequence(evenements, source, o))) return;
    const ctx = this.contexte();
    if (!ctx || !evenements.length) return;
    this.stop();

    const ordre = evenements.map((e, i) => ({ e, i })).sort((a, b) => a.e.debut - b.e.debut);
    const fin = Math.max(...evenements.map(e => e.debut + Math.max(e.duree, e.allume ?? e.duree)));
    const t0 = ctx.currentTime + 0.08;
    const grattage = this.grattage(evenements, source);
    let k = 0;

    const pomper = () => {
      const horizon = ctx.currentTime - t0 + FENETRE;
      while (k < ordre.length && ordre[k].e.debut < horizon) {
        const { e, i } = ordre[k++];
        const attaque = t0 + e.debut;
        this.creerVoix(ctx, e.midi, attaque + grattage[i], e.duree, e.volume ?? 0.26,
          e.instrument ?? source, e.clic);
        // Les rappels d'affichage sont calés sur l'horloge audio, pas sur l'heure de création.
        const delai = attaque - ctx.currentTime;
        const cle = `${source}:${e.cle ?? e.midi}`;
        const allume = e.allume ?? e.duree;
        this.planifier(delai, () => { this.allumer(cle, true); o.debutNote?.(i); });
        this.planifier(delai + allume, () => { this.allumer(cle, false); o.finNote?.(i); });
      }
      if (k >= ordre.length) this.arreterPompe();
    };

    this.lecture.set(source);
    o.demarre?.(t0);
    pomper();
    if (k < ordre.length) this.pompe = setInterval(pomper, PERIODE);
    this.planifier(t0 + fin - ctx.currentTime, () => {
      this.lecture.set(null);
      o.termine?.();
    });
  }

  // ---------- Instruments échantillonnés ----------

  /**
   * Télécharge et décode les échantillons du piano, sans attendre le premier son : le décodage
   * passe par un OfflineAudioContext, qui ne joue rien et ne demande aucune autorisation.
   * Appelé au démarrage du site ; sans effet côté serveur, et une seule fois.
   */
  precharger(): void {
    if (isPlatformBrowser(this.platformId)) this.piano.load();
  }

  /** Même chose pour un instrument que seule la page qui le choisit télécharge. */
  prechargerInstrument(nom: InstrumentEchantillonne): void {
    if (isPlatformBrowser(this.platformId)) this.banquesParNom[nom].load();
  }

  /**
   * Joue les notes de `source` sur un instrument échantillonné (par son nom) ou sur un
   * `Instrument` quelconque (un timbre de la bibliothèque) ; null : le timbre du site. Tant que
   * l'instrument n'est pas prêt, ou s'il est indisponible, ces notes gardent le timbre choisi
   * pour le site (piano ou synthé).
   */
  utiliserInstrument(source: string, instrument: InstrumentEchantillonne | Instrument | null): void {
    if (!instrument) {
      this.instrumentParSource.delete(source);
      return;
    }
    const i = typeof instrument === 'string' ? this.banquesParNom[instrument] : instrument;
    this.instrumentParSource.set(source, i);
    // Un timbre additif a besoin du contexte audio : il se prépare au premier son sinon.
    if (isPlatformBrowser(this.platformId)) i.load();
  }

  /** L'instrument propre à `source`, s'il en a un (sinon null : le timbre du site). */
  instrumentDe(source: string): Instrument | null {
    return this.instrumentParSource.get(source) ?? null;
  }

  choisirSonorite(s: Sonorite): void {
    this.sonorite.set(s);
    try { localStorage.setItem(CLE_SONORITE, s); } catch { /* navigation privée : on garde le choix en mémoire */ }
    if (s === 'piano') this.precharger();
  }

  // ---------- Notes tenues (clavier MIDI) ----------

  /**
   * Attaque une note qui sonne jusqu'à `relacher` : une touche de clavier MIDI. La force de frappe
   * (0 à 1) donne le volume. Une note refrappée étouffe la précédente, comme la corde d'un piano.
   * Ces notes vivent à part : une lecture qui démarre (stop()) ne coupe pas ce que l'on joue.
   */
  attaquer(midi: number, velocite = 0.8, source = SOURCE_CLAVIER_MIDI): void {
    const ctx = this.contexte();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.eteindreTenue(midi, t);
    const volume = 0.06 + 0.28 * Math.max(0, Math.min(1, velocite));
    const duree = this.instrumentPret(source).holdLimit;
    const voix = this.creerVoix(ctx, midi, t, duree, volume, source);
    this.voix.delete(voix);
    this.tenues.set(midi, voix);
  }

  /** La touche remonte : la note s'étouffe, sauf si la pédale la tient. */
  relacher(midi: number): void {
    if (!this.tenues.has(midi)) return;
    if (this.pedaleBaissee) {
      this.sousPedale.add(midi);
      return;
    }
    this.eteindreTenue(midi, this.ctx?.currentTime ?? 0);
  }

  /** Pédale de sustain : levée, elle étouffe les notes qu'elle tenait. */
  pedale(baissee: boolean): void {
    this.pedaleBaissee = baissee;
    if (baissee) return;
    const t = this.ctx?.currentTime ?? 0;
    [...this.sousPedale].forEach(m => this.eteindreTenue(m, t));
  }

  /** Étouffe toutes les notes tenues (clavier débranché, « all notes off »). */
  relacherTout(): void {
    this.pedaleBaissee = false;
    const t = this.ctx?.currentTime ?? 0;
    [...this.tenues.keys()].forEach(m => this.eteindreTenue(m, t));
  }

  private eteindreTenue(midi: number, t: number): void {
    const v = this.tenues.get(midi);
    this.tenues.delete(midi);
    this.sousPedale.delete(midi);
    v?.release(t);
  }

  /** Arrête toute lecture en cours. */
  stop(): void {
    this.generation++;
    this.arreterPompe();
    this.minuteries.forEach(clearTimeout);
    this.minuteries = [];
    if (this.ctx) {
      const t = this.ctx.currentTime;
      this.voix.forEach(v => v.cut(t));
    }
    this.voix.clear();
    this._actives.set(new Set());
    this.lecture.set(null);
  }

  jouer(evenements: EvenementNote[], source: string, couperAvant = true): void {
    if (this.differer(source, () => this.jouer(evenements, source, couperAvant))) return;
    const ctx = this.contexte();
    if (!ctx || !evenements.length) return;
    if (couperAvant) this.stop();
    const t0 = ctx.currentTime + 0.03;
    const grattage = this.grattage(evenements, source);
    let fin = 0;
    evenements.forEach((e, i) => {
      this.creerVoix(ctx, e.midi, t0 + e.debut + grattage[i], e.duree, e.volume ?? 0.26, source, e.clic);
      const cle = `${source}:${e.cle ?? e.midi}`;
      const allume = e.allume ?? e.duree;
      this.planifier(e.debut, () => this.allumer(cle, true));
      this.planifier(e.debut + allume, () => this.allumer(cle, false));
      fin = Math.max(fin, e.debut + allume);
    });
    if (couperAvant) {
      this.lecture.set(source);
      this.planifier(fin, () => this.lecture.set(null));
    }
  }

  /** Heure courante de l'horloge audio (secondes), ou null si l'audio est indisponible. */
  maintenant(): number | null {
    return this.contexte()?.currentTime ?? null;
  }

  /**
   * Programme une action dans `secondes` (ex. mise à jour de l'affichage pendant une lecture).
   * Les actions en attente sont annulées par stop().
   */
  planifier(secondes: number, action: () => void): void {
    const id = setTimeout(() => {
      this.minuteries = this.minuteries.filter(m => m !== id);
      action();
    }, Math.max(0, secondes * 1000 + 30));
    this.minuteries.push(id);
  }

  // ---------- Interne ----------

  /**
   * Premier son alors que l'instrument voulu (piano, ou guitare pour cette source) charge encore :
   * on ouvre l'audio tout de suite (on est dans le geste de l'utilisateur, le navigateur ne
   * l'autoriserait plus après), puis on rejoue la demande dès que l'instrument est prêt, ou au bout
   * d'ATTENTE_PIANO. Renvoie vrai si c'est différé.
   */
  private differer(sources: string | string[], reprise: () => void): boolean {
    if (!isPlatformBrowser(this.platformId)) return false;
    const attendus = (Array.isArray(sources) ? sources : [sources])
      .map(s => this.instrumentVoulu(s))
      .filter((b): b is Instrument => !!b && !this.attenteEpuisee.has(b)
        && b.state() !== 'ready' && b.state() !== 'unavailable');
    if (!attendus.length) return false;
    if (!this.contexte()) return false;
    const generation = this.generation;
    const delai = new Promise<void>(r => setTimeout(r, ATTENTE_PIANO));
    void Promise.race([Promise.all(attendus.map(b => b.ready())), delai]).then(() => {
      attendus.forEach(b => { if (b.state() !== 'ready') this.attenteEpuisee.add(b); });
      if (generation === this.generation) reprise();
    });
    return true;
  }

  /** L'instrument qu'on voudrait entendre pour `source` (null : le synthétiseur). */
  private instrumentVoulu(source: string): Instrument | null {
    const b = this.instrumentParSource.get(source);
    if (b && b.state() !== 'unavailable') return b;
    return this.sonorite() === 'piano' ? this.piano : null;
  }

  /** L'instrument qui joue vraiment : le voulu s'il est prêt, sinon le piano, sinon le synthé. */
  private instrumentPret(source: string): Instrument {
    const b = this.instrumentParSource.get(source);
    if (b?.state() === 'ready') return b;
    return this.sonorite() === 'piano' && this.piano.state() === 'ready' ? this.piano : this.synthese;
  }

  /**
   * Décalage d'attaque de chaque note (secondes) : nul, sauf à la guitare, où les notes qui
   * partent ensemble sont égrenées de la plus grave à la plus aiguë. L'affichage n'est pas décalé.
   *
   * Le clavecin, lui, ne gratte pas : un accord y part d'un seul coup de touches, comme au piano.
   */
  private grattage(evenements: EvenementNote[], source: string): number[] {
    const decalages = evenements.map(() => 0);
    const ecart = this.instrumentPret(source).strum;
    if (!ecart) return decalages;
    const ensemble = new Map<number, number[]>();
    evenements.forEach((e, i) => {
      if (e.clic) return;
      const cle = Math.round(e.debut * 1000);
      ensemble.set(cle, [...(ensemble.get(cle) ?? []), i]);
    });
    ensemble.forEach(indices => {
      indices.sort((a, b) => evenements[a].midi - evenements[b].midi)
        .forEach((i, rang) => decalages[i] = rang * ecart);
    });
    return decalages;
  }

  private arreterPompe(): void {
    if (this.pompe !== null) clearInterval(this.pompe);
    this.pompe = null;
  }

  private lirePreference(): Sonorite {
    try {
      return isPlatformBrowser(this.platformId) && localStorage.getItem(CLE_SONORITE) === 'synthese' ? 'synthese' : 'piano';
    } catch {
      return 'piano';
    }
  }

  /** Une banque d'échantillons ; décodée hors ligne, ou dans le contexte du site à défaut. */
  private banque(id: string, folder: string, level: number, release: number, strum = 0): SampledInstrument {
    return new SampledInstrument({ id, folder, level, release, strum }, () => this.contexte());
  }

  private etat(i: Instrument): Signal<EtatEchantillons> {
    return computed(() => ETAT[i.state()]);
  }

  private contexte(): AudioContext | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    if (!this.ctx) {
      let ctx: AudioContext;
      try {
        // Contexte commun de CCMusic : créé dans le geste, sa reprise n'est pas attendue.
        ctx = this.audio.ensure();
      } catch {
        return null; // Web Audio indisponible
      }
      this.ctx = ctx;
      const compresseur = ctx.createDynamicsCompressor();
      compresseur.threshold.value = -14;
      compresseur.ratio.value = 4;
      const general = ctx.createGain();
      general.gain.value = 0.9;
      // Vers le mix commun (puis le limiteur général) plutôt que directement aux haut-parleurs.
      compresseur.connect(general).connect(this.audio.mixBus!);
      this.sortie = compresseur;
      // Premier son du site : si le piano n'était pas encore en route, on le lance.
      if (this.sonorite() === 'piano') this.precharger();
      new Set(this.instrumentParSource.values()).forEach(i => i.load());
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private allumer(cle: string, on: boolean): void {
    const actives = new Set(this._actives());
    if (on) actives.add(cle); else actives.delete(cle);
    this._actives.set(actives);
  }

  /**
   * Une note : sur l'instrument de la source s'il est prêt, au piano si les échantillons sont
   * prêts et choisis, sinon au synthétiseur. Le clic du métronome est toujours synthétisé.
   */
  private creerVoix(ctx: AudioContext, midi: number, debut: number, duree: number, volume: number,
                    source: string, clic = false): Voice {
    const instrument = clic ? this.synthese : this.instrumentPret(source);
    const voix: Voice = instrument.play(ctx, this.sortie!, { midi, start: debut, duration: duree, volume },
      () => this.voix.delete(voix));
    this.voix.add(voix);
    return voix;
  }
}
