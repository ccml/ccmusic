/**
 * Lecture des fichiers MIDI (Standard MIDI File, formats 0, 1 et 2), pour les écouter tels quels.
 *
 * On ne passe pas par le modèle `Partition` : les notes gardent leur instant et leur durée exacts,
 * en secondes, changements de tempo compris. Rien n'est arrondi à une grille, il n'y a pas de limite
 * de voix. Pur TypeScript, sans dépendance ; ne touche ni au DOM ni à l'audio.
 */

/** Une note du morceau, prête à jouer. */
export interface NoteMidi {
  /** Hauteur MIDI (DO3 = 48, LA4 = 69). */
  midi: number;
  /** Début et durée, en secondes, au tempo écrit dans le fichier. */
  debut: number;
  duree: number;
  /** Vélocité ramenée entre 0 et 1. */
  velocite: number;
  /** Index de la piste (MTrk) d'où vient la note. */
  piste: number;
  /** Canal MIDI, de 0 à 15 (le canal 9 est celui des percussions). */
  canal: number;
  /** Début, en tics du fichier : c'est cette horloge-là qui dit le rythme écrit. */
  tic: number;
  /** Durée pendant laquelle la touche est enfoncée, en tics du fichier (sans la pédale). */
  ticsTouche: number;
}

/** Chiffrage écrit dans le fichier (méta-évènement 0x58). */
export interface ChiffrageMidi { num: number; den: number }
/** Armure écrite dans le fichier (méta-évènement 0x59) : dièses (+) ou bémols (−), et le mode. */
export interface ArmureMidi { quintes: number; mineur: boolean }

export interface PisteMidi {
  index: number;
  /** Nom écrit dans le fichier (méta-évènement 0x03), vide s'il n'y en a pas. */
  nom: string;
  /** Premier programme (instrument General MIDI, 0 à 127) choisi sur la piste, ou null. */
  programme: number | null;
  nbNotes: number;
  /** Toutes les notes de la piste sont sur le canal 9 : c'est une piste de batterie. */
  percussions: boolean;
}

export interface MorceauMidi {
  titre: string | null;
  format: number;
  /** Fin de la dernière note (secondes). */
  duree: number;
  /** Tempo du début du morceau (noires par minute). */
  tempo: number;
  /** Nombre de changements de tempo après le premier. */
  changementsTempo: number;
  /** Une piste s'arrêtait au milieu d'un évènement : on a gardé ce qui précédait. */
  tronque: boolean;
  /** Tics par noire ; null pour un fichier compté en temps SMPTE (images par seconde). */
  ticsParNoire: number | null;
  /** Premier chiffrage du fichier, et nombre de changements ensuite. */
  chiffrage: ChiffrageMidi | null;
  changementsChiffrage: number;
  /** Tous les chiffrages, datés en tics du fichier (sans répétition d'un même chiffrage). */
  chiffrages: (ChiffrageMidi & { tic: number })[];
  /** Première armure du fichier, et nombre de changements ensuite. */
  armure: ArmureMidi | null;
  changementsArmure: number;
  /** Toutes les armures, datées en tics du fichier (sans répétition d'une même armure). */
  armures: (ArmureMidi & { tic: number })[];
  /** Le fichier se sert de la pédale de sustain. */
  pedale: boolean;
  /** Pistes qui contiennent des notes. */
  pistes: PisteMidi[];
  /** Toutes les notes, triées par début. */
  notes: NoteMidi[];
}

export interface OptionsLectureMidi {
  /** Prolonger les notes tenues par la pédale de sustain (contrôleur 64). Vrai par défaut. */
  pedale?: boolean;
}

export const CANAL_PERCUSSIONS = 9;
/**
 * Noms que les logiciels donnent d'office à la première piste : ce n'est pas le titre du morceau
 * (LilyPond écrit « control track », d'autres « Track 1 », « Tempo Track »…).
 */
const NOM_GENERIQUE = /^(control track|tempo track|conductor( track)?|track ?\d*|piste ?\d*|untitled|sans titre|\d+)$/i;
const TEMPO_DEFAUT = 500_000; // µs par noire : 120 à la noire

/** Le fichier n'est pas un MIDI lisible. */
export class ErreurMidi extends Error {}

/** Lit un fichier choisi par l'utilisateur. */
export async function depuisFichierMidi(fichier: File, o?: OptionsLectureMidi): Promise<MorceauMidi> {
  return lireMidi(await fichier.arrayBuffer(), o);
}

/** Un note-on dont on attend encore la fin. */
interface Ouverte { tic: number; velocite: number }
/** Une note complète, encore comptée en tics. */
interface NoteTics { midi: number; debut: number; fin: number; finTouche: number; velocite: number; piste: number; canal: number }
/** Pédale enfoncée de `debut` à `fin` (tics), sur un canal d'une piste. */
interface Appui { piste: number; canal: number; debut: number; fin: number }

class Curseur {
  pos = 0;
  constructor(private readonly d: Uint8Array) {}
  get taille(): number { return this.d.length; }
  u8(): number {
    if (this.pos >= this.d.length) throw new ErreurMidi('fin de fichier inattendue');
    return this.d[this.pos++];
  }
  u16(): number { return (this.u8() << 8) | this.u8(); }
  u32(): number { return ((this.u8() << 24) >>> 0) + (this.u8() << 16) + (this.u8() << 8) + this.u8(); }
  /** Quantité de longueur variable : 7 bits par octet, le bit fort annonce la suite. */
  vlq(): number {
    let v = 0;
    for (let i = 0; i < 4; i++) {
      const b = this.u8();
      v = (v << 7) | (b & 0x7f);
      if (!(b & 0x80)) return v;
    }
    throw new ErreurMidi('quantité de longueur variable invalide');
  }
  octets(n: number): Uint8Array {
    if (this.pos + n > this.d.length) throw new ErreurMidi('fin de fichier inattendue');
    const r = this.d.subarray(this.pos, this.pos + n);
    this.pos += n;
    return r;
  }
  ascii(n: number): string { return String.fromCharCode(...this.octets(n)); }
}

/** Les textes MIDI sont souvent en Latin-1, parfois en UTF-8 : on essaie l'UTF-8 d'abord. */
function texte(o: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(o).trim();
  } catch {
    return String.fromCharCode(...o).trim();
  }
}

/** Convertit un fichier MIDI en notes datées en secondes. */
export function lireMidi(donnees: ArrayBuffer | Uint8Array, o: OptionsLectureMidi = {}): MorceauMidi {
  const octets = donnees instanceof Uint8Array ? donnees : new Uint8Array(donnees);
  const c = new Curseur(octets);

  // Certains fichiers (RIFF « RMID ») enveloppent le MIDI : on va chercher l'en-tête MThd.
  let debut = 0;
  while (debut + 4 <= octets.length && String.fromCharCode(...octets.subarray(debut, debut + 4)) !== 'MThd') debut++;
  if (debut + 14 > octets.length) throw new ErreurMidi('en-tête MThd absent');
  c.pos = debut + 4;
  const longueurEntete = c.u32();
  const format = c.u16();
  const nbPistes = c.u16();
  const division = c.u16();
  c.pos = debut + 8 + longueurEntete;
  if (format > 2) throw new ErreurMidi(`format ${format} inconnu`);
  if (division === 0) throw new ErreurMidi('division nulle');

  const tempos: { tic: number; us: number; ordre: number }[] = [];
  const chiffrages: { tic: number; v: ChiffrageMidi }[] = [];
  const armures: { tic: number; v: ArmureMidi }[] = [];
  const notes: NoteTics[] = [];
  const appuis: Appui[] = [];
  const pistes: PisteMidi[] = [];
  const canauxDePiste: Set<number>[] = [];
  let titre: string | null = null;
  let tronque = false;

  for (let p = 0; p < nbPistes && c.pos + 8 <= c.taille; p++) {
    const id = c.ascii(4);
    const longueur = c.u32();
    const fin = Math.min(c.taille, c.pos + longueur);
    if (id !== 'MTrk') { c.pos = fin; p--; continue; } // bloc inconnu : ignoré, il ne compte pas comme piste

    const piste: PisteMidi = { index: pistes.length, nom: '', programme: null, nbNotes: 0, percussions: false };
    const canaux = new Set<number>();
    const ouvertes = new Map<number, Ouverte[]>(); // canal * 128 + hauteur → notes en cours
    const pedale = new Map<number, number>(); // canal → tic où la pédale a été enfoncée
    let tic = 0;
    let statut = 0;

    const fermer = (canal: number, midi: number, t: number) => {
      const file = ouvertes.get(canal * 128 + midi);
      const n = file?.shift();
      if (!n) return;
      notes.push({ midi, debut: n.tic, fin: t, finTouche: t, velocite: n.velocite, piste: piste.index, canal });
      piste.nbNotes++;
      canaux.add(canal);
    };

    try {
      while (c.pos < fin) {
        tic += c.vlq();
        let b = c.u8();
        if (b === 0xff) {
          const type = c.u8();
          const donneesMeta = c.octets(c.vlq());
          if (type === 0x51 && donneesMeta.length >= 3) {
            tempos.push({ tic, us: (donneesMeta[0] << 16) | (donneesMeta[1] << 8) | donneesMeta[2], ordre: tempos.length });
          } else if (type === 0x58 && donneesMeta.length >= 2 && donneesMeta[0] > 0 && donneesMeta[1] <= 5) {
            chiffrages.push({ tic, v: { num: donneesMeta[0], den: 2 ** donneesMeta[1] } });
          } else if (type === 0x59 && donneesMeta.length >= 2) {
            const q = donneesMeta[0] > 127 ? donneesMeta[0] - 256 : donneesMeta[0];
            if (q >= -7 && q <= 7) armures.push({ tic, v: { quintes: q, mineur: donneesMeta[1] === 1 } });
          } else if (type === 0x03 && !piste.nom) {
            // LilyPond écrit « upper: » ou « lower:2 » : le nom de la portée, puis la voix.
            piste.nom = texte(donneesMeta).replace(/:\d*$/, '').trim();
          } else if (type === 0x2f) {
            break;
          }
          continue;
        }
        if (b === 0xf0 || b === 0xf7) { c.octets(c.vlq()); continue; }

        let d1: number;
        if (b < 0x80) {
          // Statut courant : l'octet lu est déjà la première donnée.
          if (!statut) throw new ErreurMidi('donnée sans statut');
          d1 = b;
          b = statut;
        } else {
          statut = b;
          d1 = c.u8();
        }
        const type = b >> 4;
        const canal = b & 0x0f;
        const d2 = type === 0xc || type === 0xd ? 0 : c.u8();

        if (type === 0x9 && d2 > 0) {
          const cle = canal * 128 + d1;
          const file = ouvertes.get(cle) ?? [];
          file.push({ tic, velocite: d2 / 127 });
          ouvertes.set(cle, file);
        } else if (type === 0x8 || type === 0x9) {
          fermer(canal, d1, tic);
        } else if (type === 0xb && d1 === 64) {
          if (d2 >= 64 && !pedale.has(canal)) pedale.set(canal, tic);
          else if (d2 < 64 && pedale.has(canal)) {
            appuis.push({ piste: piste.index, canal, debut: pedale.get(canal)!, fin: tic });
            pedale.delete(canal);
          }
        } else if (type === 0xb && (d1 === 120 || d1 === 123)) {
          // « All sound off » / « All notes off » : tout ce qui sonne sur le canal s'arrête.
          for (const cle of [...ouvertes.keys()].filter(k => Math.floor(k / 128) === canal)) {
            while (ouvertes.get(cle)?.length) fermer(canal, cle % 128, tic);
          }
        } else if (type === 0xc && piste.programme === null && canal !== CANAL_PERCUSSIONS) {
          piste.programme = d1;
        }
      }
    } catch (e) {
      // Piste tronquée ou abîmée : on garde ce qui a été lu jusque-là.
      if (!(e instanceof ErreurMidi)) throw e;
      tronque = true;
    }
    // Notes jamais relâchées, pédale jamais levée : elles s'arrêtent à la fin de la piste.
    for (const [cle, file] of ouvertes) while (file.length) fermer(Math.floor(cle / 128), cle % 128, Math.max(tic, file[0].tic + 1));
    for (const [canal, t] of pedale) appuis.push({ piste: piste.index, canal, debut: t, fin: tic });

    if (p === 0 && piste.nom && !NOM_GENERIQUE.test(piste.nom)) titre = piste.nom;
    piste.percussions = canaux.size > 0 && [...canaux].every(k => k === CANAL_PERCUSSIONS);
    pistes.push(piste);
    canauxDePiste.push(canaux);
    c.pos = fin;
  }

  if (o.pedale !== false) prolongerParPedale(notes, appuis);

  const secondes = horloge(tempos, division);
  const resultat: NoteMidi[] = notes
    .map(n => {
      const debutS = secondes(n.debut);
      return {
        midi: n.midi, debut: debutS, duree: Math.max(0.02, secondes(n.fin) - debutS),
        velocite: n.velocite, piste: n.piste, canal: n.canal,
        tic: n.debut, ticsTouche: Math.max(1, n.finTouche - n.debut)
      };
    })
    .sort((a, b) => a.debut - b.debut || a.midi - b.midi);

  // Tempo de départ, puis les vrais changements (un tempo réécrit à l'identique ne compte pas).
  const tries = [...tempos].sort((a, b) => a.tic - b.tic || a.ordre - b.ordre);
  const auDebut = tries.filter(t => t.tic === 0);
  const initial = auDebut.length ? auDebut[auDebut.length - 1].us : TEMPO_DEFAUT;
  let changementsTempo = 0;
  let courant = initial;
  for (const t of tries.filter(x => x.tic > 0)) {
    if (t.us !== courant) changementsTempo++;
    courant = t.us;
  }
  if (!pistes.length) throw new ErreurMidi('aucune piste lisible');
  const [chiffrage, changementsChiffrage] = premierEtChangements(chiffrages, (a, b) => a.num === b.num && a.den === b.den);
  const [armureLue, changementsArmure] = premierEtChangements(armures, (a, b) => a.quintes === b.quintes && a.mineur === b.mineur);

  return {
    titre,
    format,
    duree: resultat.reduce((m, n) => Math.max(m, n.debut + n.duree), 0),
    tempo: Math.round(60_000_000 / initial),
    changementsTempo,
    tronque,
    ticsParNoire: division & 0x8000 ? null : division,
    chiffrage,
    changementsChiffrage,
    chiffrages: suiteDesChiffrages(chiffrages),
    armure: armureLue,
    changementsArmure,
    armures: suiteDesArmures(armures),
    pedale: appuis.length > 0,
    pistes: pistes.filter(p => p.nbNotes > 0),
    notes: resultat
  };
}

/** Chiffrages dans l'ordre du temps ; à tic égal le dernier écrit l'emporte, une répétition ne compte pas. */
function suiteDesChiffrages(liste: { tic: number; v: ChiffrageMidi }[]): (ChiffrageMidi & { tic: number })[] {
  const res: (ChiffrageMidi & { tic: number })[] = [];
  for (const x of [...liste].sort((a, b) => a.tic - b.tic)) {
    const der = res[res.length - 1];
    if (der && der.tic === x.tic) res.pop();
    const avant = res[res.length - 1];
    if (!avant || avant.num !== x.v.num || avant.den !== x.v.den) res.push({ tic: x.tic, ...x.v });
  }
  return res;
}

/** Armures dans l'ordre du temps, mêmes règles que `suiteDesChiffrages`. */
function suiteDesArmures(liste: { tic: number; v: ArmureMidi }[]): (ArmureMidi & { tic: number })[] {
  const res: (ArmureMidi & { tic: number })[] = [];
  for (const x of [...liste].sort((a, b) => a.tic - b.tic)) {
    const der = res[res.length - 1];
    if (der && der.tic === x.tic) res.pop();
    const avant = res[res.length - 1];
    if (!avant || avant.quintes !== x.v.quintes || avant.mineur !== x.v.mineur) res.push({ tic: x.tic, ...x.v });
  }
  return res;
}

/**
 * Première valeur d'un méta-évènement répété (chiffrage, armure) et nombre de vrais changements
 * ensuite. Une valeur réécrite à l'identique — fréquent en tête de chaque piste — ne compte pas.
 */
function premierEtChangements<T>(liste: { tic: number; v: T }[], egal: (a: T, b: T) => boolean): [T | null, number] {
  if (!liste.length) return [null, 0];
  const tries = [...liste].sort((a, b) => a.tic - b.tic);
  const auDebut = tries.filter(x => x.tic === tries[0].tic);
  let courant = auDebut[auDebut.length - 1].v;
  const premier = courant;
  let n = 0;
  for (const x of tries.slice(auDebut.length)) {
    if (!egal(x.v, courant)) n++;
    courant = x.v;
  }
  return [premier, n];
}

/**
 * Une note relâchée pédale enfoncée continue de sonner jusqu'à ce que la pédale remonte — ou
 * jusqu'à ce que la même touche soit refrappée, qui étouffe la corde.
 */
function prolongerParPedale(notes: NoteTics[], appuis: Appui[]): void {
  if (!appuis.length) return;
  const parCanal = new Map<string, Appui[]>();
  for (const a of appuis) {
    const k = `${a.piste}:${a.canal}`;
    parCanal.set(k, [...(parCanal.get(k) ?? []), a]);
  }
  const groupes = new Map<string, NoteTics[]>();
  for (const n of notes) {
    const k = `${n.piste}:${n.canal}:${n.midi}`;
    groupes.set(k, [...(groupes.get(k) ?? []), n]);
  }
  for (const groupe of groupes.values()) {
    groupe.sort((a, b) => a.debut - b.debut);
    const liste = parCanal.get(`${groupe[0].piste}:${groupe[0].canal}`);
    if (!liste) continue;
    groupe.forEach((n, i) => {
      const a = liste.find(x => x.debut < n.fin && n.fin < x.fin);
      if (!a) return;
      const suivante = groupe.slice(i + 1).find(x => x.debut > n.debut);
      n.fin = Math.max(n.fin, suivante ? Math.min(a.fin, suivante.debut) : a.fin);
    });
  }
}

/**
 * Fonction tic → seconde. Division positive : tics par noire, et la carte des tempos s'applique.
 * Division négative (SMPTE) : images par seconde × tics par image, le tempo n'y fait rien.
 */
export function horloge(tempos: { tic: number; us: number; ordre?: number }[], division: number): (tic: number) => number {
  if (division & 0x8000) {
    const ips = 256 - (division >> 8); // octet fort en complément à deux : -24, -25, -29, -30
    const parImage = division & 0xff;
    const parSeconde = (ips === 29 ? 29.97 : ips) * parImage;
    return tic => tic / parSeconde;
  }
  // À tic égal, le dernier changement écrit l'emporte.
  const tries = [...tempos].sort((a, b) => a.tic - b.tic || (a.ordre ?? 0) - (b.ordre ?? 0));
  const segments: { tic: number; s: number; us: number }[] = [{ tic: 0, s: 0, us: TEMPO_DEFAUT }];
  for (const t of tries) {
    const der = segments[segments.length - 1];
    const s = der.s + (t.tic - der.tic) * der.us / 1e6 / division;
    if (t.tic === der.tic) segments[segments.length - 1] = { tic: t.tic, s, us: t.us };
    else segments.push({ tic: t.tic, s, us: t.us });
  }
  return tic => {
    let bas = 0;
    let haut = segments.length - 1;
    while (bas < haut) {
      const m = (bas + haut + 1) >> 1;
      if (segments[m].tic <= tic) bas = m; else haut = m - 1;
    }
    const seg = segments[bas];
    return seg.s + (tic - seg.tic) * seg.us / 1e6 / division;
  };
}

/** Famille General MIDI d'un programme (0 à 15 : piano, percussions chromatiques, orgue…). */
export function familleProgramme(programme: number): number {
  return Math.max(0, Math.min(15, Math.floor(programme / 8)));
}

/** Nom de fichier sans extension, pour titrer un morceau qui n'a pas de nom. */
export function titreDuFichier(nom: string): string {
  return nom.replace(/\.(mid|midi|kar|rmi)$/i, '').replace(/[_]+/g, ' ').trim();
}
