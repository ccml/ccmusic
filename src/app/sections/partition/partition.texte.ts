/**
 * Partition écrite en texte (voir `doc/text_to_musicsheet.md`) : lecture et écriture.
 * Aucune dépendance Angular. Le texte n'est qu'un format d'échange, comme MusicXML :
 * tout aboutit au modèle de `partition.modele.ts`.
 *
 * ```
 * titre: Hymne à la joie
 * tonalite: C
 * chiffrage: 4/4
 *
 * Mesure 1
 *  MD: E4:4@3 F4#:4 D4,E4,F4:c3 G4:4~
 *  MG: C3+G3:1
 * ```
 *
 * Les clés `tonalite`, `chiffrage` et `cles` valent pour tout le morceau quand elles sont écrites
 * avant la première mesure, et pour un **changement à partir de cette mesure** quand elles sont
 * écrites sous un `Mesure N` :
 *
 * ```
 * Mesure 9
 *  tonalite: G
 *  cles: MG sol
 *  MD: ...
 * ```
 *
 * Les barres de reprise s'écrivent de la même façon, sous la mesure qui les porte :
 *
 * ```
 * Mesure 5
 *  reprise: ouvre
 *  volta: 1
 *  MD: ...
 *
 * Mesure 8
 *  reprise: ferme x3
 *  volta: 1 fin
 *  MD: ...
 * ```
 */

import {
  Alt, ChangementAttributs, Chiffrage, Cle, CLES_GRAVEES, CLES_PAR_DEFAUT, Evenement, Figure, Lettre, Main, Mesure,
  NumVoix, Partition, TICS_RONDE, Tonalite,
  Reprise, Volta,
  changementVisible, chiffrageEn, dureeEvenement, dureeVoix, mesureVide, normaliser, nouvelId,
  nouvellePartition, partitionValide, poserChangement, ticsChiffrage, trier, voixDe
} from './partition.modele';

/** Une erreur de lecture : sa ligne (à partir de 1), une clé `partition.texte.erreurs.*` et ses paramètres. */
export interface Diagnostic {
  ligne: number;
  cle: string;
  params: Record<string, string | number>;
}

export interface LectureTexte {
  /** La partition lue ; `null` dès qu'il y a une erreur. */
  partition: Partition | null;
  /** Partition construite malgré les erreurs, pour l'aperçu (mesures illisibles laissées vides). */
  apercu: Partition | null;
  diagnostics: Diagnostic[];
}

export interface EcritureTexte {
  texte: string;
  /** Ce que la notation texte ne sait pas dire (clés `partition.texte.pertes.*`). */
  pertes: string[];
}

// ---------------------------------------------------------------- Vocabulaire

/** Nom des lignes de voix, dans l'ordre d'écriture. */
const VOIX: { nom: string; main: Main; numero: NumVoix }[] = [
  { nom: 'MD', main: 'droite', numero: 1 },
  { nom: 'MD2', main: 'droite', numero: 2 },
  { nom: 'MG', main: 'gauche', numero: 1 },
  { nom: 'MG2', main: 'gauche', numero: 2 }
];

const FIGURE_DE_CHIFFRE: Record<string, Figure> = { '1': 'ronde', '2': 'blanche', '4': 'noire', '8': 'croche', '16': 'double' };
const CHIFFRE_DE_FIGURE: Record<Figure, string> = { ronde: '1', blanche: '2', noire: '4', croche: '8', double: '16' };

/** Triolets : `n3` de noires, `c3` de croches, `d3` de doubles croches. */
const FIGURE_DE_TRIOLET: Record<string, Figure> = { n: 'noire', c: 'croche', d: 'double' };
const TRIOLET_DE_FIGURE: Partial<Record<Figure, string>> = { noire: 'n3', croche: 'c3', double: 'd3' };

/** Altération écrite après l'octave : `/` est le bécarre. */
const ALT_DE_TEXTE: Record<string, Exclude<Alt, null>> = { '#': '#', b: 'b', bb: 'bb', x: 'x', '/': 'n' };
const TEXTE_DE_ALT: Record<Exclude<Alt, null>, string> = { '#': '#', b: 'b', bb: 'bb', x: 'x', n: '/' };

/** Tonalités que l'armure sait écrire (au plus sept altérations). */
const MAJEURES = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb'];
const MINEURES = ['A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#', 'D', 'G', 'C', 'F', 'Bb', 'Eb', 'Ab'];

const MAX_MESURES = 400;
const MAX_EVENEMENTS = 256;
const MAX_NOTES_ACCORD = 8;

const estTriolet = (e: Evenement) => !!e.nolet && e.nolet.n === 3 && e.nolet.dans === 2;

// ---------------------------------------------------------------- Lecture

/** Clé d'en-tête sans accents ni majuscules : `Tonalité` et `tonalite` se valent. */
function cleEntete(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function lireTonalite(s: string): Tonalite | null {
  const m = /^([A-Ga-g])(#|b)?(m)?$/.exec(s.trim());
  if (!m) return null;
  const tonique = m[1].toUpperCase() as Lettre;
  const alt = (m[2] ?? null) as Alt;
  const mode = m[3] ? 'mineur' : 'majeur';
  const nom = tonique + (alt ?? '');
  return (mode === 'mineur' ? MINEURES : MAJEURES).includes(nom) ? { tonique, alt, mode } : null;
}

export function ecrireTonalite(t: Tonalite): string {
  return t.tonique + (t.alt === '#' || t.alt === 'b' ? t.alt : '') + (t.mode === 'mineur' ? 'm' : '');
}

/** Nom de chaque portée dans une ligne `cles:`. */
const MAIN_DE_TEXTE: Record<string, Main> = { MD: 'droite', MG: 'gauche' };

/**
 * Lit une ligne `cles:` — soit les clés des deux portées dans l'ordre (`sol fa`), soit une portée
 * désignée (`MG sol`), soit les deux désignées (`MD sol MG sol`).
 */
export function lireCles(s: string): Partial<Record<Main, Cle>> | null {
  const jetons = s.trim().split(/\s+/).filter(Boolean);
  if (!jetons.length) return null;
  const estCle = (x: string): x is Cle => (CLES_GRAVEES as string[]).includes(x.toLowerCase());

  if (jetons.every(estCle)) {
    if (jetons.length > 2) return null;
    const cles: Partial<Record<Main, Cle>> = { droite: jetons[0].toLowerCase() as Cle };
    if (jetons[1]) cles.gauche = jetons[1].toLowerCase() as Cle;
    return cles;
  }

  if (jetons.length % 2) return null;
  const cles: Partial<Record<Main, Cle>> = {};
  for (let i = 0; i < jetons.length; i += 2) {
    const main = MAIN_DE_TEXTE[jetons[i].toUpperCase()];
    const c = jetons[i + 1]?.toLowerCase();
    if (!main || !estCle(c)) return null;
    cles[main] = c;
  }
  return cles;
}

export function ecrireCles(cles: Partial<Record<Main, Cle>>): string {
  return (['droite', 'gauche'] as Main[])
    .filter(m => cles[m])
    .map(m => `${m === 'droite' ? 'MD' : 'MG'} ${cles[m]}`)
    .join(' ');
}

/**
 * Lit une ligne `reprise:` — `ouvre`, `ferme`, `ouvre ferme`, avec un `x3` facultatif pour le
 * nombre de passages.
 */
export function lireReprise(s: string): Reprise | null {
  const jetons = s.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!jetons.length) return null;
  const r: Reprise = {};
  for (const j of jetons) {
    if (j === 'ouvre') r.ouvre = true;
    else if (j === 'ferme') r.ferme = true;
    else {
      const m = /^x(\d+)$/.exec(j);
      const n = m ? Number(m[1]) : NaN;
      if (!Number.isInteger(n) || n < 2 || n > 32) return null;
      r.fois = n;
    }
  }
  return r.ouvre || r.ferme ? r : null;
}

export function ecrireReprise(r: Reprise): string {
  return [r.ouvre ? 'ouvre' : '', r.ferme ? 'ferme' : '', r.fois && r.fois > 2 ? `x${r.fois}` : '']
    .filter(Boolean).join(' ');
}

/** Lit une ligne `volta:` — les numéros, puis `debut` et/ou `fin` (`1 debut`, `2.3 debut fin`). */
export function lireVolta(s: string): Volta | null {
  const jetons = s.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!jetons.length) return null;
  const v: Volta = { numeros: [] };
  for (const j of jetons) {
    if (j === 'debut' || j === 'début') { v.debut = true; continue; }
    if (j === 'fin') { v.fin = true; continue; }
    for (const x of j.split(/[.,]+/).filter(Boolean)) {
      const n = Number(x);
      if (!Number.isInteger(n) || n < 1 || n > 32) return null;
      v.numeros.push(n);
    }
  }
  return v.numeros.length ? v : null;
}

export function ecrireVolta(v: Volta): string {
  return [v.numeros.join('.'), v.debut ? 'debut' : '', v.fin ? 'fin' : ''].filter(Boolean).join(' ');
}

/** Une note : lettre, octave, altération (`F4#`, `E4b`, `B3/`). */
function lireHauteur(s: string): { lettre: Lettre; alt: Alt; octave: number } | null {
  const m = /^([A-Ga-g])([0-8])(bb|b|#|x|\/)?$/.exec(s);
  if (!m) return null;
  return { lettre: m[1].toUpperCase() as Lettre, octave: Number(m[2]), alt: m[3] ? ALT_DE_TEXTE[m[3]] : null };
}

/** Durée d'un temps du chiffrage, écrite en temps : « 3 », « 3 ⅓ », « ½ ». */
export function ecrireTemps(tics: number, c: Chiffrage): string {
  const parTemps = TICS_RONDE / c.den;
  const entier = Math.floor(tics / parTemps);
  const reste = Math.round(tics - entier * parTemps);
  if (!reste) return String(entier);
  const d = pgcd(reste, parTemps);
  const cle = `${reste / d}/${parTemps / d}`;
  const FRACTIONS: Record<string, string> = {
    '1/8': '⅛', '1/4': '¼', '3/8': '⅜', '1/3': '⅓', '1/2': '½', '2/3': '⅔', '5/8': '⅝', '3/4': '¾', '7/8': '⅞'
  };
  const f = FRACTIONS[cle] ?? cle;
  return entier ? `${entier} ${f}` : f;
}

function pgcd(a: number, b: number): number {
  return b ? pgcd(b, a % b) : a;
}

/**
 * Lit un jeton de voix (`E4:4@3~`, `C3+G3:1`, `_:8`, `D4,E4,F4:c3`) et rend ses évènements
 * (trois pour un triolet), ou la clé d'erreur.
 */
function lireJeton(jeton: string, numero: NumVoix):
  { evenements: Evenement[] } | { cle: string; params: Record<string, string | number> } {
  const deuxPoints = jeton.indexOf(':');
  if (deuxPoints < 0) return { cle: 'dureeManquante', params: { jeton } };
  const notes = jeton.slice(0, deuxPoints);
  let reste = jeton.slice(deuxPoints + 1);

  // Suffixes, dans n'importe quel ordre : `@doigté` et `~`.
  let doigte: number | undefined;
  let liee = false;
  for (; ;) {
    if (reste.endsWith('~')) { liee = true; reste = reste.slice(0, -1); continue; }
    const d = /@([^@~]*)$/.exec(reste);
    if (d) {
      if (!/^[1-5]$/.test(d[1])) return { cle: 'doigteIllisible', params: { jeton, doigte: d[1] } };
      doigte = Number(d[1]);
      reste = reste.slice(0, d.index);
      continue;
    }
    break;
  }

  const simple = /^(16|8|4|2|1)(\.{0,2})$/.exec(reste);
  const triolet = /^([ncdNCD])3$/.exec(reste);
  if (!simple && !triolet) return { cle: 'dureeIllisible', params: { jeton, duree: reste } };

  const groupes = notes.split(',');
  if (triolet && groupes.length !== 3) return { cle: 'trioletTroisNotes', params: { jeton } };
  if (simple && groupes.length !== 1) return { cle: 'virgulesSansTriolet', params: { jeton } };
  if (triolet && doigte !== undefined) return { cle: 'doigteTriolet', params: { jeton } };

  const figure = simple ? FIGURE_DE_CHIFFRE[simple[1]] : FIGURE_DE_TRIOLET[triolet![1].toLowerCase()];
  const points = (simple ? simple[2].length : 0) as 0 | 1 | 2;

  const evenements: Evenement[] = [];
  for (const g of groupes) {
    if (g === '_') {
      evenements.push({ id: nouvelId(), hauteurs: [], figure, points, voix: numero });
      continue;
    }
    const parts = g.split('+');
    if (parts.includes('_')) return { cle: 'silenceEnAccord', params: { jeton } };
    if (parts.length > MAX_NOTES_ACCORD) return { cle: 'tropDeNotes', params: { jeton, max: MAX_NOTES_ACCORD } };
    const hauteurs = [];
    for (const p of parts) {
      const h = lireHauteur(p);
      if (!h) return { cle: 'noteIllisible', params: { jeton, note: p || '∅' } };
      hauteurs.push(h);
    }
    evenements.push({ id: nouvelId(), hauteurs: trier(hauteurs), figure, points, voix: numero });
  }
  if (triolet) evenements.forEach(e => e.nolet = { n: 3, dans: 2 });
  if (doigte !== undefined && evenements[0].hauteurs.length) evenements[0].doigte = doigte;
  if (liee) {
    const dernier = evenements[evenements.length - 1];
    if (dernier.hauteurs.length) dernier.liee = true;
  }
  return { evenements };
}

/**
 * Lit une partition écrite en texte. Toutes les erreurs sont relevées en une fois, avec leur ligne ;
 * la partition n'est rendue que s'il n'y en a aucune (l'aperçu, lui, l'est toujours quand c'est possible).
 */
export function lireTexte(source: string): LectureTexte {
  const diagnostics: Diagnostic[] = [];
  const erreur = (ligne: number, cle: string, params: Record<string, string | number> = {}) =>
    diagnostics.push({ ligne, cle, params });

  const p = nouvellePartition('', 0);
  /** Pour chaque mesure : ligne de son titre, et ligne de chaque voix écrite. */
  const lignesMesures: { ligne: number; voix: Map<string, number>; illisibles: Set<string> }[] = [];

  source.split(/\r?\n/).forEach((brute, i) => {
    const n = i + 1;
    const ligne = brute.trim();
    if (!ligne) return;

    const mesure = /^mesure\b\s*(.*)$/i.exec(ligne);
    if (mesure) {
      if (mesure[1] && !/^\d+$/.test(mesure[1])) erreur(n, 'numeroMesure', { valeur: mesure[1] });
      if (p.mesures.length >= MAX_MESURES) {
        if (p.mesures.length === MAX_MESURES) erreur(n, 'tropDeMesures', { max: MAX_MESURES });
        p.mesures.push(mesureVide()); // compte, mais ne sera jamais rendu
        return;
      }
      p.mesures.push(mesureVide());
      lignesMesures.push({ ligne: n, voix: new Map(), illisibles: new Set() });
      return;
    }

    const cleValeur = /^([^:\s]+)\s*:\s*(.*)$/.exec(ligne);
    if (!cleValeur) { erreur(n, 'ligneIllisible', { texte: ligne.slice(0, 40) }); return; }
    const cle = cleValeur[1];
    const valeur = cleValeur[2].trim();

    const voix = VOIX.find(v => v.nom === cle.toUpperCase());
    if (voix) {
      const m = p.mesures[p.mesures.length - 1];
      if (!m) { erreur(n, 'voixHorsMesure', { voix: voix.nom }); return; }
      if (p.mesures.length > MAX_MESURES) return;
      const lm = lignesMesures[lignesMesures.length - 1];
      if (lm.voix.has(voix.nom)) { erreur(n, 'voixEnDouble', { voix: voix.nom, mesure: p.mesures.length }); return; }
      lm.voix.set(voix.nom, n);
      const evenements: Evenement[] = [];
      let illisible = false;
      for (const jeton of valeur.split(/\s+/).filter(Boolean)) {
        const r = lireJeton(jeton, voix.numero);
        if ('cle' in r) { erreur(n, r.cle, r.params); illisible = true; }
        else evenements.push(...r.evenements);
      }
      // Un jeton illisible fausse forcément la durée : inutile de le signaler une seconde fois.
      if (illisible) lm.illisibles.add(voix.nom);
      if (evenements.length > MAX_EVENEMENTS) {
        erreur(n, 'tropDEvenements', { max: MAX_EVENEMENTS });
        evenements.length = MAX_EVENEMENTS;
      }
      voixDe(m, voix.main, voix.numero).evenements = evenements;
      return;
    }

    /**
     * Pose un attribut : avant la première mesure il règle le morceau, sous un `Mesure N` il
     * devient un changement à partir de cette mesure. C'est la position de la ligne qui décide,
     * et les trois clés s'écrivent de la même façon aux deux endroits.
     */
    const attribut = (chg: ChangementAttributs) => {
      poserChangement(p, Math.max(0, p.mesures.length - 1), chg);
    };

    switch (cleEntete(cle)) {
      case 'titre': p.titre = valeur.slice(0, 120); break;
      case 'auteur': p.auteur = valeur.slice(0, 120); break;
      case 'tonalite': {
        const t = lireTonalite(valeur);
        if (t) attribut({ tonalite: t }); else erreur(n, 'tonalite', { valeur });
        break;
      }
      case 'chiffrage': {
        const c = /^(\d+)\s*\/\s*(\d+)$/.exec(valeur);
        const num = c ? Number(c[1]) : 0;
        const den = c ? Number(c[2]) : 0;
        if (num >= 1 && num <= 32 && [1, 2, 4, 8, 16].includes(den)) attribut({ chiffrage: { num, den } });
        else erreur(n, 'chiffrage', { valeur });
        break;
      }
      case 'cles': case 'cle': {
        const cles = lireCles(valeur);
        if (cles) attribut({ cles }); else erreur(n, 'cles', { valeur });
        break;
      }
      case 'reprise': {
        const r = lireReprise(valeur);
        if (!r) { erreur(n, 'reprise', { valeur }); break; }
        if (!p.mesures.length) { erreur(n, 'repriseHorsMesure'); break; }
        p.mesures[p.mesures.length - 1].reprise = r;
        break;
      }
      case 'volta': {
        const v = lireVolta(valeur);
        if (!v) { erreur(n, 'volta', { valeur }); break; }
        if (!p.mesures.length) { erreur(n, 'repriseHorsMesure'); break; }
        p.mesures[p.mesures.length - 1].volta = v;
        break;
      }
      case 'tempo': {
        const t = Number(valeur);
        if (Number.isInteger(t) && t >= 20 && t <= 300) p.tempo = t; else erreur(n, 'tempo', { valeur });
        break;
      }
      case 'niveau': {
        const x = Number(valeur);
        if (Number.isInteger(x) && x >= 1 && x <= 5) p.niveau = x; else erreur(n, 'niveau', { valeur });
        break;
      }
      default: erreur(n, 'cleInconnue', { cle });
    }
  });

  if (p.mesures.length > MAX_MESURES) p.mesures.length = MAX_MESURES;
  if (!p.mesures.length) erreur(1, 'aucuneMesure');

  // Chaque voix écrite remplit exactement le chiffrage — celui qui vaut à cette mesure.
  p.mesures.forEach((m, i) => {
    const ch = chiffrageEn(p, i);
    const attendu = ticsChiffrage(ch);
    for (const v of VOIX) {
      const ligne = lignesMesures[i]?.voix.get(v.nom);
      if (ligne === undefined || lignesMesures[i].illisibles.has(v.nom)) continue;
      const d = dureeVoix(voixDe(m, v.main, v.numero));
      if (d === attendu) continue;
      erreur(ligne, d < attendu ? 'mesureIncomplete' : 'mesureTropLongue', {
        mesure: i + 1, voix: v.nom, temps: ecrireTemps(d, ch), attendu: ecrireTemps(attendu, ch)
      });
    }
  });

  diagnostics.sort((a, b) => a.ligne - b.ligne);
  const apercu = p.mesures.length ? normaliser(p) : null;
  if (!diagnostics.length && apercu && !partitionValide(apercu)) erreur(1, 'partitionInvalide');
  return { partition: diagnostics.length ? null : apercu, apercu, diagnostics };
}

// ---------------------------------------------------------------- Écriture

function ecrireHauteurs(e: Evenement): string {
  if (!e.hauteurs.length) return '_';
  return e.hauteurs.map(h => `${h.lettre}${h.octave}${h.alt ? TEXTE_DE_ALT[h.alt] : ''}`).join('+');
}

/** Écrit les évènements d'une voix ; les triolets complets sont regroupés en un seul jeton. */
function ecrireVoix(evenements: Evenement[], pertes: Set<string>): string {
  const jetons: string[] = [];
  for (let i = 0; i < evenements.length; i++) {
    const e = evenements[i];
    if (e.cache) pertes.add('silencesCaches');
    if (e.portee) pertes.add('porteeCroisee');

    if (e.nolet) {
      const groupe = evenements.slice(i, i + 3);
      const code = TRIOLET_DE_FIGURE[e.figure];
      const complet = groupe.length === 3 && !!code
        && groupe.every(x => estTriolet(x) && x.figure === e.figure && !x.points);
      if (!complet) {
        pertes.add('nolets');
      } else {
        if (groupe.some(x => x.doigte)) pertes.add('doigtesTriolet');
        if (groupe.slice(0, 2).some(x => x.liee)) pertes.add('liaisonsTriolet');
        jetons.push(`${groupe.map(ecrireHauteurs).join(',')}:${code}${groupe[2].liee ? '~' : ''}`);
        i += 2;
        continue;
      }
    }

    let jeton = `${ecrireHauteurs(e)}:${CHIFFRE_DE_FIGURE[e.figure]}${'.'.repeat(e.points)}`;
    if (e.doigte && e.hauteurs.length) jeton += `@${e.doigte}`;
    if (e.liee && e.hauteurs.length) jeton += '~';
    jetons.push(jeton);
  }
  return jetons.join(' ');
}

/** Voix vide, ou faite seulement de silences de remplissage invisibles : inutile de l'écrire. */
function voixMuette(evenements: Evenement[]): boolean {
  return evenements.every(e => e.cache && !e.hauteurs.length);
}

/** Écrit une partition en texte (forme canonique : majuscules, doigtés et liaisons en suffixe). */
export function ecrireTexte(p: Partition): EcritureTexte {
  const pertes = new Set<string>();
  const clesDepart = { ...CLES_PAR_DEFAUT, ...(p.cles ?? {}) };
  const lignes = [
    `titre: ${p.titre}`,
    `auteur: ${p.auteur}`,
    `tonalite: ${ecrireTonalite(p.tonalite)}`,
    `chiffrage: ${p.chiffrage.num}/${p.chiffrage.den}`,
    `tempo: ${p.tempo}`,
    `niveau: ${p.niveau}`
  ];
  // Les clés ne s'écrivent que si elles s'écartent de la grande portée du piano : inutile de
  // rappeler « sol fa » en tête de chaque partition.
  if (clesDepart.droite !== CLES_PAR_DEFAUT.droite || clesDepart.gauche !== CLES_PAR_DEFAUT.gauche) {
    lignes.push(`cles: ${ecrireCles(clesDepart)}`);
  }
  p.mesures.forEach((m: Mesure, i) => {
    lignes.push('', `Mesure ${i + 1}`);
    // Changement d'attributs à cette mesure : mêmes clés qu'en tête, sous le numéro de mesure.
    const chg = changementVisible(p, i);
    if (chg?.tonalite) lignes.push(` tonalite: ${ecrireTonalite(chg.tonalite)}`);
    if (chg?.chiffrage) lignes.push(` chiffrage: ${chg.chiffrage.num}/${chg.chiffrage.den}`);
    if (chg?.cles) lignes.push(` cles: ${ecrireCles(chg.cles)}`);
    if (m.reprise) lignes.push(` reprise: ${ecrireReprise(m.reprise)}`);
    if (m.volta) lignes.push(` volta: ${ecrireVolta(m.volta)}`);
    for (const v of VOIX) {
      const voix = m.voix.find(x => x.main === v.main && x.numero === v.numero);
      if (!voix || voixMuette(voix.evenements)) continue;
      lignes.push(` ${v.nom}: ${ecrireVoix(voix.evenements, pertes)}`);
    }
  });
  return { texte: lignes.join('\n') + '\n', pertes: [...pertes] };
}

/** Durée d'un jeton, en tics — utile aux tests. */
export function dureeJeton(jeton: string): number {
  const r = lireJeton(jeton, 1);
  return 'cle' in r ? NaN : r.evenements.reduce((t, e) => t + dureeEvenement(e), 0);
}
