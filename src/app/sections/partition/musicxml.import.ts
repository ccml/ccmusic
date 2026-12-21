/**
 * Import MusicXML (*score-partwise*, `.musicxml` ou `.mxl`).
 *
 * Le fichier vient de l'extérieur : rien n'est pris pour acquis. Les accords plaqués, les liaisons
 * de prolongation, les deux voix par portée et les n-olets sont repris tels quels ; ce que le modèle
 * du site ne sait pas représenter (nuances, articulations, liaisons de phrasé, reprises, arpèges,
 * points d'orgue…) n'est pas ignoré en silence — chaque cas alimente un compte rendu affiché
 * dans la modale d'import.
 */

import {
  Alt, ChangementAttributs, Chiffrage, Cle, CLES_PAR_DEFAUT, EtatAlterations, Evenement, Figure,
  Hauteur, Lettre, Main, Mesure, Mode, NumVoix, Partition,
  TICS_NOIRE, Tonalite, altDeDecalage, armure, contextes, dureeEvenement, mesureVide, midiHauteur,
  midiNaturel, nettoyerChangement, normaliserReprises, nouvelId, Reprise, ticsChiffrage, trier,
  Volta, voixDe
} from './partition.modele';
import { lireMxl } from './mxl';

const FIGURES_XML: Record<string, Figure> = {
  whole: 'ronde', half: 'blanche', quarter: 'noire', eighth: 'croche', '16th': 'double'
};

/** Tonique de chaque armure, en majeur puis en mineur (cycle des quintes). */
const TONIQUES: Record<number, [string, string]> = {
  0: ['C', 'A'], 1: ['G', 'E'], 2: ['D', 'B'], 3: ['A', 'F#'], 4: ['E', 'C#'], 5: ['B', 'G#'],
  6: ['F#', 'D#'], 7: ['C#', 'A#'], [-1]: ['F', 'D'], [-2]: ['Bb', 'G'], [-3]: ['Eb', 'C'],
  [-4]: ['Ab', 'F'], [-5]: ['Db', 'Bb'], [-6]: ['Gb', 'Eb'], [-7]: ['Cb', 'Ab']
};

export interface ResultatImport {
  partition: Partition;
  /** Clés de traduction (`partition.import.*`) de ce qui n'a pas pu être repris. */
  rapport: string[];
}

/**
 * Une partie du fichier, telle que la fenêtre d'import la présente pour choisir.
 *
 * Tout est relevé sans importer : l'utilisateur doit pouvoir lire la liste avant
 * qu'une seule note n'entre dans le modèle.
 */
export interface PartieDisponible {
  /** `id` MusicXML de la partie — c'est lui qui désigne la sélection. */
  id: string;
  /** Nom affichable : celui du fichier, ou « Partie n » à défaut. */
  nom: string;
  genre: Genre;
  portees: number;
  /** Clés rencontrées, du haut vers le bas : `sol`, `fa`, `ut`. */
  cles: Cle[];
  mesures: number;
  notes: number;
  paroles: boolean;
}

/** Ce que le fichier contient, avant tout import. */
export interface AnalyseMusicXml {
  titre: string;
  auteur: string;
  parties: PartieDisponible[];
  /**
   * Ce que l'import prendrait de lui-même : une partie, ou deux à réunir en grande
   * portée. C'est la sélection cochée à l'ouverture de la fenêtre.
   */
  selection: string[];
}

const texte = (e: Element | null, sel: string): string => e?.querySelector(sel)?.textContent?.trim() ?? '';
const nombre = (e: Element | null, sel: string, defaut: number): number => {
  const v = Number(texte(e, sel));
  return Number.isFinite(v) ? v : defaut;
};

/** Le MusicXML d'un fichier, `.mxl` décompressé au besoin. */
export async function lireFichierMusicXml(fichier: File): Promise<string> {
  return /\.mxl$/i.test(fichier.name) ? lireMxl(await fichier.arrayBuffer()) : fichier.text();
}

/** Le titre que l'import donnera, faute de titre dans le fichier. */
export function titreDeFichier(nom: string): string {
  return nom.replace(/\.(musicxml|xml|mxl)$/i, '');
}

export async function depuisFichierMusicXml(fichier: File): Promise<ResultatImport> {
  return depuisMusicXml(await lireFichierMusicXml(fichier), titreDeFichier(fichier.name));
}

/** Ouvre le document et rend sa racine *partwise*, ou lève l'erreur d'affichage. */
function ouvrirDocument(xml: string): { doc: Document; partwise: Element; parts: Element[] } {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('xml');
  const partwise = doc.querySelector('score-partwise');
  if (!partwise) {
    throw new Error(doc.querySelector('score-timewise') ? 'timewise' : 'format');
  }
  const parts = Array.from(partwise.querySelectorAll(':scope > part'));
  if (!parts.length) throw new Error('format');
  return { doc, partwise, parts };
}

/**
 * Ce que le fichier contient, sans rien importer : ses parties, et celles que
 * l'import prendrait tout seul.
 *
 * C'est ce qui alimente la liste de la fenêtre d'import. L'aperçu gravé, lui,
 * demande un vrai import d'une sélection : `depuisMusicXml(xml, titre, ids)`.
 */
export function analyserMusicXml(xml: string, titreDefaut = 'Partition importée'): AnalyseMusicXml {
  const { doc, partwise, parts } = ouvrirDocument(xml);

  const parties = parts.map((part, index) => {
    const declaration = declarationDe(partwise, part);
    const attributs = part.querySelector(':scope > measure attributes');
    const cles = Array.from(part.querySelectorAll(':scope > measure attributes clef'))
      .map(c => cleXmlVers(texte(c, 'sign')))
      .filter((c): c is Cle => c !== null);

    return {
      id: part.getAttribute('id') ?? `P${index + 1}`,
      nom: texte(declaration, 'part-name'), // vide : l'interface affiche « Partie n »
      genre: genreDePartie(partwise, part),
      portees: Math.max(1, nombre(attributs, 'staves', 1)),
      // Dédoublonnées : un fichier réécrit sa clé à chaque système.
      cles: [...new Set(cles)],
      mesures: part.querySelectorAll(':scope > measure').length,
      // Comptées à la main : `:not(:has(rest))` ferait échouer tout l'import sur un
      // navigateur qui ne connaît pas encore `:has`.
      notes: Array.from(part.querySelectorAll('note')).filter(n => !n.querySelector('rest')).length,
      paroles: !!part.querySelector('lyric')
    };
  });

  const choix = choisirParties(partwise, parts);
  const fusion = fusionnerGrandePortee(doc, choix.parties);
  const selection = fusion
    ? choix.parties.map(p => p.getAttribute('id') ?? '')
    : [choix.parties[0].getAttribute('id') ?? ''];

  return {
    titre: texte(partwise, 'work-title') || texte(partwise, 'movement-title') || titreDefaut,
    auteur: texte(partwise, 'creator[type="composer"]') || texte(partwise, 'creator'),
    parties,
    selection: selection.filter(Boolean)
  };
}

/**
 * Les premières mesures de la sélection, importées pour être gravées en aperçu.
 *
 * C'est un vrai import, du vrai module — l'aperçu montre donc exactement ce que
 * « Ouvrir » donnera, et non une approximation dessinée pour la circonstance. Seules
 * les premières mesures sont gardées : il s'agit de reconnaître une partie d'un coup
 * d'œil, pas de lire la pièce.
 *
 * Reprises et crochets de volta sont retirés des mesures gardées : leurs renvois
 * désigneraient des mesures qui ne sont plus là.
 */
export function apercuMusicXml(
  xml: string,
  selection: readonly string[],
  nbMesures = 2,
  titreDefaut = 'Aperçu'
): Partition {
  const { partition } = depuisMusicXml(xml, titreDefaut, selection);
  partition.mesures = partition.mesures.slice(0, Math.max(1, nbMesures)).map(m => {
    const { reprise, volta, ...reste } = m;
    return reste;
  });
  return partition;
}

/**
 * Importe le fichier. `selection` donne les `id` des parties voulues, dans l'ordre :
 * une seule partie telle quelle, ou deux à réunir en grande portée — la première à
 * droite, la seconde à gauche. Sans `selection`, l'import choisit lui-même.
 */
export function depuisMusicXml(
  xml: string,
  titreDefaut = 'Partition importée',
  selection?: readonly string[]
): ResultatImport {
  const { doc, partwise, parts } = ouvrirDocument(xml);

  const rapport = new Set<string>();

  // Une sélection explicite vient de la fenêtre d'import : l'utilisateur a vu la
  // liste et les aperçus, on fait ce qu'il demande sans remettre son choix en
  // question. Sinon, on garde le piano, à défaut un instrument, et la voix
  // seulement s'il n'y a rien d'autre (`choisirParties`).
  const demandees = partiesDemandees(parts, selection);
  const choix = demandees ?? choisirParties(partwise, parts);

  // Une grande portée de piano écrite en deux instruments se réunit avant tout le
  // reste : sinon on importerait la main droite seule. Voir `fusionnerGrandePortee`.
  // La fusion ne porte que sur les parties retenues : dans un chant-piano, elle
  // réunit les deux portées du piano sans jamais y coudre la ligne de chant.
  const fusion = fusionnerGrandePortee(doc, choix.parties, !!demandees);
  if (fusion) rapport.add('partiesFusionnees');
  if (demandees) {
    // Deux parties demandées que l'on n'a pas su réunir : le dire, sinon la seconde
    // main disparaîtrait sans explication.
    if (choix.parties.length > 1 && !fusion) rapport.add('fusionImpossible');
  } else if (parts.length > 1) {
    // Quand la fusion a repris toutes les parties, il n'y a plus qu'une grande portée :
    // « plusieurs parties » contredirait « parties fusionnées » dans le même compte rendu.
    if (!fusion || choix.parties.length < parts.length) rapport.add('plusieursParties');
    if (choix.genre === 'voix') rapport.add('partieVoixRetenue');
    else if (choix.parties.length < parts.length) {
      rapport.add(choix.genre === 'clavier' ? 'partieClavierRetenue' : 'partieInstrumentRetenue');
    }
  }
  const part = fusion ?? choix.parties[0];

  const mesuresXml = Array.from(part.querySelectorAll(':scope > measure'));
  if (!mesuresXml.length) throw new Error('format');

  const attributs = mesuresXml[0].querySelector('attributes');
  const divisions = Math.max(1, nombre(attributs, 'divisions', 1));
  const facteur = TICS_NOIRE / divisions;
  const fifths = Math.max(-7, Math.min(7, nombre(attributs, 'key fifths', 0)));

  const depart = attributs ? lireAttributsXml(attributs, rapport) : {};
  const chiffrage: Chiffrage = depart.chiffrage ?? { num: 4, den: 4 };
  const clesDepart: Record<Main, Cle> = { ...CLES_PAR_DEFAUT, ...(depart.cles ?? {}) };
  if (nombre(attributs, 'staves', 1) > 2) rapport.add('plusPorteesQueDeux');

  const tempoSon = partwise.querySelector('sound[tempo]')?.getAttribute('tempo');
  const tempo = Math.round(Number(tempoSon) || nombre(partwise.querySelector('metronome'), 'per-minute', 92));

  // Une voix MusicXML appartient à la portée où elle écrit le plus de notes. Ses notes écrites
  // sur l'autre portée y sont dessinées (`portee`) sans quitter la voix : c'est ainsi que l'arpège
  // de la Sonate au clair de lune descend en clé de fa tout en restant une seule ligne.
  const compte = new Map<string, Record<Main, number>>();
  part.querySelectorAll('note').forEach(n => {
    const v = texte(n, 'voice') || '1';
    const c = compte.get(v) ?? { droite: 0, gauche: 0 };
    c[porteeDe(n)]++;
    compte.set(v, c);
  });
  const origine = (v: string): Main => {
    const c = compte.get(v);
    return c && c.gauche > c.droite ? 'gauche' : 'droite';
  };
  const numeros: Record<Main, string[]> = { droite: [], gauche: [] };
  [...compte.keys()].sort((x, y) => Number(x) - Number(y)).forEach(v => numeros[origine(v)].push(v));
  if (numeros.droite.length > 2 || numeros.gauche.length > 2) rapport.add('plusDeDeuxVoix');

  /** Hauteur MIDI que le fichier donne pour chaque note : sert à ne garder que les altérations utiles. */
  const attendus = new Map<Hauteur, number>();

  /** Barres de reprise et crochets de volta relevés, par index de mesure. */
  const reprises = new Map<number, Reprise>();
  const voltas = new Map<number, Volta>();
  /** Crochet de volta ouvert, qui court jusqu'à son `stop`. */
  let volta: Volta | null = null;

  /** Changements relevés dans le fichier, par index de mesure (0 = les attributs de départ). */
  const changements = new Map<number, ChangementAttributs>();
  const relever = (i: number, chg: ChangementAttributs) => {
    changements.set(i, fondreAttributs(changements.get(i) ?? {}, chg));
  };

  /** Chiffrage en vigueur pendant la mesure en cours, et celui annoncé pour la suivante. */
  let chCourant: Chiffrage = chiffrage;
  let chProchain: Chiffrage | null = null;

  const mesures: Mesure[] = mesuresXml.map((mx, iMesure) => {
    const m = mesureVide();
    const parMesure = ticsChiffrage(chCourant);
    /** Curseur temporel de la mesure, en tics : avancé par les notes, reculé par <backup>. */
    let pos = 0;
    /** Fin courante de chaque voix du modèle. */
    const fins = new Map<string, number>();
    /** Dernier évènement de chaque voix MusicXML, auquel se rattachent les notes <chord/>. */
    const derniers = new Map<string, Evenement>();

    for (const el of Array.from(mx.children)) {
      switch (el.tagName) {
        case 'backup': pos = Math.max(0, pos - nombre(el, 'duration', 0) * facteur); continue;
        case 'forward': pos += nombre(el, 'duration', 0) * facteur; continue;
        case 'direction':
          if (el.querySelector('dynamics, wedge')) rapport.add('nuances');
          if (el.querySelector('words')) rapport.add('indications');
          if (el.querySelector('segno, coda') || sautParTexte(el)) rapport.add('sautsTexte');
          continue;
        case 'sound':
          if (sautParTexte(el)) rapport.add('sautsTexte');
          continue;
        case 'barline': {
          // `location` dit de quel côté de la mesure est la barre : « left » par défaut à gauche
          // pour une ouverture, « right » (la valeur par défaut de MusicXML) à droite.
          const gauche = el.getAttribute('location') === 'left';
          const repeat = el.querySelector('repeat');
          if (repeat) {
            const sens = repeat.getAttribute('direction');
            if (sens === 'forward') reprises.set(iMesure, { ...(reprises.get(iMesure) ?? {}), ouvre: true });
            else if (sens === 'backward') {
              const fois = Number(repeat.getAttribute('times'));
              reprises.set(iMesure, {
                ...(reprises.get(iMesure) ?? {}),
                ferme: true,
                ...(Number.isInteger(fois) && fois >= 2 && fois <= 32 ? { fois } : {})
              });
            }
          }
          const ending = el.querySelector('ending');
          if (ending) {
            const numeros = (ending.getAttribute('number') ?? '')
              .split(/[,\s]+/).map(Number).filter(x => Number.isInteger(x) && x >= 1 && x <= 32);
            const type = ending.getAttribute('type');
            if (type === 'start') {
              volta = { numeros: numeros.length ? numeros : [1], debut: true };
              voltas.set(iMesure, volta);
            } else if (volta) {
              // `stop` ferme le crochet avec son retour vertical ; `discontinue` le laisse ouvert.
              voltas.set(iMesure, { ...(voltas.get(iMesure) ?? { numeros: volta.numeros }), fin: type === 'stop' });
              volta = null;
            }
          }
          if (!repeat && !ending && el.querySelector('bar-style')) {
            // Barres purement graphiques (double barre, barre épaisse) : sans effet sur la lecture.
            void gauche;
          }
          continue;
        }
        case 'attributes': {
          if (!el.querySelector('key, time, clef')) continue;
          const chg = lireAttributsXml(el, rapport);
          // Un bloc écrit après la dernière note annonce la mesure suivante.
          const pourSuivante = sAppliqueALaSuivante(el) && iMesure + 1 < mesuresXml.length;
          const cible = pourSuivante ? iMesure + 1 : iMesure;
          relever(cible, chg);
          if (chg.chiffrage) {
            if (pourSuivante) chProchain = chg.chiffrage;
            else chCourant = chg.chiffrage;
          }
          continue;
        }
        case 'note': break;
        default: continue;
      }

      if (el.querySelector('grace')) { rapport.add('notesDAgrement'); continue; }
      if (el.querySelector('notations slur')) rapport.add('liaisonsPhrase');
      if (el.querySelector('notations articulations, notations ornaments')) rapport.add('articulations');
      if (el.querySelector('notations fermata')) rapport.add('pointsDOrgue');
      if (el.querySelector('notations arpeggiate')) rapport.add('arpeges');

      const cleXml = texte(el, 'voice') || '1';
      const main = origine(cleXml);
      const numero = numeros[main].indexOf(cleXml) + 1;
      const accord = !!el.querySelector('chord');
      const duree = nombre(el, 'duration', 0) * facteur;
      const liee = !!el.querySelector('tie[type="start"], tied[type="start"]');

      const hauteur: Hauteur | null = el.querySelector('rest') ? null : {
        lettre: (texte(el, 'pitch step') || 'C') as Lettre,
        alt: alterationEcrite(texte(el, 'accidental')),
        octave: Number(texte(el, 'pitch octave')) || 4
      };
      if (hauteur) attendus.set(hauteur, midiNaturel(hauteur) + (Number(texte(el, 'pitch alter')) || 0));

      if (numero < 1 || numero > 2) {
        if (!accord) pos += duree;
        continue;
      }

      // `<chord/>` : la note s'attaque avec la précédente de la même voix, dont elle rejoint l'accord.
      if (accord) {
        const dernier = derniers.get(cleXml);
        if (dernier && hauteur) {
          dernier.hauteurs = trier([...dernier.hauteurs, hauteur]);
          if (liee) dernier.liee = true;
        } else {
          rapport.add('accordsSimplifies');
        }
        continue;
      }

      const typeXml = texte(el, 'type');
      let figure = FIGURES_XML[typeXml];
      if (!figure) {
        if (typeXml) rapport.add('dureesInconnues');
        figure = figureDepuisDuree(duree);
      }
      const e: Evenement = {
        id: nouvelId(),
        hauteurs: hauteur ? [hauteur] : [],
        figure,
        points: Math.min(2, el.querySelectorAll('dot').length) as 0 | 1 | 2,
        voix: numero as NumVoix
      };
      if (liee) e.liee = true;
      const n = Number(texte(el, 'time-modification actual-notes'));
      const dans = Number(texte(el, 'time-modification normal-notes'));
      if (n > 1 && dans > 0) e.nolet = { n, dans };
      const doigte = Number(texte(el, 'technical fingering'));
      if (doigte >= 1 && doigte <= 5) e.doigte = doigte;
      if (porteeDe(el) !== main) e.portee = porteeDe(el);
      if (!hauteur && el.getAttribute('print-object') === 'no') e.cache = true;

      // Un trou dans la voix (<forward>, ou voix qui commence après le premier temps) est comblé
      // par des silences cachés : chaque évènement garde ainsi sa place exacte dans la mesure.
      const cle = `${main}:${numero}`;
      const fin = fins.get(cle) ?? 0;
      const v = voixDe(m, main, numero as NumVoix);
      if (pos > fin) v.evenements.push(...silencesCaches(pos - fin, numero as NumVoix));
      v.evenements.push(e);
      derniers.set(cleXml, e);
      fins.set(cle, Math.max(pos, fin) + dureeEvenement(e));
      pos += duree;
    }

    // Une voix qui s'arrête avant la barre est complétée ; une voix trop longue est signalée.
    m.voix.filter(v => v.evenements.length).forEach(v => {
      const total = v.evenements.reduce((t, x) => t + dureeEvenement(x), 0);
      if (total < parMesure) v.evenements.push(...silencesCaches(parMesure - total, v.numero));
      const final = v.evenements.reduce((t, x) => t + dureeEvenement(x), 0);
      if (final !== parMesure) rapport.add('mesuresIncompletes');
    });
    if (chProchain) { chCourant = chProchain; chProchain = null; }
    return m;
  });

  // Les changements relevés deviennent les attributs des mesures ; ceux de la mesure 0 sont
  // les attributs de départ de la partition, déjà lus plus haut.
  for (const [i, chg] of changements) {
    if (i > 0 && i < mesures.length) mesures[i].attributs = chg;
  }
  for (const [i, r] of reprises) {
    if (i < mesures.length && (r.ouvre || r.ferme)) mesures[i].reprise = r;
  }
  // Un crochet s'étend sur toutes les mesures qu'il couvre : le fichier ne marque que ses bouts.
  for (const [i, v] of voltas) {
    if (i < mesures.length) mesures[i].volta = v;
  }
  etendreVoltas(mesures, voltas);

  const modeXml = texte(attributs, 'key mode');
  const mode: Mode = modeXml === 'minor' ? 'mineur' : modeXml === 'major' ? 'majeur'
    : devinerMode(mesures, fifths, attendus);

  const partition: Partition = {
    id: nouvelId(),
    titre: texte(partwise, 'work-title') || texte(partwise, 'movement-title') || titreDefaut,
    auteur: texte(partwise, 'creator[type="composer"]') || texte(partwise, 'creator'),
    tonalite: tonaliteDe(fifths, mode),
    chiffrage,
    cles: clesDepart,
    // MusicXML dit lui-même si la première mesure est une anacrouse ; sans cette déclaration,
    // une pièce qui commence par un vrai 2/4 avant de passer au 4/4 serait lue comme une levée.
    levee: mesuresXml[0].getAttribute('implicit') === 'yes'
      ? true
      : (changements.has(1) && !!changements.get(1)?.chiffrage ? false : undefined),
    tempo: Math.max(20, Math.min(300, tempo || 92)),
    niveau: 1,
    mesures,
    maj: Date.now(),
    version: 2
  };
  // Un fichier réécrit souvent l'armure ou la clé sans qu'elles changent : ces faux changements
  // feraient graver une armure de courtoisie au milieu du morceau.
  partition.mesures.forEach((_, i) => nettoyerChangement(partition, i));
  normaliserReprises(partition);
  garderAlterationsUtiles(partition, attendus);
  return { partition, rapport: [...rapport] };
}

/** Clé du site pour un `<clef>` MusicXML. Une clé exotique (percussion, tablature) est ignorée. */
function cleXmlVers(sign: string): Cle | null {
  switch (sign) {
    case 'G': return 'sol';
    case 'F': return 'fa';
    case 'C': return 'ut';
    default: return null;
  }
}

/**
 * Lit un bloc `<attributes>` : armure, chiffrage et clés. Rien n'est supposé présent — un bloc
 * ne porte souvent qu'un seul des trois, et c'est précisément ce qui change à cet endroit.
 */
function lireAttributsXml(el: Element, rapport: Set<string>): ChangementAttributs {
  const chg: ChangementAttributs = {};

  const key = el.querySelector('key');
  if (key) {
    const fifths = Math.max(-7, Math.min(7, nombre(key, 'fifths', 0)));
    const modeXml = texte(key, 'mode');
    chg.tonalite = tonaliteDe(fifths, modeXml === 'minor' ? 'mineur' : 'majeur');
  }

  const time = el.querySelector('time');
  if (time) {
    const den = nombre(time, 'beat-type', 4);
    let ch: Chiffrage = {
      num: Math.max(1, nombre(time, 'beats', 4)),
      den: [1, 2, 4, 8, 16].includes(den) ? den : 4
    };
    // « C barré » : un 4/4 noté alla breve se compte à la blanche. Même durée, deux temps.
    if (time.getAttribute('symbol') === 'cut' && ch.num * 4 / ch.den === 4) ch = { num: 2, den: 2 };
    chg.chiffrage = ch;
  }

  const cles: Partial<Record<Main, Cle>> = {};
  let aUneCle = false;
  for (const clef of Array.from(el.querySelectorAll('clef'))) {
    const c = cleXmlVers(texte(clef, 'sign'));
    if (!c) { rapport.add('clesInconnues'); continue; }
    // `number` désigne la portée : 2 est celle du bas, tout le reste celle du haut.
    cles[clef.getAttribute('number') === '2' ? 'gauche' : 'droite'] = c;
    aUneCle = true;
  }
  if (aUneCle) chg.cles = cles;

  return chg;
}

/** Fusionne deux relevés d'attributs, le second l'emportant. */
function fondreAttributs(a: ChangementAttributs, b: ChangementAttributs): ChangementAttributs {
  const cles = a.cles || b.cles ? { ...(a.cles ?? {}), ...(b.cles ?? {}) } : undefined;
  const r: ChangementAttributs = { ...a, ...b };
  if (cles) r.cles = cles; else delete r.cles;
  return r;
}

/**
 * Un bloc `<attributes>` écrit après la dernière note d'une mesure s'applique à la mesure
 * suivante : c'est ainsi que certains éditeurs annoncent un changement en fin de ligne.
 */
function sAppliqueALaSuivante(el: Element): boolean {
  for (let x = el.nextElementSibling; x; x = x.nextElementSibling) {
    if (x.tagName === 'note') return false;
  }
  return true;
}

/**
 * MusicXML ne marque que le début et la fin d'un crochet de volta ; le modèle le porte sur
 * chacune de ses mesures, ce qui permet au déroulé de décider mesure par mesure.
 */
function etendreVoltas(mesures: Mesure[], voltas: Map<number, Volta>): void {
  const bornes = [...voltas.keys()].sort((a, b) => a - b);
  for (let k = 0; k < bornes.length; k++) {
    const debut = voltas.get(bornes[k]);
    if (!debut?.debut) continue;
    const fin = bornes.find(x => x > bornes[k]) ?? bornes[k];
    for (let i = bornes[k] + 1; i <= fin && i < mesures.length; i++) {
      if (!mesures[i].volta) mesures[i].volta = { numeros: [...debut.numeros] };
    }
  }
}

/**
 * Saut écrit — *da capo*, *dal segno*, *Fine*, *Coda*. Ce sont des renvois par texte, d'une autre
 * nature que les barres de reprise : le modèle ne les représente pas, l'import les signale.
 */
function sautParTexte(el: Element): boolean {
  const son = el.tagName === 'sound' ? el : el.querySelector('sound');
  if (son && ['dacapo', 'dalsegno', 'tocoda', 'fine', 'segno', 'coda'].some(a => son.hasAttribute(a))) {
    return true;
  }
  return /\b(d\.?\s?c\.?|da\s+capo|d\.?\s?s\.?|dal\s+segno|al\s+fine|al\s+coda)\b/i
    .test(el.querySelector('words')?.textContent ?? '');
}

function porteeDe(el: Element): Main {
  return texte(el, 'staff') === '2' ? 'gauche' : 'droite';
}

// ---------- Grande portée écrite en deux instruments ----------

/**
 * Nature d'une partie, dans l'ordre où le site la préfère : le piano d'abord,
 * puis n'importe quel instrument, et la voix en dernier.
 */
export type Genre = 'clavier' | 'instrument' | 'voix';

const GENRES: Genre[] = ['clavier', 'instrument', 'voix'];

/** Ce qui désigne un clavier. `keyboard` et `clavier` : ce qu'écrivent certains éditeurs. */
const MOTS_CLAVIER = /piano|pianoforte|klavier|keyboard|clavier|celesta/i;

/**
 * Ce qui désigne une voix — **sauf** « voice » et « voix » tout court.
 *
 * Audiveris nomme *toutes* ses parties d'une portée « Voice » et toutes celles de
 * deux portées « Piano » : ce sont ses noms par défaut, qui ne disent que le
 * nombre de portées (`LogicalPart.getDefaultName`, constantes
 * `defaultSingleStaffPartName` et `defaultDoubleStaffPartName`). Prendre « Voice »
 * pour du chant écarterait la moitié d'un vrai scan. Pour une page reconnue, c'est
 * donc la présence de **paroles** qui tranche.
 *
 * `alto` est volontairement absent : c'est aussi un instrument à cordes.
 */
const MOTS_VOIX =
  /soprano|mezzo|contralto|t[eé]nor|baryton|basse chant|vocal|chant|ch(?:œ|oe)ur|chorus|satb/i;

/** Le `<score-part>` qui décrit une partie, retrouvé par son `id`. */
function declarationDe(partwise: Element, part: Element): Element | null {
  const identifiant = part.getAttribute('id') ?? '';
  return Array.from(partwise.querySelectorAll('part-list score-part'))
    .find(sp => sp.getAttribute('id') === identifiant) ?? null;
}

/** Nature d'une partie, d'après son nom, son instrument MIDI, ses portées et ses paroles. */
function genreDePartie(partwise: Element, part: Element): Genre {
  const declaration = declarationDe(partwise, part);

  const nom = [
    texte(declaration, 'part-name'),
    texte(declaration, 'part-abbreviation'),
    texte(declaration, 'score-instrument instrument-name')
  ].join(' ');
  const programme = Number(texte(declaration, 'midi-instrument midi-program'));
  const portees = nombre(part.querySelector(':scope > measure attributes'), 'staves', 1);

  // General MIDI : 1 à 8, la famille des pianos. Deux portées : une grande portée,
  // donc un clavier — c'est aussi ce qu'Audiveris signale sans le nommer.
  if (MOTS_CLAVIER.test(nom) || (programme >= 1 && programme <= 8) || portees >= 2) {
    return 'clavier';
  }
  // 53 à 55 : les voix de la table General MIDI (Choir Aahs, Voice Oohs, Synth Voice).
  if (part.querySelector('lyric') || (programme >= 53 && programme <= 55) || MOTS_VOIX.test(nom)) {
    return 'voix';
  }
  return 'instrument';
}

/** Un choix de parties : celles à reprendre, et la nature qui les a désignées. */
interface Choix {
  parties: Element[];
  genre: Genre;
}

/**
 * Les parties que l'utilisateur a cochées dans la fenêtre d'import, dans **son**
 * ordre : la première ira à la main droite, la seconde à la main gauche.
 *
 * Rend `null` si rien n'est demandé, ou si aucun `id` ne correspond — un fichier
 * rouvert après coup ne doit pas échouer sur une sélection devenue caduque. Au delà
 * de deux parties, les suivantes sont ignorées : le modèle du site n'a que deux
 * portées, et c'est la fenêtre qui empêche d'en cocher plus.
 */
function partiesDemandees(
  parts: Element[],
  selection: readonly string[] | undefined
): Choix | null {
  if (!selection?.length) return null;
  const parties = selection
    .map(id => parts.find(p => p.getAttribute('id') === id))
    .filter((p): p is Element => !!p)
    .slice(0, 2);
  return parties.length ? { parties, genre: 'instrument' } : null;
}

/**
 * Les parties à reprendre parmi celles du fichier : celles du meilleur genre
 * présent, dans l'ordre du fichier.
 *
 * Un chant-piano écarte la ligne de chant et garde le piano ; un recueil de parties
 * séparées garde la première partie instrumentale ; un chœur à quatre voix, qui
 * n'a rien d'autre, garde sa première voix. On ne mélange jamais deux genres :
 * c'est ce qui permet à la fusion en grande portée de ne voir que du piano.
 */
function choisirParties(partwise: Element, parts: Element[]): Choix {
  if (parts.length === 1) {
    return { parties: parts, genre: genreDePartie(partwise, parts[0]) };
  }

  const genres = new Map<Element, Genre>(parts.map(p => [p, genreDePartie(partwise, p)]));
  for (const genre of GENRES) {
    const parties = parts.filter(p => genres.get(p) === genre);
    if (parties.length) return { parties, genre };
  }
  return { parties: parts, genre: 'instrument' };
}

/**
 * Réunit deux parties d'une portée chacune — clé de sol puis clé de fa — en une
 * seule partie à deux portées, et rend cette partie synthétique.
 *
 * C'est une grande portée de piano que le logiciel d'origine a notée comme deux
 * instruments séparés. Audiveris le fait dès qu'il ne reconnaît pas l'accolade,
 * ce qui arrive souvent sur une photo ; d'autres éditeurs le font aussi. Sans
 * cela, l'import ne garderait que la première partie : la main gauche
 * disparaîtrait en silence, avec pour seul indice une ligne de compte rendu.
 *
 * Rend `null` dès que le moindre doute subsiste — un vrai duo violon-piano ne
 * doit surtout pas être écrasé en une grande portée.
 *
 * `forcee` lève la condition des clés, et elle seule : l'utilisateur qui a coché
 * deux parties dans la fenêtre d'import a vu leurs aperçus et sait ce qu'il
 * réunit, fût-ce deux clés de sol. Les deux autres conditions restent, parce
 * qu'elles ne sont pas affaire de goût : sans le même nombre de mesures ni la même
 * unité de temps, la fusion écrirait n'importe quoi.
 */
function fusionnerGrandePortee(doc: Document, parts: Element[], forcee = false): Element | null {
  if (parts.length !== 2) return null;
  const [haut, bas] = parts;

  const mesuresHaut = Array.from(haut.querySelectorAll(':scope > measure'));
  const mesuresBas = Array.from(bas.querySelectorAll(':scope > measure'));
  if (!mesuresHaut.length || mesuresHaut.length !== mesuresBas.length) return null;

  const attHaut = mesuresHaut[0].querySelector('attributes');
  const attBas = mesuresBas[0].querySelector('attributes');
  if (!attHaut || !attBas) return null;

  // Chacune doit bien être une portée seule…
  if (nombre(attHaut, 'staves', 1) > 1 || nombre(attBas, 'staves', 1) > 1) return null;
  // …compter le temps de la même façon…
  if (nombre(attHaut, 'divisions', 1) !== nombre(attBas, 'divisions', 1)) return null;
  // …et former une main droite au-dessus d'une main gauche.
  if (!forcee && (texte(attHaut, 'clef sign') !== 'G' || texte(attBas, 'clef sign') !== 'F')) {
    return null;
  }

  const fusion = doc.createElement('part');
  fusion.setAttribute('id', haut.getAttribute('id') ?? 'P1');

  mesuresHaut.forEach((mesureHaut, i) => {
    const mesure = doc.createElement('measure');
    for (const attribut of Array.from(mesureHaut.attributes)) {
      mesure.setAttribute(attribut.name, attribut.value);
    }

    // Portée du haut, telle quelle, avec sa portée marquée sur chaque note.
    let position = 0;
    for (const el of Array.from(mesureHaut.children)) {
      const copie = el.cloneNode(true) as Element;
      switch (el.tagName) {
        case 'note':
          marquerPortee(doc, copie, '1');
          if (!copie.querySelector('chord')) position += nombre(copie, 'duration', 0);
          break;
        case 'forward': position += nombre(copie, 'duration', 0); break;
        case 'backup': position = Math.max(0, position - nombre(copie, 'duration', 0)); break;
        case 'attributes': if (i === 0) completerAttributs(doc, copie, attBas); break;
      }
      mesure.appendChild(copie);
    }

    // Retour au début de la mesure avant d'écrire la portée du bas.
    if (position > 0) {
      const retour = doc.createElement('backup');
      const duree = doc.createElement('duration');
      duree.textContent = String(position);
      retour.appendChild(duree);
      mesure.appendChild(retour);
    }

    for (const el of Array.from(mesuresBas[i].children)) {
      // La mise en page et les barres de mesure sont déjà venues avec le haut.
      if (el.tagName === 'print' || el.tagName === 'barline') continue;

      const copie = el.cloneNode(true) as Element;
      if (el.tagName === 'attributes') {
        if (!reduireAttributsDuBas(copie)) continue;
      } else if (el.tagName === 'note') {
        marquerPortee(doc, copie, '2');
        decalerVoix(doc, copie);
      }
      mesure.appendChild(copie);
    }

    fusion.appendChild(mesure);
  });

  return fusion;
}

/** Marque la portée d'une note, sans écraser celle que le fichier donnerait déjà. */
function marquerPortee(doc: Document, note: Element, numero: string): void {
  if (note.querySelector('staff')) return;
  const portee = doc.createElement('staff');
  portee.textContent = numero;
  note.appendChild(portee);
}

/**
 * Décale les voix de la portée du bas (1 → 5, comme le fait MuseScore).
 *
 * Sans ce décalage, les deux mains partageraient la voix « 1 » et le modèle les
 * verrait comme une seule ligne passant d'une portée à l'autre — la règle écrite
 * pour l'arpège de la Sonate au clair de lune se retournerait contre nous.
 */
function decalerVoix(doc: Document, note: Element): void {
  const voix = note.querySelector('voice');
  if (voix) {
    voix.textContent = String((Number(voix.textContent) || 1) + 4);
    return;
  }
  const ajout = doc.createElement('voice');
  ajout.textContent = '5';
  note.appendChild(ajout);
}

/** Déclare les deux portées et numérote les clés sur les attributs de la première mesure. */
function completerAttributs(doc: Document, attributs: Element, attBas: Element): void {
  const cleHaut = attributs.querySelector('clef');
  const cleBas = attBas.querySelector('clef')?.cloneNode(true) as Element | undefined;

  if (!attributs.querySelector('staves')) {
    const portees = doc.createElement('staves');
    portees.textContent = '2';
    attributs.insertBefore(portees, cleHaut);
  }
  cleHaut?.setAttribute('number', '1');
  if (cleBas) {
    cleBas.setAttribute('number', '2');
    attributs.appendChild(cleBas);
  }
}

/**
 * Ne garde des attributs de la portée du bas que ce qui lui est propre — sa clé.
 * Rend false s'il ne reste rien à écrire.
 *
 * Les divisions, l'armure et le chiffrage sont ceux du morceau, déjà posés par le
 * haut : les répéter ferait croire à un changement en cours de partition.
 */
function reduireAttributsDuBas(attributs: Element): boolean {
  for (const el of Array.from(attributs.children)) {
    if (el.tagName === 'clef') el.setAttribute('number', '2');
    else attributs.removeChild(el);
  }
  return attributs.children.length > 0;
}

export function tonaliteDe(fifths: number, mode: Mode): Tonalite {
  const t = TONIQUES[fifths][mode === 'mineur' ? 1 : 0];
  return { tonique: t[0] as Lettre, alt: (t[1] as Alt) || null, mode };
}

/** Altération *affichée* par le fichier (`<accidental>`), s'il y en a une. */
function alterationEcrite(accidental: string): Alt {
  switch (accidental) {
    case 'sharp': return '#';
    case 'flat': return 'b';
    case 'natural': return 'n';
    case 'double-sharp': case 'sharp-sharp': return 'x';
    case 'flat-flat': case 'double-flat': return 'bb';
    default: return null;
  }
}

/**
 * Ne garde une altération écrite que là où elle sert. L'import lit la hauteur réelle (`<alter>`)
 * de chaque note, puis rejoue la partition comme la lecture le fera — armure, altérations valables
 * jusqu'à la barre — et n'ajoute une altération explicite que là où le résultat diffère.
 * Sans cela, chaque fa♯ d'une pièce en ré majeur portait un dièse déjà donné par l'armure.
 */
export function garderAlterationsUtiles(p: Partition, attendus: Map<Hauteur, number>): void {
  // L'armure peut changer en cours de morceau : chaque mesure se relit sous celle qui la régit,
  // sinon un fa de la section en sol majeur repartirait avec un dièse écrit inutile.
  const ctx = contextes(p);
  p.mesures.forEach((m, i) => {
    const etat = new EtatAlterations(armure(ctx[i].tonalite));
    const curseurs = m.voix.map(v => ({ v, t: 0, i: 0 }));
    for (; ;) {
      const c = curseurs.filter(x => x.i < x.v.evenements.length).sort((a, b) => a.t - b.t)[0];
      if (!c) break;
      const e = c.v.evenements[c.i];
      e.hauteurs.forEach(h => {
        const voulu = attendus.get(h);
        const obtenu = midiHauteur(h, etat);
        if (voulu !== undefined && obtenu !== voulu) {
          h.alt = altDeDecalage(voulu - midiNaturel(h));
          midiHauteur(h, etat); // l'altération ajoutée vaut à son tour jusqu'à la barre
        }
      });
      c.t += dureeEvenement(e);
      c.i++;
    }
  });
}

/**
 * Tonalité absente du fichier (`<mode>` manquant) : on regarde la note la plus grave de la dernière
 * mesure. Si c'est la tonique de la relative mineure, la pièce est mineure.
 */
function devinerMode(mesures: Mesure[], fifths: number, attendus: Map<Hauteur, number>): Mode {
  for (let i = mesures.length - 1; i >= 0; i--) {
    const midis: number[] = [];
    mesures[i].voix.forEach(v => v.evenements.forEach(e => e.hauteurs.forEach(h => {
      const midi = attendus.get(h);
      if (midi !== undefined) midis.push(midi);
    })));
    if (!midis.length) continue;
    const basse = ((Math.min(...midis) % 12) + 12) % 12;
    return basse === classeDe(TONIQUES[fifths][1]) ? 'mineur' : 'majeur';
  }
  return 'majeur';
}

function classeDe(nom: string): number {
  const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  return ((base[nom[0]] + (nom[1] === '#' ? 1 : nom[1] === 'b' ? -1 : 0)) % 12 + 12) % 12;
}

/** Silences cachés d'une durée donnée, décomposée en figures (triolets compris). */
function silencesCaches(duree: number, voix: NumVoix): Evenement[] {
  const figures: { t: number; figure: Figure; points: 0 | 1; nolet?: { n: number; dans: number } }[] = [
    { t: TICS_NOIRE * 4, figure: 'ronde', points: 0 },
    { t: TICS_NOIRE * 3, figure: 'blanche', points: 1 },
    { t: TICS_NOIRE * 2, figure: 'blanche', points: 0 },
    { t: TICS_NOIRE * 1.5, figure: 'noire', points: 1 },
    { t: TICS_NOIRE, figure: 'noire', points: 0 },
    { t: TICS_NOIRE * 2 / 3, figure: 'noire', points: 0, nolet: { n: 3, dans: 2 } },
    { t: TICS_NOIRE / 2, figure: 'croche', points: 0 },
    { t: TICS_NOIRE / 3, figure: 'croche', points: 0, nolet: { n: 3, dans: 2 } },
    { t: TICS_NOIRE / 4, figure: 'double', points: 0 },
    { t: TICS_NOIRE / 6, figure: 'double', points: 0, nolet: { n: 3, dans: 2 } }
  ];
  const res: Evenement[] = [];
  let reste = duree;
  for (const f of figures) {
    while (reste >= f.t - 1e-9) {
      const e: Evenement = { id: nouvelId(), hauteurs: [], figure: f.figure, points: f.points, voix, cache: true };
      if (f.nolet) e.nolet = f.nolet;
      res.push(e);
      reste -= f.t;
    }
  }
  return res;
}

function figureDepuisDuree(tics: number): Figure {
  const table: [number, Figure][] = [
    [TICS_NOIRE * 4, 'ronde'], [TICS_NOIRE * 2, 'blanche'], [TICS_NOIRE, 'noire'],
    [TICS_NOIRE / 2, 'croche'], [TICS_NOIRE / 4, 'double']
  ];
  return table.reduce((meilleure, [t, f]) =>
    Math.abs(t - tics) < Math.abs(valeur(meilleure) - tics) ? f : meilleure, 'noire' as Figure);
}

function valeur(f: Figure): number {
  return { ronde: TICS_NOIRE * 4, blanche: TICS_NOIRE * 2, noire: TICS_NOIRE, croche: TICS_NOIRE / 2, double: TICS_NOIRE / 4 }[f];
}

