/**
 * Export Partition → MIDI (Standard MIDI File, format 1).
 *
 * Une piste de conducteur (titre, tempo, chiffrage, armure), puis une piste par main, au piano
 * (programme 0). Chaque voix a son canal (main droite : 1 et 2, main gauche : 3 et 4) : deux voix
 * qui jouent la même hauteur en même temps — la mélodie tenue sur un arpège qui la reprend — ne se
 * confondent pas, alors que sur un seul canal le fichier ne dirait plus quel relâché va avec quelle
 * attaque. Les notes viennent de
 * `notesJouees()`, exactement ce que la page fait entendre : altérations résolues, liaisons de
 * prolongation fondues en une seule note. Relu par `midi.lecture.ts`, le fichier redonne les mêmes
 * hauteurs, les mêmes attaques et les mêmes durées.
 */

import { Main, Partition, TICS_NOIRE, notesJouees, quintesTonalite } from './partition.modele';

/** Résolution du fichier : 480 tics par noire, le standard des logiciels de musique. */
export const TICS_PAR_NOIRE_MIDI = 480;
const FACTEUR = TICS_PAR_NOIRE_MIDI / TICS_NOIRE;
const VELOCITE = 80;

/** Un évènement d'une piste, daté en tics du fichier. */
interface Ev { tic: number; ordre: number; octets: number[] }

/** `nomsPistes` : le nom de chaque main, dans la langue du site ; les logiciels de musique l'affichent. */
export function versMidi(p: Partition, nomsPistes: Readonly<Record<Main, string>>): Uint8Array {
  const notes = notesJouees(p);
  const conducteur: Ev[] = [
    meta(0, 0x03, texte(p.titre || 'Partition')),
    ...(p.auteur ? [meta(0, 0x02, texte(p.auteur))] : []),
    meta(0, 0x58, [p.chiffrage.num, Math.round(Math.log2(p.chiffrage.den)), 24, 8]),
    meta(0, 0x59, [(quintesTonalite(p.tonalite) + 256) % 256, p.tonalite.mode === 'mineur' ? 1 : 0]),
    meta(0, 0x51, octetsTempo(p.tempo))
  ];

  const pistes = [piste(conducteur)];
  (['droite', 'gauche'] as Main[]).forEach((main, m) => {
    const deLaMain = notes.filter(n => n.main === main);
    if (!deLaMain.length) return;
    const evs: Ev[] = [
      meta(0, 0x03, texte(nomsPistes[main])),
      { tic: 0, ordre: 0, octets: [0xc0 | (2 * m), 0] },
      { tic: 0, ordre: 0, octets: [0xc0 | (2 * m + 1), 0] }
    ];
    for (const n of deLaMain) {
      const canal = 2 * m + n.voix - 1;
      const debut = Math.round(n.debut * FACTEUR);
      const fin = Math.max(debut + 1, Math.round((n.debut + n.duree) * FACTEUR));
      // À tic égal, les relâchés passent avant les attaques : une note refrappée n'est pas coupée.
      evs.push({ tic: debut, ordre: 2, octets: [0x90 | canal, n.midi, VELOCITE] });
      evs.push({ tic: fin, ordre: 1, octets: [0x80 | canal, n.midi, 0] });
    }
    pistes.push(piste(evs));
  });

  const entete = [...ascii('MThd'), ...u32(6), 0, 1, 0, pistes.length, TICS_PAR_NOIRE_MIDI >> 8, TICS_PAR_NOIRE_MIDI & 0xff];
  const total = entete.length + pistes.reduce((t, x) => t + x.length, 0);
  const res = new Uint8Array(total);
  res.set(entete, 0);
  let pos = entete.length;
  for (const x of pistes) {
    res.set(x, pos);
    pos += x.length;
  }
  return res;
}

/** Nom du fichier à télécharger, sur le modèle de l'export MusicXML. */
export function nomFichierMidi(titre: string): string {
  const base = titre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${base || 'partition'}.mid`;
}

/** Une piste MTrk : évènements triés, deltas en quantité variable, fin de piste. */
function piste(evs: Ev[]): number[] {
  const tries = [...evs].sort((a, b) => a.tic - b.tic || a.ordre - b.ordre);
  const corps: number[] = [];
  let avant = 0;
  for (const e of tries) {
    corps.push(...vlq(e.tic - avant), ...e.octets);
    avant = e.tic;
  }
  corps.push(0, 0xff, 0x2f, 0);
  return [...ascii('MTrk'), ...u32(corps.length), ...corps];
}

function meta(tic: number, type: number, donnees: number[]): Ev {
  return { tic, ordre: 0, octets: [0xff, type, ...vlq(donnees.length), ...donnees] };
}

/** Microsecondes par noire, sur trois octets. */
function octetsTempo(tempo: number): number[] {
  const us = Math.round(60_000_000 / Math.max(20, Math.min(300, tempo)));
  return [(us >> 16) & 0xff, (us >> 8) & 0xff, us & 0xff];
}

/** Texte des méta-évènements, en UTF-8 (que la lecture reconnaît aussi). */
function texte(s: string): number[] {
  return [...new TextEncoder().encode(s.slice(0, 120))];
}

function ascii(s: string): number[] {
  return [...s].map(c => c.charCodeAt(0));
}

function u32(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

/** Quantité de longueur variable : 7 bits par octet, le bit fort annonce la suite. */
export function vlq(n: number): number[] {
  const res = [n & 0x7f];
  while ((n >>>= 7)) res.unshift((n & 0x7f) | 0x80);
  return res;
}
