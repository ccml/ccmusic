import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, PLATFORM_ID, afterNextRender, afterRenderEffect,
  computed, inject, input, output, signal, untracked, viewChild
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  Figure, Grille, Hauteur, Main, NumVoix, Partition, TICS_NOIRE, debuts, depuisRang, estSilence,
  chiffrageEn, nomTemps, ticsChiffrage
} from './partition.modele';
import { PtMusiqueComponent } from './pt-musique.component';
import {
  Gravure, NotePlacee, OptionsGravure, ZonePortee, graver, rangSousPointeur, ticSousPointeur, xDuTic,
  xGrille, yDuRang, yLignesSupplementaires, HAUTEUR_PORTEE
} from './partition.gravure';

/** Déplacement au-delà duquel un appui sur une tête devient un glisser-transposer (unités de gravure). */
const SEUIL_CLIC = 4;
/**
 * Écart horizontal maximal entre une tête et la place visée pour que le clic lui revienne.
 * Il couvre la tête décalée d'une seconde dans un accord (`LARGEUR_TETE`), sans mordre sur la
 * place voisine : trois croches de triolet ne sont qu'à 18 unités l'une de l'autre.
 */
const ECART_TETE = 13;

/**
 * Ce qu'une tête de note entraîne au-delà d'elle, en unités de gravure : sa hampe (33), un crochet,
 * un peu d'air. Sert à étendre la cible du défilement jusqu'à l'encre réelle de la mesure : le
 * rectangle de la surbrillance ne couvre que la portée, alors qu'une basse à lignes supplémentaires
 * et sa hampe descendent bien plus bas — et restaient sous la barre de l'instrument.
 */
const DEBORD_NOTE = 46;

/** Où poser une note : mesure, portée, voix, date d'attaque dans la mesure et degré. */
export interface Pose {
  mesure: number;
  main: Main;
  voix: NumVoix;
  /** Date d'attaque dans la mesure, en tics, déjà aimantée sur la grille. */
  tic: number;
  rang: number;
}

export interface Glissement {
  id: string;
  /** Index de la note dans l'accord. */
  note: number;
  rang: number;
}

/**
 * Rendu de la portée. La musique est gravée une fois (`partition.gravure`) ; l'aperçu de pose,
 * la sélection, la mesure courante et les notes qui sonnent sont des couches par-dessus, pour ne pas
 * regraver cent mesures à chaque mouvement de souris.
 *
 * La pose est **libre dans le temps** : on vise l'endroit voulu de la mesure, la note tombe sur la
 * division la plus proche (réglage « Aimant »). Deux notes posées sur la même division forment un
 * accord — il n'y a plus d'outil à activer pour cela.
 */
@Component({
  selector: 'app-pt-portee',
  /*
   * `encre-papier` (styles.scss) : la portée est noire sur blanc, à l'écran comme à l'impression.
   * Une partition ne se lit pas en thème sombre, et ce qu'on voit est la feuille qui sortira de
   * l'imprimante. Le reste de la page garde l'encre claire du site.
   */
  host: { class: 'encre-papier', '[class.lecture]': 'lecture()', '[class.gomme]': 'outil() === "gomme"' },
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [PtMusiqueComponent],
  template: `
    <div class="cadre">
      <svg #svg [attr.viewBox]="'0 0 ' + g().largeur + ' ' + g().hauteur"
           [style.width.px]="largeurAffichee()" [style.height.px]="largeurAffichee() * g().hauteur / g().largeur"
           [attr.aria-label]="etiquette()" role="img"
           (pointermove)="survoler($event)" (pointerleave)="quitter()"
           (pointerdown)="appuyer($event)" (pointerup)="relacher($event)" (pointercancel)="quitter()"
           (click)="cliquer($event)" (dblclick)="doubleClic($event)">

        <!-- Sous la musique : la mesure courante, puis la grille d'aimantation de la mesure visée -->
        @if (rectMesure(); as r) {
          <rect [attr.x]="r.x" [attr.y]="r.y" [attr.width]="r.w" [attr.height]="r.h" rx="8" class="mesure-active" />
        }
        @if (rectSurvol(); as r) {
          <rect [attr.x]="r.x" [attr.y]="r.y" [attr.width]="r.w" [attr.height]="r.h" rx="8" class="mesure-survol" />
        }
        @if (apercu(); as a) {
          @for (x of a.grille; track x) {
            <line [attr.x1]="x" [attr.y1]="a.yHaut - 6" [attr.x2]="x" [attr.y2]="a.yHaut + 46" class="grille" />
          }
        }

        <!-- La musique : gravée une fois, revérifiée seulement quand la partition change -->
        <g appPtMusique [gravure]="g()"></g>

        <!-- Par-dessus : notes qui sonnent, sélection, aperçu de pose -->
        @for (n of tetesJouees(); track n.id + ':' + n.note) {
          <ellipse [attr.cx]="n.x" [attr.cy]="n.y" rx="6.6" ry="4.9"
                   [attr.transform]="'rotate(-20 ' + n.x + ' ' + n.y + ')'" class="jouee" />
        }
        @if (teteGomme(); as e) {
          <circle [attr.cx]="e.x" [attr.cy]="e.y" r="11" class="gomme-cible" />
        }
        @if (teteEffacable(); as e) {
          <circle [attr.cx]="e.x" [attr.cy]="e.y" r="11" class="halo" [attr.data-note]="e.id + ':' + e.note" />
        }
        @for (n of tetesSelection(); track n.id + ':' + n.note) {
          <rect [attr.x]="n.x - 11" [attr.y]="n.y - 9" width="22" height="18" rx="4" class="selection" />
        }
        @if (apercu(); as a) {
          <!-- Ligne-guide : le degré visé, lu d'un coup d'œil sans compter les interlignes -->
          <line [attr.x1]="a.xZone" [attr.y1]="a.y" [attr.x2]="a.xZone + a.wZone" [attr.y2]="a.y" class="guide" />
          <!-- Place occupée par la note posée : ce qu'elle va recouvrir -->
          <rect [attr.x]="a.x - 7" [attr.y]="a.yHaut - 10" [attr.width]="a.largeur + 7" [attr.height]="60"
                rx="3" class="place" />
          <line [attr.x1]="a.x" [attr.y1]="a.yHaut - 18" [attr.x2]="a.x" [attr.y2]="a.yHaut + 58"
                class="insertion" />
          <!-- En tête de la barre : le temps visé dans la mesure (« 3 », « 3 ½ ») -->
          <text [attr.x]="a.x" [attr.y]="a.yHaut - 22" class="temps" text-anchor="middle">{{ a.temps }}</text>
          @for (y of a.supplementaires; track y) {
            <line [attr.x1]="a.x - 10" [attr.y1]="y" [attr.x2]="a.x + 10" [attr.y2]="y" class="supplementaire" />
          }
          <ellipse [attr.cx]="a.x" [attr.cy]="a.y" rx="6.6" ry="4.9"
                   [attr.transform]="'rotate(-20 ' + a.x + ' ' + a.y + ')'"
                   [attr.class]="'fantome' + (a.creuse ? ' creuse' : '')" opacity="0.45" />
          <!-- Étiquette collée au curseur : nom de la note, octave et figure -->
          @if (a.texte) {
            <rect [attr.x]="a.xTexte - 5" [attr.y]="a.yTexte - 11" [attr.width]="a.texte.length * 6.1 + 10"
                  height="16" rx="4" class="etiquette-fond" />
            <text [attr.x]="a.xTexte" [attr.y]="a.yTexte" class="etiquette">{{ a.texte }}</text>
          }
        }
      </svg>

      <!--
        Cible du défilement automatique : un rectangle transparent posé sur la mesure courante.
        Le navigateur sait amener un élément dans la vue (« scrollIntoView ») en tenant compte de ses
        marges de défilement et de tous ses conteneurs — la page et le panoramique horizontal de la
        portée — ce qu'un calcul de positions maison referait moins bien.
      -->
      @if (cibleSuivi(); as c) {
        <div class="cible-suivi" #cible aria-hidden="true"
             [style.left.px]="c.x" [style.top.px]="c.y" [style.width.px]="c.w" [style.height.px]="c.h"
             [style.scrollMarginTop.px]="margeHaut()" [style.scrollMarginBottom.px]="margeBas()"></div>
      }
    </div>
  `,
  styles: `
    /*
     * Le papier. Un blanc d'écran franc est dur au milieu d'une page sombre, et ne ressemble à
     * rien de ce qu'on pose sur un pupitre : la portée est donc posée sur un papier clair et
     * feutré, dans la gamme chaude du site.
     *
     * Deux bruits fractals (feTurbulence) en data-URI, pas d'image à télécharger : un grain fin
     * — le feutre — et des fibres longues et horizontales, très discrètes, qui évitent l'aspect
     * d'aplat. Les deux sont teintés d'un brun chaud plutôt que de noir, sinon le papier grise.
     * Le navigateur rastérise chaque tuile une fois et la répète ; rien n'est recalculé au
     * défilement.
     *
     * Les vergeures (lignes horizontales régulières d'un papier vergé) ont été essayées et
     * écartées : à cette échelle, l'œil les prend pour des lignes de portée.
     *
     * L'impression, elle, garde son blanc franc : c'est pt-impression qui pose son fond.
     */
    :host {
      display: block;
      overflow-x: auto;
      background-color: #f7f1e1;
      background-image:
        url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='pt-feutre'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 0.45 0 0 0 0 0.36 0 0 0 0 0.2 0.55 0.55 0.55 0 -0.6'/%3E%3C/filter%3E%3Crect width='180' height='180' filter='url(%23pt-feutre)' opacity='0.14'/%3E%3C/svg%3E"),
        url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='320' height='320'%3E%3Cfilter id='pt-fibres'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.7 0.012' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 0.45 0 0 0 0 0.36 0 0 0 0 0.2 0.55 0.55 0.55 0 -0.62'/%3E%3C/filter%3E%3Crect width='320' height='320' filter='url(%23pt-fibres)' opacity='0.06'/%3E%3C/svg%3E"),
        radial-gradient(140% 90% at 50% -10%, #fffdf4 0%, #f7f0de 55%, #efe5cd 100%);
      background-size: 180px 180px, 320px 320px, 100% 100%;
      background-repeat: repeat, repeat, no-repeat;
    }
    /* Qui demande plus de contraste veut lire, pas admirer le papier. */
    @media (prefers-contrast: more) {
      :host { background-color: #fff; background-image: none; }
    }
    .cadre { position: relative; }
    /* Repère sans épaisseur visuelle : il ne sert qu'à demander le défilement vers la mesure jouée. */
    .cible-suivi { position: absolute; pointer-events: none; opacity: 0; }
    svg { display: block; margin: 0 auto; touch-action: none; cursor: crosshair; user-select: none; }
    /*
     * En écriture, « touch-action: none » est indispensable : le glisser-transposer a besoin de tous
     * les évènements de pointeur. En lecture il n'y a aucun glisser à protéger, et le laisser bloquait
     * tout défilement au doigt dès que la partition remplissait l'écran sur mobile.
     */
    :host(.lecture) svg { touch-action: auto; cursor: pointer; }
    /* Les lignes supplémentaires de l'aperçu de pose : même encre que celles de la gravure. */
    .supplementaire { stroke: var(--pt-ligne, #6f6a5e); stroke-width: 1; }
    .jouee { fill: var(--accent); }
    .fantome { fill: var(--accent); }
    .fantome.creuse { fill: none; stroke: var(--accent); stroke-width: 1.7; }
    .insertion { stroke: var(--accent); stroke-width: 1.4; stroke-dasharray: 3 4; }
    .selection { fill: none; stroke: var(--accent); stroke-width: 1.6; }
    /* Halo de la note tout juste posée : il s'estompe pendant les cinq secondes où un reclic l'efface. */
    .halo {
      fill: none;
      stroke: var(--accent);
      stroke-width: 2;
      animation: halo 5s linear forwards;
    }
    @keyframes halo {
      from { opacity: 0.75; }
      to { opacity: 0.08; }
    }
    @media (prefers-reduced-motion: reduce) {
      .halo { animation: none; opacity: 0.5; }
    }
    .mesure-active { fill: var(--accentSoft); stroke: var(--accent); stroke-width: 1; }
    .mesure-survol { fill: var(--accent); opacity: 0.1; }
    .gomme-cible { fill: none; stroke: #d94f4f; stroke-width: 2; opacity: 0.85; }
    :host(.gomme) svg { cursor: cell; }
    :host(.lecture) svg { cursor: pointer; }
    /* Sur le papier, la grille d'aimantation doit s'effacer derrière la musique : un gris clair,
       là où le fond sombre demandait un gris foncé. */
    .grille { stroke: #b9b3a7; stroke-width: 1; stroke-dasharray: 2 5; }
    .guide { stroke: var(--accent); stroke-width: 1; opacity: 0.5; stroke-dasharray: 6 5; }
    .place { fill: var(--accent); opacity: 0.09; }
    .etiquette { fill: #000; font-family: var(--mono); font-size: 11px; }
    .temps { fill: var(--accent); font-family: var(--mono); font-size: 10px; letter-spacing: 0.3px; }
    /* Étiquette au curseur : un cartouche de papier, pas la surface sombre du site. */
    .etiquette-fond { fill: #fff; stroke: #c9c3b4; stroke-width: 1; }
  `
})
export class PtPorteeComponent {

  partition = input.required<Partition>();
  /** Figure en cours dans la rangée « Écrire » (aperçu et pose). */
  figure = input<Figure>('noire');
  /** Durée de la figure en cours, en tics : place que la note va occuper. */
  duree = input<number>(TICS_NOIRE);
  /** Division du temps sur laquelle la pose s'aimante (4 = le quart de temps). */
  grille = input<Grille>(4);
  /** Triolet en cours d'écriture : la grille compte alors dans l'unité du n-olet, pas en binaire. */
  nolet = input(false);

  /** Pas d'aimantation imposé par le n-olet en cours (0 : grille binaire ordinaire). */
  private uniteAimant = computed(() => this.nolet() ? this.duree() : 0);
  voixActive = input<NumVoix>(1);
  /** `selection` : on choisit une note. `gomme` : chaque clic sur une tête l'efface. */
  outil = input<'selection' | 'note' | 'silence' | 'gomme'>('note');
  selection = input<string | null>(null);
  /**
   * Note tout juste posée : un halo la marque et un reclic dessus l'efface (`effacer`), tant que
   * la page la signale. C'est la correction à un clic de la note qu'on vient d'écrire.
   */
  effacable = input<{ id: string; note: number } | null>(null);
  mesureActive = input<number | null>(null);
  /**
   * Amener la mesure courante dans la vue quand elle change : pendant la lecture, la partition
   * défile d'elle-même sous les yeux. Faux partout ailleurs — un défilement non demandé, sur un
   * simple clic de mesure, ferait sauter la page sous la main.
   */
  suivreMesure = input(false);
  /** Hauteur, en pixels, de ce qui recouvre le haut de la vue (barre de transport collée). */
  margeHaut = input(0);
  /** Hauteur, en pixels, de ce qui recouvre le bas de la vue (instrument collé en bas). */
  margeBas = input(0);
  jouees = input<ReadonlySet<string>>(new Set<string>());
  doigtes = input(true);
  noms = input(false);
  degres = input(false);
  zoom = input(1);
  /** Mesures par ligne ; par défaut, déduit de la place disponible (4 sur un écran de bureau). */
  mesuresParSysteme = input<number | null>(null);
  /** Portées affichées (réglage « Portées » de la page). */
  portees = input<Main[]>(['droite', 'gauche']);
  /**
   * Mode lecture : on n'écrit pas ici, un clic désigne une mesure (`mesureChoisie`).
   * C'est l'état de la portée de la page et de la bande de contexte de l'éditeur ;
   * l'écriture se fait dans la fenêtre d'édition, sur une mesure agrandie.
   */
  lecture = input(false);
  /** Décalage des numéros de mesure quand la portée grave un extrait. */
  numeroDebut = input(0);
  /** Décalage de la levée, en tics (voir `decalageLevee()` du modèle). */
  decalageLevee = input(0);
  /** Double barre à la dernière mesure : faux pour un extrait. */
  finale = input(true);
  nomDeNote = input<((h: Hauteur) => string) | null>(null);
  degreDeNote = input<((h: Hauteur) => string) | null>(null);
  /** Nom traduit de la figure en cours, pour l'étiquette au curseur. */
  nomFigure = input('');
  /** Mot affiché quand la pose vient s'empiler sur une note déjà écrite. */
  motAccord = input('accord');
  etiquette = input('Partition');

  poser = output<Pose>();
  /** Mesure désignée d'un clic en mode lecture (index dans la partition gravée). */
  mesureChoisie = output<number>();
  /** Note cliquée en mode lecture : jouer la note sur l'instrument courant. */
  noteCliquee = output<{ id: string; note: number }>();
  /** Note choisie : l'évènement et le rang de la tête visée dans l'accord. */
  choisir = output<{ id: string; note: number } | null>();
  /** Reclic sur la note marquée effaçable. */
  effacer = output<{ id: string; note: number }>();
  glisser = output<Glissement>();
  glisserFin = output<void>();
  ecouter = output<string>();

  private svg = viewChild<ElementRef<SVGSVGElement>>('svg');
  private cible = viewChild<ElementRef<HTMLElement>>('cible');
  private hote = inject(ElementRef<HTMLElement>);

  /**
   * Largeur disponible pour la portée (px), suivie au redimensionnement. La portée s'y ajuste :
   * à 100 % de zoom, elle tient toujours dans la carte, sans défilement horizontal. Le zoom
   * au-delà de 100 % reste possible, et c'est alors lui seul qui fait défiler.
   */
  private largeurDispo = signal<number | null>(null);

  /** 4 mesures par ligne sur un écran de bureau, moins quand la place manque pour rester lisible. */
  protected mesuresParLigne = computed(() => {
    const impose = this.mesuresParSysteme();
    if (impose) return impose;
    const dispo = this.largeurDispo();
    return dispo === null || dispo >= 860 ? 4 : dispo >= 640 ? 3 : 2;
  });

  protected largeurAffichee = computed(() => (this.largeurDispo() ?? this.g().largeur) * this.zoom());

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const destroy = inject(DestroyRef);

    /*
     * Défilement automatique : à chaque changement de mesure courante, on amène son rectangle dans
     * la vue. `block: 'nearest'` ne bouge rien tant que la mesure est déjà visible (marges de
     * défilement comprises) : la partition n'avance que d'un système à la fois, quand il le faut.
     * `afterRenderEffect` attend que le rectangle soit posé à sa nouvelle place avant de le viser.
     */
    afterRenderEffect(() => {
      const m = this.mesureActive();
      if (!this.suivreMesure() || m == null) return;
      const el = untracked(() => this.cible()?.nativeElement);
      if (!el) return;
      const brusque = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: brusque ? 'auto' : 'smooth' });
    });

    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const el = this.hote.nativeElement as HTMLElement;
      const mesurer = () => {
        const w = Math.floor(el.clientWidth);
        if (w > 0 && w !== this.largeurDispo()) this.largeurDispo.set(w);
      };
      const obs = new ResizeObserver(mesurer);
      obs.observe(el);
      mesurer();
      destroy.onDestroy(() => obs.disconnect());
    });
  }
  private pointeur = signal<{ x: number; y: number } | null>(null);
  private enGlissement = signal<{ id: string; note: number; rang: number } | null>(null);
  /** Point d'appui sur une tête : sert à distinguer un clic d'un glisser-transposer. */
  private appui: { x: number; y: number; effacable: boolean } | null = null;

  /** Gravure de la musique : elle ne dépend que de la partition et des réglages d'affichage. */
  protected g = computed<Gravure>(() => {
    const o: OptionsGravure = {
      mesuresParSysteme: this.mesuresParLigne(),
      portees: this.portees(),
      doigtes: this.doigtes(),
      noms: this.noms(),
      degres: this.degres(),
      nomDeNote: this.nomDeNote() ?? undefined,
      degreDeNote: this.degreDeNote() ?? undefined,
      numeroDebut: this.numeroDebut(),
      decalageLevee: this.decalageLevee(),
      finale: this.finale()
    };
    return graver(this.partition(), o);
  });

  // ---------- Couches ----------

  protected rectMesure = computed(() => {
    const m = this.mesureActive();
    if (m == null || m < 0) return null;
    const z = this.g().zones.filter(x => x.mesure === m);
    if (!z.length) return null;
    const haut = Math.min(...z.map(x => x.yHaut)) - 14;
    const bas = Math.max(...z.map(x => x.yHaut)) + HAUTEUR_PORTEE + 14;
    return { x: z[0].x, y: haut, w: z[0].w, h: bas - haut };
  });

  /**
   * La cible du défilement, en pixels dans la page : le rectangle de la surbrillance étendu à
   * l'encre réelle de la mesure (têtes extrêmes et hampes), converti des unités de gravure à
   * l'échelle réellement affichée. Le SVG est centré quand il est plus étroit que la carte
   * (zoom sous 100 %), d'où le décalage horizontal.
   */
  protected cibleSuivi = computed(() => {
    const r = this.rectMesure();
    const m = this.mesureActive();
    if (!r || m == null || !this.suivreMesure()) return null;
    // Du rectangle de la portée jusqu'aux têtes les plus extrêmes de la mesure, hampes comprises.
    let haut = r.y;
    let bas = r.y + r.h;
    for (const n of this.g().notes) {
      if (n.mesure !== m) continue;
      haut = Math.min(haut, n.y - DEBORD_NOTE);
      bas = Math.max(bas, n.y + DEBORD_NOTE);
    }
    const k = this.largeurAffichee() / this.g().largeur;
    const dx = Math.max(0, ((this.largeurDispo() ?? this.largeurAffichee()) - this.largeurAffichee()) / 2);
    return { x: dx + r.x * k, y: haut * k, w: r.w * k, h: (bas - haut) * k };
  });

  /** En lecture, la mesure sous le pointeur s'éclaire : c'est elle qui s'ouvrira. */
  protected rectSurvol = computed(() => {
    const pt = this.pointeur();
    if (!pt || !this.lecture()) return null;
    const z = this.zone(pt);
    if (!z) return null;
    const zones = this.g().zones.filter(x => x.mesure === z.mesure);
    const haut = Math.min(...zones.map(x => x.yHaut)) - 14;
    const bas = Math.max(...zones.map(x => x.yHaut)) + HAUTEUR_PORTEE + 14;
    return { x: zones[0].x, y: haut, w: zones[0].w, h: bas - haut };
  });

  protected tetesSelection = computed(() => {
    const id = this.selection();
    return id ? this.g().notes.filter(n => n.id === id) : [];
  });

  /** Tête sous la gomme : entourée, pour qu'on voie ce qu'un clic effacerait. */
  protected teteGomme = computed(() => {
    const pt = this.pointeur();
    return pt && this.outil() === 'gomme' && !this.lecture() ? this.teteSous(pt) ?? null : null;
  });

  /** Tête de la note tout juste posée, quand on est en train d'écrire. */
  protected teteEffacable = computed(() => {
    const c = this.effacable();
    const outil = this.outil();
    // Pas de halo sous la gomme : elle a son propre cercle, et tout y est effaçable.
    if (!c || this.lecture() || outil === 'selection' || outil === 'gomme') return null;
    return this.g().notes.find(n => n.id === c.id && n.note === c.note) ?? null;
  });

  protected tetesJouees = computed(() => {
    const ids = this.jouees();
    return ids.size ? this.g().notes.filter(n => ids.has(n.id)) : [];
  });

  /**
   * Aperçu de pose : où la note va tomber (date aimantée, degré visé), la place qu'elle occupera,
   * et son nom écrit à côté du curseur — c'est ce nom qui évite de se tromper d'un interligne.
   */
  protected apercu = computed(() => {
    const pt = this.pointeur();
    const outil = this.outil();
    if (!pt || this.lecture() || outil === 'selection' || outil === 'gomme' || this.enGlissement()) return null;
    const z = this.zone(pt);
    if (!z) return null;
    // Le chiffrage peut changer en cours de morceau : c'est celui de la mesure survolée qui
    // décide de la grille, de la place d'une date dans la largeur et de la durée affichée.
    const ch = chiffrageEn(this.partition(), z.mesure);
    const rang = rangSousPointeur(z, pt.y);
    const tic = ticSousPointeur(z, pt.x, ch, this.grille(), this.uniteAimant());
    const x = xDuTic(z, tic, ch);
    const y = yDuRang(z, rang);
    const total = ticsChiffrage(ch);
    const largeur = Math.min(z.wContenu - (x - z.xContenu), this.duree() / total * z.wContenu);

    const silence = this.outil() === 'silence';
    const nom = this.nomDeNote();
    const h = nom ? depuisRang(rang) : null;
    const surNote = !silence && this.evenementAuTic(z, tic);
    const texte = silence
      ? this.nomFigure()
      : [h && nom ? nom(h) + h.octave : '', this.nomFigure(), surNote ? this.motAccord() : '']
        .filter(Boolean).join(' · ');

    return {
      x, y, yHaut: z.yHaut, largeur,
      xZone: z.xContenu - 6, wZone: z.wContenu + 12,
      xTexte: Math.min(x + 13, z.x + z.w - texte.length * 6.1 - 6),
      yTexte: y - 12,
      temps: nomTemps(tic, ch),
      grille: xGrille(z, ch, this.grille(), this.uniteAimant()),
      supplementaires: yLignesSupplementaires(z, rang),
      creuse: this.figure() === 'ronde' || this.figure() === 'blanche',
      texte
    };
  });

  // ---------- Gestes ----------

  protected survoler(ev: PointerEvent): void {
    const glisse = this.enGlissement();
    // Hors glisser, pas de survol au doigt : la surbrillance resterait affichée après le geste, et
    // suivre un défilement ferait recalculer les couches à chaque mouvement.
    if (!glisse && ev.pointerType !== 'mouse') return;
    const pt = this.point(ev);
    if (!pt) return;
    if (glisse) {
      const z = this.zone(pt);
      if (!z) return;
      const rang = rangSousPointeur(z, pt.y);
      if (rang !== glisse.rang) {
        this.enGlissement.set({ ...glisse, rang });
        this.glisser.emit({ id: glisse.id, note: glisse.note, rang });
      }
      return;
    }
    this.pointeur.set(pt);
  }

  protected quitter(): void {
    this.pointeur.set(null);
  }

  /** Vrai quand `appuyer()` a déjà traité le geste en cours (souris) : le clic ne le refait pas. */
  private traiteALAppui = false;

  protected appuyer(ev: PointerEvent): void {
    const pt = this.point(ev);
    if (!pt || ev.button > 0) return;

    if (this.lecture()) {
      // À la souris on agit dès l'appui : la note répond tout de suite. Au doigt on attend le clic,
      // car un pointerdown part aussi au début d'un défilement — viser une mesure ou faire sonner
      // une note à ce moment-là rendait la page impossible à faire défiler.
      this.traiteALAppui = ev.pointerType === 'mouse';
      if (this.traiteALAppui) this.viser(pt);
      return;
    }

    const z = this.zone(pt);

    // Gomme : un clic sur une tête l'efface, sans passer par la sélection.
    if (this.outil() === 'gomme') {
      const cible = this.teteSous(pt);
      if (cible) this.effacer.emit({ id: cible.id, note: cible.note });
      return;
    }

    const ch = z ? chiffrageEn(this.partition(), z.mesure) : this.partition().chiffrage;
    const tic = z ? ticSousPointeur(z, pt.x, ch, this.grille(), this.uniteAimant()) : 0;
    // Pendant l'écriture, une tête ne prend le clic que si elle occupe la place visée : sinon,
    // viser entre deux notes serrées (un triolet) reviendrait à saisir la voisine au lieu de poser.
    const n = this.outil() === 'selection' || !z
      ? this.teteSous(pt)
      : this.teteSous(pt, xDuTic(z, tic, ch));

    // Une tête sous le pointeur : on la choisit (et on peut la transposer en glissant).
    if (n) {
      const cible = this.teteEffacable();
      this.appui = { x: pt.x, y: pt.y, effacable: !!cible && cible.id === n.id && cible.note === n.note };
      this.choisir.emit({ id: n.id, note: n.note });
      this.enGlissement.set({ id: n.id, note: n.note, rang: n.rang });
      this.svg()?.nativeElement.setPointerCapture(ev.pointerId);
      return;
    }
    if (this.outil() === 'selection') {
      this.choisir.emit(null);
      return;
    }
    if (!z) return;
    this.poser.emit({ mesure: z.mesure, main: z.main, voix: this.voixActive(), rang: rangSousPointeur(z, pt.y), tic });
  }

  /**
   * Complément de `appuyer()` pour le tactile : le navigateur n'émet un clic que pour une tape,
   * jamais pour un défilement, ce qui distingue les deux gestes sans les deviner nous-mêmes.
   */
  protected cliquer(ev: MouseEvent): void {
    if (!this.lecture() || this.traiteALAppui) return;
    const pt = this.point(ev);
    if (pt) this.viser(pt);
  }

  /** Mode lecture : une note visée sonne, sinon la mesure visée devient la mesure courante. */
  private viser(pt: { x: number; y: number }): void {
    const n = this.teteSous(pt);
    if (n) {
      // Viser une note choisit aussi sa mesure : la lecture repartira de là.
      this.mesureChoisie.emit(n.mesure);
      this.noteCliquee.emit({ id: n.id, note: n.note });
      return;
    }
    const m = this.mesureSous(pt);
    if (m !== undefined) this.mesureChoisie.emit(m);
  }

  protected relacher(ev: PointerEvent): void {
    const glisse = this.enGlissement();
    const appui = this.appui;
    this.appui = null;
    if (!glisse) return;
    this.enGlissement.set(null);
    this.svg()?.nativeElement.releasePointerCapture?.(ev.pointerId);

    // Un clic net (sans déplacement) sur la note qu'on vient de poser l'efface ; dès qu'on a
    // bougé, c'est un glisser-transposer, qui garde la priorité.
    const pt = this.point(ev);
    const bouge = !appui || !pt || Math.abs(pt.x - appui.x) > SEUIL_CLIC || Math.abs(pt.y - appui.y) > SEUIL_CLIC;
    if (appui?.effacable && !bouge) {
      this.effacer.emit({ id: glisse.id, note: glisse.note });
      return;
    }
    this.glisserFin.emit();
  }

  protected doubleClic(ev: MouseEvent): void {
    const pt = this.point(ev);
    const n = pt && this.teteSous(pt);
    if (n) this.ecouter.emit(n.id);
  }

  // ---------- Conversion écran → portée ----------

  private point(ev: PointerEvent | MouseEvent): { x: number; y: number } | null {
    const el = this.svg()?.nativeElement;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width) return null;
    const k = this.g().largeur / r.width;
    return { x: (ev.clientX - r.left) * k, y: (ev.clientY - r.top) * k };
  }

  /**
   * La mesure visée par un clic en mode lecture : la zone sous le pointeur, sinon la plus proche
   * verticalement parmi celles qui couvrent son abscisse — viser un peu au-dessus ou au-dessous
   * de la portée (les lignes supplémentaires, l'espace entre deux portées) désigne la mesure.
   */
  private mesureSous(pt: { x: number; y: number }): number | undefined {
    const dessus = this.zone(pt);
    if (dessus) return dessus.mesure;
    let choix: ZonePortee | undefined;
    let ecart = Infinity;
    for (const z of this.g().zones) {
      if (pt.x < z.x || pt.x > z.x + z.w) continue;
      const d = pt.y < z.y ? z.y - pt.y : pt.y > z.y + z.h ? pt.y - (z.y + z.h) : 0;
      if (d < ecart) { ecart = d; choix = z; }
    }
    return choix?.mesure;
  }

  private zone(pt: { x: number; y: number }): ZonePortee | undefined {
    return this.g().zones.find(z => pt.x >= z.x && pt.x <= z.x + z.w && pt.y >= z.y && pt.y <= z.y + z.h);
  }

  /** Note déjà écrite sur cette date d'attaque, dans la voix active : la pose y formera un accord. */
  private evenementAuTic(z: ZonePortee, tic: number): boolean {
    const v = this.partition().mesures[z.mesure]?.voix
      .find(x => x.main === z.main && x.numero === this.voixActive());
    if (!v) return false;
    const dep = debuts(v);
    return v.evenements.some((e, i) => dep[i] === tic && !e.cache && !estSilence(e));
  }

  /**
   * Tête sous le pointeur. `xPlace` restreint aux têtes posées sur cette place : pendant
   * l'écriture, on ne saisit une note que là où l'on écrirait, pas sa voisine.
   */
  private teteSous(pt: { x: number; y: number }, xPlace?: number): NotePlacee | undefined {
    return this.g().notes.find(n => Math.abs(n.x - pt.x) <= 9 && Math.abs(n.y - pt.y) <= 7
      && (xPlace === undefined || Math.abs(n.x - xPlace) <= ECART_TETE));
  }
}
