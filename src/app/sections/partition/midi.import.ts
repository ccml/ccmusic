/**
 * Import MIDI → Partition : un fichier .mid devient une partition du site, affichée et modifiable.
 *
 * Le fichier est d'abord lu par `midi.lecture.ts` (le même lecteur que pour l'écoute). Le rythme est
 * pris en tics du fichier, pas en secondes : ce qui est écrit à la noire reste à la noire, quel que
 * soit le tempo. Un MIDI ne dit ni les mains, ni les voix, ni l'orthographe des notes : on les déduit,
 * et ce qui a dû être approché alimente le compte rendu (clés `partition.import.*`), comme à
 * l'import MusicXML.
 */

import {
  Evenement, Hauteur, LETTRES, Lettre, Main, Mesure, Mode, NumVoix, Partition, TICS_NOIRE, Tonalite,
  Chiffrage, DureeEcrite, Voix, decouperDuree, dureeEvenement, estSilence, mesureVide, nouvelId,
  nettoyerChangement, normaliserReprises, quintesTonalite, ticsChiffrage, ticsTemps, voixDe
} from './partition.modele';
import { garderAlterationsUtiles, tonaliteDe } from './musicxml.import';
import { CANAL_PERCUSSIONS, MorceauMidi, NoteMidi, depuisFichierMidi, titreDuFichier } from './midi.lecture';
import type { ResultatImport } from './musicxml.import';

/** Pas d'arrondi du rythme, en tics du site : la double croche (6) ou la croche (12). */
export type PasImport = 6 | 12;

export interface OptionsImportMidi {
  /** Pistes à reprendre (index des pistes du fichier). Par défaut : toutes, sauf la batterie. */
  pistes?: ReadonlySet<number>;
  /** Pas de la grille rythmique. Par défaut : la double croche. */
  pas?: PasImport;
  /** Titre à défaut de celui du fichier. */
  titre?: string;
  /** Reconnaître les triolets (vrai par défaut). À couper pour un enregistrement très libre. */
  triolets?: boolean;
  /** Replier une section jouée deux fois en barres de reprise (vrai par défaut). */
  reprises?: boolean;
}

/**
 * Réglages du partage des mains (voir `partagerMains`), choisis sur les quatre fichiers d'essai
 * fusionnés en une piste : 92 % des notes dans la bonne main, contre 86 % avec un partage fixe au
 * do central. `accordCoupe` : coût d'un accord serré partagé entre les mains ; `suivi` : vitesse à
 * laquelle les centres suivent le jeu. (Compter aussi les notes encore tenues n'apporte rien : la
 * pédale tient la basse, la main est déjà ailleurs.)
 */
export const REGLAGES_MAINS = { accordCoupe: 4, suivi: 0.2 };

/** Écart qu'une main tient sans peine (une dixième) ; au-delà, l'accord est pénalisé. */
const ECART_MAIN = 16;
const DEMI_TONS: Record<Lettre, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const MAJEURE = [0, 2, 4, 5, 7, 9, 11];
const MINEURE = [0, 2, 3, 5, 7, 8, 10];
/** Place de chaque lettre naturelle sur la ligne des quintes (fa −1, do 0, sol 1… si 5). */
const QUINTE_LETTRE: Record<Lettre, number> = { F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5 };
/**
 * Les notes hors gamme s'écrivent au plus près du centre de la tonalité sur la ligne des quintes,
 * déplacé de deux quintes vers les dièses : en do, do♯ fa♯ sol♯ (sensibles des tons voisins),
 * mais mi♭ et si♭ — et pas ré♯ ni la♯.
 */
const DECALAGE_CENTRE = 2;
/** Profils de Krumhansl-Kessler : poids de chaque degré dans une tonalité majeure / mineure. */
const PROFIL_MAJEUR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const PROFIL_MINEUR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
/** Armure de la tonalité majeure bâtie sur chaque classe de hauteur (le moins d'altérations). */
const QUINTES_MAJEUR = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];

/** Une note ramenée sur la grille du site (tics depuis le début du morceau). */
export interface NoteGrille { midi: number; debut: number; fin: number; source: string }
/** Un accord à écrire dans une voix, de `debut` à `fin`. */
export interface Bloc { debut: number; fin: number; midis: number[] }

export async function depuisFichierMidiPartition(fichier: File, o: OptionsImportMidi = {}): Promise<ResultatImport> {
  const morceau = await depuisFichierMidi(fichier);
  return depuisMorceauMidi(morceau, { titre: titreDuFichier(fichier.name), ...o });
}

export function depuisMorceauMidi(m: MorceauMidi, o: OptionsImportMidi = {}): ResultatImport {
  const rapport = new Set<string>();
  const pas = o.pas ?? 6;
  const pistes = o.pistes ?? new Set(m.pistes.filter(p => !p.percussions).map(p => p.index));
  if (m.notes.some(n => n.canal === CANAL_PERCUSSIONS)) rapport.add('midiPercussions');
  const choisies = m.notes.filter(n => n.canal !== CANAL_PERCUSSIONS && pistes.has(n.piste));
  if (!choisies.length) throw new Error('vide');

  // ---- Rythme : tics du fichier → tics du site, puis grille.
  const facteur = m.ticsParNoire ? TICS_NOIRE / m.ticsParNoire : 0;
  // Fichier en temps SMPTE : pas de noire dans le fichier, on compte comme à 120 à la noire.
  const versSite = (n: NoteMidi): [number, number] => facteur
    ? [n.tic * facteur, (n.tic + n.ticsTouche) * facteur]
    : [n.debut * 2 * TICS_NOIRE, (n.debut + n.duree) * 2 * TICS_NOIRE];
  if (!facteur) rapport.add('midiTempsReel');

  // Source d'une note, pour choisir les mains : sa piste, ou son canal si tout tient sur une piste
  // (format 0). Deux voix d'une même piste sur deux canaux restent ainsi dans la même main.
  const plusieursPistes = new Set(choisies.map(n => n.piste)).size > 1;
  const brutes = choisies.map(n => {
    const [d, f] = versSite(n);
    return { midi: n.midi, d, f, source: plusieursPistes ? `p${n.piste}` : `c${n.canal}` };
  });

  // ---- Mesures : le chiffrage qui couvre le plus de morceau, sinon 4/4. Une première mesure
  // plus courte est une levée : on décale tout pour que les barres tombent juste, puis on rend
  // sa longueur à la levée en retirant les silences ainsi ajoutés (voir `rendreLaLevee`).
  // Les mesures vides du début sautent.
  const fin0 = brutes.reduce((x, n) => Math.max(x, n.f), 0);
  const { chiffrage: lu, levee, autresChangements } = choisirChiffrage(m, facteur, fin0);
  const chiffrage = lu && [1, 2, 4, 8, 16].includes(lu.den)
    ? { num: Math.max(1, Math.min(16, lu.num)), den: lu.den }
    : { num: 4, den: 4 };
  if (!lu) rapport.add('midiChiffrageAbsent');
  // Le chiffrage reste unique : la quantification s'appuie sur une grille régulière, et un MIDI
  // indique rarement ses changements de mesure de façon exploitable. Les changements d'armure,
  // eux, sont repris — ils ne touchent pas à l'axe du temps.
  if (autresChangements) rapport.add('changementsEnCours');
  const parMesure = ticsChiffrage(chiffrage);
  const temps = pulsation(chiffrage);
  // Le fichier ne déclare pas toujours sa levée : beaucoup n'ont qu'un seul chiffrage.
  const anacrouse = levee > 0 && levee < parMesure ? levee : devinerLevee(brutes, parMesure);
  const comblee = anacrouse > 0 ? parMesure - anacrouse : 0;
  if (comblee) {
    brutes.forEach(n => { n.d += comblee; n.f += comblee; });
  }
  const premier = brutes.reduce((x, n) => Math.min(x, Math.round(n.d / pas) * pas), Infinity);
  const vide = Math.floor(premier / parMesure) * parMesure;
  brutes.forEach(n => { n.d -= vide; n.f -= vide; });

  // ---- Tonalité : celle du fichier, sinon devinée d'après les notes.
  let tonalite: Tonalite;
  if (m.armure) {
    tonalite = tonaliteDe(m.armure.quintes, m.armure.mineur ? 'mineur' : 'majeur');
  } else {
    tonalite = devinerTonalite(brutes.map(n => ({ midi: n.midi, debut: n.d, fin: n.f })));
    rapport.add('midiTonaliteDevinee');
  }
  // ---- Changements d'armure : le fichier les date en tics, on les pose sur la barre la plus proche.
  const jalons: { mesure: number; tonalite: Tonalite }[] = [];
  if (m.armure) {
    for (const a of m.armures.slice(1)) {
      const mesure = Math.round((a.tic * facteur + comblee - vide) / parMesure);
      if (mesure > 0) jalons.push({ mesure, tonalite: tonaliteDe(a.quintes, a.mineur ? 'mineur' : 'majeur') });
    }
  }

  /** Tonalité en vigueur à une mesure : c'est elle qui décide de l'orthographe des notes. */
  const tonaliteDeMesure = (i: number): Tonalite => {
    let t = tonalite;
    for (const x of jalons) { if (x.mesure > i) break; t = x.tonalite; }
    return t;
  };
  const ecritures = new Map<string, (midi: number) => Hauteur>();
  const ecrire = (midi: number, iMesure: number): Hauteur => {
    const t = tonaliteDeMesure(iMesure);
    const cle = `${t.tonique}${t.alt ?? ''}${t.mode}`;
    let f = ecritures.get(cle);
    if (!f) { f = orthographe(t); ecritures.set(cle, f); }
    return f(midi);
  };

  // ---- Mains : deux sources (pistes ou canaux) → une par main ; sinon partage au do central.
  const sources = [...new Set(brutes.map(n => n.source))];
  const devinees = partagerMains(brutes);
  const mainDevinee = new Map(brutes.map((n, i) => [n, devinees[i]]));
  let mainDeNote = (n: { midi: number; source: string }): Main => mainDevinee.get(n as typeof brutes[number]) ?? 'droite';
  if (sources.length === 2) {
    const moyenne = (src: string) => {
      const l = brutes.filter(n => n.source === src);
      return l.reduce((t, n) => t + n.midi, 0) / l.length;
    };
    const aigue = moyenne(sources[0]) >= moyenne(sources[1]) ? sources[0] : sources[1];
    mainDeNote = n => n.source === aigue ? 'droite' : 'gauche';
  } else {
    if (sources.length > 2) rapport.add('midiPistesReunies');
    if (devinees.includes('droite') && devinees.includes('gauche')) rapport.add('midiMainsDevinees');
  }
  if (m.pedale) rapport.add('midiPedale');
  if (m.changementsTempo) rapport.add('midiTempoVariable');

  // ---- Rythme, main par main : grille binaire, ou ternaire là où la main joue des triolets.
  const triolets = o.triolets !== false && temps % TICS_NOIRE === 0 && parMesure % TICS_NOIRE === 0;
  const parMain = new Map<Main, NoteGrille[]>();
  let decalees = 0;
  let ternaires = 0;
  for (const main of ['droite', 'gauche'] as Main[]) {
    const deLaMain = brutes.filter(n => mainDeNote(n) === main);
    if (!deLaMain.length) continue;
    const q = quantifier(deLaMain, pas, triolets);
    parMain.set(main, q.notes);
    decalees += q.decalees;
    ternaires += q.ternaires;
  }
  if (decalees > choisies.length * 0.05) rapport.add(pas === 6 ? 'midiArrondiDouble' : 'midiArrondiCroche');
  if (ternaires) rapport.add('midiTriolets');
  const notes = ([] as NoteGrille[]).concat(...parMain.values());

  // ---- Voix, puis écriture mesure par mesure.
  const fin = notes.reduce((x, n) => Math.max(x, n.fin), 0);
  const nbMesures = Math.max(1, Math.ceil(fin / parMesure));
  const mesures: Mesure[] = Array.from({ length: nbMesures }, mesureVide);
  const attendus = new Map<Hauteur, number>();
  let raccourcies = 0;

  for (const main of ['droite', 'gauche'] as Main[]) {
    const deLaMain = parMain.get(main);
    if (!deLaMain) continue;
    const { v1, v2, coupees } = repartirVoix(deLaMain, pas);
    raccourcies += coupees;
    ecrireVoix(mesures, main, 1, v1, parMesure, temps, false, ecrire, attendus);
    if (v2.length) ecrireVoix(mesures, main, 2, v2, parMesure, temps, true, ecrire, attendus);
  }
  if (raccourcies) rapport.add('midiNotesRaccourcies');

  for (const x of jalons) {
    if (x.mesure > 0 && x.mesure < mesures.length) {
      mesures[x.mesure].attributs = { ...(mesures[x.mesure].attributs ?? {}), tonalite: x.tonalite };
    }
  }
  // La levée retrouve sa vraie longueur, une fois les mesures écrites.
  if (comblee && rendreLaLevee(mesures[0], comblee)) rapport.add('midiLevee');

  // Un logiciel de gravure déroule les reprises en exportant en MIDI : on les replie.
  // Après la levée, dont la mesure change de longueur et fausserait la comparaison.
  if (o.reprises !== false && replierReprises(mesures)) rapport.add('midiReprisesRepliees');

  const partition: Partition = {
    id: nouvelId(),
    titre: (m.titre || o.titre || 'Partition importée').slice(0, 120),
    auteur: '',
    tonalite,
    chiffrage,
    tempo: Math.max(20, Math.min(300, m.tempo || 92)),
    niveau: 1,
    mesures,
    maj: Date.now(),
    version: 2
  };
  // Une armure réécrite à l'identique ne doit pas devenir un changement gravé.
  partition.mesures.forEach((_, i) => nettoyerChangement(partition, i));
  normaliserReprises(partition);
  garderAlterationsUtiles(partition, attendus);
  return { partition, rapport: [...rapport] };
}

/**
 * Devine la levée d'un fichier qui n'en dit rien.
 *
 * Un MIDI n'a pas de barres de mesure : seulement un chiffrage. Quand le morceau
 * commence par une anacrouse mais ne change jamais de chiffrage — le cas de la
 * plupart des fichiers, dont ceux que produit LilyPond — rien n'indique que les
 * barres ne tombent pas à partir de zéro, et tout le morceau se retrouve décalé.
 *
 * Deux indices doivent concorder, et ils sont indépendants l'un de l'autre :
 *
 * 1. **La durée totale.** Une levée de L suivie de mesures pleines donne une durée
 *    congrue à L modulo la mesure. Si le morceau tombait juste sur les barres, le
 *    reste serait nul.
 * 2. **L'entrée de l'accompagnement.** La main (ou la piste) qui commence après
 *    l'autre entre presque toujours sur un temps fort — et donc à la position L.
 *
 * Exiger les deux rend la déduction prudente : un morceau qui s'arrête au milieu
 * d'une mesure, ou dont les deux mains démarrent ensemble, n'est pas touché.
 *
 * Ce qu'on a écarté : compter les attaques par position dans la mesure. Mesuré sur
 * la Lettre à Élise, le compte désigne la position 0 — la mauvaise — parce que les
 * doubles croches de la main droite tombent partout.
 *
 * @returns la durée de la levée en tics, ou 0 s'il n'y a pas de quoi conclure.
 */
export function devinerLevee(
  notes: { d: number; f: number; source: string }[],
  parMesure: number
): number {
  if (notes.length < 2 || parMesure <= 0) return 0;

  const debut = notes.reduce((x, n) => Math.min(x, n.d), Infinity);
  const fin = notes.reduce((x, n) => Math.max(x, n.f), 0);
  const levee = ((fin - debut) % parMesure + parMesure) % parMesure;
  if (levee === 0) return 0;

  // Entrée de chaque voix du fichier (piste, ou canal quand il n'y a qu'une piste).
  const entrees = new Map<string, number>();
  for (const n of notes) {
    const connue = entrees.get(n.source);
    if (connue === undefined || n.d < connue) entrees.set(n.source, n.d);
  }
  if (entrees.size < 2) return 0;

  const derniere = Math.max(...entrees.values());
  if (derniere === debut) return 0;
  if (((derniere - debut) % parMesure + parMesure) % parMesure !== levee) return 0;

  return levee;
}

/**
 * Rend à la première mesure sa longueur de levée.
 *
 * Pour que les barres tombent juste, l'import a décalé tout le morceau vers la droite et
 * la levée s'est retrouvée complétée par des silences de tête. On les retire ici : la
 * première mesure redevient courte, et `estLevee()` la reconnaît.
 *
 * Tout ou rien. Si une seule voix ne se laisse pas couper exactement — un silence trop
 * court, une note là où on attendait du vide — on ne touche à rien et le morceau garde
 * sa première mesure complétée, ce qui reste juste à l'oreille.
 */
function rendreLaLevee(mesure: Mesure, comblee: number): boolean {
  const coupes: { voix: Voix; retirer: number; reste: number }[] = [];

  for (const v of mesure.voix) {
    if (!v.evenements.length) { coupes.push({ voix: v, retirer: 0, reste: 0 }); continue; }

    let manque = comblee;
    let i = 0;
    while (i < v.evenements.length && manque > 0 && estSilence(v.evenements[i])) {
      const d = dureeEvenement(v.evenements[i]);
      if (d > manque) break;
      manque -= d;
      i++;
    }
    if (manque === 0) { coupes.push({ voix: v, retirer: i, reste: 0 }); continue; }

    // Le silence suivant chevauche la barre de la levée : il est raccourci d'autant.
    const suivant = v.evenements[i];
    if (!suivant || !estSilence(suivant) || dureeEvenement(suivant) <= manque) return false;
    coupes.push({ voix: v, retirer: i + 1, reste: dureeEvenement(suivant) - manque });
  }

  for (const c of coupes) {
    const reste: Evenement[] = decouperDuree(c.reste).map(d => ({
      id: nouvelId(), hauteurs: [], figure: d.figure, points: d.points, voix: c.voix.numero
    }));
    c.voix.evenements.splice(0, c.retirer, ...reste);
  }
  return true;
}

/**
 * Mains d'un fichier qui ne les sépare pas (une seule piste, un seul canal). Chaque main a un centre
 * qui suit le jeu : pour chaque accord (notes attaquées ensemble), on essaie toutes les coupures
 * entre grave et aigu et on garde celle qui met les notes au plus près des deux centres, sans
 * demander à une main plus d'une dixième ni plus de cinq notes, ni (sauf nécessité) couper un accord serré. Les
 * centres partent de do 3 et do 5 et se déplacent ensuite avec le jeu : une main gauche qui monte
 * au do central (Prélude de Bach) reste la main gauche.
 */
export function partagerMains(notes: { midi: number; d: number }[], r = REGLAGES_MAINS): Main[] {
  const res: Main[] = new Array(notes.length).fill('droite');
  if (!notes.length) return res;
  const ordre = notes.map((n, i) => i).sort((a, b) => notes[a].d - notes[b].d);
  // Centres de départ : do 3 et do 5, là où les mains se posent d'elles-mêmes. (Les amorcer sur
  // les premières notes du morceau a été essayé : moins bon sur les fichiers d'essai.)
  let centreG = 48;
  let centreD = 72;
  const moyenne = (l: number[]) => l.reduce((x, y) => x + y, 0) / l.length;
  let i = 0;
  while (i < ordre.length) {
    // Un accord : ce qui part à moins d'un tic et demi de la première note.
    let j = i + 1;
    while (j < ordre.length && notes[ordre[j]].d - notes[ordre[i]].d < 1.5) j++;
    const groupe = ordre.slice(i, j).sort((a, b) => notes[a].midi - notes[b].midi);
    const h = groupe.map(k => notes[k].midi);
    let meilleure = { cout: Infinity, coupe: 0 };
    for (let c = 0; c <= h.length; c++) {
      const g = h.slice(0, c);
      const d = h.slice(c);
      let cout = g.reduce((x, p) => x + Math.abs(p - centreG), 0) + d.reduce((x, p) => x + Math.abs(p - centreD), 0);
      // Un accord serré (une octave ou moins) se prend d'une main : le couper coûte.
      if (g.length && d.length && h[h.length - 1] - h[0] <= 12) cout += r.accordCoupe;
      // À égalité, le do central et au-dessus vont à la main droite.
      cout += g.filter(p => p >= 60).length * 0.01 + d.filter(p => p < 60).length * 0.01;
      for (const main of [g, d]) {
        if (!main.length) continue;
        cout += Math.max(0, main[main.length - 1] - main[0] - ECART_MAIN) * 6;
        cout += Math.max(0, main.length - 5) * 20;
      }
      if (cout < meilleure.cout) meilleure = { cout, coupe: c };
    }
    groupe.forEach((k, x) => { res[k] = x < meilleure.coupe ? 'gauche' : 'droite'; });
    const g = h.slice(0, meilleure.coupe);
    const d = h.slice(meilleure.coupe);
    if (g.length) centreG = (1 - r.suivi) * centreG + r.suivi * moyenne(g);
    if (d.length) centreD = (1 - r.suivi) * centreD + r.suivi * moyenne(d);
    // Les deux centres ne se rejoignent pas : sinon une main finirait par tout prendre.
    if (centreD - centreG < 7) {
      const milieu = (centreD + centreG) / 2;
      centreG = milieu - 3.5;
      centreD = milieu + 3.5;
    }
    i = j;
  }
  return res;
}

/**
 * Chiffrage de la partition : celui qui couvre le plus de temps (le modèle n'en a qu'un). Si le
 * morceau commence par une mesure plus courte au chiffrage différent, c'est une levée : sa durée
 * (en tics du site) est rendue pour que la mesure suivante tombe sur une barre. Les autres
 * changements sont comptés pour le compte rendu.
 */
export function choisirChiffrage(m: MorceauMidi, facteur: number, fin: number): { chiffrage: Chiffrage | null; levee: number; autresChangements: number } {
  const liste = m.chiffrages ?? [];
  if (!liste.length) return { chiffrage: m.chiffrage, levee: 0, autresChangements: m.changementsChiffrage };
  if (liste.length === 1 || !facteur) return { chiffrage: liste[0], levee: 0, autresChangements: liste.length - 1 };
  const etendue = new Map<string, number>();
  liste.forEach((c, i) => {
    const debut = c.tic * facteur;
    const jusqua = i + 1 < liste.length ? liste[i + 1].tic * facteur : Math.max(debut, fin);
    const cle = `${c.num}/${c.den}`;
    etendue.set(cle, (etendue.get(cle) ?? 0) + Math.max(0, jusqua - debut));
  });
  const [cle] = [...etendue.entries()].sort((a, b) => b[1] - a[1])[0];
  const [num, den] = cle.split('/').map(Number);
  const dominant = { num, den };
  const premiere = liste[0].tic * facteur === 0 && `${liste[0].num}/${liste[0].den}` !== cle;
  const duree = liste[1].tic * facteur;
  const levee = premiere && `${liste[1].num}/${liste[1].den}` === cle && duree < ticsChiffrage(dominant) ? duree : 0;
  return { chiffrage: dominant, levee, autresChangements: liste.length - 1 - (levee ? 1 : 0) };
}

/** Une noire : l'unité sur laquelle on choisit, main par main, entre grille binaire et ternaire. */
const FENETRE = TICS_NOIRE;
/** Croche de triolet : le pas de la grille ternaire. */
const PAS_TERNAIRE = TICS_NOIRE / 3;
/**
 * « Pile sur la grille », en tics du site : ce qu'un fichier écrit (LilyPond, MuseScore, notre
 * export) respecte toujours, et qu'un jeu humain n'atteint que par hasard.
 */
const EXACT = 0.05;

/**
 * Ramène les notes d'une main sur la grille. Pour chaque noire, on compare l'écart des attaques à
 * la grille binaire (le pas choisi) et à la grille ternaire (croches de triolet) : la noire devient
 * ternaire si une attaque tombe sur un tiers de temps et que la grille ternaire colle mieux.
 * Les fins de notes suivent la grille de la noire où elles tombent.
 */
export function quantifier(
  brutes: { midi: number; d: number; f: number; source: string }[], pas: number, triolets: boolean
): { notes: NoteGrille[]; decalees: number; ternaires: number } {
  const fenetre = (x: number) => Math.floor((x + pas / 2) / FENETRE);
  const ecarts = (r: number) => ({
    eb: Math.abs(r - Math.round(r / pas) * pas),
    et: Math.abs(r - Math.round(r / PAS_TERNAIRE) * PAS_TERNAIRE)
  });
  // Fichier écrit (et non joué) : ses attaques tombent pile sur l'une ou l'autre grille.
  const pile = brutes.filter(n => { const { eb, et } = ecarts(n.d - fenetre(n.d) * FENETRE); return Math.min(eb, et) <= EXACT; }).length;
  const ecrit = pile >= brutes.length * 0.9;
  const ternaire = new Set<number>();
  if (triolets) {
    const parFenetre = new Map<number, number[]>();
    for (const n of brutes) {
      const w = fenetre(n.d);
      parFenetre.set(w, [...(parFenetre.get(w) ?? []), n.d - w * FENETRE]);
    }
    for (const [w, positions] of parFenetre) {
      let binaire = 0;
      let ternaire3 = 0;
      let tiers = 0;
      let net = false;
      let binaireNet = false;
      for (const r of positions) {
        const { eb, et } = ecarts(r);
        binaire += eb;
        ternaire3 += et;
        if (et + 1 < eb && Math.round(r / PAS_TERNAIRE) % 3 !== 0) {
          tiers++;
          if (et <= 0.75 && eb >= 2.5) net = true;
        }
        if (eb + 0.5 < et) binaireNet = true;
      }
      // Un jeu humain décale les doubles croches : une seule attaque près d'un tiers ne suffit pas.
      // Il en faut deux (le triolet de croches en a deux), ou une seule, mais très nette ; et, dans
      // un fichier joué, aucune attaque de la noire ne doit être nettement binaire.
      if ((tiers >= 2 || net) && ternaire3 < binaire * 0.6 && (ecrit || !binaireNet)) ternaire.add(w);
    }
  }
  /**
   * Grille d'une position : celle de sa noire, sauf si la position tombe pile sur l'autre grille
   * et nettement à côté de la sienne. C'est le deux-contre-trois d'une même main : la mélodie en
   * croche pointée–double pendant que l'accompagnement joue en triolets. Pour un fichier joué
   * librement, rien ne tombe « pile » : la décision par noire s'applique seule.
   */
  const grille = (x: number) => {
    const w = fenetre(x);
    const r = x - w * FENETRE;
    const eb = Math.abs(r - Math.round(r / pas) * pas);
    const et = Math.abs(r - Math.round(r / PAS_TERNAIRE) * PAS_TERNAIRE);
    if (ternaire.has(w)) return ecrit && eb <= EXACT && et >= 1.5 ? pas : PAS_TERNAIRE;
    return ecrit && triolets && et <= EXACT && eb >= 1.5 ? PAS_TERNAIRE : pas;
  };
  const arrondir = (x: number) => {
    const w = fenetre(x);
    const g = grille(x);
    return w * FENETRE + Math.round((x - w * FENETRE) / g) * g;
  };
  let decalees = 0;
  const notes = brutes.map(n => {
    const debut = arrondir(n.d);
    if (Math.abs(debut - n.d) > grille(n.d) / 4) decalees++;
    const fin = Math.max(debut + grille(n.d), arrondir(n.f));
    return { midi: n.midi, debut, fin, source: n.source };
  });
  return { notes, decalees, ternaires: ternaire.size };
}

/**
 * Répartit les notes d'une main en deux voix au plus, la voix 1 au-dessus. Chaque attaque forme un accord de la voix 1,
 * coupé à l'attaque suivante ; les notes qui tiennent au-delà (la basse sous un arpège, la note
 * tenue sous une mélodie) passent en voix 2 si elle est libre. Sinon elles sont raccourcies.
 *
 * Quand toutes les notes d'une attaque tiennent, elles ne passent en voix 2 que si elles durent au
 * moins deux fois l'écart jusqu'à l'attaque suivante : c'est le do du Prélude en do de Bach, tenu
 * sous le mi qui entre une double croche plus tard (la voix 1 commence alors par un demi-soupir).
 * Un simple legato qui déborde un peu sur la note suivante reste, lui, une seule voix.
 *
 * Si ce qui tient est au-dessus de ce qui bouge (la mélodie de la Gnossienne tenue sur les accords),
 * c'est la voix 1 qui tient et les attaques de dessous vont en voix 2.
 */
export function repartirVoix(notes: NoteGrille[], pas: number): { v1: Bloc[]; v2: Bloc[]; coupees: number } {
  const parAttaque = new Map<number, Map<number, number>>(); // début → hauteur → fin
  for (const n of notes) {
    const g = parAttaque.get(n.debut) ?? new Map<number, number>();
    g.set(n.midi, Math.max(g.get(n.midi) ?? 0, n.fin));
    parAttaque.set(n.debut, g);
  }
  const attaques = [...parAttaque.keys()].sort((a, b) => a - b);
  const v1: Bloc[] = [];
  const v2: Bloc[] = [];
  /** Instant où chaque voix redevient libre (la voix 1 ne tient au-delà d'une attaque que pour une note du dessus). */
  let libre1 = 0;
  let libre2 = 0;
  let coupees = 0;

  type Note = [number, number]; // hauteur, fin
  const finMin = (l: Note[]) => Math.min(...l.map(([, f]) => f));
  const finMax = (l: Note[]) => Math.max(...l.map(([, f]) => f));
  const moyenne = (l: Note[]) => l.reduce((x, [h]) => x + h, 0) / l.length;

  attaques.forEach((t, i) => {
    const suivante = attaques[i + 1] ?? Infinity;
    const groupe: Note[] = [...parAttaque.get(t)!.entries()];
    const bloc = (l: Note[], fin: number): Bloc => ({ debut: t, fin, midis: l.map(([h]) => h) });
    const couper = (l: Note[], fin: number) => { coupees += l.filter(([, f]) => f - fin > pas).length; };

    if (libre1 > t) {
      // La voix 1 tient une note du dessus : ce qui arrive dessous passe en voix 2, avec sa durée.
      // Si la voix 2 sonne encore, c'est elle qui s'arrête ici : la note tenue de la voix 1 reste.
      if (libre2 > t && v2.length) {
        const der = v2[v2.length - 1];
        if (der.fin - t > pas) coupees++;
        der.fin = t;
      }
      const fin = finMax(groupe);
      v2.push(bloc(groupe, fin));
      libre2 = fin;
      return;
    }

    const longues = groupe.filter(([, f]) => f > suivante);
    const courtes = groupe.filter(([, f]) => f <= suivante);
    const tenue = longues.length > 0 && (courtes.length > 0 || finMin(longues) - t >= 2 * (suivante - t));
    if (tenue) {
      // La voix du dessus est la voix 1 : une mélodie tenue au-dessus des accords reste en voix 1.
      const apres = attaques[i + 1] !== undefined ? [...parAttaque.get(attaques[i + 1])!.keys()] : [];
      const tenuAuDessus = courtes.length
        ? moyenne(longues) > moyenne(courtes)
        : apres.length > 0 && Math.min(...longues.map(([h]) => h)) > Math.max(...apres);
      if (tenuAuDessus && (!courtes.length || libre2 <= t)) {
        const fin1 = finMin(longues);
        couper(longues, fin1);
        v1.push(bloc(longues, fin1));
        libre1 = fin1;
        if (courtes.length) {
          v2.push(bloc(courtes, finMax(courtes)));
          libre2 = finMax(courtes);
        }
        return;
      }
      if (!tenuAuDessus && libre2 <= t) {
        const fin2 = finMin(longues);
        couper(longues, fin2);
        v2.push(bloc(longues, fin2));
        libre2 = fin2;
        if (courtes.length) v1.push(bloc(courtes, finMax(courtes)));
        return;
      }
      // La voix 2 finit juste avant l'attaque suivante : la voix 1 tient, et ce qui arrive
      // pendant qu'elle tient passera en voix 2 (mélodie tenue sur un arpège qui se poursuit).
      if (!courtes.length && libre2 <= suivante) {
        const fin1 = finMin(longues);
        couper(longues, fin1);
        v1.push(bloc(longues, fin1));
        libre1 = fin1;
        return;
      }
    }
    const fin = Math.min(suivante, finMax(groupe));
    couper(groupe, fin);
    v1.push(bloc(groupe, fin));
  });
  return { v1, v2, coupees };
}

/**
 * Écrit une voix dans les mesures : les accords sont coupés aux barres et découpés en figures
 * écrivables, liées entre elles ; les trous deviennent des silences (cachés en voix 2, où un
 * silence gravé sous chaque note tenue ne dirait rien de plus — sauf dans un triolet, dont le
 * groupe doit rester complet pour garder son crochet).
 */
function ecrireVoix(
  mesures: Mesure[], main: Main, numero: NumVoix, blocs: Bloc[], parMesure: number, temps: number, cacher: boolean,
  ecrire: (midi: number, iMesure: number) => Hauteur, attendus: Map<Hauteur, number>
): void {
  blocs = harmoniserGrilles(blocs);
  // Noires où la voix attaque ou relâche sur un tiers de temps : elles s'écrivent en triolets.
  const ternaires = new Set<number>();
  for (const b of blocs) {
    for (const x of [b.debut, b.fin]) {
      const r = x % FENETRE;
      if (r === PAS_TERNAIRE || r === 2 * PAS_TERNAIRE) ternaires.add(Math.floor(x / FENETRE));
    }
  }
  let k = 0;
  mesures.forEach((mesure, i) => {
    const debutMesure = i * parMesure;
    const finMesure = debutMesure + parMesure;
    const segments: { debut: number; fin: number; midis: number[] | null; suite: boolean }[] = [];
    let curseur = debutMesure;
    while (k < blocs.length && blocs[k].fin <= debutMesure) k++;
    for (let j = k; j < blocs.length && blocs[j].debut < finMesure; j++) {
      const b = blocs[j];
      const debut = Math.max(b.debut, debutMesure, curseur);
      const finPart = Math.min(b.fin, finMesure);
      if (finPart <= debut) continue;
      if (debut > curseur) segments.push({ debut: curseur, fin: debut, midis: null, suite: false });
      segments.push({ debut, fin: finPart, midis: b.midis, suite: b.fin > finMesure });
      curseur = finPart;
    }
    // Voix 2 : rien à écrire dans cette mesure, elle reste vide.
    if (!segments.some(x => x.midis) && numero === 2) return;
    if (curseur < finMesure) segments.push({ debut: curseur, fin: finMesure, midis: null, suite: false });

    const evenements: Evenement[] = [];
    for (const seg of segments) {
      const morceaux = decouperSegment(seg.debut, seg.fin, debutMesure, temps, ternaires);
      morceaux.forEach((d, x) => {
        const e: Evenement = { id: nouvelId(), hauteurs: [], figure: d.figure, points: d.points, voix: numero };
        if (d.nolet) e.nolet = { ...d.nolet };
        if (seg.midis) {
          e.hauteurs = [...seg.midis].sort((a, c) => a - c).map(midi => {
            const h = ecrire(midi, i);
            attendus.set(h, midi);
            return h;
          });
          if (x < morceaux.length - 1 || seg.suite) e.liee = true;
        } else if (cacher && !d.nolet) {
          e.cache = true;
        }
        evenements.push(e);
      });
    }
    voixDe(mesure, main, numero).evenements = evenements;
  });
}

/**
 * Une voix ne peut pas mêler, dans une même noire, des places binaires (sixièmes de temps : 6, 12,
 * 18 tics) et ternaires (tiers : 8, 16) — aucune suite de figures ne l'écrirait. Dans une telle
 * noire, les limites des accords de la voix sont ramenées à la grille la plus représentée.
 * L'arrondi étant croissant, l'ordre des accords est gardé ; ceux qui s'annulent disparaissent.
 */
export function harmoniserGrilles(blocs: Bloc[]): Bloc[] {
  const nature = (x: number): 'b' | 't' | null => {
    const r = x % FENETRE;
    if (r % PAS_TERNAIRE === 0 && r % 6 !== 0) return 't';
    if (r % 6 === 0 && r % PAS_TERNAIRE !== 0) return 'b';
    return null;
  };
  const compte = new Map<number, { b: number; t: number }>();
  for (const b of blocs) {
    for (const x of [b.debut, b.fin]) {
      const n = nature(x);
      if (!n) continue;
      const w = Math.floor(x / FENETRE);
      const c = compte.get(w) ?? { b: 0, t: 0 };
      c[n]++;
      compte.set(w, c);
    }
  }
  const melees = new Map<number, number>();
  compte.forEach((c, w) => { if (c.b && c.t) melees.set(w, c.t >= c.b ? PAS_TERNAIRE : 6); });
  if (!melees.size) return blocs;
  const ramener = (x: number) => {
    const w = Math.floor(x / FENETRE);
    const g = melees.get(w);
    return g ? w * FENETRE + Math.round((x % FENETRE) / g) * g : x;
  };
  const res = blocs.map(b => ({ ...b, debut: ramener(b.debut), fin: ramener(b.fin) })).filter(b => b.fin > b.debut);
  for (let i = 0; i + 1 < res.length; i++) res[i].fin = Math.min(res[i].fin, res[i + 1].debut);
  return res.filter(b => b.fin > b.debut);
}

/** Une figure à écrire, éventuellement en triolet. */
type Morceau = DureeEcrite & { nolet?: { n: number; dans: number } };

/**
 * Découpe un segment (note ou silence) : dans une noire ternaire, en croches ou noires de triolet ;
 * ailleurs, avec `decouperAuxTemps`. Une noire ternaire entièrement couverte reste une noire.
 */
export function decouperSegment(debut: number, fin: number, debutMesure: number, temps: number, ternaires: ReadonlySet<number>): Morceau[] {
  const res: Morceau[] = [];
  const triolet = { n: 3, dans: 2 };
  let p = debut;
  while (p < fin) {
    const w = Math.floor(p / FENETRE);
    if (ternaires.has(w)) {
      const q = Math.min(fin, (w + 1) * FENETRE);
      if (p === w * FENETRE && q === (w + 1) * FENETRE) {
        res.push({ figure: 'noire', points: 0 });
      } else {
        let reste = q - p;
        while (reste >= PAS_TERNAIRE) {
          const noire = reste >= 2 * PAS_TERNAIRE;
          res.push({ figure: noire ? 'noire' : 'croche', points: 0, nolet: triolet });
          reste -= noire ? 2 * PAS_TERNAIRE : PAS_TERNAIRE;
        }
        if (reste > 0) res.push(...decouperDuree(reste));
      }
      p = q;
    } else {
      let q = p;
      do { q = Math.min(fin, (Math.floor(q / FENETRE) + 1) * FENETRE); } while (q < fin && !ternaires.has(Math.floor(q / FENETRE)));
      res.push(...decouperAuxTemps(p - debutMesure, q - p, temps));
      p = q;
    }
  }
  return res;
}

/** Durée du temps, en tics : la noire pointée dans les mesures composées (6/8, 9/8, 12/8). */
export function pulsation(c: Chiffrage): number {
  return c.den === 8 && c.num % 3 === 0 && c.num >= 6 ? ticsTemps(c) * 3 : ticsTemps(c);
}

/**
 * Découpe une durée qui commence à `position` (tics depuis la barre) en figures qui montrent les
 * temps : une note partie à contretemps s'arrête (liée) sur le temps suivant, sauf la syncope
 * centrée sur le temps ; partie sur un temps, elle prend la plus longue figure qui couvre un nombre
 * entier de temps. En 12/8, un sol tenu sur
 * 126 tics s'écrit blanche pointée ~ noire pointée ~ croche pointée, pas ronde ~ noire ~ double.
 */
export function decouperAuxTemps(position: number, duree: number, temps: number): DureeEcrite[] {
  const res: DureeEcrite[] = [];
  const unique = (d: number) => decouperDuree(d).length === 1;
  let p = position;
  let reste = duree;
  while (reste > 0) {
    let morceau = 0;
    if (p % temps) {
      // Syncope : une note à contretemps, centrée sur le temps qu'elle enjambe (croche entre deux
      // doubles, noire entre deux croches), s'écrit d'un seul tenant.
      const syncope = reste <= temps && unique(reste) && (p + reste / 2) % temps === 0;
      morceau = syncope ? reste : Math.min(reste, temps - (p % temps));
    } else {
      for (let k = Math.floor(reste / temps); k >= 1 && !morceau; k--) if (unique(k * temps)) morceau = k * temps;
      if (!morceau) morceau = Math.min(reste, temps);
    }
    const figures = decouperDuree(morceau);
    if (!figures.length) break;
    res.push(...figures);
    p += morceau;
    reste -= morceau;
  }
  return res;
}

/**
 * Nom de chaque hauteur dans la tonalité : les notes de la gamme gardent leur lettre (fa♯ en ré
 * majeur, si♭ en fa), la sensible du mineur est haussée (sol♯ en la mineur) ; le reste s'écrit en
 * dièses dans les tons à dièses, en bémols sinon. L'altération écrite est laissée vide : c'est
 * `garderAlterationsUtiles` qui n'en remet que là où l'armure et la mesure ne suffisent pas.
 */
export function orthographe(t: Tonalite): (midi: number) => Hauteur {
  const iTonique = LETTRES.indexOf(t.tonique);
  const pcTonique = (DEMI_TONS[t.tonique] + (t.alt === '#' ? 1 : t.alt === 'b' ? -1 : 0) + 12) % 12;
  const degres = t.mode === 'mineur' ? MINEURE : MAJEURE;
  const noms = new Map<number, Lettre>();
  degres.forEach((d, k) => noms.set((pcTonique + d) % 12, LETTRES[(iTonique + k) % 7]));
  if (t.mode === 'mineur') {
    // Sixte et septième haussées du mineur mélodique / harmonique.
    if (!noms.has((pcTonique + 11) % 12)) noms.set((pcTonique + 11) % 12, LETTRES[(iTonique + 6) % 7]);
    if (!noms.has((pcTonique + 9) % 12)) noms.set((pcTonique + 9) % 12, LETTRES[(iTonique + 5) % 7]);
  }
  const centre = quintesTonalite(t) + DECALAGE_CENTRE;
  const horsGamme = new Map<number, Lettre>();
  for (let pc = 0; pc < 12; pc++) {
    let meilleure: { lettre: Lettre; ecart: number; alt: number } | null = null;
    for (const lettre of LETTRES) {
      const alt = ((pc - DEMI_TONS[lettre] + 18) % 12) - 6;
      if (Math.abs(alt) > 1) continue;
      const ecart = Math.abs(QUINTE_LETTRE[lettre] + 7 * alt - centre);
      // À égalité, le dièse l'emporte (fa♯ plutôt que sol♭ en do).
      if (!meilleure || ecart < meilleure.ecart || (ecart === meilleure.ecart && alt > meilleure.alt)) meilleure = { lettre, ecart, alt };
    }
    horsGamme.set(pc, meilleure!.lettre);
  }
  return midi => {
    const pc = ((midi % 12) + 12) % 12;
    const lettre = noms.get(pc) ?? horsGamme.get(pc)!;
    // Écart (−2…+2) entre la hauteur et la lettre naturelle : sert à placer l'octave (si♯, do♭).
    const ecart = ((pc - DEMI_TONS[lettre] + 18) % 12) - 6;
    return { lettre, alt: null, octave: Math.floor((midi - ecart) / 12) - 1 };
  };
}

/**
 * Tonalité devinée (algorithme de Krumhansl-Schmuckler) : le temps passé sur chaque classe de
 * hauteur est comparé au profil de chacune des 24 tonalités ; la mieux corrélée l'emporte.
 */
export function devinerTonalite(notes: { midi: number; debut: number; fin: number }[]): Tonalite {
  const poids = new Array(12).fill(0);
  notes.forEach(n => { poids[((n.midi % 12) + 12) % 12] += n.fin - n.debut; });
  let meilleure = { r: -Infinity, pc: 0, mode: 'majeur' as Mode };
  for (let pc = 0; pc < 12; pc++) {
    for (const mode of ['majeur', 'mineur'] as Mode[]) {
      const profil = (mode === 'majeur' ? PROFIL_MAJEUR : PROFIL_MINEUR).map((_, i, p) => p[(i - pc + 12) % 12]);
      const r = correlation(poids, profil);
      if (r > meilleure.r) meilleure = { r, pc, mode };
    }
  }
  const quintes = meilleure.mode === 'mineur' ? QUINTES_MAJEUR[(meilleure.pc + 3) % 12] : QUINTES_MAJEUR[meilleure.pc];
  return tonaliteDe(quintes, meilleure.mode);
}

function correlation(a: number[], b: number[]): number {
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  let num = 0, da = 0, db = 0;
  a.forEach((x, i) => {
    num += (x - ma) * (b[i] - mb);
    da += (x - ma) ** 2;
    db += (b[i] - mb) ** 2;
  });
  return da && db ? num / Math.sqrt(da * db) : 0;
}


// ---------------------------------------------------------------- Repliage des reprises

/**
 * Nombre minimal de mesures d'un bloc replié. Une seule mesure répétée est trop courante par
 * accident — un accompagnement qui se répète n'est pas une reprise.
 */
const MIN_BLOC_REPRISE = 2;

/**
 * Signature de ce qui est **écrit** dans une mesure : voix, figures, hauteurs, liaisons, et les
 * attributs qu'elle porte. Deux mesures de même signature se gravent exactement pareil.
 *
 * Les doigtés n'y entrent pas : un MIDI n'en donne jamais.
 */
export function signatureMesure(m: Mesure): string {
  const voix = [...m.voix]
    .filter(v => v.evenements.length)
    .sort((a, b) => a.main.localeCompare(b.main) || a.numero - b.numero)
    .map(v => [
      v.main, v.numero,
      v.evenements.map(e => [
        e.figure, e.points, e.nolet ? `${e.nolet.n}/${e.nolet.dans}` : '',
        e.liee ? '~' : '', e.cache ? '_' : '', e.portee ?? '',
        e.hauteurs.map(h => `${h.lettre}${h.alt ?? ''}${h.octave}`).join('+')
      ].join(':'))
    ]);
  return JSON.stringify([voix, m.attributs ?? null]);
}

/** Une mesure contient-elle au moins une note ? Replier du silence n'apporte rien. */
function aDesNotes(m: Mesure): boolean {
  return m.voix.some(v => v.evenements.some(e => e.hauteurs.length));
}

interface BlocRepete {
  /** Première mesure du bloc. */
  debut: number;
  /** Longueur d'un passage, en mesures. */
  longueur: number;
  /** Les deux passages ne diffèrent que par leur dernière mesure : c'est une fin alternative. */
  finsAlternatives: boolean;
}

/**
 * Cherche, à partir de `depuis`, le **premier** bloc immédiatement rejoué, et le plus long à cet
 * endroit-là.
 *
 * Deux formes sont reconnues :
 * - les deux passages sont identiques — une reprise simple ;
 * - ils ne diffèrent que par leur **dernière** mesure — une première et une seconde fois.
 *
 * Le plus long d'abord, à position égale : huit mesures identiques deux à deux doivent donner
 * `|: 4 mesures :|` et non `|: 1 mesure :|`, qui ne rendrait pas la même musique. Mais le
 * **premier** avant le plus long, car le repliage avance de gauche à droite : un bloc plus long
 * trouvé plus loin ferait sauter celui du début, qu'on ne reverrait plus.
 */
function chercherBloc(sigs: string[], notes: boolean[], depuis: number): BlocRepete | null {
  const n = sigs.length;
  for (let debut = depuis; debut < n; debut++) {
    for (let k = Math.floor((n - debut) / 2); k >= MIN_BLOC_REPRISE; k--) {
      let aUneNote = false;
      for (let i = debut; i < debut + k && !aUneNote; i++) aUneNote = notes[i];
      if (!aUneNote) continue;

      let communes = 0;
      while (communes < k && sigs[debut + communes] === sigs[debut + k + communes]) communes++;
      if (communes === k) return { debut, longueur: k, finsAlternatives: false };
      // Fin alternative : il faut au moins deux mesures communes avant les deux fins, sinon
      // « une mesure et deux fins » se déclenche sur n'importe quelle paire de mesures voisines.
      if (communes === k - 1 && communes >= MIN_BLOC_REPRISE) {
        return { debut, longueur: k, finsAlternatives: true };
      }
    }
  }
  return null;
}

/**
 * Replie les sections jouées deux fois en barres de reprise.
 *
 * Un fichier MIDI ne transporte aucune reprise : un logiciel de gravure qui exporte en MIDI
 * **déroule** ce que la partition écrivait `|: :|`. On reconnaît ce déroulé et on le replie,
 * ce qui redonne la partition d'origine — et, à la lecture, exactement la même musique.
 *
 * Trois garde-fous, parce qu'une reprise devinée à tort fait disparaître des mesures :
 * - la répétition doit être **exacte**, ce qui exclut d'emblée un enregistrement joué à la main ;
 * - un bloc fait au moins `MIN_BLOC_REPRISE` mesures et contient au moins une note ;
 * - on ne cherche pas **à l'intérieur** d'un bloc déjà replié : le modèle n'a pas de reprises
 *   imbriquées, et un `|:` rencontré dans un bloc en ouvrirait un autre.
 *
 * Rend le nombre de blocs repliés.
 */
export function replierReprises(mesures: Mesure[]): number {
  let replies = 0;
  let depuis = 0;
  for (; ;) {
    const sigs = mesures.map(signatureMesure);
    const notes = mesures.map(aDesNotes);
    const bloc = chercherBloc(sigs, notes, depuis);
    if (!bloc) break;
    const { debut, longueur: k, finsAlternatives } = bloc;

    if (finsAlternatives) {
      // [debut … debut+k-2] commun, [debut+k-1] 1re fois, [debut+2k-1] 2e fois.
      // On retire la reprise du commun, qui n'est plus écrite qu'une fois.
      const premiereFin = debut + k - 1;
      const secondeFin = mesures[debut + 2 * k - 1];
      mesures.splice(debut + k, k - 1);
      mesures[debut].reprise = { ...(mesures[debut].reprise ?? {}), ouvre: true };
      mesures[premiereFin].reprise = { ...(mesures[premiereFin].reprise ?? {}), ferme: true };
      mesures[premiereFin].volta = { numeros: [1], debut: true, fin: true };
      secondeFin.volta = { numeros: [2], debut: true, fin: true };
      depuis = premiereFin + 2;
    } else {
      mesures.splice(debut + k, k);
      mesures[debut].reprise = { ...(mesures[debut].reprise ?? {}), ouvre: true };
      const fin = debut + k - 1;
      mesures[fin].reprise = { ...(mesures[fin].reprise ?? {}), ferme: true };
      depuis = fin + 1;
    }
    replies++;
  }
  return replies;
}
