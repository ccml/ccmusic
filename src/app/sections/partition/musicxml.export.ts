/**
 * Export MusicXML (*score-partwise*). Le modèle interne reste la source ; ce fichier n'est
 * qu'un convertisseur d'extrémité. `<voice>` et `<time-modification>` portent les deux voix
 * et les n-olets, exactement ce que l'import relit.
 */

import {
  ChangementAttributs, Cle, EtatAlterations, Evenement, Figure, Hauteur, Main, NumVoix, Partition,
  TICS_NOIRE, Voix, armure,
  Mesure, changementVisible, contexte, contextes, dureeEvenement, estLevee, estSilence,
  memeHauteur, midiHauteur, midiNaturel, numeroMesure, quintesTonalite, ticsChiffrage
} from './partition.modele';

const TYPES: Record<Figure, string> = {
  ronde: 'whole', blanche: 'half', noire: 'quarter', croche: 'eighth', double: '16th'
};

/** Numéro de voix MusicXML : 1–2 pour la portée de sol, 5–6 pour la portée de fa (usage courant). */
export function numeroVoix(main: Main, voix: NumVoix): number {
  return (main === 'droite' ? 0 : 4) + voix;
}

const NOM_ALT: Record<string, string> = { '#': 'sharp', b: 'flat', n: 'natural', x: 'double-sharp', bb: 'flat-flat' };

/**
 * Altération *entendue* de chaque note, armure et altérations de la mesure comprises.
 * En MusicXML, `<alter>` porte la hauteur réelle et `<accidental>` seulement ce qui est écrit :
 * un fa en ré majeur s'exporte avec `<alter>1</alter>` et sans `<accidental>`.
 */
function alterationsEntendues(p: Partition): Map<Hauteur, number> {
  const res = new Map<Hauteur, number>();
  // L'armure peut changer en cours de morceau : chaque mesure s'entend sous la sienne.
  const ctx = contextes(p);
  p.mesures.forEach((m, i) => {
    const etat = new EtatAlterations(armure(ctx[i].tonalite));
    const curseurs = m.voix.map(v => ({ v, t: 0, i: 0 }));
    for (; ;) {
      const c = curseurs.filter(x => x.i < x.v.evenements.length).sort((a, b) => a.t - b.t)[0];
      if (!c) break;
      const e = c.v.evenements[c.i];
      e.hauteurs.forEach(h => res.set(h, midiHauteur(h, etat) - midiNaturel(h)));
      c.t += dureeEvenement(e);
      c.i++;
    }
  });
  return res;
}

function echapper(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Un évènement donne une balise `<note>` par hauteur : les notes d'un accord se suivent,
 * chacune sauf la première marquée `<chord/>`. `debut`/`fin` portent les liaisons de prolongation.
 */
function noteXml(e: Evenement, main: Main, h: Hauteur | null, alter: number, accord: boolean,
  liaison: { debut: boolean; fin: boolean }): string {
  // Un silence de remplissage reste dans la voix (il compte) mais ne s'imprime pas.
  const l: string[] = [e.cache ? '      <note print-object="no">' : '      <note>'];
  if (accord) l.push('        <chord/>');
  if (!h) {
    l.push('        <rest/>');
  } else {
    l.push('        <pitch>');
    l.push(`          <step>${h.lettre}</step>`);
    if (alter) l.push(`          <alter>${alter}</alter>`);
    l.push(`          <octave>${h.octave}</octave>`);
    l.push('        </pitch>');
  }
  l.push(`        <duration>${dureeEvenement(e)}</duration>`);
  if (liaison.fin) l.push('        <tie type="stop"/>');
  if (liaison.debut) l.push('        <tie type="start"/>');
  l.push(`        <voice>${numeroVoix(main, e.voix)}</voice>`);
  l.push(`        <type>${TYPES[e.figure]}</type>`);
  for (let i = 0; i < (e.points ?? 0); i++) l.push('        <dot/>');
  if (h?.alt) l.push(`        <accidental>${NOM_ALT[h.alt]}</accidental>`);
  if (e.nolet) {
    l.push('        <time-modification>');
    l.push(`          <actual-notes>${e.nolet.n}</actual-notes>`);
    l.push(`          <normal-notes>${e.nolet.dans}</normal-notes>`);
    l.push('        </time-modification>');
  }
  // Une note dessinée sur l'autre portée garde sa voix : seule la portée change.
  l.push(`        <staff>${(e.portee ?? main) === 'droite' ? 1 : 2}</staff>`);
  const notations: string[] = [];
  if (liaison.fin) notations.push('<tied type="stop"/>');
  if (liaison.debut) notations.push('<tied type="start"/>');
  if (e.doigte) notations.push(`<technical><fingering>${e.doigte}</fingering></technical>`);
  if (notations.length) l.push(`        <notations>${notations.join('')}</notations>`);
  l.push('      </note>');
  return l.join('\n');
}

/** Toutes les balises `<note>` d'un évènement (une par hauteur, un silence en donne une). */
function evenementXml(e: Evenement, main: Main, precedent: Evenement | null, alters: Map<Hauteur, number>): string[] {
  const finDe = (h: Hauteur) => !!precedent?.liee && precedent.hauteurs.some(x => memeHauteur(x, h));
  if (estSilence(e)) return [noteXml(e, main, null, 0, false, { debut: false, fin: false })];
  return e.hauteurs.map((h, i) => noteXml(e, main, h, alters.get(h) ?? 0, i > 0, { debut: !!e.liee, fin: finDe(h) }));
}

/** `<clef>` MusicXML d'une clé du site. */
function clefXml(numero: number, cle: Cle): string {
  const sign = cle === 'sol' ? 'G' : cle === 'fa' ? 'F' : 'C';
  const ligne = cle === 'sol' ? 2 : cle === 'fa' ? 4 : 3;
  return `        <clef number="${numero}"><sign>${sign}</sign><line>${ligne}</line></clef>`;
}

/** Bloc `<attributes>` d'un changement en cours de morceau : seulement ce qui change. */
function attributsXml(chg: ChangementAttributs): string[] {
  const l: string[] = ['      <attributes>'];
  if (chg.tonalite) {
    l.push(`        <key><fifths>${quintesTonalite(chg.tonalite)}</fifths>`
      + `<mode>${chg.tonalite.mode === 'mineur' ? 'minor' : 'major'}</mode></key>`);
  }
  if (chg.chiffrage) {
    const barre = chg.chiffrage.num === 2 && chg.chiffrage.den === 2 ? ' symbol="cut"' : '';
    l.push(`        <time${barre}><beats>${chg.chiffrage.num}</beats>`
      + `<beat-type>${chg.chiffrage.den}</beat-type></time>`);
  }
  if (chg.cles?.droite) l.push(clefXml(1, chg.cles.droite));
  if (chg.cles?.gauche) l.push(clefXml(2, chg.cles.gauche));
  l.push('      </attributes>');
  return l;
}

/** `<barline>` d'ouverture : la barre `|:` est à gauche de la mesure. */
function barlineGauche(m: Mesure): string[] {
  const l: string[] = [];
  if (m.reprise?.ouvre) {
    l.push('      <barline location="left">');
    l.push('        <bar-style>heavy-light</bar-style>');
    l.push('        <repeat direction="forward"/>');
    if (m.volta?.debut) l.push(`        <ending number="${m.volta.numeros.join(',')}" type="start"/>`);
    l.push('      </barline>');
  } else if (m.volta?.debut) {
    l.push('      <barline location="left">');
    l.push(`        <ending number="${m.volta.numeros.join(',')}" type="start"/>`);
    l.push('      </barline>');
  }
  return l;
}

/** `<barline>` de fermeture : la barre `:|` et la fin du crochet sont à droite de la mesure. */
function barlineDroite(m: Mesure): string[] {
  if (!m.reprise?.ferme && !m.volta?.fin) return [];
  const l = ['      <barline location="right">'];
  if (m.reprise?.ferme) l.push('        <bar-style>light-heavy</bar-style>');
  if (m.volta?.fin) l.push(`        <ending number="${m.volta.numeros.join(',')}" type="stop"/>`);
  if (m.reprise?.ferme) {
    const fois = m.reprise.fois && m.reprise.fois > 2 ? ` times="${m.reprise.fois}"` : '';
    l.push(`        <repeat direction="backward"${fois}/>`);
  }
  l.push('      </barline>');
  return l;
}

export function versMusicXml(p: Partition): string {
  const ctx = contextes(p);
  const l: string[] = [];
  /** Dernier évènement de chaque voix : une liaison se referme souvent par-dessus la barre. */
  const dernier = new Map<string, Evenement>();
  const alters = alterationsEntendues(p);
  l.push('<?xml version="1.0" encoding="UTF-8"?>');
  l.push('<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">');
  l.push('<score-partwise version="4.0">');
  l.push(`  <work><work-title>${echapper(p.titre)}</work-title></work>`);
  l.push('  <identification>');
  if (p.auteur) l.push(`    <creator type="composer">${echapper(p.auteur)}</creator>`);
  l.push('    <encoding><software>MyPianoTool</software></encoding>');
  l.push('  </identification>');
  l.push('  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>');
  l.push('  <part id="P1">');

  // Une levée s'exporte en mesure 0 marquée `implicit` : sans cela, les autres
  // logiciels lisent une première mesure défectueuse au lieu d'une anacrouse.
  const levee = estLevee(p);
  p.mesures.forEach((m, i) => {
    const anacrouse = levee && i === 0;
    l.push(`    <measure number="${numeroMesure(p, i)}"${anacrouse ? ' implicit="yes"' : ''}>`);
    if (i === 0) {
      const d = contexte(p, 0);
      const barre = d.chiffrage.num === 2 && d.chiffrage.den === 2 ? ' symbol="cut"' : '';
      l.push('      <attributes>');
      l.push(`        <divisions>${TICS_NOIRE}</divisions>`);
      l.push(`        <key><fifths>${quintesTonalite(d.tonalite)}</fifths><mode>${d.tonalite.mode === 'mineur' ? 'minor' : 'major'}</mode></key>`);
      l.push(`        <time${barre}><beats>${d.chiffrage.num}</beats><beat-type>${d.chiffrage.den}</beat-type></time>`);
      l.push('        <staves>2</staves>');
      l.push(clefXml(1, d.cles.droite));
      l.push(clefXml(2, d.cles.gauche));
      l.push('      </attributes>');
      l.push('      <direction placement="above"><direction-type><metronome>');
      l.push(`        <beat-unit>quarter</beat-unit><per-minute>${p.tempo}</per-minute>`);
      l.push(`      </metronome></direction-type><sound tempo="${p.tempo}"/></direction>`);
    } else {
      // Changement en cours de morceau : seul ce qui change est écrit, en tête de la mesure.
      const chg = changementVisible(p, i);
      if (chg) l.push(...attributsXml(chg));
    }
    l.push(...barlineGauche(m));

    // Une voix après l'autre, chacune ramenée au début de la mesure par <backup>.
    const voix = m.voix.filter(v => v.evenements.length);
    voix.forEach((v: Voix, k) => {
      const cle = `${v.main}:${v.numero}`;
      v.evenements.forEach((e, j) => {
        l.push(...evenementXml(e, v.main, j ? v.evenements[j - 1] : dernier.get(cle) ?? null, alters));
      });
      dernier.set(cle, v.evenements[v.evenements.length - 1]);
      if (k < voix.length - 1) {
        const duree = v.evenements.reduce((t, e) => t + dureeEvenement(e), 0);
        l.push(`      <backup><duration>${duree}</duration></backup>`);
      }
    });
    if (!voix.length) {
      // Mesure vide : un silence de la durée du chiffrage en vigueur *ici*.
      const tics = ticsChiffrage(ctx[i].chiffrage);
      l.push(`      <note><rest measure="yes"/><duration>${tics}</duration><voice>1</voice><staff>1</staff></note>`);
    }
    l.push(...barlineDroite(m));
    l.push('    </measure>');
  });

  l.push('  </part>');
  l.push('</score-partwise>');
  return l.join('\n');
}

/** Nom de fichier lisible : « hymne-a-la-joie.musicxml ». */
export function nomFichierXml(titre: string, ext: 'musicxml' | 'mxl' = 'musicxml'): string {
  const base = titre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${base || 'partition'}.${ext}`;
}
