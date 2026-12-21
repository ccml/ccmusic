/**
 * Mise en page sur papier : découpe la gravure en feuilles.
 *
 * `graver()` empile les systèmes en une colonne sans fin — c'est ce que veut l'écran, qui défile.
 * Le papier, lui, a une hauteur. Ce module n'ajoute aucun dessin : il grave **une fois**, puis
 * répartit les systèmes sur les pages et dit, pour chacune, de combien translater la musique.
 * Chaque page ne porte que les primitives de ses systèmes (`SystemeGrave.plages`), sans quoi les
 * cinq pages du Canon de Pachelbel rendraient cinq fois ses 5 480 primitives.
 *
 * Une seule unité dans tout le module : l'**unité de gravure** (`INTERLIGNE` = 10). Les mm ne
 * servent qu'à choisir l'échelle, et la feuille entière — marges comprises — est décrite dans le
 * `viewBox`. C'est le composant d'impression qui donne au SVG sa taille en mm.
 */

import { Hauteur, Main, Partition, chiffrageEn } from './partition.modele';
import {
  ECART_SYSTEMES, Gravure, HAUTEUR_PORTEE, LARGEUR_MESURE, MARGE_G, MARGE_H, OptionsGravure,
  Primitive, graver, teteMaximale
} from './partition.gravure';

export type FormatPapier = 'a4' | 'letter';
export type Orientation = 'portrait' | 'paysage';

/** Format du papier en mm, en portrait. */
export interface Papier {
  largeur: number;
  hauteur: number;
}

export const PAPIERS: Record<FormatPapier, Papier> = {
  a4: { largeur: 210, hauteur: 297 },
  letter: { largeur: 215.9, hauteur: 279.4 }
};

/** Marge du papier, en mm, sur les quatre côtés. */
export const MARGE_MM = 15;

/**
 * Échelle visée, en mm par unité de gravure. 0,16 donne un interligne de 1,6 mm, donc une portée
 * de 6,4 mm : un **rastral 4**, la taille d'une édition courante. Elle n'est que visée — c'est le
 * nombre entier de mesures qui tient dans la largeur utile qui fixe l'échelle réelle, pour que les
 * systèmes finissent exactement sur la marge de droite.
 */
export const ECHELLE_CIBLE = 0.16;

/** Bloc de titre de la première page (titre, auteur, tonalité, tempo), en unités de gravure. */
export const EN_TETE = 86;
/** Titre courant des pages suivantes. */
export const EN_TETE_COURANT = 44;
/** Pied de page : numéro de page. */
export const PIED = 34;

export interface OptionsImpression {
  format?: FormatPapier;
  orientation?: Orientation;
  /** Aides gravées sur le papier : ce sont les cases de la fenêtre d'export, pas les réglages de l'écran. */
  doigtes?: boolean;
  noms?: boolean;
  degres?: boolean;
  portees?: Main[];
  numeroDebut?: number;
  decalageLevee?: number;
  nomDeNote?: (h: Hauteur) => string;
  degreDeNote?: (h: Hauteur) => string;
}

export interface PageImprimee {
  /** Numéro de page, à partir de 1. */
  numero: number;
  /**
   * La gravure restreinte aux systèmes de la page. Même forme que `Gravure` pour être rendue par
   * `pt-musique`, mais elle ne porte que l'encre : `notes` et `zones` sont vides, les coordonnées
   * qu'elles donnent n'ayant plus de sens une fois la page translatée.
   */
  gravure: Gravure;
  /** Translation de la musique, en unités de gravure. */
  dx: number;
  dy: number;
  /** Première et dernière mesure de la page, numérotées comme elles s'affichent (à partir de 1). */
  premiereMesure: number;
  derniereMesure: number;
}

export interface Impression {
  pages: PageImprimee[];
  /** `viewBox` d'une feuille, en unités de gravure : le papier entier, marges comprises. */
  feuille: { largeur: number; hauteur: number };
  /** Le papier en mm, orientation appliquée. */
  papier: Papier;
  /** mm par unité de gravure. */
  echelle: number;
  /** Marge du papier, en unités de gravure. */
  marge: number;
  /** Hauteur de la portée sur le papier, en mm : le rastral obtenu. */
  rastral: number;
  mesuresParSysteme: number;
  /** Nombre de systèmes de la première page, puis des suivantes. */
  systemesParPage: [number, number];
}

function orienter(p: Papier, o: Orientation): Papier {
  return o === 'paysage' ? { largeur: p.hauteur, hauteur: p.largeur } : { ...p };
}

/**
 * Nombre de mesures par système qui remplit au mieux la largeur utile. La tête de système (clés,
 * armure, chiffrage) ne se comprime pas : elle est retirée avant de compter les mesures.
 */
function mesuresParSysteme(p: Partition, largeurCible: number): number {
  const place = largeurCible - 2 * MARGE_G - teteMaximale(p);
  return Math.max(1, Math.round(place / LARGEUR_MESURE));
}

/** Nombre de systèmes qui tiennent dans une hauteur disponible. */
function systemesDans(dispo: number, margeHaut: number, hauteurSysteme: number, pas: number): number {
  return Math.max(1, Math.floor((dispo - margeHaut - hauteurSysteme) / pas) + 1);
}

export function paginer(p: Partition, o: OptionsImpression = {}): Impression {
  const papier = orienter(PAPIERS[o.format ?? 'a4'], o.orientation ?? 'portrait');
  const largeurUtileMm = papier.largeur - 2 * MARGE_MM;
  const hauteurUtileMm = papier.hauteur - 2 * MARGE_MM;

  const nMesures = mesuresParSysteme(p, largeurUtileMm / ECHELLE_CIBLE);
  const options: OptionsGravure = {
    mesuresParSysteme: nMesures,
    portees: o.portees,
    doigtes: o.doigtes,
    noms: o.noms,
    degres: o.degres,
    nomDeNote: o.nomDeNote,
    degreDeNote: o.degreDeNote,
    numeroDebut: o.numeroDebut,
    decalageLevee: o.decalageLevee
  };
  const g = graver(p, options);

  // La gravure remplit exactement la largeur utile : c'est elle qui fixe l'échelle réelle.
  const echelle = largeurUtileMm / g.largeur;
  const marge = MARGE_MM / echelle;
  const feuille = { largeur: papier.largeur / echelle, hauteur: papier.hauteur / echelle };
  const hauteurUtile = hauteurUtileMm / echelle;

  const sys = g.systemes;
  const margeHaut = sys[0]?.y ?? MARGE_H;
  const hauteurSysteme = sys[0]?.hauteur ?? HAUTEUR_PORTEE;
  // Deux systèmes consécutifs donnent le pas réel ; seul un morceau d'un seul système le déduit.
  const pas = sys.length > 1 ? sys[1].y - sys[0].y : hauteurSysteme + ECART_SYSTEMES;

  const parPremiere = systemesDans(hauteurUtile - EN_TETE - PIED, margeHaut, hauteurSysteme, pas);
  const parSuivante = systemesDans(hauteurUtile - EN_TETE_COURANT - PIED, margeHaut, hauteurSysteme, pas);

  const pages: PageImprimee[] = [];
  const decalageNumero = 1 + (o.numeroDebut ?? 0);
  let s = 0;
  while (s < sys.length) {
    const combien = pages.length === 0 ? parPremiere : parSuivante;
    const lot = sys.slice(s, s + combien);
    const enTete = pages.length === 0 ? EN_TETE : EN_TETE_COURANT;

    // Les primitives sont reprises dans l'ordre de gravure : l'ordre de dessin est l'ordre de
    // superposition, et une liaison doit rester par-dessus sa portée.
    const plages: [number, number][] = [];
    lot.forEach(x => x.plages.forEach(pl => plages.push(pl)));
    plages.sort((x, y) => x[0] - y[0]);
    const primitives: Primitive[] = [];
    plages.forEach(([debut, fin]) => {
      for (let k = debut; k < fin; k++) primitives.push(g.primitives[k]);
    });

    pages.push({
      numero: pages.length + 1,
      gravure: { largeur: g.largeur, hauteur: g.hauteur, primitives, notes: [], zones: [], systemes: lot },
      dx: marge,
      dy: marge + enTete + margeHaut - lot[0].y,
      premiereMesure: lot[0].premiere + decalageNumero,
      derniereMesure: lot[lot.length - 1].derniere - 1 + decalageNumero
    });
    s += combien;
  }

  return {
    pages,
    feuille,
    papier,
    echelle,
    marge,
    rastral: HAUTEUR_PORTEE * echelle,
    mesuresParSysteme: nMesures,
    systemesParPage: [parPremiere, parSuivante]
  };
}

/** Sous-titre de la première page : tonalité, chiffrage et tempo, tels qu'ils commencent. */
export function sousTitre(p: Partition, nomTonalite: string): string {
  const ch = chiffrageEn(p, 0);
  return `${nomTonalite} · ${ch.num}/${ch.den} · ♩ = ${Math.round(p.tempo)}`;
}
