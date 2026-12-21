/**
 * Gravure : `modèle -> primitives SVG`. Fonction pure, sans dépendance Angular ni DOM,
 * pour que le placement soit testable et que le composant n'ait plus qu'à dessiner.
 *
 * Rien n'est repris d'une police de musique, sauf les clés, les altérations et le signe alla breve
 * (glyphes Noto Music avec repli `serif`) : têtes, hampes, crochets, ligatures, points, silences,
 * lignes supplémentaires et barres de mesure sont dessinés, comme les figures de durée du Playground.
 *
 * Ce module ne grave que ce qui ne bouge pas : la musique. L'aperçu d'insertion, la sélection,
 * la mesure courante et les notes en train de sonner sont des couches dessinées par le composant
 * à partir de `notes` et `zones` — sans quoi une partition de cent mesures serait entièrement
 * regravée à chaque mouvement de souris.
 *
 * Métriques reprises des maquettes (`.plan/partition/`) : interligne 10 px, mesure 248 px,
 * zone clé + chiffrage 86 px, deux portées espacées de 110 px.
 */

import {
  Alt, Armure, Attributs, ChangementAttributs, Chiffrage, Cle, Evenement, Figure, Hauteur, Main,
  Mesure, NumVoix, Partition, Volta, Voix,
  Grille, aimanter, annulations, armure, altArmure, changementVisible, contextes, crochets, debuts,
  dureeEvenement, estSilence, rangDiatonique, ticsChiffrage, ticsGrille
} from './partition.modele';
import { Cadre } from './glyphes';

// ---------------------------------------------------------------- Métriques

export const INTERLIGNE = 10;
/** Un degré de la portée = un demi-interligne. */
export const PAS = INTERLIGNE / 2;
export const HAUTEUR_PORTEE = INTERLIGNE * 4;
/** Distance entre la ligne du haut de la portée de sol et celle de la portée de fa. */
export const ECART_PORTEES = 110;
export const LARGEUR_MESURE = 248;
/** Zone de tête de système : accolade, clé, armure, chiffrage. */
export const TETE_SYSTEME = 86;
export const MARGE_G = 28;
export const MARGE_H = 46;
export const ECART_SYSTEMES = 106;
/** Largeur d'une tête : c'est de ce décalage que se décale une seconde dans un accord. */
export const LARGEUR_TETE = 12.4;
const PAD_MESURE = 16;
const PAD_FIN = 14;
const HAMPE = 33;
/** Longueur minimale d'une hampe sous une ligature en pente. */
const HAMPE_MIN = 20;
/** Pente maximale d'une ligature : au-delà, la portée devient illisible. */
const PENTE_MAX = 0.26;
const EP_LIGATURE = 5;
const ECART_LIGATURES = 7;

/**
 * Rang diatonique de la ligne supérieure de la portée, par clé — c'est elle qui décide de la
 * hauteur d'une note à l'écran. Ce n'est plus une propriété de la main depuis que la clé peut
 * changer en cours de morceau : la main gauche n'est pas toujours en clé de fa.
 */
const RANG_HAUT: Record<Cle, number> = {
  sol: rangDiatonique({ lettre: 'F', octave: 5 }),
  fa: rangDiatonique({ lettre: 'A', octave: 3 }),
  ut: rangDiatonique({ lettre: 'G', octave: 4 })
};

type PlaceArmure = { lettre: Hauteur['lettre']; octave: number };

/** Hauteurs d'armure, dans l'ordre canonique, par clé. */
const ARMURE_DIESES: Record<Cle, PlaceArmure[]> = {
  sol: [{ lettre: 'F', octave: 5 }, { lettre: 'C', octave: 5 }, { lettre: 'G', octave: 5 },
  { lettre: 'D', octave: 5 }, { lettre: 'A', octave: 4 }, { lettre: 'E', octave: 5 }, { lettre: 'B', octave: 4 }],
  fa: [{ lettre: 'F', octave: 3 }, { lettre: 'C', octave: 3 }, { lettre: 'G', octave: 3 },
  { lettre: 'D', octave: 3 }, { lettre: 'A', octave: 2 }, { lettre: 'E', octave: 3 }, { lettre: 'B', octave: 2 }],
  ut: [{ lettre: 'F', octave: 4 }, { lettre: 'C', octave: 4 }, { lettre: 'G', octave: 4 },
  { lettre: 'D', octave: 4 }, { lettre: 'A', octave: 3 }, { lettre: 'E', octave: 4 }, { lettre: 'B', octave: 3 }]
};
const ARMURE_BEMOLS: Record<Cle, PlaceArmure[]> = {
  sol: [{ lettre: 'B', octave: 4 }, { lettre: 'E', octave: 5 }, { lettre: 'A', octave: 4 },
  { lettre: 'D', octave: 5 }, { lettre: 'G', octave: 4 }, { lettre: 'C', octave: 5 }, { lettre: 'F', octave: 4 }],
  fa: [{ lettre: 'B', octave: 2 }, { lettre: 'E', octave: 3 }, { lettre: 'A', octave: 2 },
  { lettre: 'D', octave: 3 }, { lettre: 'G', octave: 2 }, { lettre: 'C', octave: 3 }, { lettre: 'F', octave: 2 }],
  ut: [{ lettre: 'B', octave: 3 }, { lettre: 'E', octave: 4 }, { lettre: 'A', octave: 3 },
  { lettre: 'D', octave: 4 }, { lettre: 'G', octave: 3 }, { lettre: 'C', octave: 4 }, { lettre: 'F', octave: 3 }]
};

/** Écart horizontal entre deux altérations d'armure. */
const PAS_ARMURE = 10;
/** Largeurs réservées par un changement gravé au début d'une mesure. */
const L_CLE_CHG = 22;
const L_CHIFFRAGE_CHG = 26;
const PAD_CHANGEMENT = 10;
/** Place prise par une barre `|:` au début d'une mesure, et par un `:|` à sa fin. */
const L_REPRISE_OUVRE = 18;
const L_REPRISE_FERME = 12;
/** Épaisseur de la barre grasse d'une reprise, et écart entre ses traits. */
const EP_BARRE_GRASSE = 4;
/**
 * Hauteur du crochet de volta au-dessus de la portée du haut, et place qu'il réclame en marge.
 * Le crochet passe au-dessus des numéros de mesure (posés à 28 px), son chiffre compris.
 */
const HAUT_VOLTA = 56;
const MARGE_VOLTA = 30;
/**
 * Resserrement maximal des mesures d'un système. Un bloc de changement prend sa place sur la
 * largeur utile ; plutôt que de renvoyer une mesure à la ligne suivante pour quelques pixels,
 * le système serre les siennes — jusqu'à ce seuil, en deçà duquel la portée devient illisible.
 */
const COMPRESSION_MIN = 0.72;

/**
 * Encre des glyphes empruntés, en interlignes, par rapport à la ligne qui les situe (y vers le bas).
 * Proportions de la gravure classique (celles des boîtes SMuFL) : la clé de sol déborde d'un
 * interligne et demi au-dessus de la portée et de deux et demi au-dessous de sa ligne de sol ;
 * la boucle d'un bémol est centrée sur sa note, sa hampe monte au-dessus.
 */
const ENCRE: Record<string, [number, number]> = {
  cleSol: [-4.4, 2.6],     // autour de la 2ᵉ ligne (sol)
  cleFa: [-1.0, 2.55],     // autour de la 4ᵉ ligne (fa)
  cleUt: [-2.0, 2.0],      // centrée sur la ligne qu'elle nomme (3ᵉ pour l'alto)
  diese: [-1.4, 1.4],
  becarre: [-1.35, 1.35],
  bemol: [-1.75, 0.7],
  doubleDiese: [-0.5, 0.5],
  doubleBemol: [-1.75, 0.7],
  allaBreve: [-1.4, 1.4]   // autour de la ligne médiane
};

/**
 * Largeur d'encre d'une altération, en pixels, à la taille où la gravure la pose (son cadre dans
 * `ENCRE`) : de quoi empiler les altérations d'un accord sans mesurer la police. Approximation
 * volontaire — seule la position verticale, la plus visible, est mesurée (voir `glyphes.ts`).
 */
const LARGEUR_ALTERATION: Record<string, number> = {
  diese: 8.5, becarre: 7, bemol: 7.5, doubleDiese: 10, doubleBemol: 13.5
};
/** Blanc entre la colonne d'altérations et les têtes, et entre deux colonnes. */
const ECART_ALTERATIONS = 2.5;

/**
 * Cadre d'encre d'un glyphe dont le repère est à `y`.
 *
 * `facteur` le resserre autour de ce repère : c'est lui, et non la taille de police demandée,
 * qui fixe la taille finale du glyphe (`placerGlyphe` déduit la taille du cadre). Une clé posée
 * en cours de morceau s'écrit ainsi plus petite qu'en tête de système, comme le veut l'usage.
 */
function cadreDe(glyphe: keyof typeof ENCRE, y: number, facteur = 1): Cadre {
  const [h, b] = ENCRE[glyphe];
  return { haut: y + h * INTERLIGNE * facteur, bas: y + b * INTERLIGNE * facteur };
}

/** Glyphe d'altération, et sa clé dans ENCRE. */
function glypheAlteration(alt: Hauteur['alt']): { t: string; cle: keyof typeof ENCRE } {
  switch (alt) {
    case '#': return { t: GLYPHES.diese, cle: 'diese' };
    case 'b': return { t: GLYPHES.bemol, cle: 'bemol' };
    case 'x': return { t: GLYPHES.doubleDiese, cle: 'doubleDiese' };
    case 'bb': return { t: GLYPHES.doubleBemol, cle: 'doubleBemol' };
    default: return { t: GLYPHES.becarre, cle: 'becarre' };
  }
}

/** Glyphes empruntés à Noto Music (tout le reste est dessiné). */
export const GLYPHES = {
  cleSol: '\u{1D11E}',
  cleFa: '\u{1D122}',
  cleUt: '\u{1D121}',
  diese: '♯',
  bemol: '♭',
  becarre: '♮',
  allaBreve: '\u{1D135}',
  doubleDiese: '\u{1D12A}',
  doubleBemol: '\u{1D12B}'
} as const;

/**
 * Glyphe de chaque clé, sa clé dans ENCRE, et la ligne de la portée qu'elle nomme (0 = ligne du
 * haut, 4 = ligne du bas). C'est sur cette ligne que son encre vient se caler.
 */
const GLYPHE_CLE: Record<Cle, { t: string; cle: keyof typeof ENCRE; ligne: number }> = {
  sol: { t: GLYPHES.cleSol, cle: 'cleSol', ligne: 3 },
  fa: { t: GLYPHES.cleFa, cle: 'cleFa', ligne: 1 },
  ut: { t: GLYPHES.cleUt, cle: 'cleUt', ligne: 2 }
};

// ---------------------------------------------------------------- Primitives

export type Classe = 'portee' | 'barre' | 'barre-fin' | 'barre-reprise' | 'point-reprise' | 'volta'
  | 'tete' | 'tete-v2' | 'hampe' | 'ligature'
  | 'supplementaire' | 'silence' | 'glyphe' | 'chiffrage' | 'doigte' | 'nom' | 'degre' | 'nolet'
  | 'accolade' | 'liaison' | 'numero';

export type Primitive =
  | { k: 'ligne'; x1: number; y1: number; x2: number; y2: number; c: Classe; ep?: number }
  | { k: 'tete'; x: number; y: number; creuse: boolean; c: Classe }
  | { k: 'chemin'; d: string; c: Classe; plein?: boolean; ep?: number }
  | { k: 'point'; x: number; y: number; c: Classe }
  | {
    k: 'texte'; x: number; y: number; t: string; c: Classe; taille: number; ancre?: 'start' | 'middle' | 'end';
    /** Pour un glyphe de police (clé, altération, chiffrage) : où son encre doit tomber. Voir glyphes.ts. */
    cadre?: Cadre;
  };

/** Une tête gravée : c'est l'unité de sélection, de survol et d'allumage pendant la lecture. */
export interface NotePlacee {
  /** Identifiant de l'évènement (un accord a plusieurs têtes pour un même identifiant). */
  id: string;
  /** Index de la hauteur dans l'accord. */
  note: number;
  x: number;
  y: number;
  mesure: number;
  main: Main;
  voix: NumVoix;
  rang: number;
}

/** Rectangle cliquable d'une portée dans une mesure : sert à convertir un clic en (mesure, degré). */
export interface ZonePortee {
  mesure: number;
  main: Main;
  x: number;
  y: number;
  w: number;
  h: number;
  /** y de la ligne supérieure de la portée, et rang diatonique correspondant. */
  yHaut: number;
  rangHaut: number;
  /** Bornes horizontales du contenu (après la zone de clé, avant la barre). */
  xContenu: number;
  wContenu: number;
  /** Décalage d'une levée, en tics (0 ailleurs) : voir `OptionsGravure.decalageLevee`. */
  decalageTic: number;
}

/**
 * Un système gravé : où il tombe, les mesures qu'il porte, et **quelles primitives sont les
 * siennes**. C'est ce qui permet à une mise en page de le déplacer ou de le laisser à une autre
 * page sans rien regraver (voir `partition.pagination.ts`).
 *
 * Les primitives d'un système ne forment pas une seule plage : les liaisons de prolongation sont
 * gravées à la fin, une fois toutes les têtes connues, et rattachées après coup à leur système.
 */
export interface SystemeGrave {
  /** Première mesure du système. */
  premiere: number;
  /** Première mesure du système suivant (exclue). */
  derniere: number;
  /** y de la ligne du haut de la portée supérieure. */
  y: number;
  /** Hauteur des portées du système, accolade comprise, hors écart avec le suivant. */
  hauteur: number;
  /** Plages `[début, fin)` de `primitives` appartenant à ce système. */
  plages: [number, number][];
}

export interface Gravure {
  largeur: number;
  hauteur: number;
  primitives: Primitive[];
  notes: NotePlacee[];
  zones: ZonePortee[];
  systemes: SystemeGrave[];
}

export interface OptionsGravure {
  mesuresParSysteme?: number;
  largeurMesure?: number;
  doigtes?: boolean;
  noms?: boolean;
  degres?: boolean;
  /** Portées affichées : les deux par défaut (réglage « Portées » de la page). */
  portees?: Main[];
  /**
   * Décalage des numéros de mesure : un extrait (l'éditeur de mesure, sa bande de contexte)
   * grave les mesures d'une sous-partition, mais doit les numéroter comme dans l'œuvre.
   */
  numeroDebut?: number;
  /**
   * Tics dont la mesure d'index 0 est poussée vers la droite : une levée s'appuie
   * contre la barre, le vide devant elle. `decalageLevee()` du modèle le calcule ;
   * l'appelant ne le passe que si la mesure 0 de la partition gravée est bien la
   * levée (donc pas pour une sous-partition qui commence ailleurs).
   */
  decalageLevee?: number;
  /** Double barre à la dernière mesure gravée. Faux pour un extrait, qui ne finit rien. */
  finale?: boolean;
  /** Noms de notes affichés (fournis par la page, qui seule connaît les traductions). */
  nomDeNote?: (h: Hauteur) => string;
  /** Degré affiché sous la note. */
  degreDeNote?: (h: Hauteur) => string;
}

/** Position d'une tête dans son accord, une fois les secondes décalées. */
interface Tete {
  rang: number;
  y: number;
  /** Décalage horizontal par rapport à l'axe de l'évènement (secondes). */
  dx: number;
  alt: Hauteur['alt'];
  hauteur: Hauteur;
  note: number;
}

// ---------------------------------------------------------------- Gravure

/**
 * Mise en page d'une mesure : ce que son éventuel changement d'attributs lui coûte en largeur,
 * et la place qui lui est finalement allouée.
 */
interface MesureMise {
  index: number;
  /** Changement à graver au début de la mesure, hors tête de système. */
  chg: ChangementAttributs | null;
  /** Place prise à gauche de la musique : barre `|:` puis bloc de changement. */
  tete: number;
  /** Place prise à droite par une barre `:|`. */
  queue: number;
  /** La mesure ouvre une reprise (`|:`), et/ou la ferme (`:|`). */
  ouvre: boolean;
  ferme: boolean;
  /** Largeur totale allouée, tête comprise. */
  largeur: number;
}

interface SystemeMis {
  premiere: number;
  derniere: number;
  /** Largeur de la tête de système (accolade, clé, armure, chiffrage). */
  tete: number;
  mesures: MesureMise[];
  /** Rappel de fin de ligne : le changement qui ouvre le système suivant. */
  rappel: ChangementAttributs | null;
  largeurRappel: number;
}

/** Largeur de la tête de système pour des attributs donnés. */
function largeurTeteSysteme(a: Attributs): number {
  const n = armure(a.tonalite).lettres.length;
  // 86 px suffisent jusqu'à deux altérations ; au-delà l'armure déborderait sur la première mesure.
  return TETE_SYSTEME + Math.max(0, n - 2) * PAS_ARMURE + (n ? 4 : 0);
}

/** Largeur d'un bloc de changement gravé à l'intérieur d'un système. */
function largeurChangement(avant: Attributs, apres: Attributs, chg: ChangementAttributs | null): number {
  if (!chg) return 0;
  let w = 0;
  if (chg.cles) w += L_CLE_CHG;
  if (chg.tonalite) {
    const a = armure(avant.tonalite);
    const b = armure(apres.tonalite);
    w += (annulations(a, b).length + b.lettres.length) * PAS_ARMURE + 4;
  }
  if (chg.chiffrage) w += L_CHIFFRAGE_CHG;
  return w ? w + PAD_CHANGEMENT : 0;
}

/**
 * Découpe la partition en systèmes.
 *
 * Tant qu'aucun attribut ne change, chaque système reçoit `mesuresParSysteme` mesures de largeur
 * égale : c'est la grille d'origine, et les rendus de contrôle ne bougent pas. Dès qu'une mesure
 * porte un changement, elle coûte plus large, et le système se remplit jusqu'à la largeur
 * disponible au lieu de compter les mesures. Les mesures d'un même système sont ensuite étirées
 * pour que tous les systèmes se terminent sur la même marge.
 */
function mettreEnPage(p: Partition, ctx: Attributs[], parSysteme: number, largeurMesure: number,
  largeurTotale: number): SystemeMis[] {
  const n = p.mesures.length;
  const res: SystemeMis[] = [];
  let i = 0;
  while (i < n) {
    const tete = largeurTeteSysteme(ctx[i]);
    const cible = largeurTotale - 2 * MARGE_G - tete;
    /**
     * Rappel de fin de ligne : un changement qui ouvrirait le système suivant s'annonce à la fin
     * de celui-ci. Il faut donc lui réserver sa place avant de fermer la ligne.
     */
    const rappelDe = (k: number): { chg: ChangementAttributs | null; w: number } => {
      const chg = k > 0 && k < n ? changementVisible(p, k) : null;
      return { chg, w: chg ? largeurChangement(ctx[k - 1], ctx[k], chg) : 0 };
    };

    const mesures: MesureMise[] = [];
    /** Somme des blocs de changement et des barres de reprise : eux ne se compriment pas. */
    let tetes = 0;
    let j = i;
    while (j < n && mesures.length < parSysteme) {
      // Un changement qui tombe en tête de système est déjà dans la tête : il ne coûte rien ici.
      const chg = j > i ? changementVisible(p, j) : null;
      const ouvre = !!p.mesures[j].reprise?.ouvre;
      const ferme = !!p.mesures[j].reprise?.ferme;
      const t = (ouvre ? L_REPRISE_OUVRE : 0) + largeurChangement(ctx[j - 1] ?? ctx[j], ctx[j], chg);
      const queue = ferme ? L_REPRISE_FERME : 0;
      // La place du rappel se réserve *avant* d'accepter la mesure : la retirer après coup
      // laisserait un rappel calculé pour une frontière de système qui n'existe plus.
      const place = cible - tetes - t - queue - rappelDe(j + 1).w;
      if (j > i && place < (mesures.length + 1) * largeurMesure * COMPRESSION_MIN) break;
      mesures.push({ index: j, chg, tete: t, queue, ouvre, ferme, largeur: largeurMesure + t + queue });
      tetes += t + queue;
      j++;
    }

    const { chg: rappel, w: largeurRappel } = rappelDe(j);

    // Justification : les mesures s'étirent (ou se serrent) pour finir sur la marge de droite.
    // Le dernier système ne se justifie pas — c'est la règle de la gravure, et c'est ce qui fait
    // qu'un morceau de deux mesures garde deux mesures de largeur normale plutôt que de s'étaler.
    // Il se serre tout de même s'il déborde, ce que ses blocs de changement peuvent provoquer.
    const place = Math.max(1, cible - tetes - largeurRappel);
    if (j < n || mesures.length * largeurMesure > place) {
      const facteur = place / (mesures.length * largeurMesure);
      mesures.forEach(m => { m.largeur = m.tete + m.queue + largeurMesure * facteur; });
    }

    res.push({ premiere: i, derniere: j, tete, mesures, rappel, largeurRappel });
    i = j;
  }
  return res;
}

export function graver(p: Partition, o: OptionsGravure = {}): Gravure {
  const parSysteme = o.mesuresParSysteme ?? 4;
  const largeurMesure = o.largeurMesure ?? LARGEUR_MESURE;
  const ctx = contextes(p);
  const prims: Primitive[] = [];
  const notes: NotePlacee[] = [];
  const zones: ZonePortee[] = [];
  /** Liaisons de prolongation à refermer sur la tête suivante de même hauteur. */
  const liaisons: Attente[] = [];

  const portees = o.portees?.length ? o.portees : (['droite', 'gauche'] as Main[]);
  // La largeur du dessin est celle qu'imposerait la plus large des têtes de système : tous les
  // systèmes s'alignent dessus, ce qui leur donne la même marge de droite.
  const teteMax = Math.max(...ctx.map(largeurTeteSysteme));
  const largeur = MARGE_G + teteMax + parSysteme * largeurMesure + MARGE_G;
  const systemes = mettreEnPage(p, ctx, parSysteme, largeurMesure, largeur);

  // Un crochet de volta se dessine au-dessus des numéros de mesure : il faut lui faire de la place
  // en haut du premier système, sans quoi il sortirait du dessin.
  const margeHaut = MARGE_H + (p.mesures.some(m => m.volta) ? MARGE_VOLTA : 0);
  const hauteurSysteme = portees.length > 1 ? ECART_PORTEES + HAUTEUR_PORTEE : HAUTEUR_PORTEE;
  const hauteur = margeHaut + systemes.length * (hauteurSysteme + ECART_SYSTEMES);

  /** Plages de `prims` par système : remplies au fil de la gravure, pour la mise en page. */
  const plages: [number, number][][] = systemes.map(() => []);

  systemes.forEach((sys, s) => {
    const debutPlage = prims.length;
    const yHautSysteme = margeHaut + s * (hauteurSysteme + ECART_SYSTEMES);
    const xDebut = MARGE_G;
    const xContenu = xDebut + sys.tete;
    const xFin = xContenu + sys.mesures.reduce((t, m) => t + m.largeur, 0) + sys.largeurRappel;

    graverTeteSysteme(prims, xDebut, yHautSysteme, ctx[sys.premiere], portees);
    /** y de la ligne du haut de chaque portée affichée : une note peut être dessinée sur l'autre. */
    const yHauts: Partial<Record<Main, number>> = {};
    portees.forEach((main, i) => { yHauts[main] = yHautSysteme + (i === 0 ? 0 : ECART_PORTEES); });

    for (const main of portees) {
      const yHaut = yHautSysteme + (main === portees[0] ? 0 : ECART_PORTEES);
      // Portée : cinq lignes.
      for (let i = 0; i < 5; i++) {
        const y = yHaut + i * INTERLIGNE;
        prims.push({ k: 'ligne', x1: xDebut, y1: y, x2: xFin, y2: y, c: 'portee' });
      }
      let x = xContenu;
      for (const mm of sys.mesures) {
        const m = mm.index;
        // Barre `|:` au bord gauche de la mesure, avant tout le reste.
        if (mm.ouvre) graverRepriseOuvre(prims, x, yHaut);
        // Changement d'attributs : gravé au début de la mesure, après l'éventuelle reprise.
        if (mm.chg) {
          const xChg = x + (mm.ouvre ? L_REPRISE_OUVRE : 0) + PAD_CHANGEMENT / 2;
          graverChangement(prims, xChg, yHaut, main, ctx[m - 1], ctx[m], mm.chg);
        }
        graverMesure(prims, notes, zones, liaisons, {
          partition: p, mesure: p.mesures[m], index: m, main, x, largeur: mm.largeur,
          tete: mm.tete, queue: mm.queue, yHaut, yHauts, attributs: ctx[m], o, systeme: s
        });
        // Barre de mesure : reprise, double barre finale, ou simple trait.
        const xBarre = x + mm.largeur;
        if (mm.ferme) {
          graverRepriseFerme(prims, xBarre, yHaut);
        } else if (m === p.mesures.length - 1 && (o.finale ?? true)) {
          prims.push({ k: 'ligne', x1: xBarre - 5, y1: yHaut, x2: xBarre - 5, y2: yHaut + HAUTEUR_PORTEE, c: 'barre' });
          prims.push({ k: 'ligne', x1: xBarre, y1: yHaut, x2: xBarre, y2: yHaut + HAUTEUR_PORTEE, c: 'barre-fin', ep: 4 });
        } else {
          prims.push({ k: 'ligne', x1: xBarre, y1: yHaut, x2: xBarre, y2: yHaut + HAUTEUR_PORTEE, c: 'barre' });
        }
        x = xBarre;
      }
      // Rappel de fin de ligne, après la dernière barre.
      if (sys.rappel && sys.largeurRappel) {
        graverChangement(prims, x + PAD_CHANGEMENT / 2, yHaut, main,
          ctx[sys.derniere - 1], ctx[sys.derniere], sys.rappel);
      }
      // Barre de départ, qui referme la portée à gauche.
      prims.push({ k: 'ligne', x1: xDebut, y1: yHaut, x2: xDebut, y2: yHaut + HAUTEUR_PORTEE, c: 'barre' });
    }

    // Accolade et trait vertical reliant les deux portées.
    if (portees.length > 1) {
      prims.push({ k: 'chemin', d: accolade(xDebut - 12, yHautSysteme, yHautSysteme + ECART_PORTEES + HAUTEUR_PORTEE), c: 'accolade' });
      prims.push({
        k: 'ligne', x1: xDebut, y1: yHautSysteme, x2: xDebut,
        y2: yHautSysteme + ECART_PORTEES + HAUTEUR_PORTEE, c: 'barre'
      });
    }

    // Crochets de volta : un trait par suite de mesures du même crochet présentes dans ce système.
    // Un crochet coupé par un saut de ligne se poursuit sans retour vertical de ce côté-là.
    {
      let xV = xContenu;
      let bloc: { v: Volta; x0: number; ouvre: boolean } | null = null;
      const fermer = (x1: number, ferme: boolean) => {
        if (bloc) graverVolta(prims, bloc.x0, x1, yHautSysteme, bloc.v, bloc.ouvre, ferme);
        bloc = null;
      };
      for (const mm of sys.mesures) {
        const v = p.mesures[mm.index].volta;
        const memeBloc = bloc && v && texteVolta(v) === texteVolta(bloc.v) && !v.debut;
        if (bloc && !memeBloc) fermer(xV, false);
        if (v && !bloc) bloc = { v, x0: xV, ouvre: !!v.debut };
        xV += mm.largeur;
        if (bloc && v?.fin) fermer(xV, true);
      }
      fermer(xV, false);
    }

    // Numéros de mesure, au-dessus de la portée du haut. Une levée porte le numéro 0
    // et ne se numérote pas : la gravure classique commence à 1, sur la première
    // mesure pleine. C'est l'appelant qui décale (`numeroDebut`).
    let xNum = xContenu;
    for (const mm of sys.mesures) {
      const numero = mm.index + 1 + (o.numeroDebut ?? 0);
      if (numero >= 1) {
        // Le numéro reste calé sur la barre, au-dessus de l'éventuel bloc de changement.
        prims.push({
          k: 'texte', x: xNum + 4, y: yHautSysteme - 28,
          t: String(numero), c: 'numero', taille: 10
        });
      }
      xNum += mm.largeur;
    }

    plages[s].push([debutPlage, prims.length]);
  });

  // Les liaisons sont gravées en dernier, quand toutes les têtes sont connues : chacune est
  // rattachée au système de la tête qu'elle touche (une liaison qui franchit un saut de ligne
  // est déjà coupée en deux moitiés, une par système).
  const debutLiaisons = prims.length;
  const mesuresLiaisons = graverLiaisons(prims, liaisons, notes);
  mesuresLiaisons.forEach((m, k) => {
    const s = systemes.findIndex(sys => m >= sys.premiere && m < sys.derniere);
    if (s >= 0) plages[s].push([debutLiaisons + k, debutLiaisons + k + 1]);
  });

  const gravesSystemes: SystemeGrave[] = systemes.map((sys, s) => ({
    premiere: sys.premiere,
    derniere: sys.derniere,
    y: margeHaut + s * (hauteurSysteme + ECART_SYSTEMES),
    hauteur: hauteurSysteme,
    plages: plages[s]
  }));

  return { largeur, hauteur, primitives: prims, notes, zones, systemes: gravesSystemes };
}

/**
 * Largeur de la plus large tête de système de la partition : ce qu'une mise en page doit réserver
 * avant la musique pour que tous les systèmes s'alignent (clés, armure, chiffrage).
 */
export function teteMaximale(p: Partition): number {
  return Math.max(...contextes(p).map(largeurTeteSysteme));
}

// ---------------------------------------------------------------- Tête de système

/** Clé posée sur la ligne qu'elle nomme, quelle que soit la police. */
function graverCle(prims: Primitive[], x: number, yHaut: number, cle: Cle, facteur = 1): void {
  const g = GLYPHE_CLE[cle];
  const y = yHaut + g.ligne * INTERLIGNE;
  prims.push({
    k: 'texte', x, y, t: g.t, c: 'glyphe', taille: HAUTEUR_PORTEE * facteur,
    cadre: cadreDe(g.cle, y, facteur)
  });
}

/** Une clé gravée en cours de morceau s'écrit plus petite qu'en tête de système. */
const CLE_CHANGEMENT = 0.75;

/** Une suite d'altérations à des places données, comme une armure. */
function graverAlterations(prims: Primitive[], x: number, yHaut: number, cle: Cle,
  places: PlaceArmure[], alt: '#' | 'b' | 'n'): number {
  places.forEach((place, i) => {
    const yh = yNote(yHaut, cle, rangDiatonique(place));
    const g = glypheAlteration(alt);
    prims.push({
      k: 'texte', x: x + i * PAS_ARMURE, y: yh + (alt === 'b' ? 4 : 5), t: g.t, c: 'glyphe', taille: 22,
      cadre: cadreDe(g.cle, yh)
    });
  });
  return places.length * PAS_ARMURE;
}

/** Places d'une armure sur une portée donnée. */
function placesArmure(arm: Armure, cle: Cle): PlaceArmure[] {
  const table = arm.alt === '#' ? ARMURE_DIESES[cle] : ARMURE_BEMOLS[cle];
  return arm.lettres.map((_, i) => table[i]);
}

/** Places des bécarres qui annulent l'ancienne armure : celles qu'occupaient ses altérations. */
function placesAnnulation(avant: Armure, apres: Armure, cle: Cle): PlaceArmure[] {
  const table = avant.alt === '#' ? ARMURE_DIESES[cle] : ARMURE_BEMOLS[cle];
  const lettres = annulations(avant, apres);
  return lettres.map(l => table[avant.lettres.indexOf(l)]).filter(Boolean);
}

/** Chiffrage : deux chiffres empilés, ou le signe alla breve pour 2/2. */
function graverChiffrage(prims: Primitive[], x: number, y: number, ch: Chiffrage): number {
  if (ch.num === 2 && ch.den === 2) {
    prims.push({
      k: 'texte', x, y: y + 28, t: GLYPHES.allaBreve, c: 'glyphe', taille: HAUTEUR_PORTEE,
      cadre: cadreDe('allaBreve', y + 20)
    });
    return L_CHIFFRAGE_CHG;
  }
  // Chaque chiffre occupe deux interlignes : le numérateur la moitié haute, le dénominateur la basse.
  prims.push({
    k: 'texte', x, y: y + 17, t: String(ch.num), c: 'chiffrage', taille: 24,
    cadre: { haut: y + 0.5, bas: y + 19.5 }
  });
  prims.push({
    k: 'texte', x, y: y + 38, t: String(ch.den), c: 'chiffrage', taille: 24,
    cadre: { haut: y + 20.5, bas: y + 39.5 }
  });
  return L_CHIFFRAGE_CHG;
}

function graverTeteSysteme(prims: Primitive[], x: number, yHaut: number, a: Attributs,
  portees: Main[]): void {
  const arm = armure(a.tonalite);
  for (const main of portees) {
    const y = yHaut + (main === portees[0] ? 0 : ECART_PORTEES);
    const cle = a.cles[main];
    graverCle(prims, x + 8, y, cle);
    // Armure : après la clé, avant le chiffrage, dans l'ordre canonique.
    graverAlterations(prims, x + 40, y, cle, placesArmure(arm, cle), arm.alt);
    graverChiffrage(prims, x + 44 + arm.lettres.length * PAS_ARMURE, y, a.chiffrage);
  }
}

/**
 * Changement d'attributs au fil du morceau : clé, puis bécarres d'annulation et nouvelle armure,
 * puis chiffrage — l'ordre de la gravure classique, le même qu'en tête de système.
 *
 * La clé y est gravée plus petite qu'en tête de système, comme le veut l'usage.
 */
function graverChangement(prims: Primitive[], x: number, yHaut: number, main: Main,
  avant: Attributs, apres: Attributs, chg: ChangementAttributs): void {
  const cleApres = apres.cles[main];
  let dx = x;
  if (chg.cles?.[main]) {
    graverCle(prims, dx, yHaut, cleApres, CLE_CHANGEMENT);
    dx += L_CLE_CHG;
  }
  if (chg.tonalite) {
    const a = armure(avant.tonalite);
    const b = armure(apres.tonalite);
    // Les bécarres s'écrivent aux places qu'occupaient les altérations annulées, lues dans la
    // clé qui vient d'être posée : à cet endroit de la portée, c'est elle qui fait loi.
    dx += graverAlterations(prims, dx, yHaut, cleApres, placesAnnulation(a, b, cleApres), 'n');
    dx += graverAlterations(prims, dx, yHaut, cleApres, placesArmure(b, cleApres), b.alt);
    dx += 4;
  }
  if (chg.chiffrage) {
    dx += graverChiffrage(prims, dx, yHaut, apres.chiffrage);
  }
}

/** Les deux points d'une barre de reprise, dans les interlignes de part et d'autre de la ligne médiane. */
function pointsReprise(prims: Primitive[], x: number, yHaut: number): void {
  prims.push({ k: 'point', x, y: yHaut + INTERLIGNE * 1.5, c: 'point-reprise' });
  prims.push({ k: 'point', x, y: yHaut + INTERLIGNE * 2.5, c: 'point-reprise' });
}

/**
 * Barre `|:` à gauche d'une mesure : grasse puis fine, les deux points tournés vers la musique.
 * `x` est le bord gauche de la mesure ; la barre occupe `L_REPRISE_OUVRE` px vers la droite.
 */
function graverRepriseOuvre(prims: Primitive[], x: number, yHaut: number): void {
  const bas = yHaut + HAUTEUR_PORTEE;
  prims.push({ k: 'ligne', x1: x + 2, y1: yHaut, x2: x + 2, y2: bas, c: 'barre-reprise', ep: EP_BARRE_GRASSE });
  prims.push({ k: 'ligne', x1: x + 7, y1: yHaut, x2: x + 7, y2: bas, c: 'barre' });
  pointsReprise(prims, x + 12, yHaut);
}

/**
 * Barre `:|` à droite d'une mesure : les points d'abord, puis fine et grasse.
 * `xBarre` est le bord droit de la mesure, où tomberait la barre ordinaire.
 */
function graverRepriseFerme(prims: Primitive[], xBarre: number, yHaut: number): void {
  const bas = yHaut + HAUTEUR_PORTEE;
  pointsReprise(prims, xBarre - 12, yHaut);
  prims.push({ k: 'ligne', x1: xBarre - 7, y1: yHaut, x2: xBarre - 7, y2: bas, c: 'barre' });
  prims.push({ k: 'ligne', x1: xBarre - 2, y1: yHaut, x2: xBarre - 2, y2: bas, c: 'barre-reprise', ep: EP_BARRE_GRASSE });
}

/** Texte d'un crochet de volta : « 1. », « 2.3. ». */
function texteVolta(v: Volta): string {
  return [...v.numeros].sort((a, b) => a - b).map(n => `${n}.`).join('');
}

/**
 * Crochet de volta au-dessus de la portée du haut : un trait horizontal, un retour vers le bas
 * à l'ouverture, un autre à la fermeture — et rien aux extrémités où le crochet se poursuit sur
 * le système suivant.
 */
function graverVolta(prims: Primitive[], x0: number, x1: number, yHautSysteme: number,
  v: Volta, ouvre: boolean, ferme: boolean): void {
  const y = yHautSysteme - HAUT_VOLTA;
  const h = 9;
  let d = ouvre ? `M ${x0} ${y + h} L ${x0} ${y} L ${x1} ${y}` : `M ${x0} ${y} L ${x1} ${y}`;
  if (ferme) d += ` L ${x1} ${y + h}`;
  prims.push({ k: 'chemin', d, c: 'volta' });
  if (ouvre) {
    prims.push({ k: 'texte', x: x0 + 5, y: y + 11, t: texteVolta(v), c: 'volta', taille: 11 });
  }
}

/** Accolade des deux portées, dessinée (pas de glyphe). */
function accolade(x: number, y1: number, y2: number): string {
  const h = y2 - y1;
  const m = y1 + h / 2;
  return `M ${x + 7} ${y1} C ${x - 3} ${y1 + h * 0.14}, ${x + 6} ${m - h * 0.1}, ${x} ${m}`
    + ` C ${x + 6} ${m + h * 0.1}, ${x - 3} ${y2 - h * 0.14}, ${x + 7} ${y2}`;
}

// ---------------------------------------------------------------- Mesures

interface ContexteMesure {
  partition: Partition;
  mesure: Mesure;
  index: number;
  main: Main;
  x: number;
  largeur: number;
  /** Place prise à gauche de la musique : barre `|:` puis bloc de changement. */
  tete: number;
  /** Place prise à droite par une barre `:|`. */
  queue: number;
  yHaut: number;
  /** Attributs en vigueur à cette mesure : armure, chiffrage et clés. */
  attributs: Attributs;
  o: OptionsGravure;
  systeme: number;
  yHauts: Partial<Record<Main, number>>;
}

function yNote(yHaut: number, cle: Cle, rang: number): number {
  return yHaut + (RANG_HAUT[cle] - rang) * PAS;
}

function graverMesure(prims: Primitive[], notes: NotePlacee[], zones: ZonePortee[], liaisons: Attente[],
  c: ContexteMesure): void {
  const { mesure, main, x, largeur, yHaut } = c;
  const cle = c.attributs.cles[main];
  // Reprise et bloc de changement mangent les bords de la mesure : la musique tient entre les deux.
  const xContenu = x + c.tete + PAD_MESURE;
  const wContenu = largeur - c.tete - c.queue - PAD_MESURE - PAD_FIN;
  const tics = ticsChiffrage(c.attributs.chiffrage);
  // Seule la première mesure peut être une levée, et seul l'appelant sait si c'en est une.
  const decalageTic = c.index === 0 ? Math.max(0, Math.min(tics, c.o.decalageLevee ?? 0)) : 0;

  zones.push({
    mesure: c.index, main, x, y: yHaut - 26, w: largeur, h: HAUTEUR_PORTEE + 52,
    yHaut, rangHaut: RANG_HAUT[cle], xContenu, wContenu, decalageTic
  });

  const voix = mesure.voix.filter(v => v.main === main && v.evenements.some(e => !e.cache));
  const deuxVoix = voix.length > 1;

  for (const v of voix) {
    graverVoix(prims, notes, liaisons, { ...c, xContenu, wContenu, tics, decalageTic, deuxVoix }, v);
  }
}

interface ContexteVoix extends ContexteMesure {
  xContenu: number;
  wContenu: number;
  tics: number;
  decalageTic: number;
  deuxVoix: boolean;
}

/** Un évènement placé : son axe horizontal et ses têtes, secondes décalées comprises. */
interface Membre {
  e: Evenement;
  x: number;
  /** Portée où l'évènement est dessiné, et y de sa ligne du haut. */
  portee: Main;
  yH: number;
  tetes: Tete[];
  yHautTete: number;
  yBasTete: number;
}

function graverVoix(prims: Primitive[], notes: NotePlacee[], liaisons: Attente[], c: ContexteVoix, v: Voix): void {
  const { xContenu, wContenu, tics, decalageTic, yHaut, main, deuxVoix, o } = c;
  const positions = debuts(v);
  const xDe = (t: number) => xContenu + ((t + decalageTic) / tics) * wContenu;

  /** Portée où l'évènement est dessiné : la sienne, ou l'autre si la voix y descend (et qu'elle est affichée). */
  const cible = (e: Evenement): Main => e.portee && c.yHauts[e.portee] !== undefined ? e.portee : main;
  const yHautDe = (m: Main) => c.yHauts[m] ?? yHaut;
  /** Clé en vigueur sur une portée : une note dessinée sur l'autre portée se lit dans sa clé à elle. */
  const cleDe = (m: Main) => c.attributs.cles[m];

  // Direction des hampes : imposée quand deux voix partagent la portée, sinon dictée par la hauteur
  // (en y, pour tenir compte des notes dessinées sur l'autre portée).
  const ysMoyens = v.evenements.filter(e => !estSilence(e)).map(e => {
    const m = cible(e);
    return moyenne(e.hauteurs.map(h => yNote(yHautDe(m), cleDe(m), rangDiatonique(h))));
  });
  const versLeHaut = deuxVoix ? v.numero === 1 : moyenne(ysMoyens) >= yHaut + INTERLIGNE * 2;

  const groupes = grouper(v, c.attributs.chiffrage);

  groupes.forEach(g => {
    const membres: Membre[] = g.indices.map(i => {
      const e = v.evenements[i];
      const portee = cible(e);
      const yH = yHautDe(portee);
      const tetes = placerTetes(e, yH, cleDe(portee), versLeHaut);
      const ys = tetes.map(t => t.y);
      return {
        e, x: xDe(positions[i]), tetes, portee, yH,
        yHautTete: ys.length ? Math.min(...ys) : yH + INTERLIGNE * 2,
        yBasTete: ys.length ? Math.max(...ys) : yH + INTERLIGNE * 2
      };
    });

    // Ligature : tous les membres partagent une barre, en pente, où s'arrêtent leurs hampes.
    const ligature = g.indices.length > 1
      && membres.every(m => !estSilence(m.e) && crochets(m.e.figure) > 0);
    // Ligature « coudée » : quand un groupe a des têtes sur les deux portées, la barre passe entre
    // elles, à plat ; les têtes du haut y descendent, celles du bas y montent (arpège de la Sonate).
    const yH1 = c.yHauts.droite, yH2 = c.yHauts.gauche;
    const coudee = ligature && yH1 !== undefined && yH2 !== undefined
      && membres.some(m => m.portee === 'droite') && membres.some(m => m.portee === 'gauche');
    const yEntre = coudee ? (yH1! + HAUTEUR_PORTEE + yH2!) / 2 - EP_LIGATURE / 2 : 0;
    /** Sens de la hampe de chaque membre : vers le haut si sa tête est sous la barre coudée. */
    const monte = (m: Membre) => coudee ? m.yHautTete > yEntre : versLeHaut;
    const xHampe = (m: Membre) => m.x + (monte(m) ? 6.2 : -6.2);
    const barre = ligature && !coudee ? calculerBarre(membres, versLeHaut) : null;
    const yBarre = (x: number) => coudee ? yEntre : barre ? barre.y0 + barre.pente * (x - barre.x0) : 0;

    membres.forEach(m => {
      const e = m.e;
      if (estSilence(e)) {
        if (e.cache) return; // silence de remplissage : il compte, il ne se voit pas
        graverSilence(prims, m.x, m.yH, e.figure);
        pointsDe(prims, e, m.x + 10, m.yH + INTERLIGNE * 2 - 1);
        return;
      }
      const classe: Classe = deuxVoix && v.numero === 2 ? 'tete-v2' : 'tete';
      const creuse = e.figure === 'ronde' || e.figure === 'blanche';

      // Altérations : une colonne juste à gauche du bloc de têtes — au-delà de la tête la plus à
      // gauche, qu'une seconde peut décaler, sans quoi l'altération tomberait *sur* cette tête.
      // Deux altérations qui se chevauchent verticalement se répartissent en colonnes vers la gauche.
      const alterees = m.tetes.filter(t => t.alt);
      if (alterees.length) {
        const xColonne = m.x + Math.min(0, ...m.tetes.map(t => t.dx)) - 6.6 - ECART_ALTERATIONS;
        const pas = Math.max(...alterees.map(t => LARGEUR_ALTERATION[glypheAlteration(t.alt).cle] ?? 9))
          + ECART_ALTERATIONS;
        const colonnes: { x: number; bas: number }[] = [];
        // De l'aiguë vers la grave : la plus haute prend la colonne au contact des têtes.
        for (let i = alterees.length - 1; i >= 0; i--) {
          const t = alterees[i];
          const g = glypheAlteration(t.alt);
          const cadre = cadreDe(g.cle, t.y);
          // Alignée à droite : si la police la dessine plus large, elle s'écarte vers la gauche.
          let col = colonnes.find(c => cadre.haut > c.bas);
          if (!col) {
            col = { x: xColonne - colonnes.length * pas, bas: cadre.bas };
            colonnes.push(col);
          }
          col.bas = cadre.bas;
          prims.push({
            k: 'texte', x: col.x, y: t.y + 5, taille: 20, c: 'glyphe',
            t: g.t, ancre: 'end', cadre
          });
        }
      }

      m.tetes.forEach(t => {
        const x = m.x + t.dx;
        lignesSupplementaires(prims, x, m.yH, cleDe(m.portee), t.rang);
        prims.push({ k: 'tete', x, y: t.y, creuse, c: classe });
        notes.push({ id: e.id, note: t.note, x, y: t.y, mesure: c.index, main: m.portee, voix: v.numero, rang: t.rang });
        if (e.liee) {
          // La tête qui referme la liaison est la suivante de même hauteur : on la retrouve
          // après coup dans `notes`, une fois toute la partition gravée.
          liaisons.push({ cle: cleLiaison(main, v.numero, t.rang), depuis: notes.length - 1, versLeHaut });
        }
      });

      // Hampe, crochet ou ligature : une seule pour tout l'accord, du bas des têtes au sommet.
      if (e.figure !== 'ronde') {
        const haut = monte(m);
        const xh = m.x + (haut ? 6.2 : -6.2);
        const y1 = haut ? m.yBasTete : m.yHautTete;
        // Sous une barre coudée, une hampe qui descend s'arrête au bord supérieur de la barre.
        const y2 = ligature ? yBarre(xh) + (coudee && !haut ? 0 : coudee ? EP_LIGATURE : 0)
          : (haut ? m.yHautTete - HAMPE : m.yBasTete + HAMPE);
        prims.push({ k: 'ligne', x1: xh, y1, x2: xh, y2, c: 'hampe' });
        if (!ligature) {
          for (let i = 0; i < crochets(e.figure); i++) {
            prims.push({
              k: 'chemin', c: 'hampe', plein: true,
              d: crochetPath(xh, y2 + (versLeHaut ? i * ECART_LIGATURES : -i * ECART_LIGATURES), versLeHaut)
            });
          }
        }
      }

      // Points de prolongation : à droite de la tête la plus à droite, un par tête.
      const xPoint = m.x + Math.max(...m.tetes.map(t => t.dx)) + 11;
      m.tetes.forEach(t => pointsDe(prims, e, xPoint, t.y + (estSurLigne(t.rang, cleDe(m.portee)) ? -PAS : 0)));

      if (o.doigtes && e.doigte) {
        prims.push({
          k: 'texte', x: m.x, y: versLeHaut || main === 'gauche' ? yHaut - 12 : yHaut + HAUTEUR_PORTEE + 22,
          t: String(e.doigte), c: 'doigte', taille: 11, ancre: 'middle'
        });
      }
      const principale = m.tetes[m.tetes.length - 1];
      if (o.noms && o.nomDeNote) {
        prims.push({
          k: 'texte', x: m.x, y: yHaut + HAUTEUR_PORTEE + (main === 'droite' ? 20 : 34),
          t: o.nomDeNote(principale.hauteur), c: 'nom', taille: 10, ancre: 'middle'
        });
      }
      if (o.degres && o.degreDeNote) {
        prims.push({
          k: 'texte', x: m.x, y: yHaut + HAUTEUR_PORTEE + (main === 'droite' ? 32 : 46),
          t: o.degreDeNote(principale.hauteur), c: 'degre', taille: 10, ancre: 'middle'
        });
      }
    });

    if (ligature) {
      const x1 = coudee ? xHampe(membres[0]) : membres[0].x + (versLeHaut ? 6.2 : -6.2);
      const x2 = coudee ? xHampe(membres[membres.length - 1]) : membres[membres.length - 1].x + (versLeHaut ? 6.2 : -6.2);
      const nb = Math.max(...membres.map(m => crochets(m.e.figure)));
      for (let i = 0; i < nb; i++) {
        const d = versLeHaut ? i * ECART_LIGATURES : -i * ECART_LIGATURES;
        const ya = yBarre(x1) + d;
        const yb = yBarre(x2) + d;
        prims.push({
          k: 'chemin', c: 'ligature', plein: true,
          d: `M ${x1} ${ya} L ${x2} ${yb} L ${x2} ${yb + EP_LIGATURE} L ${x1} ${ya + EP_LIGATURE} Z`
        });
      }
    }

    // Chiffre du n-olet, au-dessus du groupe (hampes hautes) ou au-dessous.
    if (g.nolet) {
      const x = (membres[0].x + membres[membres.length - 1].x) / 2;
      const y = ligature
        ? yBarre(x) + (coudee ? -5 : versLeHaut ? -8 : 20)
        : (versLeHaut ? Math.min(...membres.map(m => m.yHautTete)) - HAMPE - 8
          : Math.max(...membres.map(m => m.yBasTete)) + HAMPE + 18);
      prims.push({ k: 'texte', x, y, t: String(g.nolet.n), c: 'nolet', taille: 11, ancre: 'middle' });
      if (!ligature) {
        // Un groupe réduit à une place (un triolet dont les deux autres notes ne sont pas encore
        // écrites) reçoit tout de même un crochet, sans quoi rien ne dirait que c'est un n-olet.
        const seul = membres.length === 1;
        const x1 = membres[0].x - (seul ? 8 : 0), x2 = membres[membres.length - 1].x + (seul ? 8 : 0);
        const yc = y + (versLeHaut ? 4 : -10);
        prims.push({
          k: 'chemin', c: 'nolet',
          d: `M ${x1} ${yc + (versLeHaut ? 6 : -6)} L ${x1} ${yc} L ${x2} ${yc} L ${x2} ${yc + (versLeHaut ? 6 : -6)}`
        });
      }
    }
  });
}

/**
 * Barre de ligature : elle suit la pente du groupe, bornée, puis est décalée jusqu'à ce que
 * la hampe la plus courte tienne encore debout. Une barre plate sur un grand arpège donnerait
 * des hampes démesurées (main gauche du Canon, par exemple).
 */
function calculerBarre(membres: Membre[], versLeHaut: boolean): { x0: number; y0: number; pente: number } {
  const dx = versLeHaut ? 6.2 : -6.2;
  const xs = membres.map(m => m.x + dx);
  const exts = membres.map(m => versLeHaut ? m.yHautTete : m.yBasTete);
  const x0 = xs[0];
  const largeur = xs[xs.length - 1] - x0;
  const pente = largeur === 0 ? 0
    : Math.max(-PENTE_MAX, Math.min(PENTE_MAX, (exts[exts.length - 1] - exts[0]) / largeur));

  // Hauteur de la barre : la hampe extrême mesure HAMPE, aucune ne descend sous HAMPE_MIN.
  const candidats = exts.map((y, i) => y + (versLeHaut ? -HAMPE : HAMPE) - pente * (xs[i] - x0));
  const y0 = versLeHaut ? Math.min(...candidats) : Math.max(...candidats);
  const courtes = exts.map((y, i) => Math.abs(y - (y0 + pente * (xs[i] - x0))));
  const manque = Math.max(0, HAMPE_MIN - Math.min(...courtes));
  return { x0, y0: y0 + (versLeHaut ? -manque : manque), pente };
}

/**
 * Place les têtes d'un accord. Deux notes séparées d'un degré ne peuvent pas tenir sur le même axe :
 * la seconde passe de l'autre côté de la hampe.
 */
function placerTetes(e: Evenement, yHaut: number, cle: Cle, versLeHaut: boolean): Tete[] {
  // On part de la tête accrochée à la hampe (la plus basse si la hampe monte) vers l'autre bout.
  const ordre = versLeHaut ? e.hauteurs : [...e.hauteurs].reverse();
  const res: Tete[] = [];
  let decale = false;
  ordre.forEach((h, i) => {
    const rang = rangDiatonique(h);
    const precedent = res.length ? res[res.length - 1].rang : null;
    decale = precedent !== null && Math.abs(rang - precedent) === 1 ? !decale : false;
    res.push({
      rang,
      y: yNote(yHaut, cle, rang),
      dx: decale ? (versLeHaut ? LARGEUR_TETE : -LARGEUR_TETE) : 0,
      alt: h.alt,
      hauteur: h,
      note: versLeHaut ? i : e.hauteurs.length - 1 - i
    });
  });
  return res.sort((a, b) => a.rang - b.rang); // rendues de la plus grave à la plus aiguë
}

function moyenne(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

/** Une tête posée sur une ligne : le point de prolongation monte d'un demi-interligne. */
function estSurLigne(rang: number, cle: Cle): boolean {
  return (RANG_HAUT[cle] - rang) % 2 === 0;
}

function pointsDe(prims: Primitive[], e: Evenement, x: number, y: number): void {
  for (let i = 0; i < (e.points ?? 0); i++) {
    prims.push({ k: 'point', x: x + i * 5, y, c: 'tete' });
  }
}

/** Lignes supplémentaires, tous les interlignes, au-dessus ou au-dessous de la portée. */
function lignesSupplementaires(prims: Primitive[], x: number, yHaut: number, cle: Cle, rang: number): void {
  const haut = RANG_HAUT[cle];
  const bas = haut - 8;
  for (let r = haut + 2; r <= rang; r += 2) {
    const y = yNote(yHaut, cle, r);
    prims.push({ k: 'ligne', x1: x - 10, y1: y, x2: x + 10, y2: y, c: 'supplementaire' });
  }
  for (let r = bas - 2; r >= rang; r -= 2) {
    const y = yNote(yHaut, cle, r);
    prims.push({ k: 'ligne', x1: x - 10, y1: y, x2: x + 10, y2: y, c: 'supplementaire' });
  }
}

/** Silences, dessinés : pavé suspendu ou posé, zigzag de la noire, hampe à boules des croches. */
function graverSilence(prims: Primitive[], x: number, yHaut: number, figure: Figure): void {
  const l2 = yHaut + INTERLIGNE;      // 2ᵉ ligne depuis le haut
  const l3 = yHaut + INTERLIGNE * 2;  // ligne médiane
  switch (figure) {
    case 'ronde':
      prims.push({ k: 'chemin', d: `M ${x - 6} ${l2} L ${x + 6} ${l2} L ${x + 6} ${l2 + 5} L ${x - 6} ${l2 + 5} Z`, c: 'silence', plein: true });
      break;
    case 'blanche':
      prims.push({ k: 'chemin', d: `M ${x - 6} ${l3 - 5} L ${x + 6} ${l3 - 5} L ${x + 6} ${l3} L ${x - 6} ${l3} Z`, c: 'silence', plein: true });
      break;
    case 'noire':
      prims.push({ k: 'chemin', d: `M ${x - 3} ${l3 - 12} L ${x + 3} ${l3 - 5} L ${x - 3} ${l3 + 2} L ${x + 4} ${l3 + 9} L ${x - 3} ${l3 + 6}`, c: 'silence', ep: 2.4 });
      break;
    default: {
      const n = figure === 'croche' ? 1 : 2;
      prims.push({ k: 'ligne', x1: x + 4, y1: l3 - 10, x2: x - 3, y2: l3 + 10, c: 'silence', ep: 1.8 });
      for (let i = 0; i < n; i++) {
        prims.push({ k: 'point', x: x + 4 - i * 3.5, y: l3 - 10 + i * 9, c: 'silence' });
      }
    }
  }
}

// ---------------------------------------------------------------- Liaisons de prolongation

interface Attente {
  cle: string;
  /** Index, dans `notes`, de la tête qui ouvre la liaison. */
  depuis: number;
  versLeHaut: boolean;
}

function cleLiaison(main: Main, voix: NumVoix, rang: number): string {
  return `${main}:${voix}:${rang}`;
}

/**
 * Referme chaque liaison sur la tête suivante de même hauteur, même main et même voix.
 * Les têtes sont poussées dans l'ordre de gravure, donc la suivante est la première qui vient après.
 *
 * Rend, pour chaque primitive poussée et dans le même ordre, la **mesure** de la tête qu'elle
 * touche : la mise en page s'en sert pour rattacher l'arc à son système.
 */
function graverLiaisons(prims: Primitive[], attentes: Attente[], notes: NotePlacee[]): number[] {
  const mesures: number[] = [];
  // Têtes rangées par hauteur, main et voix, dans l'ordre de gravure (donc dans l'ordre du temps).
  const parCle = new Map<string, number[]>();
  notes.forEach((n, i) => {
    const cle = cleLiaison(n.main, n.voix, n.rang);
    const l = parCle.get(cle) ?? [];
    l.push(i);
    parCle.set(cle, l);
  });

  attentes.forEach(a => {
    const suite = parCle.get(a.cle)?.find(i => i > a.depuis);
    const d = notes[a.depuis];
    const f = suite === undefined ? null : notes[suite];
    // Une liaison qui franchit un changement de système est coupée en deux moitiés.
    if (f && f.y === d.y && f.x > d.x) {
      prims.push({ k: 'chemin', d: arcLiaison(d.x, d.y, f.x, f.y, a.versLeHaut), c: 'liaison' });
      mesures.push(d.mesure);
    } else {
      prims.push({ k: 'chemin', d: arcLiaison(d.x, d.y, d.x + 22, d.y, a.versLeHaut), c: 'liaison' });
      mesures.push(d.mesure);
      if (f) {
        prims.push({ k: 'chemin', d: arcLiaison(f.x - 22, f.y, f.x, f.y, a.versLeHaut), c: 'liaison' });
        mesures.push(f.mesure);
      }
    }
  });
  return mesures;
}

function arcLiaison(x1: number, y1: number, x2: number, y2: number, versLeHaut: boolean): string {
  // La liaison se courbe du côté opposé à la hampe.
  const sens = versLeHaut ? 1 : -1;
  const y = (y1 + y2) / 2 + sens * 7;
  return `M ${x1 + 8} ${y1 + sens * 5} Q ${(x1 + x2) / 2} ${y + sens * 6} ${x2 - 8} ${y2 + sens * 5}`;
}

// ---------------------------------------------------------------- Groupement

interface Groupe {
  indices: number[];
  nolet?: { n: number; dans: number };
}

/**
 * Groupement par temps : les croches et doubles d'un même temps sont ligaturées,
 * et un n-olet forme toujours un groupe à lui seul (ligature + chiffre).
 *
 * Un **silence de n-olet** reste dans son groupe : c'est ce qui permet de voir un triolet dès sa
 * première note posée, crochet et chiffre couvrant les trois places (les deux autres étant encore
 * des silences). Le groupe perd alors sa ligature — on ne ligature pas un silence — et reçoit le
 * crochet, ce qui est la gravure classique d'un n-olet incomplet.
 */
export function grouper(v: Voix, ch: Chiffrage): Groupe[] {
  const parTemps = ticsChiffrage(ch) / ch.num;
  const positions = debuts(v);
  const res: Groupe[] = [];
  let courant: Groupe | null = null;

  v.evenements.forEach((e, i) => {
    const t = positions[i];
    const temps = Math.floor(t / parTemps);
    const ligaturable = !estSilence(e) && crochets(e.figure) > 0;
    const cleNolet = e.nolet ? `${e.nolet.n}/${e.nolet.dans}` : '';
    const cleCourante = courant?.nolet ? `${courant.nolet.n}/${courant.nolet.dans}` : '';
    /** Un silence de n-olet tient une place du groupe ; un silence de remplissage, jamais. */
    const dansNolet = !!e.nolet && !e.cache && cleCourante === cleNolet;
    const memeGroupe = courant
      && (ligaturable || dansNolet)
      && !(courant.nolet && courant.indices.length >= courant.nolet.n)
      && Math.floor(positions[courant.indices[courant.indices.length - 1]] / parTemps) === temps
      && cleCourante === cleNolet;

    if (memeGroupe && courant) {
      courant.indices.push(i);
    } else {
      courant = { indices: [i], nolet: e.cache ? undefined : e.nolet };
      res.push(courant);
    }
    if (!ligaturable && !dansNolet && !(e.nolet && !e.cache)) courant = null;
  });

  return res;
}

function crochetPath(x: number, y: number, versLeHaut: boolean): string {
  const s = versLeHaut ? 1 : -1;
  return `M ${x} ${y} c 6 ${3 * s} 9 ${7 * s} 8 ${13 * s} c 3 ${-6 * s} 1 ${-10 * s} -8 ${-6 * s} Z`;
}

// ---------------------------------------------------------------- Aide à la saisie

/** Degré de la portée sous le pointeur (arrondi au demi-interligne). */
export function rangSousPointeur(z: ZonePortee, y: number): number {
  return z.rangHaut - Math.round((y - z.yHaut) / PAS);
}

/**
 * Date d'attaque sous le pointeur, ramenée sur la grille d'aimantation. C'est elle qui remplace
 * l'ancien « rang de l'évènement devant lequel insérer » : on pose une note *quand* on veut dans
 * la mesure, pas seulement à la suite de la précédente.
 */
export function ticSousPointeur(z: ZonePortee, x: number, ch: Chiffrage, g: Grille, unite = 0): number {
  const total = ticsChiffrage(ch);
  const brut = (x - z.xContenu) / z.wContenu * total - (z.decalageTic ?? 0);
  return aimanter(Math.max(0, brut), ch, g, unite);
}

/** x d'une date d'attaque dans la mesure (aperçu de pose, traits de grille). */
export function xDuTic(z: ZonePortee, tic: number, ch: Chiffrage): number {
  const total = ticsChiffrage(ch);
  const place = (tic + (z.decalageTic ?? 0)) / total;
  return z.xContenu + Math.max(0, Math.min(1, place)) * z.wContenu;
}

/** x des traits de grille d'une mesure, pour l'aide visuelle au survol. */
export function xGrille(z: ZonePortee, ch: Chiffrage, g: Grille, unite = 0): number[] {
  const total = ticsChiffrage(ch);
  // Dans une levée, les divisions qui tomberaient après la barre n'existent pas.
  return ticsGrille(ch, g, unite)
    .filter(t => t + (z.decalageTic ?? 0) <= total)
    .map(t => xDuTic(z, t, ch));
}

/** y d'un degré dans une zone de portée (aperçu d'insertion, dessiné par le composant). */
export function yDuRang(z: ZonePortee, rang: number): number {
  return z.yHaut + (z.rangHaut - rang) * PAS;
}

/** Lignes supplémentaires d'un degré donné, pour l'aperçu d'insertion. */
export function yLignesSupplementaires(z: ZonePortee, rang: number): number[] {
  const res: number[] = [];
  for (let r = z.rangHaut + 2; r <= rang; r += 2) res.push(yDuRang(z, r));
  for (let r = z.rangHaut - 10; r >= rang; r -= 2) res.push(yDuRang(z, r));
  return res;
}

/** Altération réellement entendue à l'affichage (armure comprise), pour le panneau d'analyse. */
export function altAffichee(h: Hauteur, arm: Armure): Alt {
  return h.alt ?? altArmure(arm, h.lettre);
}
