import { MessagePipe } from '../../core/i18n/message.pipe';
import { LanguageService } from '../../core/i18n/language.service';
import { SoundLibrary } from '../../core/library/sound-library.service';
import { SoundInstruments } from '../../core/library/sound-instruments.service';
import { Instrument as Instrument_ } from '../../core/instruments/instrument';
import { letterName } from '../../music/note-names';
import { Message } from '../../core/i18n/message';
import { messageServeur } from './messages-serveur';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, OnDestroy, OnInit, PLATFORM_ID,
  TemplateRef, afterNextRender, computed, effect, inject, signal, untracked, viewChild
} from '@angular/core';
import { NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import { NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { EvenementNote, InstrumentEchantillonne, PianoAudioService } from '../../core/audio/piano-audio.service';
import { ClavierMidiService, EvenementClavier } from '../../core/midi/clavier-midi.service';
import { ClavierComponent } from '../../core/ui/clavier/clavier.component';
import { MancheComponent, NoteManche } from '../../core/ui/manche/manche.component';
import { horsTessiture, placeMontree, places } from '../../core/ui/manche/manche';
import { Note, NoteGamme, Solfege, ToucheClavier } from '../../music/solfege';
import { CATALOGUE } from './partition.catalogue';
import { Glissement, PtPorteeComponent, Pose } from './pt-portee.component';
import { PtImpressionComponent } from './pt-impression.component';
import { FormatPapier, Orientation, sousTitre } from './partition.pagination';
import { PtPartitionsComponent } from './pt-partitions.component';
import { PtPartageComponent } from './partage/pt-partage.component';
import { PartitionsService } from './partitions.service';
import { ScanService } from './scan.service';
import { nomFichierXml, versMusicXml } from './musicxml.export';
import {
  AnalyseMusicXml, PartieDisponible, ResultatImport, analyserMusicXml, apercuMusicXml, depuisMusicXml,
  lireFichierMusicXml, titreDeFichier
} from './musicxml.import';
import { PasImport, depuisFichierMidiPartition, depuisMorceauMidi } from './midi.import';
import { nomFichierMidi, versMidi } from './midi.export';
import { construireMxl } from './mxl';
import {
  CANAL_PERCUSSIONS, MorceauMidi, PisteMidi, familleProgramme, lireMidi, titreDuFichier
} from './midi.lecture';
import { Diagnostic, ecrireTexte, lireTexte } from './partition.texte';
import {
  Alt, ChangementAttributs, Chiffrage, Cle, CLES_GRAVEES, Evenement, Figure, Grille, GRILLES, Hauteur, Lettre,
  Main, Mode, NoteJouee, NumVoix, Partition, ResultatPose, SOURCE_OCTETS_MAX, sourceEstMidi,
  altDeDecalage, midiNaturel,
  TICS_NOIRE, Tonalite, armureEn, changementVisible, chiffrageEn, cleEn, copie, debutMesure,
  decalageLevee, depuisRang, dureeEvenement,
  dureeTotaleTics, effacerChangements, estLevee, estSilence, finMesure, normaliserReprises,
  passages, spanMesure,
  hauteurPrincipale, indexMesure, nbMesuresNumerotees, numeroMesure,
  debuts, memeHauteur, mesureVide, midiSimple, nouvelId, nouvellePartition, notesJouees, poserAuTic,
  poserChangement, rangDiatonique, secondesParTic, sousPartition, ticsChiffrage, tonaliteEn, trier, voixDe,
  VOLUME_MAX, volumeMain
} from './partition.modele';
import { numberFormat } from '../../core/i18n/number-format';
import { ManualButtonComponent } from '../../core/manual/manual-button.component';

type Outil = 'selection' | 'note' | 'silence' | 'gomme';
/** Les quatre provenances du rail de la fenêtre « Ouvrir ». */
type SourceOuvrir = 'partitions' | 'exemples' | 'fichier' | 'photo';
type Portees = 'deux' | 'sol' | 'fa';
type ChoixMains = 'deux' | 'droite' | 'gauche';

const SOURCE = 'partition';
/** Lecture de l'aperçu de la fenêtre « Texte » : une source à part, pour ne pas toucher à celle de la page. */
const SOURCE_APERCU = 'partition-texte';
/** Lecteur MIDI : encore une source à part, avec son propre clavier. */
const SOURCE_MIDI = 'partition-midi';
/** Instrument de la main gauche, quand elle a son propre son (les notes restent de SOURCE). */
const SOURCE_GAUCHE = 'partition-gauche';
/**
 * Préférence de la page : l'instrument propre à la partition — guitare ou clavecin — ou rien, et
 * c'est alors le timbre du site (piano ou synthé) qui joue.
 */
const CLE_INSTRUMENT = 'ccmusic.partition.instrument';

/** Ce que le sélecteur de la carte « Ce qui sonne » propose. */
export type Instrument =
  'piano' | 'pianoDroit' | 'pianoFm' | 'clavecin' | 'accordeon' | 'guitare' | 'synthese';
/** Fonction de chaque demi-ton de l'octave, à partir de la tonique (clés `solfege.fonctionNote`). */
const FN_OCTAVE = ['1', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7'];
const DEMI_TONS: Record<Lettre, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const MAX_HISTORIQUE = 80;
/** Mesures de la bande de contexte de l'éditeur : la courante, deux avant, deux après. */
const MESURES_BANDE = 5;
/** Temps pendant lequel un reclic sur la note qu'on vient de poser l'efface (ms). */
const DELAI_EFFACABLE = 5000;
const SIGNES: Record<string, string> = { '#': '♯', b: '♭', x: '𝄪', bb: '𝄫' };

/** Une attaque de l'entraînement : ce que l'élève doit jouer ensemble (une note ou un accord). */
interface AttaqueAJouer {
  /** Date d'attaque, en tics depuis le début de la partition. */
  tic: number;
  mesure: number;
  notes: NoteJouee[];
  /** Hauteurs attendues, sans doublon. */
  midis: number[];
}

/** Un entraînement en cours : la suite des attaques, la courante, ce qui est déjà joué juste. */
interface Entrainement {
  attaques: AttaqueAJouer[];
  i: number;
  justes: ReadonlySet<number>;
  fautes: number;
  depuis: number;
  /** Notes de la main qui n'est pas travaillée : le site les joue. */
  accompagnement: NoteJouee[];
}

/** Signe affiché à côté d'un nom de note (le bécarre, lui, ne s'affiche pas dans un nom). */
function signeAlteration(alt: Alt | undefined): string {
  return alt ? SIGNES[alt] ?? '' : '';
}

/**
 * Section « Partition » : lecteur de portée. On lit, on écoute, on écrit en place —
 * il n'y a pas de mode lecture / mode écriture, la rangée « Écrire » est toujours là.
 *
 * Les règles de gravure sont dans `partition.gravure.ts`, le modèle dans `partition.modele.ts` :
 * ce composant ne fait que relier les gestes, l'audio et le stockage.
 */
@Component({
  selector: 'app-partition',
  templateUrl: './partition.component.html',
  styleUrls: ['./partition.component.scss'],
  host: { '[class.concentre]': 'concentre()', '[class.plein-ecran]': 'pleinEcran()' },
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    TranslatePipe, MessagePipe, NgTemplateOutlet, PtPorteeComponent, PtPartitionsComponent, PtPartageComponent,
    PtImpressionComponent, ClavierComponent, MancheComponent, ManualButtonComponent
  ]
})
export class PartitionComponent implements OnInit, OnDestroy {

  private platformId = inject(PLATFORM_ID);
  private modal = inject(NgbModal);
  private solfege = inject(Solfege);
  private i18n = inject(TranslateService);
  private langue = inject(LanguageService);
  private bibliotheque = inject(SoundLibrary);
  private sonInstruments = inject(SoundInstruments);
  protected audio = inject(PianoAudioService);
  protected stock = inject(PartitionsService);
  protected scan = inject(ScanService);
  private hote = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly source = SOURCE;
  protected readonly catalogue = CATALOGUE;
  protected readonly lettres: Lettre[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  /** Les deux portées de la grande portée, pour régler leur clé l'une après l'autre. */
  protected readonly mains2: Main[] = ['droite', 'gauche'];
  protected readonly alterations: { v: Alt; label: string }[] = [
    { v: '#', label: '♯' }, { v: 'b', label: '♭' }, { v: 'n', label: '♮' }
  ];
  protected readonly figures: Figure[] = ['ronde', 'blanche', 'noire', 'croche', 'double'];
  protected readonly grilles = GRILLES;
  /** Étiquette du sélecteur d'aimant : la division du temps. */
  protected readonly libellesGrille: Record<Grille, string> = { 1: '1', 2: '½', 4: '¼', 8: '⅛' };
  protected readonly vitesses = [0.5, 0.75, 1];
  protected readonly portees: Portees[] = ['deux', 'sol', 'fa'];
  protected readonly choixMains: ChoixMains[] = ['deux', 'droite', 'gauche'];

  // ---------- Document ----------
  partition = signal<Partition>(copie(CATALOGUE[0]));
  /** Identifiant de l'enregistrement ouvert (null : travail jamais enregistré). */
  enregistreId = signal<string | null>(null);
  modifiee = signal(false);
  message = signal<string | null>(null);
  rapportImport = signal<string[]>([]);
  /**
   * Mesures que la reconnaissance a probablement mal lues, dans la numérotation du
   * MusicXML — donc 0 pour une levée. Vidé dès que la partition change par un autre
   * chemin : le doute ne survit pas à l'import qui l'a provoqué.
   */
  mesuresAVerifier = signal<number[]>([]);
  /** Les premières seulement : au delà, la bande d'état déborde et n'aide plus. */
  protected mesuresMontrees = computed(() => this.mesuresAVerifier().slice(0, 8));

  // ---------- Levée ----------
  /**
   * −1 quand la partition commence par une levée : celle-ci porte le numéro 0 et la
   * première mesure pleine le numéro 1. Passé à la gravure, qui ne numérote pas le 0.
   */
  protected decalageNumeros = computed(() => estLevee(this.partition()) ? -1 : 0);
  /**
   * Décalage de la levée pour la gravure, en tics. Ne vaut que pour la mesure 0 :
   * une sous-partition qui commence ailleurs (fenêtre d'édition, bande de contexte)
   * ne doit pas pousser sa première mesure à sa place.
   */
  protected decalageLeveePour(debut: number): number {
    return debut === 0 ? decalageLevee(this.partition()) : 0;
  }
  protected numeroMesureCourante = computed(() => numeroMesure(this.partition(), this.mesureCourante()));
  protected nbMesuresNumerotees = computed(() => nbMesuresNumerotees(this.partition()));
  /** « Levée » plutôt que « Mesure 0 sur 13 » : c'est ainsi qu'on la nomme. */
  protected etiquetteMesureCourante = computed(() =>
    this.numeroMesureCourante() === 0 ? 'partition.etat.levee' : 'partition.etat.mesure');
  protected etiquetteMesureParams = computed(
    () => ({ i: this.numeroMesureCourante(), n: this.nbMesuresNumerotees() }));

  /** Va à une mesure désignée par son numéro affiché (0 pour la levée). */
  protected allerMesureNumero(numero: number): void {
    this.allerMesure(indexMesure(this.partition(), numero));
  }

  private avant: Partition[] = [];
  private apres: Partition[] = [];

  // ---------- Outils ----------
  outil = signal<Outil>('note');
  figure = signal<Figure>('noire');
  points = signal<0 | 1 | 2>(0);
  nolet = signal(false);
  alteration = signal<Alt>(null);
  /** Division du temps sur laquelle la pose s'aimante : le quart de temps par défaut. */
  grille = signal<Grille>(4);
  voixActive = signal<NumVoix>(1);
  /** Note choisie : l'évènement et, dans un accord, le rang de la note visée. */
  selection = signal<{ id: string; note: number } | null>(null);
  zoom = signal(1);

  // ---------- Affichage ----------
  tonaliteOuverte = signal(false);
  doigtes = signal(true);
  noms = signal(false);
  degres = signal(false);
  suivi = signal(true);
  attendreMidi = signal(false);
  affichagePortees = signal<Portees>('deux');
  mains = signal<ChoixMains>('deux');
  vitesse = signal(1);
  metronome = signal(false);
  boucle = signal(false);

  // ---------- Lecture ----------
  mesureCourante = signal(0);
  /**
   * Lecture en pause : l'instant atteint (en tics depuis le début de la partition) et l'extrait
   * en cours (mesures `depuis` à `jusqua`, exclue), pour reprendre au même endroit et reboucler
   * au bon endroit. Null : pas de pause, « Lecture » repart du début.
   */
  pause = signal<{ tic: number; depuis: number; jusqua: number } | null>(null);
  /** Lecture en cours : où tombe son premier tic sur l'horloge audio, pour calculer la position. */
  private reperage: { t0Audio: number; tic: number; k: number; depuis: number; jusqua: number } | null = null;
  jouees = signal<ReadonlySet<string>>(new Set<string>());

  /**
   * Instrument échantillonné choisi pour cette page (null : le timbre du site). Préférence de
   * l'utilisateur, gardée dans le navigateur ; elle n'est enregistrée ni avec la partition ni
   * dans le MusicXML.
   */
  echantillonne = signal<InstrumentEchantillonne | null>(this.lireInstrument());
  /** Raccourci : la guitare, seul instrument qui change aussi l'affichage (manche, doigtés). */
  guitare = computed(() => !this.sonChoisi() && this.echantillonne() === 'guitare');
  /** Sons de la bibliothèque « Mes sons » (timbres, patchs du synthé), jouables comme instrument. */
  protected readonly timbres = computed(() => this.bibliotheque.sounds());
  /**
   * Son de la bibliothèque choisi pour cette partition (enregistré avec elle, champ `son`) ;
   * null s'il n'y en a pas, ou s'il n'existe pas sur cet appareil : l'instrument de la page joue.
   */
  protected readonly sonChoisi = computed(() => {
    const id = this.partition().son;
    return id ? this.bibliotheque.sounds().find(s => s.id === id) ?? null : null;
  });
  private readonly instrumentDuSon = computed(() => {
    const son = this.sonChoisi();
    return son ? this.sonInstruments.of(son) : null;
  });
  /** Son propre de la main gauche (champ `sonGauche`) ; null : elle joue comme la droite. */
  protected readonly sonGaucheChoisi = computed(() => {
    const id = this.partition().sonGauche;
    return id ? this.bibliotheque.sounds().find(s => s.id === id) ?? null : null;
  });
  private readonly instrumentGauche = computed(() => {
    const son = this.sonGaucheChoisi();
    return son ? this.sonInstruments.of(son) : null;
  });
  protected readonly instruments: Instrument[] =
    ['piano', 'pianoDroit', 'pianoFm', 'clavecin', 'accordeon', 'guitare', 'synthese'];
  protected instrument = computed<Instrument>(() =>
    this.echantillonne() ?? (this.audio.sonorite() === 'synthese' ? 'synthese' : 'piano'));
  /** Clé de traduction de l'état du son (chargement, prêt…), ou null s'il n'y a rien à dire. */
  protected etatSon = computed<string | null>(() => {
    const timbre = this.instrumentDuSon();
    if (timbre) return timbre.state() === 'absent' ? null : 'partition.son.etatMesSons.' + timbre.state();
    switch (this.instrument()) {
      case 'guitare': return this.audio.etatGuitare() === 'absent' ? null : 'partition.son.etatGuitare.' + this.audio.etatGuitare();
      case 'clavecin': return this.audio.etatClavecin() === 'absent' ? null : 'partition.son.etatClavecin.' + this.audio.etatClavecin();
      case 'accordeon': return this.audio.etatAccordeon() === 'absent' ? null : 'partition.son.etatAccordeon.' + this.audio.etatAccordeon();
      case 'pianoDroit': return this.audio.etatPianoDroit() === 'absent' ? null : 'partition.son.etatPianoDroit.' + this.audio.etatPianoDroit();
      case 'pianoFm': return this.audio.etatPianoFm() === 'absent' ? null : 'partition.son.etatPianoFm.' + this.audio.etatPianoFm();
      case 'piano': return this.audio.etatPiano() === 'absent' ? null : 'partition.son.etat.' + this.audio.etatPiano();
      default: return 'partition.son.etatSynthese';
    }
  });
  /** Les doigtés écrits sont des doigtés de piano : ils disparaissent quand la page joue à la guitare. */
  protected doigtesVisibles = computed(() => this.doigtes() && !this.guitare());
  enLecture = computed(() => this.audio.lecture() === SOURCE);

  // ---------- Lecteur MIDI ----------
  /**
   * Un fichier .mid écouté tel quel, dans la fenêtre du lecteur : rien n'est arrondi ni ramené à
   * deux voix. Il joue avec le timbre choisi dans « Ce qui sonne », sur son propre clavier ; le bouton
   * « En faire une partition » le convertit ensuite (voir midi.import.ts).
   */
  morceauMidi = signal<MorceauMidi | null>(null);
  titreMidi = signal('');
  erreurMidi = signal<string | null>(null);
  /** Pistes écoutées (index des pistes du fichier). Les pistes de batterie ne sont pas jouées. */
  pistesMidi = signal<ReadonlySet<number>>(new Set<number>());
  vitesseMidi = signal(1);
  protected readonly vitessesMidi = [0.5, 0.75, 1, 1.25];
  /** Où en est le morceau, en secondes au tempo du fichier. */
  positionMidi = signal(0);
  /** Position que le curseur est en train de viser : pendant le glissé, le suivi ne le reprend pas. */
  glisseMidi = signal<number | null>(null);
  enLectureMidi = computed(() => this.audio.lecture() === SOURCE_MIDI);
  /** Pas d'arrondi du rythme quand le morceau devient une partition : double croche ou croche. */
  /**
   * Les octets du MIDI ouvert, gardés hors signal : ils ne servent pas à
   * l'affichage, seulement à reposer la source sur la partition convertie.
   */
  private octetsMidi: Uint8Array | null = null;

  pasImportMidi = signal<PasImport>(6);
  /** Reconnaître les triolets à la conversion (à couper pour un enregistrement très libre). */
  trioletsMidi = signal(true);
  /** Replier une section jouée deux fois en barres de reprise. */
  reprisesMidi = signal(true);
  protected readonly pasImport: PasImport[] = [6, 12];
  /** Compte rendu de la dernière conversion faite depuis le lecteur (clés `partition.import.*`). */
  rapportMidi = signal<string[] | null>(null);
  protected readonly sourceMidi = SOURCE_MIDI;
  /** Lecture MIDI en cours : où tombe son départ sur l'horloge audio, pour calculer la position. */
  private reperageMidi: { t0Audio: number; depuis: number; vitesse: number } | null = null;
  private suiviMidi: ReturnType<typeof setInterval> | undefined;

  /** Notes du morceau qui sonneront : pistes cochées, sans la batterie. */
  protected notesMidi = computed(() => {
    const m = this.morceauMidi();
    const pistes = this.pistesMidi();
    return m ? m.notes.filter(n => n.canal !== CANAL_PERCUSSIONS && pistes.has(n.piste)) : [];
  });

  /** Clavier du lecteur : les octaves que le morceau parcourt, trois au moins. */
  protected clavierMidi = computed<ToucheClavier[]>(() => {
    const notes = this.notesMidi();
    let bas = notes.length ? Math.floor(notes.reduce((m, n) => Math.min(m, n.midi), 127) / 12) - 1 : 3;
    let haut = notes.length ? Math.floor(notes.reduce((m, n) => Math.max(m, n.midi), 0) / 12) - 1 : 5;
    bas = Math.max(0, Math.min(7, bas));
    haut = Math.max(bas, Math.min(8, haut));
    while (haut - bas < 2) {
      if (bas > 1) bas--;
      if (haut - bas < 2) haut++;
    }
    const base: Note = { noteNonAlteree: Solfege.NOTE_C, alteration: null, nbrAlteration: 0 };
    return this.solfege.getClavierPianoFromTo(this.solfege.getNoteGamme(base, Solfege.FONCTION_NOTE_FONDAMENTALE), bas, haut);
  });

  // ---------- Entraînement au clavier MIDI ----------
  protected readonly midi = inject(ClavierMidiService);
  /** Entraînement en cours (null : pas d'entraînement). */
  entrainement = signal<Entrainement | null>(null);
  /** Bilan du dernier entraînement terminé. */
  bilanEntrainement = signal<{ attaques: number; fautes: number } | null>(null);
  /** Dernière fausse note jouée (hauteur MIDI), montrée un instant. */
  fausseNote = signal<number | null>(null);
  enEntrainement = computed(() => this.entrainement() !== null);
  /** L'attaque à jouer maintenant. */
  protected aJouer = computed(() => {
    const e = this.entrainement();
    return e ? e.attaques[e.i] : null;
  });
  /** Noms des notes à jouer (do 4, mi♭ 4…), l'altération étant celle qu'on entend. */
  protected nomsAJouer = computed(() => {
    const a = this.aJouer();
    if (!a) return '';
    const vues = new Set<number>();
    return a.notes
      .filter(n => !vues.has(n.midi) && vues.add(n.midi))
      .sort((x, y) => x.midi - y.midi)
      .map(n => `${this.nomLettre(n.hauteur.lettre)}${signeAlteration(altDeDecalage(n.midi - midiNaturel(n.hauteur)))} ${n.hauteur.octave}`)
      .join(' · ');
  });
  /** Libellé du bouton principal du transport. */
  protected libelleLecture = computed(() => {
    if (this.attendreMidi()) return this.enEntrainement() ? 'partition.transport.arreter' : 'partition.transport.entrainer';
    return this.enLecture() ? 'partition.transport.pause' : this.pause() ? 'partition.transport.reprendre' : 'partition.transport.lecture';
  });
  private finEcouteMidi: (() => void) | null = null;
  private minuterieFausse: ReturnType<typeof setTimeout> | undefined;

  private tplEditeur = viewChild.required<TemplateRef<unknown>>('tplEditeur');
  private tplOuvrir = viewChild.required<TemplateRef<unknown>>('tplOuvrir');
  private tplChangerPartie = viewChild.required<TemplateRef<unknown>>('tplChangerPartie');
  private tplEnregistrer = viewChild.required<TemplateRef<unknown>>('tplEnregistrer');
  private tplNonEnregistre = viewChild.required<TemplateRef<unknown>>('tplNonEnregistre');
  private tplImprimer = viewChild.required<TemplateRef<unknown>>('tplImprimer');
  private tplTexte = viewChild.required<TemplateRef<unknown>>('tplTexte');
  private tplPartage = viewChild.required<TemplateRef<unknown>>('tplPartage');
  private ref: NgbModalRef | null = null;
  private minuterieMessage: ReturnType<typeof setTimeout> | undefined;

  // ---------- Dérivés ----------

  /**
   * Mesure dont on lit les attributs : celle de la note sélectionnée, sinon la mesure courante.
   * C'est elle qui donne l'armure du panneau d'analyse et la tonalité du popover du titre —
   * depuis que ces trois attributs peuvent changer en cours de morceau, il faut dire *où*.
   */
  protected mesureAnalysee = computed(() => this.evenementSelectionne()?.mesure ?? this.mesureCourante());

  protected arm = computed(() => armureEn(this.partition(), this.mesureAnalysee()));

  /** Tonalité et chiffrage en vigueur là où l'on regarde. */
  protected tonaliteCourante = computed(() => tonaliteEn(this.partition(), this.mesureAnalysee()));
  protected chiffrageCourant = computed(() => chiffrageEn(this.partition(), this.mesureCourante()));

  /**
   * Portée du prochain réglage : tout le morceau, ou à partir de la mesure courante.
   * Le popover du titre est le même qu'avant ; ce bouton décide seulement de l'endroit où
   * le changement est posé.
   */
  protected changementIci = signal(false);

  /** Mesure où le prochain réglage s'applique : 0 pour tout le morceau. */
  protected mesureApplication = computed(() => this.changementIci() ? this.mesureCourante() : 0);

  /** Changement déjà posé sur la mesure courante, s'il y en a un (pour pouvoir le retirer). */
  protected changementCourant = computed(() => changementVisible(this.partition(), this.mesureCourante()));

  protected nbMesures = computed(() => this.partition().mesures.length);

  protected selectionId = computed(() => this.selection()?.id ?? null);

  /** Durée de la figure en cours, en tics : la place que la prochaine note occupera. */
  protected dureeFigure = computed(() => dureeEvenement({
    figure: this.figure(), points: this.points(), nolet: this.nolet() ? { n: 3, dans: 2 } : undefined
  }));

  protected evenementSelectionne = computed<{ e: Evenement; main: Main; voix: NumVoix; mesure: number } | null>(() => {
    const id = this.selectionId();
    if (!id) return null;
    const p = this.partition();
    for (let i = 0; i < p.mesures.length; i++) {
      for (const v of p.mesures[i].voix) {
        const e = v.evenements.find(x => x.id === id);
        if (e) return { e, main: v.main, voix: v.numero, mesure: i };
      }
    }
    return null;
  });

  /** Hauteur visée dans l'évènement sélectionné (la note cliquée, pas forcément l'aiguë). */
  protected hauteurSelectionnee = computed<Hauteur | null>(() => {
    const s = this.evenementSelectionne();
    const i = this.selection()?.note ?? 0;
    if (!s || estSilence(s.e)) return null;
    return s.e.hauteurs[i] ?? hauteurPrincipale(s.e);
  });

  /** Hauteur MIDI de la note sélectionnée (armure comprise). */
  protected midiSelection = computed(() => {
    const h = this.hauteurSelectionnee();
    return h ? midiSimple(h, this.arm()) : null;
  });

  protected fonctionSelection = computed(() => {
    const midi = this.midiSelection();
    return midi == null ? null : FN_OCTAVE[((midi - this.midiTonique()) % 12 + 12) % 12];
  });

  private midiTonique = computed(() => {
    const t = this.tonaliteCourante();
    return 60 + DEMI_TONS[t.tonique] + (t.alt === '#' ? 1 : t.alt === 'b' ? -1 : 0);
  });

  /** Notes tenues au même instant que la note sélectionnée : ce que l'oreille entend avec elle. */
  protected accordTenu = computed(() => {
    const s = this.evenementSelectionne();
    if (!s) return [];
    const p = this.partition();
    const notes = notesJouees(p);
    const moi = notes.find(n => n.evenement.id === s.e.id);
    if (!moi) return [];
    return notes.filter(n => n.debut <= moi.debut && n.debut + n.duree > moi.debut)
      .map(n => ({ midi: n.midi, fn: FN_OCTAVE[((n.midi - this.midiTonique()) % 12 + 12) % 12], moi: n.evenement.id === s.e.id }))
      .sort((a, b) => a.midi - b.midi);
  });

  protected clavier = computed<ToucheClavier[]>(() => {
    const t = this.tonaliteCourante();
    const base: Note = {
      noteNonAlteree: t.tonique,
      alteration: t.alt === '#' || t.alt === 'b' ? t.alt : null,
      nbrAlteration: t.alt === '#' || t.alt === 'b' ? 1 : 0
    };
    const fondamentale: NoteGamme = this.solfege.getNoteGamme(base, Solfege.FONCTION_NOTE_FONDAMENTALE);
    const e = this.etendueClavier();
    return this.solfege.getClavierPianoFromTo(fondamentale, e.bas, e.haut);
  });

  /**
   * Octaves montrées par le clavier de la page. En vue concentrée (lecture ou entraînement), le
   * clavier est seul en bas de l'écran, sur toute sa largeur : il montre alors les octaves que la
   * partition parcourt réellement, quitte à rapetisser les touches (`ajuster`) — une note hors du
   * clavier ne s'allumait nulle part, et en exercice c'est là que se lit la note à jouer.
   * Sinon, la place est partagée avec le panneau d'analyse : on garde do 3 – si 5.
   */
  protected etendueClavier = computed(() => {
    if (!this.concentre()) return { bas: 3, haut: 5 };
    let bas = Infinity;
    let haut = -Infinity;
    for (const m of this.partition().mesures) {
      for (const v of m.voix) {
        for (const e of v.evenements) {
          for (const h of e.hauteurs) {
            if (h.octave < bas) bas = h.octave;
            if (h.octave > haut) haut = h.octave;
          }
        }
      }
    }
    if (bas > haut) return { bas: 3, haut: 5 };
    bas = Math.max(0, Math.min(7, bas));
    haut = Math.max(bas, Math.min(8, haut));
    // Trois octaves au moins : en dessous, le clavier ne dit plus où l'on est.
    while (haut - bas < 2) {
      if (bas > 1) bas--;
      if (haut - bas < 2) haut++;
    }
    return { bas, haut };
  });

  /** Notes à allumer sur le manche : la note lue et ce qui est tenu avec elle. */
  protected notesManche = computed<NoteManche[]>(() => this.accordTenu().map(n => ({ midi: n.midi, lue: n.moi })));

  /** Places de la note sélectionnée sur le manche, pour le panneau (la première est celle qu'on montre). */
  protected placesSelection = computed(() => {
    const midi = this.midiSelection();
    if (midi == null) return null;
    const montree = placeMontree(midi);
    return {
      montree,
      autres: places(midi).slice(1),
      hors: horsTessiture(midi)
    };
  });

  /** Touches à souligner : les notes tenues autour de la note sélectionnée. */
  /** Touches allumées sur le clavier de la page : pendant l'entraînement, celles à jouer (l'indice). */
  protected allumees = computed(() => {
    const a = this.aJouer();
    return a ? new Set(a.midis) : new Set(this.accordTenu().map(n => n.midi));
  });

  protected mainsJouees = computed<Main[]>(() =>
    this.mains() === 'deux' ? ['droite', 'gauche'] : [this.mains() as Main]);

  protected titreTonalite = computed(() => {
    const t = tonaliteEn(this.partition(), this.mesureCourante());
    return `${this.nomLettre(t.tonique)}${t.alt === '#' ? '♯' : t.alt === 'b' ? '♭' : ''} `
      + this.i18n.instant(`partition.modes.${t.mode}`);
  });

  protected dureeTotale = computed(() => {
    const p = this.partition();
    const secondes = dureeTotaleTics(p) * secondesParTic(p.tempo);
    return `${Math.floor(secondes / 60)}:${String(Math.round(secondes % 60)).padStart(2, '0')}`;
  });

  // ---------- Vue concentrée (pendant la lecture) ----------

  /**
   * Pendant la lecture comme pendant l'entraînement au clavier MIDI, la page se réduit à
   * l'essentiel : le bouton (Pause ou Arrêter) collé en haut, la partition, et l'instrument collé
   * en bas. Tout le reste — titre, réglages, outils du document, panneau d'analyse — n'a pas
   * d'usage tant que ça joue et vole la place que la partition demande. La vue revient entière dès
   * la pause ou la fin de l'exercice.
   *
   * L'entraînement en était d'abord exclu, ses indications (l'attaque à jouer, les fautes) étant
   * justement ce qu'on lit pendant l'exercice. Elles ne sont pas perdues : comme le titre, elles
   * remontent dans le bloc `.rappel` de la barre collée, à la place du numéro de mesure — en
   * exercice, c'est l'attaque en cours qui situe, pas la mesure.
   */
  protected concentre = computed(() => this.enLecture() || this.enEntrainement());

  /**
   * La partition défile d'elle-même pour garder la mesure jouée sous les yeux. Même condition que
   * le déplacement de la mesure courante (réglage « Suivre »), à la lecture comme à l'entraînement.
   */
  protected suivreMesure = computed(() => this.suivi() && (this.enLecture() || this.enEntrainement()));

  private barreHaut = viewChild<ElementRef<HTMLElement>>('barreHaut');
  private barreBas = viewChild<ElementRef<HTMLElement>>('barreBas');
  /** Hauteurs mesurées des deux barres collées : le défilement ne doit pas cacher la mesure dessous. */
  private hauteurHaut = signal(0);
  private hauteurBas = signal(0);
  /** Marge de confort au-delà de la barre, pour que la mesure ne colle pas à son bord. */
  private static readonly AIR = 12;
  protected margeHaut = computed(() => this.concentre() ? this.hauteurHaut() + PartitionComponent.AIR : 0);
  protected margeBas = computed(() => this.concentre() ? this.hauteurBas() + PartitionComponent.AIR : 0);

  // ---------- Plein écran ----------

  /**
   * Le plein écran est un geste à part, jamais automatique : on le demande, on en sort quand on
   * veut. Il porte sur l'hôte du composant et non sur la page entière, pour que la vue concentrée
   * garde ses repères — la barre collée en haut et l'instrument fixé en bas se calent alors sur
   * l'élément plein écran.
   *
   * Sortir par Échap ne touche pas à la lecture : la vue concentrée reprend la main, la partition
   * continue de défiler.
   */
  protected pleinEcran = signal(false);

  /**
   * Safari sur iPhone ne met en plein écran que les `<video>` : le bouton n'a pas lieu d'être là.
   * Évalué à la demande (et pas sur le serveur), `document` n'existant pas au rendu.
   */
  protected pleinEcranPossible = signal(false);

  protected basculerPleinEcran(): void {
    const el = this.hote.nativeElement;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => { /* refus du navigateur : l'état suit `fullscreenchange` */ });
      return;
    }
    el.requestFullscreen?.().catch(() => this.pleinEcran.set(false));
  }

  /** Échap, le bouton du navigateur, un autre élément passé en plein écran : une seule source de vérité. */
  @HostListener('document:fullscreenchange')
  protected majPleinEcran(): void {
    this.pleinEcran.set(document.fullscreenElement === this.hote.nativeElement);
  }

  constructor() {
    void this.bibliotheque.load();
    // Les notes de la page (lecture, clavier MIDI) suivent l'instrument choisi.
    effect(() => {
      const instrument = this.instrumentJoue();
      this.audio.utiliserInstrument(SOURCE, instrument);
      this.audio.utiliserInstrument(SOURCE_MIDI, instrument);
    });
    effect(() => this.audio.utiliserInstrument(SOURCE_GAUCHE, this.instrumentGauche()));
    // La partition d'exemple ouverte d'office suit la langue du site, tant qu'on n'y a pas touché.
    effect(() => {
      if (!this.langue.loaded()) return;
      const p = untracked(this.partition);
      if (!p.id.startsWith('catalogue-') || untracked(this.modifiee) || untracked(this.enregistreId)) return;
      const titre = this.titreCatalogue(p);
      const auteur = this.auteurCatalogue(p);
      if (titre !== p.titre || auteur !== p.auteur) this.partition.set({ ...p, titre, auteur });
    });
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      // `requestFullscreen` manque sur iPhone : le bouton n'apparaît que là où il fait quelque chose.
      this.pleinEcranPossible.set(
        typeof document !== 'undefined' && document.fullscreenEnabled === true
        && typeof this.hote.nativeElement.requestFullscreen === 'function'
      );
      if (typeof ResizeObserver === 'undefined') return;
      // Les deux barres changent de hauteur avec la largeur de l'écran et le mode concentré :
      // on les mesure plutôt que de figer des valeurs dans la feuille de style.
      const obs = new ResizeObserver(entrees => {
        for (const e of entrees) {
          const h = (e.target as HTMLElement).offsetHeight;
          if (e.target === this.barreHaut()?.nativeElement) this.hauteurHaut.set(h);
          else this.hauteurBas.set(h);
        }
      });
      const haut = this.barreHaut()?.nativeElement;
      const bas = this.barreBas()?.nativeElement;
      if (haut) obs.observe(haut);
      if (bas) obs.observe(bas);
      destroy.onDestroy(() => obs.disconnect());
    });
  }

  // ---------- Cycle de vie ----------

  ngOnInit(): void {
    // Le piano échantillonné se télécharge dès l'arrivée sur la page : il sera prêt au premier « Lecture ».
    this.audio.precharger();
  }

  /** L'instrument qui joue les notes de la page : le son de la partition, sinon le choix de la page. */
  private instrumentJoue(): Instrument_ | InstrumentEchantillonne | null {
    return this.instrumentDuSon() ?? this.echantillonne();
  }

  ngOnDestroy(): void {
    this.arreterEntrainement();
    this.audio.stop();
    this.oublierPause();
    this.audio.utiliserInstrument(SOURCE, null);
    this.audio.utiliserInstrument(SOURCE_APERCU, null);
    this.audio.utiliserInstrument(SOURCE_MIDI, null);
    this.audio.utiliserInstrument(SOURCE_GAUCHE, null);
    this.finSuiviMidi();
    clearTimeout(this.minuterieMessage);
    clearTimeout(this.minuteurEffacable);
    this.ref?.close();
  }

  // ---------- Modification et historique ----------

  private modifier(action: (p: Partition) => void, marquer = true): void {
    // La partition change sous les doigts : l'entraînement en cours n'aurait plus de sens.
    this.arreterEntrainement();
    const p = copie(this.partition());
    action(p);
    this.avant.push(this.partition());
    if (this.avant.length > MAX_HISTORIQUE) this.avant.shift();
    this.apres = [];
    this.partition.set(p);
    if (marquer) this.modifiee.set(true);
  }

  protected annuler(): void {
    const p = this.avant.pop();
    if (!p) return;
    this.apres.push(this.partition());
    this.partition.set(p);
    this.modifiee.set(true);
  }

  protected retablir(): void {
    const p = this.apres.pop();
    if (!p) return;
    this.avant.push(this.partition());
    this.partition.set(p);
    this.modifiee.set(true);
  }

  protected peutAnnuler = () => this.avant.length > 0;
  protected peutRetablir = () => this.apres.length > 0;

  /**
   * Note tout juste posée : pendant `DELAI_EFFACABLE`, un reclic dessus l'efface au lieu de la
   * sélectionner. Un halo qui s'estompe la marque, pour que le geste ne dépende pas d'une horloge
   * invisible. Passé ce délai, le clic redevient une sélection, et l'effacement passe par la poubelle.
   */
  effacable = signal<{ id: string; note: number } | null>(null);
  private minuteurEffacable: ReturnType<typeof setTimeout> | undefined;

  private marquerEffacable(id: string, note: number): void {
    clearTimeout(this.minuteurEffacable);
    this.effacable.set({ id, note });
    if (!isPlatformBrowser(this.platformId)) return;
    this.minuteurEffacable = setTimeout(() => this.effacable.set(null), DELAI_EFFACABLE);
  }

  protected oublierEffacable(): void {
    clearTimeout(this.minuteurEffacable);
    this.effacable.set(null);
  }

  /** Note effacée d'un clic : reclic sur la note fraîche, ou clic avec la gomme. */
  protected effacerPosee(cible: { id: string; note: number }): void {
    this.oublierEffacable();
    this.selection.set(cible);
    this.effacerSelection();
  }

  // ---------- Éditeur de mesure ----------

  /** Mesure ouverte dans la fenêtre d'édition (`null` : la fenêtre est fermée). */
  mesureEditee = signal<number | null>(null);
  private refEditeur: NgbModalRef | null = null;

  /** La mesure éditée, gravée seule : c'est ce qui la fait grande, sans transformation d'échelle. */
  protected vueEditeur = computed(() => {
    const i = this.mesureEditee();
    return i === null ? null : sousPartition(this.partition(), i, 1);
  });

  /** Première mesure de la bande de contexte. */
  protected debutBande = computed(() => {
    const i = this.mesureEditee() ?? 0;
    return Math.max(0, Math.min(i - 2, this.nbMesures() - MESURES_BANDE));
  });

  protected vueBande = computed(() => sousPartition(this.partition(), this.debutBande(), MESURES_BANDE));

  protected ouvrirEditeur(i: number): void {
    this.allerMesure(i);
    this.refEditeur = this.modal.open(this.tplEditeur(), {
      size: 'xl', fullscreen: 'lg', scrollable: true, windowClass: 'modale-editeur'
    });
    const fermer = () => { this.mesureEditee.set(null); this.refEditeur = null; };
    this.refEditeur.result.then(fermer, fermer);
  }

  protected fermerEditeur(): void {
    this.refEditeur?.dismiss();
  }

  /** Va à une mesure dans la fenêtre (flèches, ou clic dans la bande de contexte). */
  protected allerMesure(i: number): void {
    const j = Math.max(0, Math.min(i, this.nbMesures() - 1));
    this.mesureEditee.set(j);
    this.mesureCourante.set(j);
    this.selection.set(null);
    // Choisir une mesure annule la reprise en pause : « Lecture » doit repartir de cette mesure.
    this.pause.set(null);
  }

  /** La portée de la fenêtre ne grave qu'une mesure : la pose revient avec l'index 0. */
  protected poserEnEdition(pose: Pose): void {
    const i = this.mesureEditee();
    if (i !== null) this.poser({ ...pose, mesure: i });
  }

  // ---------- Écriture ----------

  /**
   * Pose une note (ou un silence) là où on a cliqué : la date d'attaque arrive déjà aimantée sur
   * la grille. Sur une attaque déjà occupée, la note s'empile en accord ; ailleurs, elle prend sa
   * place et le modèle recomble la mesure (voir `poserAuTic`).
   */
  protected poser(pose: Pose): void {
    if (this.outil() === 'selection') return;
    const hauteur: Hauteur = { ...depuisRang(pose.rang), alt: this.alteration() };
    const e: Evenement = {
      id: nouvelId(),
      hauteurs: this.outil() === 'silence' ? [] : [hauteur],
      figure: this.figure(),
      points: this.points(),
      voix: pose.voix
    };
    if (this.nolet()) e.nolet = { n: 3, dans: 2 };

    const sortie: { r?: ResultatPose } = {};
    this.modifier(p => {
      const v = voixDe(p.mesures[pose.mesure], pose.main, pose.voix);
      sortie.r = poserAuTic(v, pose.tic, e, chiffrageEn(p, pose.mesure));
    });
    const r = sortie.r;
    if (!r) return;

    const note = Math.max(0, r.accord ? r.cible.hauteurs.findIndex(h => memeHauteur(h, hauteur)) : 0);
    this.selection.set({ id: r.cible.id, note });
    if (!estSilence(e)) this.marquerEffacable(r.cible.id, note);
    this.mesureCourante.set(pose.mesure);
    if (!estSilence(e)) this.audio.jouerNote(midiSimple(hauteur, this.arm()), SOURCE);
  }

  protected glisser(g: Glissement): void {
    this.modifierNote(g.id, e => {
      const h = e.hauteurs[g.note];
      if (!h) return;
      e.hauteurs = trier(e.hauteurs.map((x, i) => i === g.note ? { ...depuisRang(g.rang), alt: x.alt } : x));
    }, false);
  }

  protected finGlissement(): void {
    this.modifiee.set(true);
    const h = this.hauteurSelectionnee();
    if (h) this.audio.jouerNote(midiSimple(h, this.arm()), SOURCE);
  }

  /** Double-clic sur une note : on entend l'évènement entier (accord compris). */
  protected ecouterNote(id: string): void {
    for (const m of this.partition().mesures) {
      for (const v of m.voix) {
        const e = v.evenements.find(x => x.id === id);
        if (e && !estSilence(e)) {
          this.audio.jouerAccord(e.hauteurs.map(h => midiSimple(h, this.arm())), SOURCE);
          return;
        }
      }
    }
  }

  /** Clic sur une note en mode lecture : jouer la note sur l'instrument courant. */
  protected jouerNoteCliquee(note: { id: string; note: number }): void {
    for (const m of this.partition().mesures) {
      for (const v of m.voix) {
        const e = v.evenements.find(x => x.id === note.id);
        if (e && !estSilence(e) && note.note < e.hauteurs.length) {
          const h = e.hauteurs[note.note];
          this.audio.jouerNote(midiSimple(h, this.arm()), SOURCE);
          return;
        }
      }
    }
  }

  /** Applique une modification à un évènement, repéré par son identifiant. */
  private modifierNote(id: string, action: (e: Evenement) => void, marquer = true): void {
    this.modifier(p => {
      for (const m of p.mesures) {
        for (const v of m.voix) {
          const e = v.evenements.find(x => x.id === id);
          if (e) { action(e); return; }
        }
      }
    }, marquer);
  }

  /** Efface la note visée ; sur un accord, seule cette note part et l'évènement reste. */
  protected effacerSelection(): void {
    const sel = this.selection();
    const s = this.evenementSelectionne();
    if (!sel || !s) return;
    if (s.e.hauteurs.length > 1) {
      this.modifierNote(sel.id, e => { e.hauteurs = e.hauteurs.filter((_, i) => i !== sel.note); });
      this.selection.set({ id: sel.id, note: 0 });
      return;
    }
    // Une note effacée devient un silence de même durée : la voix continue de remplir la mesure
    // exactement (invariant posé par `poserAuTic`). Un silence, lui, se retire vraiment.
    if (!estSilence(s.e)) {
      this.modifierNote(sel.id, e => { e.hauteurs = []; delete e.liee; });
      this.selection.set(null);
      return;
    }
    this.modifier(p => p.mesures.forEach(m => m.voix.forEach(v => {
      const i = v.evenements.findIndex(x => x.id === sel.id);
      if (i >= 0) v.evenements.splice(i, 1);
    })));
    this.selection.set(null);
  }

  /** Les outils s'appliquent à la note sélectionnée s'il y en a une, sinon à la prochaine pose. */
  protected choisirFigure(f: Figure): void {
    this.figure.set(f);
    this.outil.set('note');
    this.redurerSelection(e => { e.figure = f; });
  }

  protected basculerPoint(): void {
    const v = this.points() === 0 ? 1 : 0;
    this.points.set(v);
    this.redurerSelection(e => { e.points = v; });
  }

  protected basculerNolet(): void {
    const v = !this.nolet();
    this.nolet.set(v);
    this.redurerSelection(e => {
      if (v) e.nolet = { n: 3, dans: 2 }; else delete e.nolet;
    });
  }

  /**
   * Change la **durée** de la note sélectionnée : l'évènement est reposé à sa date d'attaque par
   * `poserAuTic`, qui refait la voix autour de lui — silences recomblés, groupe de n-olet réservé.
   *
   * Sans ce détour, changer la figure ou activer le triolet modifiait la durée sur place et laissait
   * la mesure fausse : c'est ainsi qu'un triolet demandé après coup sur une note posée donnait un
   * groupe orphelin de 8 tics dans une mesure qui en attendait 96.
   */
  private redurerSelection(maj: (e: Evenement) => void): void {
    const id = this.selectionId();
    if (!id) return;
    this.modifier(p => {
      for (const [iMesure, m] of p.mesures.entries()) {
        for (const v of m.voix) {
          const i = v.evenements.findIndex(x => x.id === id);
          if (i < 0) continue;
          const ancien = v.evenements[i];
          const t = debuts(v)[i];
          const e: Evenement = { ...ancien, hauteurs: [...ancien.hauteurs] };
          maj(e);
          // Un silence de même durée tient la place le temps de la repose : sans lui, tout ce qui
          // suit dans la voix remonterait d'autant.
          v.evenements[i] = { ...ancien, id: nouvelId(), hauteurs: [] };
          poserAuTic(v, t, e, chiffrageEn(p, iMesure));
          return;
        }
      }
    });
  }

  protected choisirAlteration(a: Alt): void {
    const v = this.alteration() === a ? null : a;
    this.alteration.set(v);
    const sel = this.selection();
    if (sel) this.modifierNote(sel.id, e => {
      e.hauteurs = e.hauteurs.map((h, i) => i === sel.note ? { ...h, alt: v } : h);
    });
  }

  protected choisirDoigte(n: number): void {
    const id = this.selectionId();
    if (id) this.modifierNote(id, e => { e.doigte = e.doigte === n ? undefined : n; });
  }

  /** Lie l'évènement sélectionné au suivant : les deux durées n'en font plus qu'une. */
  protected basculerLiaison(): void {
    const id = this.selectionId();
    if (id) this.modifierNote(id, e => { e.liee = !e.liee; });
  }

  protected estLiee = computed(() => !!this.evenementSelectionne()?.e.liee);

  protected ajouterMesure(): void {
    this.modifier(p => p.mesures.push(mesureVide()));
    // Ajoutée depuis la fenêtre d'édition, la nouvelle mesure s'ouvre : c'est là qu'on va écrire.
    if (this.mesureEditee() !== null) this.allerMesure(this.nbMesures() - 1);
    else this.mesureCourante.set(this.nbMesures() - 1);
  }

  protected viderMesure(): void {
    const i = this.mesureCourante();
    this.modifier(p => p.mesures[i]?.voix.forEach(v => { v.evenements = []; }));
    this.selection.set(null);
  }

  // ---------- Tonalité, chiffrage, tempo ----------

  /**
   * Pose un réglage, soit sur tout le morceau, soit à partir de la mesure courante.
   *
   * « Tout le morceau » efface aussi les changements de ce même attribut posés plus loin : sinon
   * le réglage paraîtrait ne pas avoir pris dès qu'on dépasse le premier changement.
   */
  private reglerAttribut(chg: ChangementAttributs): void {
    const ici = this.changementIci();
    const index = this.mesureCourante();
    this.modifier(p => {
      if (!ici) {
        for (const quoi of Object.keys(chg) as (keyof ChangementAttributs)[]) effacerChangements(p, quoi);
        poserChangement(p, 0, chg);
      } else {
        poserChangement(p, index, chg);
      }
    });
  }

  protected setTonique(l: Lettre): void {
    this.reglerAttribut({ tonalite: { ...this.tonalite(), tonique: l } });
  }

  protected setAltTonique(a: Alt): void {
    const t = this.tonalite();
    this.reglerAttribut({ tonalite: { ...t, alt: t.alt === a ? null : a } });
  }

  protected setMode(m: Mode): void {
    this.reglerAttribut({ tonalite: { ...this.tonalite(), mode: m } });
  }

  protected setChiffrage(num: number, den: number): void {
    this.reglerAttribut({ chiffrage: { num, den } });
  }

  protected setCle(main: Main, cle: Cle): void {
    this.reglerAttribut({ cles: { [main]: cle } });
  }

  // ---------- Barres de reprise ----------

  /** Reprise et fin alternative portées par la mesure courante. */
  protected repriseCourante = computed(() => this.partition().mesures[this.mesureCourante()]?.reprise ?? null);
  protected voltaCourante = computed(() => this.partition().mesures[this.mesureCourante()]?.volta ?? null);

  /** Pose ou retire une barre de reprise sur la mesure courante. */
  protected basculerReprise(cote: 'ouvre' | 'ferme'): void {
    const i = this.mesureCourante();
    this.modifier(p => {
      const m = p.mesures[i];
      if (!m) return;
      const r = { ...(m.reprise ?? {}) };
      if (r[cote]) delete r[cote]; else r[cote] = true;
      // Le nombre de passages n'a de sens qu'avec une barre de fermeture.
      if (!r.ferme) delete r.fois;
      if (r.ouvre || r.ferme) m.reprise = r; else delete m.reprise;
    });
  }

  /**
   * Pose ou retire une fin alternative d'une mesure. L'interface n'offre que le cas simple —
   * un crochet d'une seule mesure ; les crochets plus longs viennent d'un import et sont conservés.
   */
  protected basculerVolta(numero: number): void {
    const i = this.mesureCourante();
    this.modifier(p => {
      const m = p.mesures[i];
      if (!m) return;
      const deja = m.volta?.numeros.length === 1 && m.volta.numeros[0] === numero;
      if (deja) delete m.volta;
      else m.volta = { numeros: [numero], debut: true, fin: true };
      normaliserReprises(p);
    });
  }

  /** Nombre de passages du bloc fermé par la mesure courante (2 par défaut). */
  protected setFoisReprise(n: number): void {
    const i = this.mesureCourante();
    this.modifier(p => {
      const m = p.mesures[i];
      if (!m?.reprise?.ferme) return;
      if (n <= 2) delete m.reprise.fois; else m.reprise.fois = Math.min(32, n);
    });
  }

  /** Retire le changement posé sur la mesure courante : elle reprend ce qui précède. */
  protected retirerChangement(): void {
    const i = this.mesureCourante();
    if (i <= 0) return;
    this.modifier(p => { delete p.mesures[i].attributs; });
  }

  /** Le tempo change en continu (curseur) : il ne passe pas par l'historique d'annulation. */
  protected setTempo(v: string | number): void {
    const n = Math.max(30, Math.min(208, Math.round(Number(v)) || 92));
    if (n === this.partition().tempo) return;
    this.partition.set({ ...this.partition(), tempo: n });
    this.modifiee.set(true);
  }

  protected setTitre(v: string): void {
    this.modifier(p => { p.titre = v.slice(0, 120); });
  }

  protected tonalite(): Tonalite {
    return tonaliteEn(this.partition(), this.mesureCourante());
  }

  protected chiffrage(): Chiffrage {
    return this.chiffrageCourant();
  }

  protected cle(main: Main): Cle {
    return cleEn(this.partition(), this.mesureCourante(), main);
  }

  protected clesProposees = CLES_GRAVEES;

  // ---------- Lecture ----------

  /** Le bouton principal du transport : Lecture, Pause pendant la lecture, Reprendre en pause. */
  protected lire(): void {
    if (this.attendreMidi()) {
      if (this.enEntrainement()) {
        this.audio.stop();
        this.arreterEntrainement();
      } else {
        this.demarrerEntrainement(this.mesureCourante());
      }
      return;
    }
    if (this.enLecture()) {
      this.mettreEnPause();
      return;
    }
    const p = this.pause();
    // Sans pause en cours, la lecture part de la mesure courante (celle choisie d'un clic).
    if (p) this.jouer(p.depuis, p.jusqua, p.tic); else this.jouer(this.mesureCourante());
  }

  /** Revient au début : la lecture repart du début si elle était en cours, sinon on s'y place. */
  protected reprendreAuDebut(): void {
    if (this.attendreMidi()) {
      const enCours = this.enEntrainement();
      this.audio.stop();
      this.arreterEntrainement();
      this.mesureCourante.set(0);
      if (enCours) this.demarrerEntrainement(0);
      return;
    }
    const enCours = this.enLecture();
    this.audio.stop();
    this.pause.set(null);
    this.mesureCourante.set(0);
    this.jouees.set(new Set());
    if (enCours) this.jouer(0);
  }

  /** Arrête le son en retenant l'instant atteint. */
  private mettreEnPause(): void {
    const r = this.reperage;
    const maintenant = this.audio.maintenant();
    this.audio.stop();
    this.jouees.set(new Set());
    if (!r || maintenant === null) {
      this.pause.set(null);
      return;
    }
    const pp = this.partition();
    const fin = r.jusqua >= pp.mesures.length ? dureeTotaleTics(pp) : finMesure(pp, r.jusqua - 1);
    const tic = Math.min(fin, Math.max(r.tic, r.tic + (maintenant - r.t0Audio) / r.k));
    this.pause.set({ tic, depuis: r.depuis, jusqua: r.jusqua });
  }

  /** Oublie la pause : une autre partition est ouverte, la position n'a plus de sens. */
  private oublierPause(): void {
    this.arreterEntrainement();
    this.pause.set(null);
    this.reperage = null;
  }

  /**
   * Lit la partition de la mesure `depuis` à la mesure `jusqua` (exclue).
   * La lecture passe par `lireSequence`, qui crée les voix au fil de l'eau : programmer d'un coup
   * les 1 600 notes d'un Canon de Pachelbel saturait le moteur audio.
   *
   * Les bornes se lisent sur le déroulé : `depuis` est la première fois qu'on entend cette mesure,
   * `jusqua` la dernière fois qu'on a entendu celle qui précède — sans quoi une reprise comprise
   * dans l'intervalle serait coupée à son premier passage.
   */
  private jouer(depuis: number, jusqua = this.nbMesures(), aPartirDe?: number,
    bornes?: [number, number]): void {
    const p = this.partition();
    const k = secondesParTic(p.tempo * this.vitesse());
    const t0 = bornes ? bornes[0] : debutMesure(p, depuis);
    const t1 = bornes ? bornes[1]
      : (jusqua >= p.mesures.length ? dureeTotaleTics(p) : finMesure(p, jusqua - 1));
    // Reprise après une pause : on repart de cet instant (la partition a pu être raccourcie entre-temps).
    const tDepart = aPartirDe !== undefined && aPartirDe > t0 && aPartirDe < t1 ? aPartirDe : t0;
    this.pause.set(null);
    // Les notes qui commencent dans l'extrait, et celles qui tenaient encore au moment de la pause :
    // celles-ci sont rejouées pour ce qui leur reste, sinon l'accompagnement tenu disparaîtrait.
    const notes = notesJouees(p, this.mainsJouees())
      .filter(n => n.debut >= t0 && n.debut < t1 && n.debut + n.duree > tDepart);
    if (!notes.length) return;

    const gaucheAPart = !!this.instrumentGauche();
    const evenements: EvenementNote[] = notes.map(n => {
      const debut = Math.max(n.debut, tDepart);
      return {
        midi: n.midi,
        debut: (debut - tDepart) * k,
        // Une note liée au-delà de la fin de l'extrait est coupée à la barre.
        duree: Math.max(0.12, (Math.min(n.debut + n.duree, t1) - debut) * k * 0.96),
        volume: 0.22 * volumeMain(p, n.main),
        ...(gaucheAPart && n.main === 'gauche' && { instrument: SOURCE_GAUCHE })
      };
    });

    if (this.metronome()) {
      // Le chiffrage peut changer en cours de morceau et les reprises rejouent des mesures :
      // les temps se comptent sur le déroulé, à rebours depuis chaque barre — une levée n'a que
      // ses derniers temps, et aucun temps fort.
      const leveeInitiale = estLevee(p);
      for (const passage of passages(p)) {
        if (passage.debut >= t1 - 1e-6 || passage.debut + passage.duree <= tDepart + 1e-6) continue;
        const ch = chiffrageEn(p, passage.mesure);
        const parTemps = ticsChiffrage(ch) / ch.num;
        if (parTemps <= 0) continue;
        const finPassage = passage.debut + passage.duree;
        for (let tic = finPassage - parTemps; tic >= passage.debut - 1e-6; tic -= parTemps) {
          if (tic < tDepart - 1e-6 || tic >= t1 - 1e-6) continue;
          const premierTemps = Math.abs(tic - passage.debut) < 1e-6
            && !(passage.mesure === 0 && leveeInitiale);
          evenements.push({
            midi: premierTemps ? 96 : 91, debut: (tic - tDepart) * k, duree: 0.06, allume: 0,
            volume: 0.09, clic: true
          });
        }
      }
    }

    this.jouees.set(new Set());
    this.audio.lireSequence(evenements, SOURCE, {
      demarre: t0Audio => { this.reperage = { t0Audio, tic: tDepart, k, depuis, jusqua }; },
      // Suivi à l'écran : têtes allumées et mesure courante (les clics du métronome n'ont pas de note).
      debutNote: i => {
        const n = notes[i];
        if (!n) return;
        const s = new Set(this.jouees());
        s.add(n.evenement.id);
        this.jouees.set(s);
        if (this.suivi() && this.mesureCourante() !== n.mesure) this.mesureCourante.set(n.mesure);
      },
      finNote: i => {
        const n = notes[i];
        if (!n || !this.jouees().has(n.evenement.id)) return;
        const s = new Set(this.jouees());
        s.delete(n.evenement.id);
        this.jouees.set(s);
      },
      termine: () => {
        this.jouees.set(new Set());
        this.reperage = null;
        if (this.boucle()) { this.jouer(depuis, jusqua); return; }
        // Le suivi a déplacé la mesure courante : on la remet au départ pour rejouer le même extrait.
        if (this.suivi()) this.mesureCourante.set(depuis);
      }
    });
  }

  // ---------- Entraînement ----------

  /** Le bouton « Attendre la bonne note » : « Lecture » devient un entraînement au clavier MIDI. */
  protected basculerAttendreMidi(): void {
    const oui = !this.attendreMidi();
    if (!oui) {
      this.audio.stop();
      this.arreterEntrainement();
    } else {
      this.audio.stop();
      this.pause.set(null);
      // Dans le clic : l'autorisation du clavier, et l'audio.
      if (this.midi.etat() !== 'pret') void this.midi.activer();
    }
    this.bilanEntrainement.set(null);
    this.attendreMidi.set(oui);
  }

  /**
   * Démarre l'entraînement à la mesure `depuis`. La partition est découpée en attaques (tout ce
   * qui part ensemble dans les mains travaillées) ; la page attend que chacune soit jouée juste.
   */
  private demarrerEntrainement(depuis: number): void {
    if (this.midi.etat() !== 'pret') void this.midi.activer();
    this.audio.stop();
    this.pause.set(null);
    this.bilanEntrainement.set(null);
    const p = this.partition();
    const mains = this.mainsJouees();
    const debut0 = debutMesure(p, depuis);
    const toutes = notesJouees(p).filter(n => n.debut >= debut0);
    const parTic = new Map<number, NoteJouee[]>();
    for (const n of toutes.filter(x => mains.includes(x.main))) parTic.set(n.debut, [...(parTic.get(n.debut) ?? []), n]);
    const attaques: AttaqueAJouer[] = [...parTic.entries()].sort((a, b) => a[0] - b[0])
      .map(([tic, notes]) => ({ tic, mesure: notes[0].mesure, notes, midis: [...new Set(notes.map(n => n.midi))] }));
    if (!attaques.length) {
      this.dire('partition.entrainement.rien');
      return;
    }
    const e: Entrainement = {
      attaques, i: 0, justes: new Set(), fautes: 0, depuis,
      accompagnement: toutes.filter(n => !mains.includes(n.main))
    };
    this.finEcouteMidi?.();
    this.finEcouteMidi = this.midi.ecouter(ev => this.surNoteMidi(ev));
    this.entrainement.set(e);
    // Ce que l'autre main joue avant la première note de l'élève.
    this.jouerAccompagnement(e, debut0, attaques[0].tic);
    this.montrerAttaque();
  }

  /** Surligne l'attaque à jouer et suit la mesure. */
  private montrerAttaque(): void {
    const a = this.aJouer();
    if (!a) return;
    this.jouees.set(new Set(a.notes.map(n => n.evenement.id)));
    if (this.suivi() && this.mesureCourante() !== a.mesure) this.mesureCourante.set(a.mesure);
  }

  /**
   * Une touche jouée pendant l'entraînement. Juste : elle compte pour l'attaque (un accord peut être
   * plaqué ou égrené) ; quand toutes les notes y sont, on avance. Fausse : comptée, et montrée.
   */
  private surNoteMidi(ev: EvenementClavier): void {
    if (ev.type !== 'note') return;
    const e = this.entrainement();
    if (!e) return;
    const a = e.attaques[e.i];
    if (a.midis.includes(ev.midi)) {
      const justes = new Set(e.justes);
      justes.add(ev.midi);
      if (a.midis.every(m => justes.has(m))) this.avancer({ ...e, justes });
      else this.entrainement.set({ ...e, justes });
      return;
    }
    this.entrainement.set({ ...e, fautes: e.fautes + 1 });
    this.fausseNote.set(ev.midi);
    clearTimeout(this.minuterieFausse);
    this.minuterieFausse = setTimeout(() => this.fausseNote.set(null), 900);
  }

  /** L'attaque est jouée : l'autre main continue jusqu'à la suivante, qui devient celle à jouer. */
  private avancer(e: Entrainement): void {
    const a = e.attaques[e.i];
    const suivante = e.attaques[e.i + 1];
    this.jouerAccompagnement(e, a.tic, suivante ? suivante.tic : Infinity);
    if (!suivante) {
      this.arreterEntrainement();
      this.bilanEntrainement.set({ attaques: e.attaques.length, fautes: e.fautes });
      if (this.boucle()) this.demarrerEntrainement(e.depuis);
      return;
    }
    this.entrainement.set({ ...e, i: e.i + 1, justes: new Set() });
    this.montrerAttaque();
  }

  /**
   * Joue, au tempo, les notes de la main non travaillée qui tombent entre `de` (compris) et `a`
   * (exclu) : l'accompagnement avance avec l'élève, et s'arrête où il doit jouer.
   */
  private jouerAccompagnement(e: Entrainement, de: number, a: number): void {
    const notes = e.accompagnement.filter(n => n.debut >= de && n.debut < a);
    if (!notes.length) return;
    const p = this.partition();
    const k = secondesParTic(p.tempo * this.vitesse());
    this.audio.jouer(notes.map(n => ({
      midi: n.midi, debut: (n.debut - de) * k, duree: Math.max(0.12, n.duree * k * 0.96),
      volume: 0.2 * volumeMain(p, n.main)
    })), SOURCE, false);
  }

  /** Arrête l'entraînement (le bilan éventuel reste affiché). */
  private arreterEntrainement(): void {
    this.finEcouteMidi?.();
    this.finEcouteMidi = null;
    clearTimeout(this.minuterieFausse);
    this.fausseNote.set(null);
    if (this.entrainement()) {
      this.entrainement.set(null);
      this.jouees.set(new Set());
    }
  }

  /** Écoute la seule mesure courante (et non plus toute la fin du morceau à partir d'elle). */
  protected ecouterMesure(): void {
    const m = this.mesureCourante();
    // Écouter une mesure ne fait pas perdre la place d'une lecture en pause.
    const enPause = this.pause();
    // Une mesure reprise s'entend plusieurs fois dans le morceau : on n'en joue que le premier
    // passage, sinon « écouter la mesure » rejouerait tout le bloc qui la sépare de son retour.
    this.jouer(m, m + 1, undefined, spanMesure(this.partition(), m));
    if (enPause) this.pause.set(enPause);
  }

  // ---------- Stockage ----------

  /**
   * Les quatre sources d'une partition, dans une seule fenêtre. Avant, chacune avait la sienne —
   * « Mes partitions », « MusicXML », « Scanner », « Lecteur MIDI » — et trois d'entre elles
   * savaient ouvrir un fichier. Le rail les range par provenance, pas par format.
   */
  protected sourceOuvrir = signal<SourceOuvrir>('partitions');

  protected ouvrirOuvrir(source: SourceOuvrir = 'partitions'): void {
    this.sourceOuvrir.set(source);
    this.ref = this.modal.open(this.tplOuvrir(), { size: 'xl', scrollable: true });
    // Fermer la fenêtre arrête l'écoute d'un MIDI, et abandonne un scan que plus personne n'attend.
    this.ref.hidden.subscribe(() => {
      this.arreterMidi();
      if (this.scanEnCours()) this.annulerScan();
      this.abandonnerChoixParties();
    });
    void this.scan.verifier();
  }

  protected choisirSource(s: SourceOuvrir): void {
    // On quitte l'onglet « Un fichier » : le MIDI qu'on y écoutait n'a plus de transport à l'écran.
    if (s !== 'fichier') this.arreterMidi();
    this.sourceOuvrir.set(s);
  }

  /**
   * Un seul champ de fichier pour les deux formats. Un MusicXML est déjà une partition : il
   * s'ouvre tout de suite. Un MIDI passe d'abord par l'écoute — c'est là qu'on règle l'arrondi
   * et les triolets avant d'en faire une partition.
   */
  protected async ouvrirFichier(event: Event): Promise<void> {
    const f = (event.target as HTMLInputElement).files?.[0];
    if (!f) return;
    if (/\.(mid|midi|kar|rmi)$/i.test(f.name)) await this.ouvrirMidi(event);
    else await this.importer(event);
  }

  // ---------- Enregistrer ----------

  /**
   * Le nom tapé dans la fenêtre d'enregistrement. Il sert aux deux usages à la fois : titre dans
   * « Mes partitions », et nom du fichier. C'est pourquoi le titre n'est plus éditable dans la
   * barre de document — il se change ici, au moment où il compte.
   */
  protected nomEnregistrement = signal('');

  protected ouvrirEnregistrement(): void {
    this.nomEnregistrement.set(this.partition().titre);
    this.ref = this.modal.open(this.tplEnregistrer(), { size: 'lg' });
  }

  /** Le nom de la fenêtre devient le titre avant toute destination : les deux ne divergent pas. */
  private appliquerNom(): string {
    const n = this.nomEnregistrement().trim().slice(0, 120);
    if (n && n !== this.partition().titre) this.setTitre(n);
    return n || this.partition().titre;
  }

  /** « Écraser » : ce que fait aussi la moitié gauche du bouton, sans ouvrir la fenêtre. */
  protected async ecraser(): Promise<void> {
    await this.enregistrer(this.appliquerNom());
    this.ref?.close();
  }

  protected async copier(): Promise<void> {
    await this.enregistrerCopie(this.appliquerNom());
    this.ref?.close();
  }

  protected enregistrerFichier(format: 'musicxml' | 'mxl' | 'mid'): void {
    this.appliquerNom();
    if (format === 'mid') this.exporterMidi();
    else this.exporter(format === 'mxl');
    this.ref?.close();
  }

  // ---------- Papier et PDF ----------

  /**
   * Réglages du papier, distincts de ceux de l'écran : on imprime pour jouer, pas pour apprendre
   * la page. Les doigtés sont donc repris (un élève les veut sur sa feuille), les noms de notes
   * et les degrés non — on les redemande ici si on les veut.
   */
  protected pdfFormat = signal<FormatPapier>('a4');
  protected pdfOrientation = signal<Orientation>('portrait');
  protected pdfDoigtes = signal(true);
  protected pdfNoms = signal(false);
  protected pdfDegres = signal(false);

  private vueImpression = viewChild<PtImpressionComponent>('impression');

  /** Titre secondaire de la première page : tonalité, chiffrage et tempo de départ. */
  protected sousTitreImpression = computed(() => sousTitre(this.partition(), this.titreTonalite()));

  /** Mise en page obtenue (pages, mesures par système, rastral), annoncée dans la fenêtre. */
  protected misePapier = computed(() => this.vueImpression()?.mise() ?? null);

  /** « 3 pages · 4 mesures par système · portée de 6,4 mm » : ce que donnera le papier choisi. */
  protected resumePapier = computed(() => {
    const m = this.misePapier();
    return m ? this.i18n.instant('partition.impr.resume', {
      pages: m.pages, mesures: m.mesures, rastral: m.rastral.toFixed(1).replace('.', ',')
    }) : '';
  });

  protected ouvrirImpression(): void {
    this.ref?.close();
    // La mise en page est calculée dès l'ouverture : la fenêtre annonce le nombre de pages.
    this.vueImpression()?.preparer();
    this.ref = this.modal.open(this.tplImprimer(), { size: 'lg' });
  }

  /**
   * La fenêtre se ferme **avant** d'ouvrir celle du navigateur : une boîte d'impression par-dessus
   * une modale laisse l'utilisateur devant deux fenêtres superposées.
   */
  protected async imprimer(): Promise<void> {
    this.ref?.close();
    await this.vueImpression()?.imprimer();
  }

  /** Le nom de fichier qu'on obtiendra, montré sous le champ pendant la frappe. */
  protected nomFichierPropose = computed(
    () => nomFichierXml(this.nomEnregistrement().trim() || this.partition().titre, 'musicxml'));

  protected oublierRapportImport(): void {
    this.rapportImport.set([]);
  }

  // ---------- Partage entre appareils ----------

  protected ouvrirPartage(): void {
    this.ref = this.modal.open(this.tplPartage(), { size: 'lg' });
  }

  /**
   * Une partition arrivée d'un autre appareil. Elle est ouverte **sans être enregistrée** : le
   * bouton « Enregistrer » reste à l'utilisateur, comme pour un import de fichier. Rien ne doit
   * entrer dans IndexedDB du seul fait qu'un autre appareil l'a envoyé.
   */
  protected partitionRecue(p: Partition): void {
    this.audio.stop();
    this.oublierPause();
    const q = copie(p);
    q.id = nouvelId();
    this.partition.set(q);
    this.enregistreId.set(null);
    this.selection.set(null);
    this.mesureCourante.set(0);
    this.avant = [];
    this.apres = [];
    this.modifiee.set(true);
    this.ref?.close();
    this.dire('partition.messages.recue');
  }

  /** La question en cours, pour ne jamais la poser deux fois à la fois. */
  private question: Promise<boolean> | null = null;

  /**
   * Le travail ouvert peut-il disparaître ? Oui s'il est à jour ; sinon on demande : enregistrer
   * d'abord, l'abandonner, ou rester. Appelé avant tout remplacement et par la garde de la route.
   */
  peutRemplacer(): boolean | Promise<boolean> {
    if (!this.modifiee()) return true;
    this.question ??= this.demanderAvantDePerdre().finally(() => { this.question = null; });
    return this.question;
  }

  private async demanderAvantDePerdre(): Promise<boolean> {
    const choix = await this.modal.open(this.tplNonEnregistre()).result.catch(() => null);
    if (choix === 'enregistrer') return this.enregistrer(this.partition().titre);
    return choix === 'abandonner';
  }

  /** Fermer l'onglet ou recharger : seul le navigateur peut poser la question. */
  @HostListener('window:beforeunload', ['$event'])
  protected avantFermeture(ev: BeforeUnloadEvent): void {
    if (this.modifiee()) ev.preventDefault();
  }

  /** Rend false si le navigateur a refusé le stockage : la partition reste alors « modifiée ». */
  protected async enregistrer(nom?: string): Promise<boolean> {
    const p = copie(this.partition());
    if (nom) p.titre = nom.trim().slice(0, 120);
    p.id = this.enregistreId() ?? nouvelId();
    p.maj = Date.now();
    if (!(await this.stock.enregistrer(p))) {
      this.dire('partition.stock.indisponible');
      return false;
    }
    this.enregistreId.set(p.id);
    this.partition.set(p);
    this.modifiee.set(false);
    this.dire('partition.messages.enregistree');
    return true;
  }

  protected async enregistrerCopie(nom: string): Promise<void> {
    this.enregistreId.set(null);
    await this.enregistrer(nom);
  }

  protected async ouvrirPartition(p: Partition): Promise<void> {
    if (!(await this.peutRemplacer())) return;
    this.audio.stop();
    this.oublierPause();
    this.partition.set(copie(p));
    this.enregistreId.set(p.id);
    this.selection.set(null);
    this.mesureCourante.set(0);
    this.avant = [];
    this.apres = [];
    this.modifiee.set(false);
    this.ref?.close();
  }

  /** Titre d'une partition du catalogue, dans la langue du site. */
  protected titreCatalogue(p: Partition): string {
    return this.texteCatalogue(p, 'titre', p.titre);
  }

  protected auteurCatalogue(p: Partition): string {
    return this.texteCatalogue(p, 'auteur', p.auteur ?? '');
  }

  private texteCatalogue(p: Partition, champ: 'titre' | 'auteur', defaut: string): string {
    const cle = `partition.catalogue.${p.id.replace(/^catalogue-/, '')}.${champ}`;
    const texte = this.i18n.instant(cle) as string;
    return texte && texte !== cle ? texte : defaut;
  }

  protected async ouvrirDuCatalogue(p: Partition): Promise<void> {
    if (!(await this.peutRemplacer())) return;
    this.ref?.close();
    this.audio.stop();
    this.oublierPause();
    const q = copie(p);
    q.id = nouvelId();
    q.titre = this.titreCatalogue(p);
    q.auteur = this.auteurCatalogue(p);
    this.partition.set(q);
    this.enregistreId.set(null);
    this.selection.set(null);
    this.mesureCourante.set(0);
    this.avant = [];
    this.apres = [];
    this.modifiee.set(false);
  }

  protected async nouvelle(): Promise<void> {
    if (!(await this.peutRemplacer())) return;
    this.audio.stop();
    this.oublierPause();
    this.partition.set(nouvellePartition(this.i18n.instant('partition.messages.sansTitre'), 4));
    this.enregistreId.set(null);
    this.selection.set(null);
    this.avant = [];
    this.apres = [];
    this.modifiee.set(false);
  }

  protected async supprimer(p: Partition): Promise<void> {
    await this.stock.supprimer(p.id);
    if (this.enregistreId() === p.id) this.enregistreId.set(null);
  }

  // ---------- Texte ----------

  /** Texte en cours d'écriture dans la fenêtre « Texte » : la partition n'est touchée qu'à « Appliquer ». */
  texte = signal('');
  ongletTexte = signal<'texte' | 'partition' | 'aide'>('texte');
  /** Ce que l'écriture en texte de la partition ouverte n'a pas pu reprendre. */
  pertesTexte = signal<string[]>([]);
  protected lectureTexte = computed(() => lireTexte(this.texte()));

  protected ouvrirTexte(): void {
    // La page et l'aperçu partagent le moteur audio : la lecture de la page se met en pause.
    if (this.enLecture()) this.mettreEnPause();
    const e = ecrireTexte(this.partition());
    this.texte.set(e.texte);
    this.pertesTexte.set(e.pertes);
    this.ongletTexte.set('texte');
    this.mesureDepartApercu.set(0);
    this.oublierApercu();
    this.ref = this.modal.open(this.tplTexte(), { size: 'lg', scrollable: true, windowClass: 'modale-texte' });
    this.ref.hidden.subscribe(() => this.arreterApercu());
  }

  /** Le texte change : ce qui était en lecture ne correspond plus à la partition. */
  protected saisirTexte(v: string): void {
    this.texte.set(v);
    this.arreterApercu();
  }

  protected choisirOngletTexte(o: 'texte' | 'partition' | 'aide'): void {
    // En quittant l'aperçu, le son s'arrête mais la position est gardée.
    if (o !== 'partition' && this.enLectureApercu()) this.pauserApercu();
    this.ongletTexte.set(o);
  }

  // ---------- Lecture de l'aperçu (le son seul) ----------

  protected enLectureApercu = computed(() => this.audio.lecture() === SOURCE_APERCU);
  /** Instant atteint à la pause, en tics depuis le début ; null : on repart du début. */
  pauseApercu = signal<number | null>(null);
  /** Mesure où la lecture de l'aperçu commence (choisie d'un clic sur la portée). */
  mesureDepartApercu = signal(0);
  joueesApercu = signal<ReadonlySet<string>>(new Set<string>());
  private reperageApercu: { t0Audio: number; tic: number; k: number } | null = null;

  /** Lecture, Pause pendant la lecture, Reprendre en pause. */
  protected lireApercu(): void {
    if (this.enLectureApercu()) { this.pauserApercu(); return; }
    const p = this.lectureTexte().apercu;
    if (!p) return;
    const k = secondesParTic(p.tempo);
    const fin = dureeTotaleTics(p);
    const pause = this.pauseApercu();
    const depart = debutMesure(p, Math.min(this.mesureDepartApercu(), p.mesures.length - 1));
    const tDepart = pause !== null && pause < fin ? pause : depart;
    this.pauseApercu.set(null);
    const notes = notesJouees(p).filter(n => n.debut + n.duree > tDepart);
    if (!notes.length) return;
    const evenements: EvenementNote[] = notes.map(n => {
      const debut = Math.max(n.debut, tDepart);
      return { midi: n.midi, debut: (debut - tDepart) * k, duree: Math.max(0.12, (n.debut + n.duree - debut) * k * 0.96), volume: 0.22 };
    });
    this.audio.utiliserInstrument(SOURCE_APERCU, this.instrumentJoue());
    this.joueesApercu.set(new Set());
    this.audio.lireSequence(evenements, SOURCE_APERCU, {
      demarre: t0Audio => { this.reperageApercu = { t0Audio, tic: tDepart, k }; },
      debutNote: i => {
        const n = notes[i];
        if (n) this.joueesApercu.set(new Set(this.joueesApercu()).add(n.evenement.id));
      },
      finNote: i => {
        const n = notes[i];
        if (!n) return;
        const s = new Set(this.joueesApercu());
        s.delete(n.evenement.id);
        this.joueesApercu.set(s);
      },
      termine: () => {
        this.joueesApercu.set(new Set());
        this.reperageApercu = null;
      }
    });
  }

  /** Un clic sur une mesure de l'aperçu : la lecture partira de là (et y saute si elle est en cours). */
  protected choisirMesureApercu(i: number): void {
    const enCours = this.enLectureApercu();
    if (enCours) this.audio.stop();
    this.oublierApercu();
    this.mesureDepartApercu.set(i);
    if (enCours) this.lireApercu();
  }

  /** Arrête le son de l'aperçu en retenant l'instant atteint. */
  private pauserApercu(): void {
    const r = this.reperageApercu;
    const maintenant = this.audio.maintenant();
    this.audio.stop();
    this.joueesApercu.set(new Set());
    this.reperageApercu = null;
    this.pauseApercu.set(r && maintenant !== null ? Math.max(r.tic, r.tic + (maintenant - r.t0Audio) / r.k) : null);
  }

  /** Arrête le son de l'aperçu et oublie la position. */
  private arreterApercu(): void {
    if (this.enLectureApercu()) this.audio.stop();
    this.oublierApercu();
  }

  private oublierApercu(): void {
    this.pauseApercu.set(null);
    this.mesureDepartApercu.set(Math.min(this.mesureDepartApercu(),
      Math.max(0, (this.lectureTexte().apercu?.mesures.length ?? 1) - 1)));
    this.reperageApercu = null;
    this.joueesApercu.set(new Set());
  }

  /** Place le curseur au début de la ligne d'une erreur et la sélectionne. */
  protected allerLigne(zone: HTMLTextAreaElement, d: Diagnostic): void {
    this.choisirOngletTexte('texte');
    const lignes = zone.value.split('\n');
    const debut = lignes.slice(0, d.ligne - 1).reduce((n, l) => n + l.length + 1, 0);
    const fin = debut + (lignes[d.ligne - 1]?.length ?? 0);
    zone.focus();
    zone.setSelectionRange(debut, fin);
    // Ramène la ligne dans la zone visible.
    const hauteurLigne = zone.scrollHeight / Math.max(1, lignes.length);
    zone.scrollTop = Math.max(0, (d.ligne - 3) * hauteurLigne);
  }

  /** Remplace la partition par celle du texte ; le changement s'annule comme une autre modification. */
  protected appliquerTexte(): void {
    const lue = this.lectureTexte().partition;
    if (!lue) return;
    this.arreterApercu();
    this.audio.stop();
    this.oublierPause();
    this.modifier(p => {
      Object.assign(p, lue, { id: p.id, maj: p.maj });
      if (!p.titre) p.titre = this.i18n.instant('partition.messages.sansTitre');
    });
    this.selection.set(null);
    this.mesureCourante.set(Math.min(this.mesureCourante(), this.partition().mesures.length - 1));
    this.ref?.close();
    this.dire('partition.messages.texteApplique');
  }

  // ---------- MusicXML ----------

  protected exporter(compresse: boolean): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const p = this.partition();
    const xml = versMusicXml(p);
    const blob = compresse ? construireMxl(xml) : new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nomFichierXml(p.titre, compresse ? 'mxl' : 'musicxml');
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Télécharge la partition de la page en fichier MIDI (ce que la page fait entendre, main par main). */
  protected exporterMidi(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const p = this.partition();
    const midi = versMidi(p, {
      droite: this.i18n.instant('partition.cleMain.droite'),
      gauche: this.i18n.instant('partition.cleMain.gauche')
    });
    const url = URL.createObjectURL(new Blob([midi as BlobPart], { type: 'audio/midi' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = nomFichierMidi(p.titre);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  protected async importer(event: Event): Promise<void> {
    const champ = event.target as HTMLInputElement;
    const f = champ.files?.[0];
    champ.value = '';
    if (!f) return;
    if (f.size > 8_000_000) { this.dire('partition.messages.fichierTropGros'); return; }
    const midi = /\.(mid|midi|kar|rmi)$/i.test(f.name);
    try {
      if (midi) {
        this.chargerImport(await depuisFichierMidiPartition(f));
        return;
      }
      // Un MusicXML à plusieurs instruments n'entre pas tout seul : la fenêtre
      // montre ses parties et leurs aperçus, et attend qu'on désigne la bonne.
      this.proposerParties(await lireFichierMusicXml(f), titreDeFichier(f.name), false);
    } catch {
      this.rapportImport.set([]);
      this.dire(midi ? 'partition.midi.illisible' : 'partition.messages.importRate');
    }
  }

  // ---------- Choix des parties d'un MusicXML ----------
  //
  // Un fichier d'orchestre, un chant-piano, un recueil de parties séparées : le
  // site ne grave que deux portées, il faut donc désigner ce qu'on reprend. Le
  // choix automatique (piano, puis instrument, puis voix) reste la proposition
  // cochée d'avance — la fenêtre ne fait que la rendre visible et révisable.

  /** Le fichier en attente de choix : son MusicXML, son titre, et ses parties. */
  protected choixXml: string | null = null;
  protected choixAnalyse = signal<AnalyseMusicXml | null>(null);
  /** `id` des parties cochées, dans l'ordre où elles l'ont été : droite puis gauche. */
  protected choixCochees = signal<string[]>([]);
  /** Le choix porte sur un scan : il faudra, après, reposer les mesures à vérifier. */
  private choixDepuisScan = false;
  private choixTitre = '';

  /**
   * Prépare le choix des parties. Un fichier d'une seule partie n'a rien à
   * demander : il s'ouvre tout de suite, comme avant.
   */
  private proposerParties(xml: string, titre: string, depuisScan: boolean): void {
    const analyse = analyserMusicXml(xml, titre);
    if (analyse.parties.length < 2) {
      // Une seule partie : rien à choisir, et rien à garder — il n'y aurait jamais
      // d'autre partie à reprendre.
      this.chargerImport(depuisMusicXml(xml, titre));
      if (depuisScan) this.finirScan();
      return;
    }
    this.choixXml = xml;
    this.choixTitre = titre;
    this.choixDepuisScan = depuisScan;
    this.choixAnalyse.set(analyse);
    this.choixCochees.set([...analyse.selection]);
  }

  /**
   * Coche ou décoche une partie. Au delà de deux, la plus anciennement cochée
   * s'efface : le modèle n'a que deux portées, et un message vaudrait moins qu'un
   * geste qui marche.
   */
  protected basculerPartie(id: string): void {
    const cochees = this.choixCochees();
    if (cochees.includes(id)) {
      // La dernière cochée ne se décoche pas : il faut bien importer quelque chose.
      if (cochees.length > 1) this.choixCochees.set(cochees.filter(x => x !== id));
      return;
    }
    this.choixCochees.set(cochees.length >= 2 ? [cochees[1], id] : [...cochees, id]);
  }

  /** Rang d'une partie dans la sélection : 1 = main droite, 2 = main gauche. */
  protected rangPartie(id: string): number {
    return this.choixCochees().indexOf(id) + 1;
  }

  /** Les parties cochées, dans l'ordre, pour l'affichage. */
  protected partiesChoisies = computed<PartieDisponible[]>(() => {
    const parties = this.choixAnalyse()?.parties ?? [];
    return this.choixCochees()
      .map(id => parties.find(p => p.id === id))
      .filter((p): p is PartieDisponible => !!p);
  });

  /**
   * L'aperçu gravé de la sélection : les premières mesures, importées pour de vrai.
   * Recalculé à chaque changement de case cochée, ce qui est le but de la fenêtre.
   */
  protected apercuChoix = computed<Partition | null>(() => {
    const xml = this.choixXml;
    const cochees = this.choixCochees();
    if (!xml || !cochees.length) return null;
    try {
      return apercuMusicXml(xml, cochees, 2, this.choixTitre);
    } catch {
      return null;
    }
  });

  /** Ouvre pour de bon la ou les parties cochées. */
  protected appliquerChoixParties(): void {
    const xml = this.choixXml;
    const cochees = this.choixCochees();
    if (!xml || !cochees.length) return;
    try {
      const resultat = depuisMusicXml(xml, this.choixTitre, cochees);
      // Le fichier reste attaché à la partition : c'est ce qui permettra, plus tard,
      // de reprendre une autre partie sans le ressortir ni refaire un scan.
      if (xml.length <= SOURCE_OCTETS_MAX) {
        resultat.partition.source = { xml, selection: [...cochees] };
      }
      this.chargerImport(resultat);
    } catch {
      this.dire('partition.messages.importRate');
      return;
    }
    // La fenêtre est déjà fermée par `chargerImport`.
    if (this.choixDepuisScan) this.finirScan();
    this.abandonnerChoixParties();
  }

  /**
   * La partition ouverte garde-t-elle son fichier d'origine ? C'est ce qui décide du
   * bouton de la barre de document — « Autre partie » pour un MusicXML, « Autres
   * pistes » pour un MIDI.
   */
  protected autresParties = computed(() => !!this.partition().source);

  /** Le fichier d'origine est un MIDI : ce sont des pistes, pas des parties. */
  protected sourceEstMidi = computed(() => sourceEstMidi(this.partition().source));

  /**
   * Revenir sur ce qui a été retenu du fichier d'origine. Deux fenêtres selon la
   * nature de la source, parce que ce sont deux choix différents : des parties
   * gravées d'un côté, des pistes qu'on écoute de l'autre.
   */
  protected revenirSurLaSource(): void {
    if (this.sourceEstMidi()) this.rechoisirPistes();
    else this.rechoisirParties();
  }

  /**
   * Rouvre le lecteur MIDI sur le fichier d'où vient la partition, pistes cochées
   * telles qu'elles l'étaient, et réglages de conversion retrouvés.
   *
   * On y revient par la fenêtre d'ouverture plutôt que par une fenêtre à part : les
   * puces de pistes vivent dans le lecteur, avec l'écoute qui permet justement de
   * savoir quelle piste on coche.
   */
  protected rechoisirPistes(): void {
    const source = this.partition().source;
    if (!sourceEstMidi(source)) return;
    try {
      const octets = depuisBase64(source.octets);
      const morceau = lireMidi(octets);
      this.arreterMidi();
      this.morceauMidi.set(morceau);
      this.octetsMidi = octets;
      this.titreMidi.set(source.titre || morceau.titre || '');
      this.pistesMidi.set(new Set(source.pistes));
      this.pasImportMidi.set(source.pas === 12 ? 12 : 6);
      this.trioletsMidi.set(source.triolets);
      this.reprisesMidi.set(source.reprises);
      this.erreurMidi.set(null);
      this.rapportMidi.set(null);
    } catch {
      this.dire('partition.midi.illisible');
      return;
    }
    this.ouvrirOuvrir('fichier');
  }

  /**
   * Rouvre la liste des parties du fichier d'où vient la partition ouverte. Le choix
   * coché est celui en vigueur : on revient de l'alto au violon sans rien ressaisir.
   *
   * L'analyse est refaite à l'ouverture plutôt que gardée en mémoire : la partition
   * vient peut-être d'être relue de la base, ou reçue d'un autre appareil — dans ce
   * dernier cas elle n'a pas de source, et le bouton ne s'affiche pas.
   */
  protected rechoisirParties(): void {
    const source = this.partition().source;
    if (!source || sourceEstMidi(source)) return;
    let analyse: AnalyseMusicXml;
    try {
      analyse = analyserMusicXml(source.xml, this.partition().titre);
    } catch {
      this.dire('partition.messages.importRate');
      return;
    }
    this.choixXml = source.xml;
    this.choixTitre = this.partition().titre;
    this.choixDepuisScan = false;
    this.choixAnalyse.set(analyse);
    // La sélection en vigueur, et non celle que l'import aurait choisie seul.
    const connues = new Set(analyse.parties.map(x => x.id));
    const retenues = source.selection.filter(id => connues.has(id));
    this.choixCochees.set(retenues.length ? retenues : [...analyse.selection]);
    this.ref = this.modal.open(this.tplChangerPartie(), { size: 'lg', scrollable: true });
    this.ref.hidden.subscribe(() => this.abandonnerChoixParties());
  }

  protected abandonnerChoixParties(): void {
    this.choixXml = null;
    this.choixAnalyse.set(null);
    this.choixCochees.set([]);
    this.choixDepuisScan = false;
  }

  /**
   * Remplace la partition de la page par celle qu'un import vient de produire.
   *
   * **La fenêtre se ferme ici**, et nulle part ailleurs : un import réussi a fini
   * son travail, et ce qu'il y a à voir est derrière la fenêtre, sur la portée. Les
   * chemins d'import sont quatre — fichier MusicXML, fichier MIDI, MIDI converti en
   * partition, parties choisies — et chacun fermait, ou oubliait de fermer, pour son
   * compte : les deux chemins MusicXML laissaient la fenêtre ouverte.
   *
   * Les autres façons d'ouvrir une partition (le catalogue, « Mes partitions », une
   * partition reçue d'un autre appareil) ne passent pas par ici et gardent leur
   * propre fermeture.
   */
  private chargerImport(r: ResultatImport): void {
    this.audio.stop();
    this.oublierPause();
    this.partition.set(r.partition);
    this.enregistreId.set(null);
    this.selection.set(null);
    this.mesureCourante.set(0);
    this.avant = [];
    this.apres = [];
    this.modifiee.set(true);
    this.rapportImport.set(r.rapport);
    this.mesuresAVerifier.set([]);
    this.dire('partition.messages.importee');
    this.ref?.close();
  }

  // ---------- Scan d'une photo ----------

  /** MusicXML rendu par la reconnaissance, en attente d'être accepté par l'utilisateur. */
  protected scanResultat = signal<string | null>(null);
  protected scanErreur = signal<Message | string | null>(null);
  protected scanEnCours = signal(false);
  /** Nom du fichier choisi, qui devient le titre de la partition importée. */
  protected nomPhoto = signal<string | null>(null);

  protected async scannerPhoto(event: Event): Promise<void> {
    const champ = event.target as HTMLInputElement;
    const f = champ.files?.[0];
    champ.value = '';
    if (!f) return;

    this.scanErreur.set(null);
    this.scanResultat.set(null);
    this.nomPhoto.set(f.name);
    this.scanEnCours.set(true);
    try {
      this.scanResultat.set(await this.scan.scanner(f));
    } catch (erreur) {
      const m = (erreur as Error).message;
      if (m === 'annule') {
        this.nomPhoto.set(null);
      } else {
        this.scanErreur.set(m === 'injoignable' ? 'partition.scan.injoignable' : messageServeur(m));
      }
    } finally {
      this.scanEnCours.set(false);
    }
  }

  /**
   * Remplace la partition de la page par le scan. Demandé explicitement : une
   * reconnaissance se relit, elle ne s'impose pas à ce qui est ouvert.
   */
  protected appliquerScan(): void {
    const xml = this.scanResultat();
    if (!xml) return;
    const titre = (this.nomPhoto() ?? '').replace(/\.[^.]+$/, '') || this.i18n.instant('partition.scan.titreDefaut');
    try {
      // Une page scannée à plusieurs instruments passe par le choix des parties,
      // comme un fichier : c'est là qu'elle en a le plus besoin, Audiveris coupant
      // volontiers une grande portée en deux « instruments ».
      this.proposerParties(xml, titre, true);
    } catch {
      this.scanErreur.set('partition.scan.illisible');
    }
  }

  /** Ce qui suit un scan accepté : le doute du scan, puis la fenêtre qui se ferme. */
  private finirScan(): void {
    // `chargerImport` remet la liste à zéro : c'est après qu'on pose le doute du scan.
    this.mesuresAVerifier.set(this.scan.travail()?.rapport?.mesuresSuspectes ?? []);
    this.scanResultat.set(null);
    this.scan.oublier();
    if (this.mesuresAVerifier().length) this.allerMesureNumero(this.mesuresAVerifier()[0]);
  }

  protected annulerScan(): void {
    this.scan.annuler();
    this.scanEnCours.set(false);
    this.scanResultat.set(null);
    this.nomPhoto.set(null);
    this.abandonnerChoixParties();
  }

  /** Depuis la liste du compte rendu : amène la portée sur une mesure douteuse. */
  protected allerMesureSuspecte(numero: number): void {
    this.ref?.close();
    this.allerMesureNumero(numero);
  }

  // ---------- Lecteur MIDI ----------

  protected async ouvrirMidi(event: Event): Promise<void> {
    const champ = event.target as HTMLInputElement;
    const f = champ.files?.[0];
    champ.value = '';
    if (!f) return;
    if (f.size > 8_000_000) { this.erreurMidi.set('partition.messages.fichierTropGros'); return; }
    try {
      // Les octets sont gardés : c'est ce qui permettra de revenir sur les pistes
      // une fois la partition faite, sans redemander le fichier.
      const octets = new Uint8Array(await f.arrayBuffer());
      const m = lireMidi(octets);
      if (!m.notes.some(n => n.canal !== CANAL_PERCUSSIONS)) {
        this.erreurMidi.set('partition.midi.sansNotes');
        return;
      }
      this.arreterMidi();
      this.octetsMidi = octets;
      this.morceauMidi.set(m);
      this.titreMidi.set(m.titre || titreDuFichier(f.name));
      this.pistesMidi.set(new Set(m.pistes.filter(p => !p.percussions).map(p => p.index)));
      this.erreurMidi.set(null);
      this.rapportMidi.set(null);
    } catch {
      this.erreurMidi.set('partition.midi.illisible');
    }
  }

  /** Le bouton principal du lecteur : Lecture, Pause pendant la lecture, Reprendre en pause. */
  protected lireMorceau(): void {
    if (this.enLectureMidi()) {
      const pos = this.positionActuelleMidi();
      this.audio.stop();
      this.finSuiviMidi();
      this.positionMidi.set(pos);
      return;
    }
    this.jouerMidi(this.positionMidi());
  }

  /** Revient au début ; si le morceau jouait, il repart du début. */
  protected reprendreMidiAuDebut(): void {
    this.chercherMidi(0);
  }

  /** Arrête le morceau et revient au début. */
  protected arreterMidi(): void {
    if (this.enLectureMidi()) this.audio.stop();
    this.finSuiviMidi();
    this.positionMidi.set(0);
  }

  /** Le curseur de position est relâché : on s'y place, et on y reprend si le morceau jouait. */
  protected chercherMidi(v: string | number): void {
    const s = Math.max(0, Number(v) || 0);
    this.glisseMidi.set(null);
    const joue = this.enLectureMidi();
    if (joue) {
      this.audio.stop();
      this.finSuiviMidi();
    }
    this.positionMidi.set(s);
    if (joue) this.jouerMidi(s);
  }

  protected choisirVitesseMidi(v: number): void {
    this.relancerMidi(() => this.vitesseMidi.set(v));
  }

  protected basculerPisteMidi(i: number): void {
    this.relancerMidi(() => {
      const s = new Set(this.pistesMidi());
      if (s.has(i)) s.delete(i); else s.add(i);
      this.pistesMidi.set(s);
    });
  }

  /**
   * Fait du morceau ouvert une partition du site, avec les pistes cochées. Le rythme est arrondi au
   * pas choisi ; ce qui a été approché est listé sous le bouton.
   */
  protected versPartition(): void {
    const m = this.morceauMidi();
    if (!m) return;
    try {
      const r = depuisMorceauMidi(m, {
        pistes: this.pistesMidi(), pas: this.pasImportMidi(),
        titre: this.titreMidi() || this.i18n.instant('partition.messages.importee').replace(/\.$/, ''),
        triolets: this.trioletsMidi(), reprises: this.reprisesMidi()
      });
      this.finSuiviMidi();
      this.positionMidi.set(0);
      // Le fichier et ses réglages restent attachés à la partition : on reviendra
      // sur les pistes cochées depuis la page.
      const base64 = this.octetsMidi ? versBase64(this.octetsMidi) : '';
      if (base64 && base64.length <= SOURCE_OCTETS_MAX) {
        r.partition.source = {
          type: 'midi',
          octets: base64,
          pistes: [...this.pistesMidi()],
          pas: this.pasImportMidi(),
          triolets: this.trioletsMidi(),
          reprises: this.reprisesMidi(),
          titre: this.titreMidi().slice(0, 120)
        };
      }
      this.chargerImport(r);
      this.rapportMidi.set(r.rapport);
    } catch {
      this.erreurMidi.set('partition.midi.sansNotes');
    }
  }

  /** Clé de traduction de l'instrument d'une piste (famille General MIDI). */
  protected instrumentPiste(p: PisteMidi): string {
    if (p.percussions) return 'partition.midi.batterie';
    return `partition.midi.familles.${familleProgramme(p.programme ?? 0)}`;
  }

  /** Durée lisible : 2:05. */
  protected temps(secondes: number): string {
    const s = Math.max(0, Math.floor(secondes));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  /** Applique un réglage ; si le morceau joue, il reprend au même endroit avec ce réglage. */
  private relancerMidi(changer: () => void): void {
    const joue = this.enLectureMidi();
    const pos = joue ? this.positionActuelleMidi() : this.positionMidi();
    if (joue) {
      this.audio.stop();
      this.finSuiviMidi();
    }
    changer();
    this.positionMidi.set(pos);
    if (joue) this.jouerMidi(pos);
  }

  /**
   * Joue le morceau à partir de `depuis` (secondes). Les notes qui tenaient encore à cet instant
   * sont rejouées pour ce qui leur reste, comme à la reprise d'une partition.
   */
  private jouerMidi(depuis: number): void {
    const m = this.morceauMidi();
    if (!m) return;
    if (depuis >= m.duree - 0.05) depuis = 0;
    const v = this.vitesseMidi();
    const evenements: EvenementNote[] = [];
    for (const n of this.notesMidi()) {
      if (n.debut + n.duree <= depuis) continue;
      const debut = Math.max(n.debut, depuis);
      evenements.push({
        midi: n.midi,
        debut: (debut - depuis) / v,
        duree: Math.max(0.05, (n.debut + n.duree - debut) / v),
        // La vélocité du fichier donne la nuance, autour du niveau de la partition (0,22).
        volume: 0.06 + 0.24 * n.velocite
      });
    }
    if (!evenements.length) return;
    // La partition qui jouait garde sa place : « Reprendre » la relancera où elle en était.
    if (this.enLecture()) this.mettreEnPause();
    this.positionMidi.set(depuis);
    this.audio.lireSequence(evenements, SOURCE_MIDI, {
      demarre: t0Audio => {
        this.reperageMidi = { t0Audio, depuis, vitesse: v };
        this.suivreMidi();
      },
      termine: () => {
        this.finSuiviMidi();
        this.positionMidi.set(0);
      }
    });
  }

  private positionActuelleMidi(): number {
    const r = this.reperageMidi;
    const t = this.audio.maintenant();
    const m = this.morceauMidi();
    if (!r || t === null || !m) return this.positionMidi();
    return Math.min(m.duree, Math.max(r.depuis, r.depuis + (t - r.t0Audio) * r.vitesse));
  }

  /** Avance le curseur pendant la lecture ; s'arrête seul si une autre lecture a pris le son. */
  private suivreMidi(): void {
    clearInterval(this.suiviMidi);
    this.suiviMidi = setInterval(() => {
      if (!this.enLectureMidi()) { this.finSuiviMidi(); return; }
      this.positionMidi.set(this.positionActuelleMidi());
    }, 100);
  }

  private finSuiviMidi(): void {
    clearInterval(this.suiviMidi);
    this.suiviMidi = undefined;
    this.reperageMidi = null;
  }

  // ---------- Affichage ----------

  /** Nom d'une lettre dans la langue du site (Do Ré Mi, C D E, Do Re Mi). */
  protected nomLettre(l: Lettre): string {
    return letterName(l, '', this.langue.current());
  }

  protected nomHauteur = (h: Hauteur): string => {
    const alt = h.alt ?? (this.arm().lettres.includes(h.lettre) ? this.arm().alt : null);
    return this.nomLettre(h.lettre) + signeAlteration(alt);
  };

  protected degreHauteur = (h: Hauteur): string => {
    const midi = midiSimple(h, this.arm());
    return FN_OCTAVE[((midi - this.midiTonique()) % 12 + 12) % 12];
  };

  protected nomMidi(midi: number): string {
    const lettres: Lettre[] = ['C', 'C', 'D', 'E', 'E', 'F', 'F', 'G', 'A', 'A', 'B', 'B'];
    const diese = [false, true, false, false, false, false, true, false, false, false, false, false];
    const c = ((midi % 12) + 12) % 12;
    return this.nomLettre(lettres[c]) + (diese[c] ? '♯' : c === 3 || c === 8 || c === 10 ? '♭' : '');
  }

  /** Nom international de la note sélectionnée (E4, C♯5…), comme sur la maquette. */
  protected nomIntl(h: Hauteur | null): string {
    if (!h) return '';
    const alt = h.alt ?? (this.arm().lettres.includes(h.lettre) ? this.arm().alt : null);
    return `${h.lettre}${signeAlteration(alt)}${h.octave}`;
  }

  protected estLit = (t: ToucheClavier, i: number): boolean => this.allumees().has(PianoAudioService.midi(t, i));

  /** Nom d'une hauteur MIDI, sans et avec octave (DO3 = 48), pour le manche. */
  protected nomMidiCourt = (midi: number): string => this.nomMidi(midi);
  protected nomMidiOctave = (midi: number): string => `${this.nomMidi(midi)} ${Math.floor(midi / 12) - 1}`;

  /** Ordinal d'une corde : 1ʳᵉ, 2ᵉ… */
  /** Rang d'une corde : 1ʳᵉ, 2ᵉ (fr) ; 1st, 2nd (en) ; 1ª, 2ª (it, « corda » est féminin). */
  protected ordinal(n: number): string {
    switch (this.langue.current()) {
      case 'en': {
        const suffixe = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
        return `${n}${suffixe}`;
      }
      case 'it': return `${n}ª`;
      default: return n === 1 ? '1ʳᵉ' : `${n}ᵉ`;
    }
  }

  protected choisirInstrument(i: Instrument): void {
    const propre: InstrumentEchantillonne | null = i === 'piano' || i === 'synthese' ? null : i;
    this.echantillonne.set(propre);
    try { localStorage.setItem(CLE_INSTRUMENT, propre ?? ''); } catch { /* navigation privée : choix gardé en mémoire */ }
    // Un instrument de la page remplace le son de la bibliothèque que la partition retenait.
    if (this.partition().son) this.modifier(p => { delete p.son; });
    // Piano ou synthé : c'est le timbre du site, que les autres pages suivent aussi.
    if (!propre) this.audio.choisirSonorite(i === 'piano' ? 'piano' : 'synthese');
  }

  // ---------- Volume par main ----------

  protected readonly volumeMax = VOLUME_MAX;
  protected readonly mainsVolume: readonly Main[] = ['droite', 'gauche'];
  protected volume(main: Main): number {
    return volumeMain(this.partition(), main);
  }
  /** « 80 % », dans les conventions de la langue du site. */
  protected pourcent(main: Main): string {
    return numberFormat(this.langue.current(), { style: 'percent' }).format(this.volume(main));
  }
  /** Enregistré avec la partition ; 100 % efface le réglage. */
  protected reglerVolume(main: Main, valeur: number): void {
    const v = Math.min(VOLUME_MAX, Math.max(0, Math.round(valeur * 20) / 20));
    if (v === this.volume(main)) return;
    this.modifier(p => {
      const volumes = { ...p.volumes, [main]: v };
      if (v === 1) delete volumes[main];
      if (Object.keys(volumes).length) p.volumes = volumes; else delete p.volumes;
    });
  }

  /** Son propre à la main gauche ('' : elle joue comme la droite). */
  protected choisirSonGauche(id: string): void {
    if ((this.partition().sonGauche ?? '') === id) return;
    this.modifier(p => {
      if (id) p.sonGauche = id; else delete p.sonGauche;
    });
  }

  /** Joue la partition avec un son de « Mes sons » ('' : revenir à l'instrument de la page). */
  protected choisirSon(id: string): void {
    if ((this.partition().son ?? '') === id) return;
    this.modifier(p => {
      if (id) p.son = id; else delete p.son;
    });
  }

  private lireInstrument(): InstrumentEchantillonne | null {
    try {
      if (!isPlatformBrowser(this.platformId)) return null;
      const garde = localStorage.getItem(CLE_INSTRUMENT);
      return garde === 'guitare' || garde === 'clavecin' || garde === 'accordeon'
        || garde === 'pianoDroit' || garde === 'pianoFm' ? garde : null;
    } catch {
      return null;
    }
  }

  protected porteesVisibles = computed<Main[]>(() =>
    this.affichagePortees() === 'sol' ? ['droite'] : this.affichagePortees() === 'fa' ? ['gauche'] : ['droite', 'gauche']);


  protected etiquettePortee = computed(() =>
    this.i18n.instant('partition.porteeAria', { titre: this.partition().titre, n: this.nbMesures() }));

  private dire(cle: string): void {
    this.message.set(cle);
    clearTimeout(this.minuterieMessage);
    clearTimeout(this.minuteurEffacable);
    this.minuterieMessage = setTimeout(() => this.message.set(null), 4000);
  }

  // ---------- Clavier de l'ordinateur ----------

  @HostListener('document:keydown', ['$event'])
  protected touche(ev: KeyboardEvent): void {
    // Avant le test des champs : partout dans la page, Ctrl + S ne doit pas ouvrir « Enregistrer la page ».
    if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && !ev.altKey && ev.key.toLowerCase() === 's') {
      ev.preventDefault();
      // Une autre fenêtre que l'éditeur a son propre travail en cours : on n'enregistre pas derrière elle.
      const libre = !this.modal.hasOpenModals() || this.mesureEditee() !== null;
      if (libre && this.modifiee() && !ev.repeat) void this.enregistrer(this.partition().titre);
      return;
    }
    const cible = ev.target as HTMLElement | null;
    if (cible && (cible.tagName === 'INPUT' || cible.tagName === 'TEXTAREA' || cible.isContentEditable)) return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      ev.shiftKey ? this.retablir() : this.annuler();
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
      ev.preventDefault();
      this.retablir();
      return;
    }
    if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && this.mesureEditee() !== null) {
      ev.preventDefault();
      this.allerMesure((this.mesureEditee() ?? 0) + (ev.key === 'ArrowRight' ? 1 : -1));
      return;
    }
    if (ev.key === 'Delete' || ev.key === 'Backspace') {
      if (this.selection()) {
        ev.preventDefault();
        this.effacerSelection();
      }
      return;
    }
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      const sel = this.selection();
      const h = this.hauteurSelectionnee();
      if (!sel || !h) return;
      ev.preventDefault();
      this.glisser({ id: sel.id, note: sel.note, rang: rangDiatonique(h) + (ev.key === 'ArrowUp' ? 1 : -1) });
      this.finGlissement();
    }
  }

  // ---------- Divers ----------

  /** Notes de l'évènement sélectionné, pour le panneau (un accord en compte plusieurs). */
  protected notesDeLaSelection = computed(() => {
    const s = this.evenementSelectionne();
    const i = this.selection()?.note ?? 0;
    return s ? s.e.hauteurs.map((h, k) => ({ h, visee: k === i })) : [];
  });

  protected dureeLisible(e: Evenement): string {
    return this.i18n.instant(`partition.figures.${e.figure}`) + (e.points ? ' ' + this.i18n.instant('partition.pointee') : '');
  }

  protected dureeNote(e: Evenement): number {
    return dureeEvenement(e);
  }
}

/**
 * Base64 d'un tableau d'octets, et retour. Le fichier MIDI d'origine est gardé ainsi
 * dans la partition : une chaîne traverse `JSON` — donc `copie()` et IndexedDB —
 * là où un `Uint8Array` ne survivrait pas au repli de `structuredClone`.
 *
 * Le découpage en tranches évite de dépasser le nombre d'arguments que `String`
 * accepte d'un coup sur un gros fichier.
 */
function versBase64(octets: Uint8Array): string {
  let s = '';
  for (let i = 0; i < octets.length; i += 8192) {
    s += String.fromCharCode(...octets.subarray(i, i + 8192));
  }
  return btoa(s);
}

function depuisBase64(base64: string): Uint8Array {
  const s = atob(base64);
  const octets = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) octets[i] = s.charCodeAt(i);
  return octets;
}
