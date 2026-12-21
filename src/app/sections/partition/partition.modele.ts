/**
 * Partition : modèle interne du site (aucune dépendance Angular).
 * C'est lui qui sert à l'affichage, à l'audio et à l'IndexedDB ; MusicXML n'est qu'un format
 * d'échange aux deux extrémités (voir musicxml.import.ts / musicxml.export.ts).
 *
 * Les hauteurs sont écrites en lettres anglaises (A–G), comme dans `models/solfege.ts` ;
 * l'affichage passe par `music/note-names.ts`, dans la langue du site.
 */

export type Lettre = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
/**
 * Altération écrite sur la note : dièse, bémol, bécarre, double dièse (`x`), double bémol (`bb`),
 * ou rien (la note suit l'armure et les altérations déjà posées dans la mesure).
 */
export type Alt = '#' | 'b' | 'n' | 'x' | 'bb' | null;
export const ALTERATIONS: Exclude<Alt, null>[] = ['#', 'b', 'n', 'x', 'bb'];
export type Figure = 'ronde' | 'blanche' | 'noire' | 'croche' | 'double';
export type Main = 'droite' | 'gauche';
export type NumVoix = 1 | 2;
export type Mode = 'majeur' | 'mineur';
/**
 * Clé portée par une portée. `ut` est dans le type pour que les changements de clé n'aient pas à
 * être réécrits le jour où l'alto et le ténor arrivent ; la gravure et l'édition ne proposent
 * aujourd'hui que `sol` et `fa`.
 */
export type Cle = 'sol' | 'fa' | 'ut';

export const LETTRES: Lettre[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
export const FIGURES: Figure[] = ['ronde', 'blanche', 'noire', 'croche', 'double'];
export const MAINS: Main[] = ['droite', 'gauche'];
export const CLES: Cle[] = ['sol', 'fa', 'ut'];
/** Clés gravées et proposées à l'édition pour l'instant. */
export const CLES_GRAVEES: Cle[] = ['sol', 'fa'];
/** La grande portée du piano : sol à la main droite, fa à la main gauche. */
export const CLES_PAR_DEFAUT: Record<Main, Cle> = { droite: 'sol', gauche: 'fa' };

/** Unité de durée interne : la noire vaut 24 tics, ce qui garde les triolets de croches entiers (8). */
export const TICS_NOIRE = 24;
export const TICS_RONDE = TICS_NOIRE * 4;

const TICS: Record<Figure, number> = {
  ronde: TICS_RONDE,
  blanche: TICS_RONDE / 2,
  noire: TICS_NOIRE,
  croche: TICS_NOIRE / 2,
  double: TICS_NOIRE / 4
};

/** Nombre de crochets (ou de ligatures) de la figure. */
const CROCHETS: Record<Figure, number> = { ronde: 0, blanche: 0, noire: 0, croche: 1, double: 2 };

const DEMI_TONS: Record<Lettre, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const DECALAGE_ALT: Record<Exclude<Alt, null>, number> = { '#': 1, b: -1, n: 0, x: 2, bb: -2 };

/** Altération écrite correspondant à un décalage en demi-tons (−2 … +2). */
export function altDeDecalage(d: number): Exclude<Alt, null> {
  return d === 2 ? 'x' : d === 1 ? '#' : d === -1 ? 'b' : d === -2 ? 'bb' : 'n';
}

/** Ordre canonique des altérations à l'armure. */
export const ORDRE_DIESES: Lettre[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
export const ORDRE_BEMOLS: Lettre[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

export interface Hauteur {
  lettre: Lettre;
  /** Altération *écrite* : `null` = la note suit l'armure, `'n'` = bécarre explicite. */
  alt: Alt;
  /** Octave à l'anglaise : le do central (MIDI 60) est en octave 4. */
  octave: number;
}

export interface Nolet {
  /** `n` notes dans le temps de `dans` (triolet : 3 dans 2). */
  n: number;
  dans: number;
}

export interface Evenement {
  /** Identifiant stable, utilisé par la sélection et le rendu (`track`). */
  id: string;
  /**
   * Notes attaquées ensemble, de la plus grave à la plus aiguë : une seule hauteur pour une note
   * isolée, plusieurs pour un accord plaqué, aucune pour un silence.
   */
  hauteurs: Hauteur[];
  figure: Figure;
  points: 0 | 1 | 2;
  nolet?: Nolet;
  doigte?: number;
  voix: NumVoix;
  /** Liée à l'évènement suivant de la même voix : les deux durées n'en font qu'une à l'oreille. */
  liee?: boolean;
  /**
   * Portée où l'évènement est dessiné, quand ce n'est pas celle de sa voix. Une voix peut passer
   * d'une portée à l'autre sans cesser d'être une voix : c'est l'arpège de la Sonate au clair de lune.
   */
  portee?: Main;
  /** Silence de remplissage (un `<forward>` MusicXML) : il compte dans la mesure mais n'est pas gravé. */
  cache?: boolean;
}

export function estSilence(e: Evenement): boolean {
  return !e.hauteurs.length;
}

/** Note de référence d'un évènement (la plus aiguë : c'est elle qui porte la mélodie). */
export function hauteurPrincipale(e: Evenement): Hauteur | null {
  return e.hauteurs.length ? e.hauteurs[e.hauteurs.length - 1] : null;
}

export function memeHauteur(a: Hauteur, b: Hauteur): boolean {
  return a.lettre === b.lettre && a.octave === b.octave;
}

/** Range les notes d'un accord de la plus grave à la plus aiguë. */
export function trier(hauteurs: Hauteur[]): Hauteur[] {
  return [...hauteurs].sort((a, b) => rangDiatonique(a) - rangDiatonique(b));
}

export interface Voix {
  main: Main;
  numero: NumVoix;
  evenements: Evenement[];
}

/**
 * Changement d'attributs posé sur une mesure : il vaut **à partir d'elle** et jusqu'au suivant.
 * C'est la place qu'occupe `<attributes>` en MusicXML, et elle évite une seconde liste à tenir
 * à jour quand on insère ou supprime une mesure.
 *
 * Tout est facultatif : ce qui n'est pas dit est hérité. Un enregistrement antérieur, qui n'en
 * porte aucun, reste donc valide tel quel — rien à migrer.
 */
export interface ChangementAttributs {
  tonalite?: Tonalite;
  chiffrage?: Chiffrage;
  /** Nouvelle clé d'une portée, ou des deux. */
  cles?: Partial<Record<Main, Cle>>;
}

/**
 * Barres de reprise d'une mesure : `ouvre` est celle de gauche, `ferme` celle de droite.
 *
 * Une mesure qui porte les deux est un bloc d'une seule mesure. La barre `:||:`, elle, se
 * répartit sur deux mesures voisines — `ferme` sur celle qui précède, `ouvre` sur celle qui
 * suit —, exactement comme MusicXML la note sur deux `<barline>`.
 */
export interface Reprise {
  /** Barre `|:` à gauche de la mesure : le bloc repris commence ici. */
  ouvre?: boolean;
  /** Barre `:|` à droite de la mesure : on repart au dernier `|:`. */
  ferme?: boolean;
  /** Nombre total de passages dans le bloc (2 par défaut) : `fois: 3` se joue trois fois. */
  fois?: number;
}

/**
 * Fin alternative (« 1re fois », « 2e fois »). Elle est portée par **chaque** mesure du bloc,
 * avec un drapeau sur la première et la dernière : c'est ce qui permet au déroulé de savoir d'un
 * coup d'œil si une mesure se joue à ce passage, sans avoir à remonter le crochet.
 */
export interface Volta {
  /** Passages où ce bloc se joue : `[1]` pour la première fois, `[2, 3]` pour « 2.3. ». */
  numeros: number[];
  /** La mesure ouvre le crochet. */
  debut?: boolean;
  /** La mesure ferme le crochet. */
  fin?: boolean;
}

export interface Mesure {
  voix: Voix[];
  attributs?: ChangementAttributs;
  reprise?: Reprise;
  volta?: Volta;
}

export interface Tonalite {
  tonique: Lettre;
  alt: Alt;
  mode: Mode;
}

export interface Chiffrage {
  num: number;
  den: number;
}

/**
 * Le fichier dont la partition est tirée, gardé pour pouvoir en reprendre une autre
 * partie sans ressortir le fichier ni refaire un scan.
 *
 * Posé par l'import d'un MusicXML (fichier ou scan) quand le fichier a **plusieurs
 * parties**, et par la conversion d'un MIDI, qui garde ses pistes et ses réglages.
 * Dans les deux cas seulement si le fichier n'est pas trop gros
 * (`SOURCE_OCTETS_MAX`) : un MusicXML d'une seule partie, lui, n'a rien à
 * rechoisir, et n'a donc pas de source.
 *
 * **Jamais partagé.** `preparerCharge` l'enlève avant d'envoyer une partition à un
 * autre appareil : le relais plafonne à 8 Mio, un QR se compte en centaines
 * d'octets, et le destinataire n'a que faire du fichier d'origine. C'est une
 * commodité locale, pas une partie de la partition.
 */
export type SourceImport = SourceMusicXml | SourceMidi;

/** Un MusicXML et les parties retenues. `type` absent : un enregistrement d'avant. */
export interface SourceMusicXml {
  type?: 'musicxml';
  /** Le MusicXML, décompressé (jamais un `.mxl`). */
  xml: string;
  /** `id` des parties retenues, dans l'ordre : droite, puis gauche. */
  selection: string[];
}

/**
 * Un fichier MIDI et les réglages de sa conversion — ce qu'il faut pour revenir sur
 * les pistes cochées sans ressortir le fichier.
 *
 * Les octets sont en **base64** et non en `Uint8Array` : `copie()` retombe sur
 * `JSON` quand `structuredClone` manque, et un tableau d'octets n'y survivrait pas.
 */
export interface SourceMidi {
  type: 'midi';
  /** Le `.mid` en base64. */
  octets: string;
  /** Index des pistes reprises. */
  pistes: number[];
  /** Pas de la grille : 6 (double croche) ou 12 (croche). `PasImport` de `midi.import`. */
  pas: number;
  triolets: boolean;
  reprises: boolean;
  titre: string;
}

/** Une source MIDI, et non un MusicXML : ce qui décide du bouton et de son libellé. */
export function sourceEstMidi(s: SourceImport | undefined): s is SourceMidi {
  return !!s && (s as SourceMidi).type === 'midi';
}

/**
 * Au delà, la source n'est pas gardée : une partition d'orchestre pèse plusieurs
 * mégaoctets, et IndexedDB sert à ranger des partitions, pas des fichiers. Le
 * bouton « reprendre une autre partie » ne s'affiche alors pas, et c'est tout.
 */
export const SOURCE_OCTETS_MAX = 2 * 1024 * 1024;

export interface Partition {
  id: string;
  titre: string;
  auteur: string;
  /** Tonalité de départ. Les changements en cours de morceau sont portés par les mesures. */
  tonalite: Tonalite;
  /** Chiffrage de départ, même règle. */
  chiffrage: Chiffrage;
  /** Clés de départ. Absent = la grande portée du piano (`CLES_PAR_DEFAUT`). */
  cles?: Record<Main, Cle>;
  /**
   * Levée déclarée, quand la déduction ne suffit pas.
   *
   * Absent — le cas de tout ce qui est déjà enregistré —, la levée reste déduite d'une première
   * mesure plus courte que le chiffrage. Mais depuis que le chiffrage peut changer en cours de
   * morceau, une pièce qui commence par un vrai 2/4 avant de passer au 4/4 a elle aussi une
   * première mesure courte : l'import pose alors `false`. MusicXML donne directement la réponse
   * (`<measure implicit="yes">`).
   */
  levee?: boolean;
  /** Tempo en noires par minute. */
  tempo: number;
  niveau: number;
  mesures: Mesure[];
  /** Date de dernière modification (ms). */
  maj: number;
  version: 2;
  /** Le fichier d'origine, pour en reprendre une autre partie. Voir `SourceImport`. */
  source?: SourceImport;
  /**
   * Son de la bibliothèque « Mes sons » qui joue cette partition (son identifiant). Absent : le
   * choix de la page. Un son absent de l'appareil (partition reçue d'ailleurs) est ignoré.
   */
  son?: string;
  /** Son de la bibliothèque pour la main gauche, quand elle n'a pas celui de la droite. */
  sonGauche?: string;
  /** Volume de chaque main, 0..`VOLUME_MAX` (absent : 1, le volume d'origine). */
  volumes?: Partial<Record<Main, number>>;
}

/** Volume maximal d'une main : +50 % au-dessus du volume d'origine. */
export const VOLUME_MAX = 1.5;

/** Volume d'une main dans la partition (1 si rien n'est réglé). */
export function volumeMain(p: Partition, main: Main): number {
  return p.volumes?.[main] ?? 1;
}

/** v1 : une hauteur par évènement. v2 : `hauteurs[]`, accords plaqués et liaisons de prolongation. */
export const VERSION_PARTITION = 2 as const;

// ---------------------------------------------------------------- Attributs en vigueur

/**
 * Armure, chiffrage et clés **en vigueur** à une mesure donnée, changements en cours de morceau
 * résolus.
 *
 * C'est le point de passage unique : gravure, lecture, export et test de survol lisent ici plutôt
 * que `p.tonalite` / `p.chiffrage`, qui ne sont plus que les valeurs de départ.
 */
export interface Attributs {
  tonalite: Tonalite;
  chiffrage: Chiffrage;
  cles: Record<Main, Cle>;
}

/** Attributs de départ : ceux de la partition, complétés par la grande portée du piano. */
export function attributsInitiaux(p: Partition): Attributs {
  return {
    tonalite: p.tonalite,
    chiffrage: p.chiffrage,
    cles: { ...CLES_PAR_DEFAUT, ...(p.cles ?? {}) }
  };
}

function appliquer(a: Attributs, c: ChangementAttributs | undefined): Attributs {
  if (!c || (!c.tonalite && !c.chiffrage && !c.cles)) return a;
  return {
    tonalite: c.tonalite ?? a.tonalite,
    chiffrage: c.chiffrage ?? a.chiffrage,
    cles: c.cles ? { ...a.cles, ...c.cles } : a.cles
  };
}

/**
 * Mémoire des passes de préfixe (contextes et débuts de mesure).
 *
 * La clé est le tableau de mesures, que `copie()` remplace à chaque modification ; la signature
 * rattrape le cas restant — des attributs changés sur place dans le même tableau. Elle ne parcourt
 * que les mesures qui portent un changement, donc presque rien.
 */
interface Memo {
  signature: string;
  contextes: Attributs[];
  passages: Passage[];
  /** Début du premier passage de chaque mesure, et fin du morceau en dernière place. */
  debuts: number[];
  /** Fin du dernier passage de chaque mesure. */
  fins: number[];
}
const MEMO = new WeakMap<Mesure[], Memo>();

function signature(p: Partition): string {
  const parts: unknown[] = [
    p.mesures.length, p.tonalite, p.chiffrage, p.cles ?? null, p.levee ?? null, decalageLevee(p)
  ];
  p.mesures.forEach((m, i) => {
    if (m.attributs) parts.push('a', i, m.attributs);
    if (m.reprise) parts.push('r', i, m.reprise);
    if (m.volta) parts.push('v', i, m.volta);
  });
  return JSON.stringify(parts);
}

function memo(p: Partition): Memo {
  const sig = signature(p);
  const vu = MEMO.get(p.mesures);
  if (vu && vu.signature === sig) return vu;

  let courant = attributsInitiaux(p);
  const contextes = p.mesures.map(m => (courant = appliquer(courant, m.attributs)));

  const passages = calculerPassages(p, contextes);

  // Première et dernière occurrence de chaque mesure. Sans reprise, les deux coïncident et
  // `debuts` redonne exactement la suite des barres de mesure.
  const debuts: number[] = new Array<number>(p.mesures.length + 1).fill(NaN);
  const fins: number[] = new Array<number>(p.mesures.length).fill(NaN);
  for (const x of passages) {
    if (Number.isNaN(debuts[x.mesure])) debuts[x.mesure] = x.debut;
    fins[x.mesure] = x.debut + x.duree;
  }
  // Une mesure jamais jouée (volta d'un passage qui n'arrive pas) hérite de la suivante.
  let dernier = passages.length ? passages[passages.length - 1].debut + passages[passages.length - 1].duree : 0;
  debuts[p.mesures.length] = dernier;
  for (let i = p.mesures.length - 1; i >= 0; i--) {
    if (Number.isNaN(debuts[i])) debuts[i] = debuts[i + 1];
    if (Number.isNaN(fins[i])) fins[i] = debuts[i];
  }
  dernier = debuts[p.mesures.length];

  const frais: Memo = { signature: sig, contextes, passages, debuts, fins };
  MEMO.set(p.mesures, frais);
  return frais;
}

// ---------------------------------------------------------------- Reprises et déroulé

/** Une mesure telle qu'elle est **jouée** : la même mesure revient autant de fois qu'on la reprend. */
export interface Passage {
  mesure: number;
  /** Instant d'attaque, en tics depuis le début du morceau. */
  debut: number;
  duree: number;
  /** Numéro du passage dans le bloc repris (1 au premier). */
  passe: number;
}

/**
 * Garde-fou : une partition mal formée (un `:|` qui se referme sur lui-même) ne doit pas
 * boucler sans fin. Au-delà, le déroulé s'arrête là où il en est.
 */
const MAX_PASSAGES = 4000;

/** Dernière mesure du crochet de volta qui commence à `i`. */
function finVolta(p: Partition, i: number): number {
  for (let j = i; j < p.mesures.length; j++) {
    const v = p.mesures[j].volta;
    if (!v) return j - 1 >= i ? j - 1 : i;
    if (v.fin) return j;
  }
  return p.mesures.length - 1;
}

/**
 * Déroule la partition : la suite des mesures **dans l'ordre où elles s'entendent**, reprises
 * et fins alternatives comprises. C'est le nouvel axe du temps — la lecture, le métronome, les
 * durées et l'export MIDI passent tous par là.
 *
 * Les reprises imbriquées ne sont pas gérées : un `|:` rencontré pendant un bloc en ouvre un
 * nouveau, ce qui est la lecture la plus courante et celle de la plupart des éditeurs.
 */
function calculerPassages(p: Partition, ctx: Attributs[]): Passage[] {
  const n = p.mesures.length;
  const res: Passage[] = [];
  const decalage = decalageLevee(p);
  let t = 0;
  let i = 0;
  /** Mesure où repart le prochain `:|` : le dernier `|:` rencontré, sinon le début. */
  let debutBloc = 0;
  let passe = 1;

  while (i < n && res.length < MAX_PASSAGES) {
    const m = p.mesures[i];
    if (m.reprise?.ouvre && i !== debutBloc) { debutBloc = i; passe = 1; }

    // Fin alternative qui ne concerne pas ce passage : tout son crochet est sauté.
    if (m.volta && !m.volta.numeros.includes(passe)) {
      i = finVolta(p, i) + 1;
      continue;
    }

    const duree = ticsChiffrage(ctx[i].chiffrage) - (i === 0 ? decalage : 0);
    res.push({ mesure: i, debut: t, duree, passe });
    t += duree;

    const fois = Math.max(2, Math.min(32, m.reprise?.fois ?? 2));
    if (m.reprise?.ferme && passe < fois) {
      passe++;
      i = debutBloc;
      continue;
    }
    i++;
  }
  return res;
}

/**
 * Remet les crochets de volta d'aplomb : un bloc est une suite de mesures portant les mêmes
 * numéros ; la première l'ouvre, la dernière le ferme. Relire un fichier ou éditer une mesure
 * peut laisser un crochet sans début ou sans fin, que la gravure ne saurait pas dessiner.
 */
export function normaliserReprises(p: Partition): void {
  let i = 0;
  while (i < p.mesures.length) {
    const v = p.mesures[i].volta;
    if (!v || !v.numeros?.length) {
      if (v) delete p.mesures[i].volta;
      i++;
      continue;
    }
    const cle = [...v.numeros].sort((a, b) => a - b).join(',');
    let j = i;
    while (j + 1 < p.mesures.length) {
      const suivant = p.mesures[j + 1].volta;
      if (!suivant || [...suivant.numeros].sort((a, b) => a - b).join(',') !== cle) break;
      // Un `fin` explicite coupe le bloc là où l'auteur l'a voulu.
      if (p.mesures[j].volta?.fin) break;
      j++;
    }
    for (let k = i; k <= j; k++) {
      p.mesures[k].volta = { numeros: [...v.numeros], ...(k === i ? { debut: true } : {}), ...(k === j ? { fin: true } : {}) };
    }
    i = j + 1;
  }
}

/** La suite des mesures dans l'ordre où elles s'entendent. */
export function passages(p: Partition): Passage[] {
  return memo(p).passages;
}

/** Y a-t-il au moins une barre de reprise ? */
export function aDesReprises(p: Partition): boolean {
  return p.mesures.some(m => m.reprise?.ouvre || m.reprise?.ferme || m.volta);
}

/** Passages d'une mesure donnée, dans l'ordre. */
export function passagesDe(p: Partition, index: number): Passage[] {
  return passages(p).filter(x => x.mesure === index);
}

/** Fin du **dernier** passage d'une mesure : la borne droite d'une boucle qui l'inclut. */
export function finMesure(p: Partition, index: number): number {
  const f = memo(p).fins;
  return f[Math.max(0, Math.min(index, f.length - 1))] ?? 0;
}

/** Début et fin du **premier** passage d'une mesure : « écouter la mesure » n'en joue qu'un. */
export function spanMesure(p: Partition, index: number): [number, number] {
  const x = passagesDe(p, index)[0];
  return x ? [x.debut, x.debut + x.duree] : [debutMesure(p, index), debutMesure(p, index)];
}

/** Attributs en vigueur à chaque mesure, dans l'ordre. */
export function contextes(p: Partition): Attributs[] {
  return memo(p).contextes;
}

/** Attributs en vigueur à une mesure. Un index hors bornes est ramené dans la partition. */
export function contexte(p: Partition, index: number): Attributs {
  const c = contextes(p);
  if (!c.length) return attributsInitiaux(p);
  return c[Math.max(0, Math.min(index, c.length - 1))];
}

export function tonaliteEn(p: Partition, index: number): Tonalite {
  return contexte(p, index).tonalite;
}

export function chiffrageEn(p: Partition, index: number): Chiffrage {
  return contexte(p, index).chiffrage;
}

export function armureEn(p: Partition, index: number): Armure {
  return armure(contexte(p, index).tonalite);
}

export function cleEn(p: Partition, index: number, main: Main): Cle {
  return contexte(p, index).cles[main];
}

/**
 * Ce qu'une mesure doit **graver** comme changement : uniquement ce qui diffère de la mesure
 * précédente. Rien pour la première, dont les attributs sont ceux de la tête de système.
 *
 * Deux tonalités de même armure (do majeur et la mineur) ne donnent aucun changement écrit :
 * l'armure est ce qui se dessine, le mode ne se voit pas.
 */
export function changementVisible(p: Partition, index: number): ChangementAttributs | null {
  if (index <= 0 || index >= p.mesures.length) return null;
  const a = contexte(p, index - 1);
  const b = contexte(p, index);
  const chg: ChangementAttributs = {};
  if (quintesTonalite(a.tonalite) !== quintesTonalite(b.tonalite)) chg.tonalite = b.tonalite;
  if (a.chiffrage.num !== b.chiffrage.num || a.chiffrage.den !== b.chiffrage.den) chg.chiffrage = b.chiffrage;
  const cles: Partial<Record<Main, Cle>> = {};
  let changeCle = false;
  for (const main of MAINS) {
    if (a.cles[main] !== b.cles[main]) { cles[main] = b.cles[main]; changeCle = true; }
  }
  if (changeCle) chg.cles = cles;
  return chg.tonalite || chg.chiffrage || chg.cles ? chg : null;
}

/** Y a-t-il au moins un changement d'attributs en cours de morceau ? */
export function aDesChangements(p: Partition): boolean {
  return p.mesures.some((_, i) => i > 0 && changementVisible(p, i) !== null);
}

/** Pose (ou retire) un changement sur une mesure, en ne gardant que ce qui diffère réellement. */
export function poserChangement(p: Partition, index: number, chg: ChangementAttributs): void {
  // La première mesure n'a pas de « avant » : c'est la partition elle-même qui change. Le cas vaut
  // aussi avant qu'aucune mesure n'existe — c'est l'en-tête d'un fichier texte en cours de lecture.
  if (index <= 0) {
    if (chg.tonalite) p.tonalite = chg.tonalite;
    if (chg.chiffrage) p.chiffrage = chg.chiffrage;
    if (chg.cles) p.cles = { ...CLES_PAR_DEFAUT, ...(p.cles ?? {}), ...chg.cles };
    if (p.mesures[0]) delete p.mesures[0].attributs;
    return;
  }
  const m = p.mesures[index];
  if (!m) return;
  const a = { ...(m.attributs ?? {}) };
  if (chg.tonalite) a.tonalite = chg.tonalite;
  if (chg.chiffrage) a.chiffrage = chg.chiffrage;
  if (chg.cles) a.cles = { ...(a.cles ?? {}), ...chg.cles };
  m.attributs = a;
  nettoyerChangement(p, index);
}

/**
 * Efface tous les changements d'un attribut : c'est ce que veut dire « pour tout le morceau ».
 * Sans cela, régler la tonalité depuis le titre laisserait vivre les changements d'armure posés
 * plus loin, et le réglage paraîtrait ne pas avoir pris.
 */
export function effacerChangements(p: Partition, quoi: keyof ChangementAttributs): void {
  for (const m of p.mesures) {
    if (!m.attributs) continue;
    delete m.attributs[quoi];
    if (!m.attributs.tonalite && !m.attributs.chiffrage && !m.attributs.cles) delete m.attributs;
  }
}

/** Retire d'un changement ce qui ne change rien par rapport à la mesure précédente. */
export function nettoyerChangement(p: Partition, index: number): void {
  const m = p.mesures[index];
  if (!m?.attributs || index === 0) return;
  // Le contexte précédent se calcule sans le changement de cette mesure, qui n'y entre pas.
  const avant = contexte(p, index - 1);
  const a: ChangementAttributs = {};
  const chg = m.attributs;
  if (chg.tonalite && quintesTonalite(chg.tonalite) !== quintesTonalite(avant.tonalite)) a.tonalite = chg.tonalite;
  if (chg.chiffrage && (chg.chiffrage.num !== avant.chiffrage.num || chg.chiffrage.den !== avant.chiffrage.den)) {
    a.chiffrage = chg.chiffrage;
  }
  if (chg.cles) {
    const cles: Partial<Record<Main, Cle>> = {};
    let garde = false;
    for (const main of MAINS) {
      const c = chg.cles[main];
      if (c && c !== avant.cles[main]) { cles[main] = c; garde = true; }
    }
    if (garde) a.cles = cles;
  }
  if (a.tonalite || a.chiffrage || a.cles) m.attributs = a;
  else delete m.attributs;
}

// ---------------------------------------------------------------- Durées

/** Durée d'une figure en tics, points et n-olet compris. */
export function dureeEvenement(e: Pick<Evenement, 'figure' | 'points' | 'nolet'>): number {
  let d = TICS[e.figure];
  let ajout = d;
  for (let i = 0; i < (e.points ?? 0); i++) {
    ajout /= 2;
    d += ajout;
  }
  if (e.nolet && e.nolet.n > 0) d = d * e.nolet.dans / e.nolet.n;
  return d;
}

export function crochets(figure: Figure): number {
  return CROCHETS[figure];
}

/** Durée totale d'une mesure d'après le chiffrage, en tics. */
export function ticsChiffrage(c: Chiffrage): number {
  return c.num * TICS_RONDE / c.den;
}

/** Durée d'une voix, en tics. */
export function dureeVoix(v: Voix): number {
  return v.evenements.reduce((t, e) => t + dureeEvenement(e), 0);
}

/**
 * Une mesure est complète si chacune de ses voix remplit exactement le chiffrage.
 * Une voix vide est tolérée (main qui ne joue pas dans cette mesure).
 */
export function mesureComplete(m: Mesure, c: Chiffrage): boolean {
  const attendu = ticsChiffrage(c);
  return m.voix.every(v => !v.evenements.length || dureeVoix(v) === attendu);
}

/** La même chose, avec le chiffrage réellement en vigueur à cette mesure. */
export function mesureCompleteEn(p: Partition, index: number): boolean {
  const m = p.mesures[index];
  return !!m && mesureComplete(m, chiffrageEn(p, index));
}

/**
 * La partition commence-t-elle par une levée (anacrouse) ?
 *
 * Déduite, pas déclarée : une première mesure non vide et plus courte que le chiffrage
 * *est* une levée, c'est la convention de la gravure. Rien à stocker, donc rien à
 * migrer, et les partitions déjà enregistrées en profitent.
 *
 * Il faut au moins deux mesures : une partition d'une seule mesure à peine commencée
 * n'est pas une levée, c'est un travail en cours.
 */
export function estLevee(p: Partition): boolean {
  if (p.mesures.length < 2) return false;
  // Déclarée, elle fait foi : voir `Partition.levee`. Une pièce qui commence par un vrai 2/4
  // avant de passer au 4/4 a, elle aussi, une première mesure plus courte que le chiffrage.
  if (p.levee !== undefined) return p.levee;
  const duree = dureeMesureEntendue(p.mesures[0]);
  return duree > 0 && duree < ticsChiffrage(p.chiffrage);
}

/**
 * Durée réellement écrite d'une mesure : la plus longue de ses voix, silences cachés
 * de fin exclus.
 *
 * L'import comble toute voix qui s'arrête avant la barre ; sans cette soustraction,
 * une levée importée paraîtrait complète et ne serait jamais reconnue. Le maximum
 * sur les voix évite l'inverse : une main qui se tait dans une mesure pleine ne doit
 * pas faire croire à une levée.
 */
export function dureeMesureEntendue(m: Mesure): number {
  return Math.max(0, ...m.voix.map(dureeEntendue));
}

function dureeEntendue(v: Voix): number {
  let fin = v.evenements.length;
  while (fin > 0 && v.evenements[fin - 1].cache) fin--;
  return v.evenements.slice(0, fin).reduce((t, e) => t + dureeEvenement(e), 0);
}

/**
 * De combien de tics la levée doit être poussée vers la droite pour venir s'appuyer
 * contre la barre de mesure — 0 s'il n'y a pas de levée.
 *
 * Une anacrouse se lit comme un élan vers le premier temps fort : le vide est devant
 * les notes, pas derrière. La gravure place les notes proportionnellement à une
 * mesure pleine ; ce décalage les ramène à leur place sans toucher au modèle, où la
 * première mesure reste simplement courte.
 */
export function decalageLevee(p: Partition): number {
  return estLevee(p) ? ticsChiffrage(p.chiffrage) - dureeMesureEntendue(p.mesures[0]) : 0;
}

/**
 * Instant où commence une mesure, en tics depuis le début du morceau.
 *
 * Ce n'est `index × mesure` que s'il n'y a pas de levée : une anacrouse dure moins
 * qu'une mesure pleine, et tout ce qui suit avance d'autant. Passer par ici plutôt
 * que de multiplier évite le silence qu'on entendait entre la levée et la suite.
 *
 * Accepte `p.mesures.length` : on obtient alors la fin du morceau.
 *
 * Ce n'est plus une multiplication depuis que le chiffrage peut changer en cours de morceau :
 * c'est une somme de préfixes, calculée une fois par état de la partition et mémorisée
 * (`debutsMesures`), parce que la lecture y revient à chaque image.
 */
export function debutsMesures(p: Partition): number[] {
  return memo(p).debuts;
}

export function debutMesure(p: Partition, index: number): number {
  const d = debutsMesures(p);
  return d[Math.max(0, Math.min(index, p.mesures.length))];
}

/** Durée totale de la partition, en tics. */
export function dureeTotaleTics(p: Partition): number {
  return debutMesure(p, p.mesures.length);
}

/**
 * Numéro affiché d'une mesure. La levée porte le numéro 0 et la première mesure pleine
 * le numéro 1 — c'est la numérotation de la gravure, et celle du MusicXML.
 */
export function numeroMesure(p: Partition, index: number): number {
  return index + (estLevee(p) ? 0 : 1);
}

/** Nombre de mesures numérotées : la levée ne compte pas. */
export function nbMesuresNumerotees(p: Partition): number {
  return p.mesures.length - (estLevee(p) ? 1 : 0);
}

/** L'inverse de `numeroMesure` : l'index d'une mesure désignée par son numéro affiché. */
export function indexMesure(p: Partition, numero: number): number {
  return numero - (estLevee(p) ? 0 : 1);
}

/** Place de chaque évènement d'une voix dans la mesure, en tics depuis la barre. */
export function debuts(v: Voix): number[] {
  const res: number[] = [];
  let t = 0;
  for (const e of v.evenements) {
    res.push(t);
    t += dureeEvenement(e);
  }
  return res;
}

// ---------------------------------------------------------------- Armure et altérations

export interface Armure {
  /** Nature des altérations de l'armure. */
  alt: '#' | 'b';
  /** Lettres altérées, dans l'ordre canonique de gravure. */
  lettres: Lettre[];
}

/** Nombre d'altérations de la tonalité : positif = dièses, négatif = bémols. */
export function quintesTonalite(t: Tonalite): number {
  const majeur: Record<string, number> = {
    C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7,
    F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7
  };
  const cle = t.tonique + (t.alt && t.alt !== 'n' ? t.alt : '');
  // Une tonalité mineure partage l'armure de sa relative majeure, trois quintes plus loin.
  const base = majeur[cle];
  if (base === undefined) return 0;
  const q = t.mode === 'mineur' ? base - 3 : base;
  return Math.max(-7, Math.min(7, q));
}

export function armure(t: Tonalite): Armure {
  const q = quintesTonalite(t);
  return q >= 0
    ? { alt: '#', lettres: ORDRE_DIESES.slice(0, q) }
    : { alt: 'b', lettres: ORDRE_BEMOLS.slice(0, -q) };
}

/**
 * Bécarres d'annulation à écrire en passant de l'armure `a` à l'armure `b`, dans l'ordre canonique.
 *
 * Règle de la gravure : toute altération de l'ancienne armure que la nouvelle ne reprend pas est
 * annulée par un bécarre, écrit avant la nouvelle armure. Comme les altérations se suivent dans un
 * ordre fixe, deux armures de même nature ne diffèrent que par leur fin.
 */
export function annulations(a: Armure, b: Armure): Lettre[] {
  if (!a.lettres.length) return [];
  // Changement de nature (dièses vers bémols, ou vers do majeur) : tout l'ancien s'annule.
  if (a.alt !== b.alt || !b.lettres.length) return [...a.lettres];
  return a.lettres.slice(b.lettres.length);
}

/** Altération portée par l'armure pour une lettre donnée (ou `null`). */
export function altArmure(a: Armure, lettre: Lettre): '#' | 'b' | null {
  return a.lettres.includes(lettre) ? a.alt : null;
}

/**
 * Suit les altérations à l'intérieur d'une mesure : une altération accidentelle vaut
 * pour la même lettre à la même octave jusqu'à la barre, et prime sur l'armure.
 */
export class EtatAlterations {
  private accidentelles = new Map<string, Exclude<Alt, null>>();

  constructor(private readonly arm: Armure) { }

  /** À appeler à chaque barre de mesure. */
  barre(): void {
    this.accidentelles.clear();
  }

  /** Altération réellement entendue pour cette hauteur, en demi-tons. */
  demiTons(h: Hauteur): number {
    const cle = `${h.lettre}${h.octave}`;
    if (h.alt) {
      this.accidentelles.set(cle, h.alt);
      return DECALAGE_ALT[h.alt];
    }
    const acc = this.accidentelles.get(cle);
    if (acc) return DECALAGE_ALT[acc];
    const arm = altArmure(this.arm, h.lettre);
    return arm ? DECALAGE_ALT[arm] : 0;
  }
}

/** Hauteur MIDI d'une note (do central = 60), altérations de la mesure comprises. */
export function midiHauteur(h: Hauteur, etat: EtatAlterations): number {
  return (h.octave + 1) * 12 + DEMI_TONS[h.lettre] + etat.demiTons(h);
}

/** Hauteur MIDI de la lettre seule, sans aucune altération (ni écrite, ni d'armure). */
export function midiNaturel(h: Pick<Hauteur, 'lettre' | 'octave'>): number {
  return (h.octave + 1) * 12 + DEMI_TONS[h.lettre];
}

/** Hauteur MIDI d'une note isolée, sans contexte de mesure (armure seule). */
export function midiSimple(h: Hauteur, arm: Armure): number {
  return midiHauteur(h, new EtatAlterations(arm));
}

/** Rang diatonique d'une hauteur : sert au placement sur la portée et aux déplacements. */
export function rangDiatonique(h: Pick<Hauteur, 'lettre' | 'octave'>): number {
  return h.octave * 7 + LETTRES.indexOf(h.lettre);
}

export function depuisRang(rang: number, alt: Alt = null): Hauteur {
  const octave = Math.floor(rang / 7);
  return { lettre: LETTRES[rang - octave * 7], alt, octave };
}

/** Monte ou descend une note de `pas` degrés (glisser sur la portée). */
export function deplacer(h: Hauteur, pas: number): Hauteur {
  return depuisRang(rangDiatonique(h) + pas, h.alt);
}

// ---------------------------------------------------------------- Lecture

export interface NoteJouee {
  midi: number;
  hauteur: Hauteur;
  /** Début depuis le premier temps de la partition, en tics. */
  debut: number;
  duree: number;
  mesure: number;
  /** Passage où cette note est entendue : 2 à la reprise d'un bloc. */
  passe: number;
  main: Main;
  voix: NumVoix;
  evenement: Evenement;
}

/**
 * Déroule la partition en notes à jouer, dans l'ordre.
 * Un accord donne une note par hauteur ; une liaison de prolongation fond les deux durées en une.
 *
 * Le parcours suit les **passages** et non les mesures : une mesure reprise rend ses notes
 * autant de fois qu'elle s'entend, à des instants différents.
 */
export function notesJouees(p: Partition, mains: Main[] = MAINS): NoteJouee[] {
  const ctx = contextes(p);
  const res: NoteJouee[] = [];
  passages(p).forEach(passage => {
    const i = passage.mesure;
    const m = p.mesures[i];
    const debutDeLaMesure = passage.debut;
    // L'armure peut changer en cours de morceau : chaque mesure repart de celle qui la régit.
    const etat = new EtatAlterations(armure(ctx[i].tonalite));
    etat.barre();
    // Les altérations valent pour toute la mesure : on résout les voix dans l'ordre du temps.
    const curseurs = m.voix.map(v => ({ v, t: 0, i: 0 }));
    for (; ;) {
      const suivant = curseurs.filter(c => c.i < c.v.evenements.length).sort((a, b) => a.t - b.t)[0];
      if (!suivant) break;
      const e = suivant.v.evenements[suivant.i];
      const visible = mains.includes(suivant.v.main);
      e.hauteurs.forEach(h => {
        // Même masquée, la main alimente les altérations de la mesure.
        const midi = midiHauteur(h, etat);
        if (!visible) return;
        res.push({
          midi, hauteur: h,
          debut: debutDeLaMesure + suivant.t,
          duree: dureeEvenement(e),
          mesure: i,
          passe: passage.passe,
          main: suivant.v.main,
          voix: suivant.v.numero,
          evenement: e
        });
      });
      suivant.t += dureeEvenement(e);
      suivant.i++;
    }
  });
  return fondreLiaisons(res.sort((a, b) => a.debut - b.debut));
}

/**
 * Une note liée n'est pas réattaquée : sa durée s'ajoute à celle de la note précédente,
 * pour la même hauteur, la même main et la même voix.
 */
function fondreLiaisons(notes: NoteJouee[]): NoteJouee[] {
  const res: NoteJouee[] = [];
  /** Dernière note entendue pour chaque (main, voix, hauteur), et si elle appelle une suite. */
  const tenues = new Map<string, { note: NoteJouee; liee: boolean }>();
  for (const n of notes) {
    const cle = `${n.main}:${n.voix}:${n.midi}`;
    const t = tenues.get(cle);
    if (t?.liee && Math.abs(t.note.debut + t.note.duree - n.debut) < 1e-6) {
      t.note.duree += n.duree;
      t.liee = !!n.evenement.liee; // une chaîne de liaisons continue de s'allonger
    } else {
      const note = { ...n };
      res.push(note);
      tenues.set(cle, { note, liee: !!n.evenement.liee });
    }
  }
  return res;
}

/** Durée d'un tic en secondes pour un tempo donné (noires par minute). */
export function secondesParTic(tempo: number): number {
  return 60 / Math.max(20, tempo) / TICS_NOIRE;
}

// ---------------------------------------------------------------- Fabrication

export function nouvelId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function mesureVide(): Mesure {
  return {
    voix: [
      { main: 'droite', numero: 1, evenements: [] },
      { main: 'droite', numero: 2, evenements: [] },
      { main: 'gauche', numero: 1, evenements: [] },
      { main: 'gauche', numero: 2, evenements: [] }
    ]
  };
}

export function voixDe(m: Mesure, main: Main, numero: NumVoix): Voix {
  let v = m.voix.find(x => x.main === main && x.numero === numero);
  if (!v) {
    v = { main, numero, evenements: [] };
    m.voix.push(v);
  }
  return v;
}

/** Fabrique un évènement (note isolée, accord ou silence). */
export function evenement(hauteurs: Hauteur[], figure: Figure, extra: Partial<Evenement> = {}): Evenement {
  return { id: nouvelId(), hauteurs: trier(hauteurs), figure, points: 0, voix: 1, ...extra };
}

export function nouvellePartition(titre: string, nbMesures = 4): Partition {
  return {
    id: nouvelId(),
    titre,
    auteur: '',
    tonalite: { tonique: 'C', alt: null, mode: 'majeur' },
    chiffrage: { num: 4, den: 4 },
    tempo: 92,
    niveau: 1,
    mesures: Array.from({ length: nbMesures }, mesureVide),
    maj: Date.now(),
    version: VERSION_PARTITION
  };
}

/**
 * Extrait de partition : les mêmes réglages (tonalité, chiffrage, tempo) sur une tranche de mesures.
 * C'est ce que l'éditeur de mesure grave — une mesure seule au centre, cinq en bande de contexte —
 * sans toucher au document, qui reste la seule source.
 */
export function sousPartition(p: Partition, debut: number, nb: number): Partition {
  const d = Math.max(0, Math.min(debut, p.mesures.length - 1));
  // Les attributs en vigueur à `d` deviennent ceux de l'extrait. Sans cela, une mesure prise
  // après un changement d'armure serait gravée et jouée dans la tonalité du début du morceau.
  const ctx = contexte(p, d);
  const mesures = copie(p.mesures.slice(d, d + nb));
  // Le changement porté par la première mesure est déjà dans la tête de l'extrait : il serait
  // gravé deux fois s'il y restait.
  if (mesures[0]) delete mesures[0].attributs;
  // Un extrait est une bande de contexte, pas une exécution : une reprise coupée de son `|:`
  // y ferait boucler le déroulé sur la première mesure de l'extrait.
  mesures.forEach(m => { delete m.reprise; delete m.volta; });
  return {
    ...copie({ ...p, mesures: [] }),
    tonalite: copie(ctx.tonalite),
    chiffrage: copie(ctx.chiffrage),
    cles: copie(ctx.cles),
    mesures
  };
}

export function copie<T>(x: T): T {
  return typeof structuredClone === 'function' ? structuredClone(x) : JSON.parse(JSON.stringify(x)) as T;
}

// ---------------------------------------------------------------- Validation

const entier = (v: unknown, min: number, max: number) =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

function hauteurValide(h: unknown): h is Hauteur {
  const x = h as Hauteur;
  return !!x && LETTRES.includes(x.lettre) && (x.alt === null || ALTERATIONS.includes(x.alt))
    && entier(x.octave, 0, 8);
}

function evenementValide(e: unknown): e is Evenement {
  const x = e as Evenement;
  return !!x && typeof x.id === 'string' && FIGURES.includes(x.figure) && entier(x.points, 0, 2)
    && (x.voix === 1 || x.voix === 2)
    && Array.isArray(x.hauteurs) && x.hauteurs.length <= 8 && x.hauteurs.every(hauteurValide)
    && (x.nolet === undefined || (entier(x.nolet?.n, 2, 12) && entier(x.nolet?.dans, 1, 12)))
    && (x.doigte === undefined || entier(x.doigte, 1, 5))
    && (x.liee === undefined || typeof x.liee === 'boolean')
    && (x.portee === undefined || MAINS.includes(x.portee))
    && (x.cache === undefined || typeof x.cache === 'boolean');
}

export function tonaliteValide(t: unknown): t is Tonalite {
  const x = t as Tonalite;
  return !!x && LETTRES.includes(x.tonique)
    && (x.alt == null || ALTERATIONS.includes(x.alt))
    && (x.mode === 'majeur' || x.mode === 'mineur');
}

export function chiffrageValide(c: unknown): c is Chiffrage {
  const x = c as Chiffrage;
  return entier(x?.num, 1, 32) && [1, 2, 4, 8, 16].includes(x?.den);
}

function clesValides(c: unknown): boolean {
  if (!c || typeof c !== 'object') return false;
  return Object.entries(c as Record<string, unknown>)
    .every(([k, v]) => MAINS.includes(k as Main) && CLES.includes(v as Cle));
}

function repriseValide(r: unknown): boolean {
  if (r === undefined) return true;
  if (!r || typeof r !== 'object') return false;
  const x = r as Reprise;
  return (x.ouvre === undefined || typeof x.ouvre === 'boolean')
    && (x.ferme === undefined || typeof x.ferme === 'boolean')
    && (x.fois === undefined || entier(x.fois, 2, 32));
}

function voltaValide(v: unknown): boolean {
  if (v === undefined) return true;
  if (!v || typeof v !== 'object') return false;
  const x = v as Volta;
  return Array.isArray(x.numeros) && x.numeros.length > 0 && x.numeros.length <= 32
    && x.numeros.every(k => entier(k, 1, 32))
    && (x.debut === undefined || typeof x.debut === 'boolean')
    && (x.fin === undefined || typeof x.fin === 'boolean');
}

function attributsValides(a: unknown): boolean {
  if (a === undefined) return true;
  if (!a || typeof a !== 'object') return false;
  const x = a as ChangementAttributs;
  return (x.tonalite === undefined || tonaliteValide(x.tonalite))
    && (x.chiffrage === undefined || chiffrageValide(x.chiffrage))
    && (x.cles === undefined || clesValides(x.cles));
}

function voixValide(v: unknown): v is Voix {
  const x = v as Voix;
  return !!x && MAINS.includes(x.main) && (x.numero === 1 || x.numero === 2)
    && Array.isArray(x.evenements) && x.evenements.length <= 256 && x.evenements.every(evenementValide);
}

/**
 * Contrôle d'une partition relue (IndexedDB, fichier, import) : les données peuvent venir
 * d'une version antérieure du modèle ou d'un fichier abîmé, donc rien n'est pris pour acquis.
 */
/**
 * Une source relue de la base : absente, ou un MusicXML de taille raisonnable avec
 * au plus deux parties désignées. Un enregistrement abîmé perd sa source, pas sa
 * partition — c'est pourquoi l'invalidité n'est pas tolérée ici : `partitions.service`
 * écarte l'enregistrement entier, et mieux vaut être strict sur ce qu'on y range.
 */
function sourceValide(s: SourceImport | undefined): boolean {
  if (s === undefined) return true;
  if (!s || typeof s !== 'object') return false;

  if (sourceEstMidi(s)) {
    return typeof s.octets === 'string' && s.octets.length > 0 && s.octets.length <= SOURCE_OCTETS_MAX
      && Array.isArray(s.pistes) && s.pistes.length > 0 && s.pistes.length <= 64
      && s.pistes.every(i => Number.isInteger(i) && i >= 0 && i < 256)
      && (s.pas === 6 || s.pas === 12)
      && typeof s.triolets === 'boolean' && typeof s.reprises === 'boolean'
      && typeof s.titre === 'string' && s.titre.length <= 120;
  }

  const x = s as SourceMusicXml;
  return (x.type === undefined || x.type === 'musicxml')
    && typeof x.xml === 'string' && x.xml.length > 0 && x.xml.length <= SOURCE_OCTETS_MAX
    && Array.isArray(x.selection) && x.selection.length > 0 && x.selection.length <= 2
    && x.selection.every(id => typeof id === 'string' && id.length > 0 && id.length <= 64);
}

/**
 * La partition sans son fichier d'origine : ce qui sort du site.
 *
 * Tout ce qui quitte l'appareil passe par ici. Garder la source serait au mieux
 * inutile pour le destinataire, au pire un envoi de plusieurs mégaoctets là où la
 * partition en fait quelques dizaines de kilo-octets.
 */
export function sansSource(p: Partition): Partition {
  if (!p.source) return p;
  const { source, ...reste } = p;
  return reste;
}

function volumesValides(v: unknown): boolean {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  return Object.entries(v).every(([main, x]) => (main === 'droite' || main === 'gauche')
    && typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= VOLUME_MAX);
}

export function partitionValide(p: unknown): p is Partition {
  const x = p as Partition;
  return !!x && x.version === VERSION_PARTITION && typeof x.id === 'string' && typeof x.titre === 'string'
    && typeof x.auteur === 'string'
    && tonaliteValide(x.tonalite)
    && chiffrageValide(x.chiffrage)
    && (x.cles === undefined || clesValides(x.cles))
    && (x.levee === undefined || typeof x.levee === 'boolean')
    && sourceValide(x.source)
    && (x.son === undefined || (typeof x.son === 'string' && x.son.length > 0 && x.son.length <= 100))
    && (x.sonGauche === undefined
      || (typeof x.sonGauche === 'string' && x.sonGauche.length > 0 && x.sonGauche.length <= 100))
    && (x.volumes === undefined || volumesValides(x.volumes))
    && entier(x.tempo, 20, 300) && entier(x.niveau, 1, 5)
    && Array.isArray(x.mesures) && x.mesures.length > 0 && x.mesures.length <= 400
    && x.mesures.every(m => Array.isArray(m?.voix) && m.voix.length <= 8 && m.voix.every(voixValide)
      && attributsValides(m.attributs) && repriseValide(m.reprise) && voltaValide(m.volta));
}

/**
 * Relit un enregistrement d'une version antérieure du modèle.
 * v1 notait une seule hauteur par évènement (`hauteur`), v2 note un accord (`hauteurs`).
 */
export function migrer(p: unknown): unknown {
  const x = p as { version?: number; mesures?: { voix?: { evenements?: unknown[] }[] }[] };
  if (!x || x.version !== 1 || !Array.isArray(x.mesures)) return p;
  const q = copie(x) as typeof x;
  q.version = 2;
  q.mesures?.forEach(m => m.voix?.forEach(v => v.evenements?.forEach(e => {
    const ev = e as { hauteur?: Hauteur | null; hauteurs?: Hauteur[] };
    if (!ev.hauteurs) ev.hauteurs = ev.hauteur ? [ev.hauteur] : [];
    delete ev.hauteur;
  })));
  return q;
}

/** Remet une partition relue dans un état sûr (bornes, ordre des notes d'accord, identifiants). */
export function normaliser(p: Partition): Partition {
  const q = copie(p);
  q.titre = q.titre.slice(0, 120);
  q.auteur = q.auteur.slice(0, 120);
  q.tempo = Math.max(20, Math.min(300, Math.round(q.tempo)));
  q.mesures.forEach(m => m.voix.forEach(v => v.evenements.forEach(e => {
    if (!e.id) e.id = nouvelId();
    e.hauteurs = trier(e.hauteurs);
  })));
  // Un changement qui ne change rien (relu d'un fichier, ou laissé par une édition annulée)
  // ferait graver une armure ou un chiffrage de courtoisie sans raison. La mesure 0 n'a pas de
  // « avant » : ses attributs sont ceux de la partition, `nettoyerChangement` la laisse de côté.
  q.mesures.forEach((_, i) => nettoyerChangement(q, i));
  normaliserReprises(q);
  return q;
}

// ---------------------------------------------------------------- Pose à la souris

/**
 * Division du temps à laquelle la pose s'aimante : 1 = le temps, 4 = le quart de temps.
 * C'est la grille du réglage « Aimant » de la rangée « Écrire ».
 */
export type Grille = 1 | 2 | 4 | 8;
export const GRILLES: Grille[] = [1, 2, 4, 8];

/** Durée d'un temps, en tics : l'unité désignée par le dénominateur du chiffrage. */
export function ticsTemps(c: Chiffrage): number {
  return TICS_RONDE / c.den;
}

/**
 * Pas d'aimantation, en tics.
 *
 * `unite`, quand elle est donnée, **impose** le pas : c'est la durée d'une note du n-olet en cours
 * d'écriture (8 tics pour une croche de triolet). Sans cela la grille resterait binaire — 6 tics au
 * quart de temps — et une note de triolet ne tomberait juste que sur le premier tiers du temps.
 * La grille et le n-olet doivent compter dans la même unité, sinon la note posée ne correspond à
 * aucune place du groupe.
 */
export function pasGrille(c: Chiffrage, g: Grille, unite = 0): number {
  return Math.max(1, Math.round(unite > 0 ? unite : ticsTemps(c) / g));
}

/** Dates d'attaque proposées par la grille à l'intérieur d'une mesure (barre exclue). */
export function ticsGrille(c: Chiffrage, g: Grille, unite = 0): number[] {
  const total = ticsChiffrage(c);
  const pas = pasGrille(c, g, unite);
  const res: number[] = [];
  for (let t = pas; t < total; t += pas) res.push(t);
  return res;
}

/** Ramène une date quelconque sur la grille, sans sortir de la mesure. */
export function aimanter(tic: number, c: Chiffrage, g: Grille, unite = 0): number {
  const pas = pasGrille(c, g, unite);
  const dernier = Math.max(0, ticsChiffrage(c) - pas);
  return Math.max(0, Math.min(dernier, Math.round(tic / pas) * pas));
}

/** Fractions de temps affichées telles quelles ; au-delà, on écrit `n/d`. */
const FRACTIONS: Record<string, string> = {
  '1/8': '⅛', '1/4': '¼', '3/8': '⅜', '1/3': '⅓', '1/2': '½', '2/3': '⅔', '5/8': '⅝', '3/4': '¾', '7/8': '⅞'
};

/**
 * Place d'une date d'attaque dans la mesure, dite en temps : « 3 » sur le troisième temps,
 * « 3 ½ » sur le contretemps qui suit. C'est ce qui s'affiche en tête de la barre de pose.
 */
export function nomTemps(tic: number, c: Chiffrage): string {
  const parTemps = ticsTemps(c);
  const temps = Math.floor(tic / parTemps) + 1;
  const reste = tic - (temps - 1) * parTemps;
  if (reste <= 0) return String(temps);
  const d = pgcd(reste, parTemps);
  const cle = `${reste / d}/${parTemps / d}`;
  return `${temps} ${FRACTIONS[cle] ?? cle}`;
}

function pgcd(a: number, b: number): number {
  return b ? pgcd(b, a % b) : a;
}

/** Plus petite division binaire (la double croche) : toute attaque binaire en est un multiple. */
const PAS_BINAIRE = TICS_NOIRE / 4;

/** Une durée écrivable : une figure, éventuellement pointée. */
export interface DureeEcrite {
  figure: Figure;
  points: 0 | 1 | 2;
}

const DUREES: DureeEcrite[] = (() => {
  const res: DureeEcrite[] = [];
  for (const figure of FIGURES) {
    for (const points of [0, 1, 2] as const) res.push({ figure, points });
  }
  return res.sort((a, b) => dureeEvenement(b) - dureeEvenement(a));
})();

/**
 * Découpe une durée en figures pointées, de la plus longue à la plus courte.
 * Un reliquat non représentable (celui d'un n-olet coupé en deux) est abandonné :
 * la voix est de toute façon recomblée jusqu'à la barre.
 */
export function decouperDuree(d: number): DureeEcrite[] {
  const res: DureeEcrite[] = [];
  let reste = d;
  while (reste > 0) {
    const c = DUREES.find(x => dureeEvenement(x) <= reste);
    if (!c) break;
    res.push(c);
    reste -= dureeEvenement(c);
  }
  return res;
}

/**
 * Réécrit un évènement pour qu'il tienne dans une durée donnée. Il garde ses notes ;
 * s'il faut plusieurs figures, elles sont liées entre elles.
 */
function redurer(e: Evenement, d: number, garderId: boolean): Evenement[] {
  const parts = decouperDuree(d);
  return parts.map((p, i) => {
    const x: Evenement = { ...e, figure: p.figure, points: p.points };
    if (i > 0 || !garderId) x.id = nouvelId();
    delete x.nolet;
    if (x.hauteurs.length && i < parts.length - 1) x.liee = true;
    else if (!e.liee) delete x.liee;
    return x;
  });
}

/** Silences couvrant une durée donnée. */
function silences(d: number, voix: NumVoix): Evenement[] {
  return decouperDuree(d).map(p => (
    { id: nouvelId(), hauteurs: [], figure: p.figure, points: p.points, voix }
  ));
}

/** Un évènement et sa date d'attaque dans la mesure. */
interface Segment {
  debut: number;
  e: Evenement;
}

export interface ResultatPose {
  /** L'évènement finalement touché : le nouveau, ou celui qu'on vient d'enrichir. */
  cible: Evenement;
  /** La note est venue s'empiler sur un évènement déjà là, de même attaque. */
  accord: boolean;
}

/**
 * Pose un évènement à une date donnée de la mesure (déjà aimantée par `aimanter`).
 *
 * - Même attaque qu'un évènement existant : les notes s'empilent en **accord**.
 * - Ailleurs : la nouvelle note **occupe sa durée**. Ce qu'elle recouvre est raccourci
 *   (les morceaux restants sont liés) ou effacé, et les trous sont comblés par des silences,
 *   de sorte que la voix remplisse toujours exactement la mesure.
 */
export function poserAuTic(v: Voix, tic: number, nouvel: Evenement, c: Chiffrage): ResultatPose {
  const total = ticsChiffrage(c);
  const t0 = Math.max(0, Math.min(Math.round(tic), Math.max(0, total - 1)));
  const dep = debuts(v);
  const segments: Segment[] = v.evenements.map((e, i) => ({ debut: dep[i], e }));

  const memeAttaque = segments.find(s => s.debut === t0 && !s.e.cache);
  if (memeAttaque && nouvel.hauteurs.length && memeAttaque.e.hauteurs.length) {
    const cible = memeAttaque.e;
    for (const h of nouvel.hauteurs) {
      if (!cible.hauteurs.some(x => memeHauteur(x, h))) cible.hauteurs = trier([...cible.hauteurs, h]);
    }
    return { cible, accord: true };
  }

  // Un n-olet s'écrit par groupe entier : voir `placesDuNolet`.
  const groupe = nouvel.nolet ? placesDuNolet(segments, t0, nouvel, c) : null;
  if (groupe) {
    remplacer(v, groupe.debut, groupe.fin, groupe.places, segments, c);
    return { cible: nouvel, accord: false };
  }

  // Une note binaire ne peut s'attaquer que sur une division binaire. Si elle vise une place de
  // n-olet — c'est le cas d'une note qui quitte son groupe —, elle rejoint le début de ce groupe ;
  // sans quoi le trou qui la précède ne serait pas écrivable en figures binaires.
  const depart = departBinaire(t0, segments);
  const voulue = dureeEvenement(nouvel);
  const place = total - depart;
  const pose = voulue <= place ? nouvel : (redurer(nouvel, place, true)[0] ?? nouvel);
  remplacer(v, depart, depart + dureeEvenement(pose), [{ debut: depart, e: pose }], segments, c);

  return { cible: pose, accord: false };
}

/** Ramène une attaque binaire sur une division binaire (début du n-olet traversé, sinon la grille). */
function departBinaire(t0: number, segments: Segment[]): number {
  if (t0 % PAS_BINAIRE === 0) return t0;
  for (const s of segments) {
    if (!s.e.nolet) continue;
    const span = dureeEvenement(s.e) * s.e.nolet.n;
    if (span <= 0) continue;
    const g0 = Math.floor(s.debut / span) * span;
    if (t0 >= g0 && t0 < g0 + span) return g0;
  }
  return Math.max(0, Math.round(t0 / PAS_BINAIRE) * PAS_BINAIRE);
}

/**
 * Places d'un n-olet posé à `t0` : le groupe entier (`n` places), la note à la sienne et des
 * **silences de n-olet** aux autres — sauf là où une note du même n-olet est déjà écrite, qui reste.
 *
 * Sans cela, poser une seule croche de triolet (8 tics) laissait 16 tics à combler en figures
 * binaires : impossible, donc 4 tics abandonnés et une mesure qui ne tombait plus juste. Et le
 * triolet n'était visible qu'une fois sa dernière note posée, faute de crochet ou de ligature.
 * Rend `null` quand le groupe ne tient pas dans la mesure : la pose redevient ordinaire.
 */
function placesDuNolet(segments: Segment[], t0: number, nouvel: Evenement, c: Chiffrage):
  { debut: number; fin: number; places: Segment[] } | null {
  const nolet = nouvel.nolet;
  if (!nolet || nolet.n < 2) return null;
  const unite = dureeEvenement(nouvel);
  const span = unite * nolet.n;
  const debut = Math.floor(t0 / span) * span;
  if (!Number.isFinite(span) || span <= 0 || debut + span > ticsChiffrage(c)) return null;

  const enPlace = new Map(segments.map(s => [s.debut, s.e]));
  const memeNolet = (e: Evenement | undefined) =>
    !!e?.nolet && e.nolet.n === nolet.n && e.nolet.dans === nolet.dans && dureeEvenement(e) === unite;

  // La note se pose sur la place la plus proche : une visée entre deux places ne doit jamais
  // la faire disparaître (c'est ce qui rendait le triolet inécrivable quand la grille comptait
  // dans une autre unité que le n-olet).
  const visee = debut + Math.max(0, Math.min(nolet.n - 1, Math.round((t0 - debut) / unite))) * unite;

  const places: Segment[] = [];
  for (let k = 0; k < nolet.n; k++) {
    const t = debut + k * unite;
    if (t === visee) { places.push({ debut: t, e: nouvel }); continue; }
    const e = enPlace.get(t);
    // Une note (ou un silence) du même n-olet déjà en place garde sa place.
    places.push({
      debut: t,
      e: e && memeNolet(e) ? e : {
        id: nouvelId(), hauteurs: [], figure: nouvel.figure, points: nouvel.points,
        voix: nouvel.voix, nolet: { ...nolet }
      }
    });
  }
  return { debut, fin: debut + span, places };
}

/**
 * Réécrit la voix : ce qui chevauche `[debut, fin)` est raccourci ou effacé, les nouvelles places
 * s'y installent, et les trous sont comblés par des silences jusqu'à la barre.
 */
function remplacer(v: Voix, debut: number, fin: number, nouveaux: Segment[], segments: Segment[],
  c: Chiffrage): void {
  const total = ticsChiffrage(c);
  const restants: Segment[] = [...nouveaux];
  const ajouter = (t: number, evs: Evenement[]) => evs.reduce((x, e) => {
    restants.push({ debut: x, e });
    return x + dureeEvenement(e);
  }, t);

  const gardes = new Set(nouveaux.map(s => s.e));

  // Un n-olet ne se coupe pas en deux : dès que la fenêtre en entame un, elle est étendue à tout
  // le groupe, qui se dissout. Sinon il resterait des places de n-olet orphelines, et un reliquat
  // que les figures binaires ne savent pas écrire (4 tics après un triolet de croches entamé).
  let ouvert = debut;
  let ferme = fin;
  for (const s of segments) {
    if (!s.e.nolet || gardes.has(s.e)) continue;
    const span = dureeEvenement(s.e) * s.e.nolet.n;
    if (span <= 0) continue;
    const g0 = Math.floor(s.debut / span) * span;
    const g1 = g0 + span;
    if (g1 <= ouvert || g0 >= ferme) continue;
    ouvert = Math.min(ouvert, g0);
    ferme = Math.max(ferme, g1);
  }

  for (const s of segments) {
    if (gardes.has(s.e)) continue;                       // déjà réinstallé à sa place
    const d0 = s.debut;
    const d1 = d0 + dureeEvenement(s.e);
    if (d1 <= ouvert || d0 >= ferme) { restants.push(s); continue; }
    if (d0 < ouvert) ajouter(d0, redurer(s.e, ouvert - d0, true));     // il commence avant : raccourci
    if (d1 > ferme) ajouter(ferme, redurer(s.e, d1 - ferme, d0 >= ouvert)); // il finit après : il reprend plus tard
    // entièrement recouvert : il disparaît
  }

  restants.sort((a, b) => a.debut - b.debut);

  const sortie: Evenement[] = [];
  let t = 0;
  for (const s of restants) {
    if (s.debut < t) continue;
    if (s.debut > t) sortie.push(...silences(s.debut - t, v.numero));
    sortie.push(s.e);
    t = s.debut + dureeEvenement(s.e);
  }
  if (t < total) sortie.push(...silences(total - t, v.numero));
  v.evenements = sortie;
}
