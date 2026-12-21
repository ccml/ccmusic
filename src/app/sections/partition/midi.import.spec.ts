import { MorceauMidi, NoteMidi } from './midi.lecture';
import {
  decouperAuxTemps, depuisMorceauMidi, devinerLevee, devinerTonalite, orthographe, partagerMains,
  replierReprises, signatureMesure
} from './midi.import';
import {
  Evenement, Main, NumVoix, Partition, dureeEvenement, notesJouees, passages, tonaliteEn, voixDe
} from './partition.modele';

const NOIRE = 480;

function note(midi: number, noires: number, duree = 1, piste = 0, canal = 0): NoteMidi {
  return {
    midi, piste, canal, velocite: 0.8, tic: Math.round(noires * NOIRE), ticsTouche: Math.round(duree * NOIRE),
    debut: noires / 2, duree: duree / 2
  };
}

function morceau(notes: NoteMidi[], extra: Partial<MorceauMidi> = {}): MorceauMidi {
  const pistes = [...new Set(notes.map(n => n.piste))].map(index => ({
    index, nom: '', programme: 0, nbNotes: notes.filter(n => n.piste === index).length,
    percussions: notes.filter(n => n.piste === index).every(n => n.canal === 9)
  }));
  return {
    titre: 'Essai', format: 1, duree: 10, tempo: 100, changementsTempo: 0, tronque: false,
    ticsParNoire: NOIRE, chiffrage: { num: 4, den: 4 }, changementsChiffrage: 0, chiffrages: [],
    armure: { quintes: 0, mineur: false }, changementsArmure: 0, armures: [], pedale: false,
    pistes, notes, ...extra
  };
}

function voix(p: Partition, mesure: number, main: Main, n: NumVoix = 1): Evenement[] {
  return voixDe(p.mesures[mesure], main, n).evenements;
}

const resume = (evs: Evenement[]) => evs.map(e =>
  (e.hauteurs.length ? e.hauteurs.map(h => `${h.lettre}${h.alt ?? ''}${h.octave}`).join('+') : '-')
  + `/${dureeEvenement(e)}${e.liee ? '~' : ''}`);

describe('Import MIDI → Partition', () => {

  it('écrit une gamme à la noire, tempo et chiffrage du fichier', () => {
    const { partition: p } = depuisMorceauMidi(morceau([note(60, 0), note(62, 1), note(64, 2), note(65, 3)]));
    expect(p.titre).toBe('Essai');
    expect(p.tempo).toBe(100);
    expect(p.chiffrage).toEqual({ num: 4, den: 4 });
    expect(resume(voix(p, 0, 'droite'))).toEqual(['C4/24', 'D4/24', 'E4/24', 'F4/24']);
    expect(p.mesures.length).toBe(1);
  });

  it('aligne un jeu un peu libre sur la double croche', () => {
    // Deuxième note jouée 20 tics (sur 480) trop tôt.
    const r = depuisMorceauMidi(morceau([note(60, 0, 0.98), note(62, 1 - 20 / NOIRE, 1.02), note(64, 2, 2)]));
    expect(resume(voix(r.partition, 0, 'droite'))).toEqual(['C4/24', 'D4/24', 'E4/48']);
  });

  it('comble les trous de silences et coupe à la barre avec une liaison', () => {
    const { partition: p } = depuisMorceauMidi(morceau([note(67, 1), note(69, 3, 2)]));
    expect(resume(voix(p, 0, 'droite'))).toEqual(['-/24', 'G4/24', '-/24', 'A4/24~']);
    expect(resume(voix(p, 1, 'droite'))).toEqual(['A4/24', '-/72']);
    // À l'oreille, la note liée ne fait qu'une.
    const la = notesJouees(p).filter(n => n.midi === 69);
    expect(la.length).toBe(1);
    expect(la[0].duree).toBe(48);
  });

  it('donne une main à chaque piste quand il y en a deux', () => {
    const { partition: p, rapport } = depuisMorceauMidi(morceau([
      note(72, 0, 4, 0), note(62, 0, 4, 1), note(48, 0, 4, 1)
    ]));
    expect(resume(voix(p, 0, 'droite'))).toEqual(['C5/96']);
    // Le ré 4 de la seconde piste reste à la main gauche, même au-dessus du do central.
    expect(resume(voix(p, 0, 'gauche'))).toEqual(['C3+D4/96']);
    expect(rapport).not.toContain('midiMainsDevinees');
  });

  it('partage au do central une piste unique', () => {
    const { partition: p, rapport } = depuisMorceauMidi(morceau([note(64, 0, 4), note(48, 0, 4)]));
    expect(resume(voix(p, 0, 'droite'))).toEqual(['E4/96']);
    expect(resume(voix(p, 0, 'gauche'))).toEqual(['C3/96']);
    expect(rapport).toContain('midiMainsDevinees');
  });

  it('met en voix 2 la basse tenue sous un arpège', () => {
    const { partition: p } = depuisMorceauMidi(morceau([
      note(36, 0, 4), note(43, 0), note(48, 1), note(52, 2), note(55, 3)
    ]));
    expect(resume(voix(p, 0, 'gauche', 1))).toEqual(['G2/24', 'C3/24', 'E3/24', 'G3/24']);
    expect(resume(voix(p, 0, 'gauche', 2))).toEqual(['C2/96']);
  });

  it('suit l\'armure et n\'écrit que les altérations utiles', () => {
    // Ré majeur : fa♯ (armure), puis do naturel (bécarre), puis do♯ après le bécarre (dièse).
    const { partition: p } = depuisMorceauMidi(morceau(
      [note(66, 0), note(72, 1), note(73, 2), note(74, 3)],
      { armure: { quintes: 2, mineur: false } }
    ));
    expect(p.tonalite).toEqual({ tonique: 'D', alt: null, mode: 'majeur' });
    expect(resume(voix(p, 0, 'droite'))).toEqual(['F4/24', 'Cn5/24', 'C#5/24', 'D5/24']);
  });

  it('écrit la sensible du mineur en dièse', () => {
    const t = { tonique: 'A' as const, alt: null, mode: 'mineur' as const };
    expect(orthographe(t)(68)).toEqual({ lettre: 'G', alt: null, octave: 4 });
    const bemols = orthographe({ tonique: 'F', alt: null, mode: 'majeur' });
    expect(bemols(70).lettre).toBe('B');
    expect(bemols(63)).toEqual({ lettre: 'E', alt: null, octave: 4 });
    // Si♯ 3 et do 4 ont la même hauteur MIDI, pas la même octave écrite.
    expect(orthographe({ tonique: 'C', alt: '#', mode: 'majeur' })(60)).toEqual({ lettre: 'B', alt: null, octave: 3 });
  });

  it('devine la tonalité quand le fichier ne la donne pas', () => {
    const sol = [67, 69, 71, 72, 74, 76, 78, 79, 74, 71, 67].map((m, i) => note(m, i));
    const r = depuisMorceauMidi(morceau(sol, { armure: null }));
    expect(r.partition.tonalite).toEqual({ tonique: 'G', alt: null, mode: 'majeur' });
    expect(r.rapport).toContain('midiTonaliteDevinee');
    const laMineur = [57, 60, 64, 69, 68, 69, 64, 60, 57].map((m, i) => ({ midi: m, debut: i * 24, fin: i * 24 + (i === 8 ? 96 : 24) }));
    expect(devinerTonalite(laMineur)).toEqual({ tonique: 'A', alt: null, mode: 'mineur' });
  });

  it('saute les mesures vides du décompte et suit le chiffrage du fichier', () => {
    const { partition: p } = depuisMorceauMidi(morceau(
      [note(60, 6), note(64, 7), note(67, 8)],
      { chiffrage: { num: 3, den: 4 } }
    ));
    expect(p.mesures.length).toBe(1);
    expect(resume(voix(p, 0, 'droite'))).toEqual(['C4/24', 'E4/24', 'G4/24']);
  });

  it('écarte la batterie et le signale', () => {
    const r = depuisMorceauMidi(morceau([note(60, 0, 4, 0), note(36, 0, 1, 1, 9)]));
    expect(resume(voix(r.partition, 0, 'droite'))).toEqual(['C4/96']);
    expect(voix(r.partition, 0, 'gauche').length).toBe(0);
    expect(r.rapport).toContain('midiPercussions');
  });

  it('ne reprend que les pistes choisies', () => {
    const m = morceau([note(72, 0, 4, 0), note(48, 0, 4, 1)]);
    const { partition: p } = depuisMorceauMidi(m, { pistes: new Set([1]) });
    expect(voix(p, 0, 'droite').length).toBe(0);
    expect(resume(voix(p, 0, 'gauche'))).toEqual(['C3/96']);
  });

  it('refuse un morceau sans note à reprendre', () => {
    expect(() => depuisMorceauMidi(morceau([note(36, 0, 1, 0, 9)]))).toThrowError();
  });

  it('garde en voix 1 la note tenue au-dessus, et en voix 2 celle tenue en dessous', () => {
    // Prélude en do (Bach) : do tenu, mi qui entre une double croche plus tard → le do en voix 2.
    // Les silences de la voix 2 sont cachés (le résumé les note « - » comme les autres).
    const bach = depuisMorceauMidi(morceau([note(48, 0, 2), note(52, 0.25, 1.75)])).partition;
    expect(resume(voix(bach, 0, 'gauche', 1))).toEqual(['-/6', 'E3/18~', 'E3/24', '-/48']);
    expect(resume(voix(bach, 0, 'gauche', 2))).toEqual(['C3/48', '-/48']);
    // Mélodie tenue sur un accord qui entre après : la mélodie reste en voix 1.
    const chant = depuisMorceauMidi(morceau([note(76, 0, 4), note(60, 1), note(64, 1)])).partition;
    expect(resume(voix(chant, 0, 'droite', 1))).toEqual(['E5/96']);
    expect(resume(voix(chant, 0, 'droite', 2))).toEqual(['-/24', 'C4+E4/24', '-/48']);
  });

  it('découpe les durées en montrant les temps', () => {
    const f = (p: number, d: number, t: number) => decouperAuxTemps(p, d, t).map(x => dureeEvenement({ ...x }));
    // 12/8 : noire pointée par temps.
    expect(f(0, 126, 36)).toEqual([72, 36, 18]);
    // Contretemps qui déborde sur le temps suivant : coupé (lié) sur le temps.
    expect(f(12, 36, 24)).toEqual([12, 24]);
    // Syncope centrée sur le temps : d'un seul tenant (croche entre deux doubles, noire entre deux croches).
    expect(f(18, 12, 24)).toEqual([12]);
    expect(f(12, 24, 24)).toEqual([24]);
  });

  it('reconnaît les triolets de croches et les écrit en groupe de trois', () => {
    const t = 1 / 3;
    const { partition: p, rapport } = depuisMorceauMidi(morceau([
      note(60, 0, t), note(62, t, t), note(64, 2 * t, t), note(65, 1), note(67, 2, 2)
    ]));
    const evs = voix(p, 0, 'droite');
    expect(resume(evs)).toEqual(['C4/8', 'D4/8', 'E4/8', 'F4/24', 'G4/48']);
    expect(evs.slice(0, 3).every(e => e.nolet?.n === 3 && e.nolet?.dans === 2)).toBe(true);
    expect(evs[3].nolet).toBeUndefined();
    expect(rapport).toContain('midiTriolets');
  });

  it('écrit un triolet noire–croche, et garde binaire la main qui ne joue pas en triolets', () => {
    const t = 1 / 3;
    const { partition: p } = depuisMorceauMidi(morceau([
      note(72, 0, 2 * t, 0), note(74, 2 * t, t, 0),
      note(48, 0, 0.5, 1), note(52, 0.5, 0.5, 1)
    ]));
    expect(resume(voix(p, 0, 'droite'))).toEqual(['C5/16', 'D5/8', '-/72']);
    expect(resume(voix(p, 0, 'gauche'))).toEqual(['C3/12', 'E3/12', '-/72']);
  });

  it('ne voit pas de triolet dans des doubles croches un peu inégales', () => {
    const { partition: p, rapport } = depuisMorceauMidi(morceau([
      note(60, 0, 0.25), note(62, 0.27, 0.25), note(64, 0.49, 0.25), note(65, 0.76, 0.25)
    ]));
    expect(resume(voix(p, 0, 'droite'))).toEqual(['C4/6', 'D4/6', 'E4/6', 'F4/6', '-/72']);
    expect(rapport).not.toContain('midiTriolets');
  });

  it('garde la levée écrite en mesure courte (1/4 puis 4/4)', () => {
    const { partition: p, rapport } = depuisMorceauMidi(morceau(
      [note(67, 0), note(72, 1, 4)],
      { chiffrage: { num: 1, den: 4 }, changementsChiffrage: 1, chiffrages: [{ tic: 0, num: 1, den: 4 }, { tic: NOIRE, num: 4, den: 4 }] }
    ));
    expect(p.chiffrage).toEqual({ num: 4, den: 4 });
    // La levée garde sa vraie longueur : une noire, pas une mesure complétée de silences.
    expect(resume(voix(p, 0, 'droite'))).toEqual(['G4/24']);
    expect(resume(voix(p, 1, 'droite'))).toEqual(['C5/96']);
    expect(rapport).toContain('midiLevee');
    expect(rapport).not.toContain('changementsEnCours');
  });

  it('reprend les changements d\'armure, posés sur la barre la plus proche', () => {
    // Do majeur, puis sol majeur à partir de la troisième mesure. Un MIDI donne des hauteurs
    // absolues : l'armure ne transpose rien, elle décide de l'orthographe. Le même fa dièse
    // s'écrit donc avec un dièse avant le changement, et sans rien après — il est à l'armure.
    const notes = [0, 1, 2, 3, 4, 5, 6, 7].map(i => note(66, i * 4, 4));
    const { partition: p, rapport } = depuisMorceauMidi(morceau(notes, {
      armure: { quintes: 0, mineur: false },
      changementsArmure: 1,
      armures: [{ tic: 0, quintes: 0, mineur: false }, { tic: 8 * NOIRE, quintes: 1, mineur: false }]
    }));
    expect(p.tonalite.tonique).toBe('C');
    expect(tonaliteEn(p, 1).tonique).toBe('C');
    expect(tonaliteEn(p, 2).tonique).toBe('G');
    expect(rapport).not.toContain('changementsEnCours');

    const ecrite = (mesure: number) => voix(p, mesure, 'droite')[0].hauteurs[0];
    expect(ecrite(1)).toEqual({ lettre: 'F', alt: '#', octave: 4 });
    expect(ecrite(2)).toEqual({ lettre: 'F', alt: null, octave: 4 });
    // Et la hauteur entendue ne bouge pas d'un pouce.
    expect(notesJouees(p, ['droite']).map(n => n.midi).every(m => m === 66)).toBe(true);
  });

  it('n\'écrit pas de changement quand l\'armure est réécrite à l\'identique', () => {
    const notes = [0, 1, 2, 3].map(i => note(60, i * 4, 4));
    const { partition: p } = depuisMorceauMidi(morceau(notes, {
      armure: { quintes: 0, mineur: false },
      changementsArmure: 0,
      armures: [{ tic: 0, quintes: 0, mineur: false }]
    }));
    expect(p.mesures.every(m => m.attributs === undefined)).toBe(true);
  });

  it('garde le chiffrage dominant et signale un vrai changement de chiffrage', () => {
    const { partition: p, rapport } = depuisMorceauMidi(morceau(
      [note(60, 0, 4), note(62, 4, 4), note(64, 8, 3)],
      { chiffrage: { num: 4, den: 4 }, changementsChiffrage: 1, chiffrages: [{ tic: 0, num: 4, den: 4 }, { tic: 8 * NOIRE, num: 3, den: 4 }] }
    ));
    expect(p.chiffrage).toEqual({ num: 4, den: 4 });
    expect(rapport).toContain('changementsEnCours');
    expect(rapport).not.toContain('midiLevee');
  });

  it('suit une mélodie qui descend sous le do central, sur une piste unique', () => {
    // Main droite : gamme descendante de mi 5 à la 3 ; main gauche : do 3 – sol 2 à chaque temps.
    // Le partage fixe au do central aurait donné si 3 et la 3 à la main gauche.
    const melodie = [76, 74, 72, 71, 69, 67, 65, 64, 62, 60, 59, 57];
    const notes = melodie.map((h, i) => ({ midi: h, d: i * 24 }));
    melodie.forEach((_, i) => notes.push({ midi: i % 2 ? 43 : 48, d: i * 24 }));
    const mains = partagerMains(notes);
    notes.forEach((n, i) => expect(`${n.midi}:${mains[i]}`).toBe(`${n.midi}:${n.midi >= 57 ? 'droite' : 'gauche'}`));
  });
});

describe('devinerLevee', () => {

  // Une mesure de 36 tics (3/8 au format du modèle, la noire valant 24).
  const BAR = 36;
  const n = (d: number, f: number, source: string) => ({ d, f, source });

  it('reconnaît une levée quand la durée et l\'entrée de l\'accompagnement concordent', () => {
    // Mélodie de 0 à 3756 (104 mesures + 12), accompagnement entrant au tic 48 (position 12).
    expect(devinerLevee([n(0, 3756, 'p1'), n(48, 3756, 'p2')], BAR)).toBe(12);
  });

  it('ne conclut pas si le morceau tombe juste sur les barres', () => {
    expect(devinerLevee([n(0, 3744, 'p1'), n(48, 3744, 'p2')], BAR)).toBe(0);
  });

  it('ne conclut pas sur une seule voix', () => {
    expect(devinerLevee([n(0, 3756, 'p1'), n(48, 3756, 'p1')], BAR)).toBe(0);
  });

  it('ne conclut pas si les deux voix commencent ensemble', () => {
    expect(devinerLevee([n(0, 3756, 'p1'), n(0, 3756, 'p2')], BAR)).toBe(0);
  });

  it('ne conclut pas si l\'accompagnement entre ailleurs qu\'à la levée supposée', () => {
    // Durée congrue à 12, mais l'accompagnement entre en position 6 : les deux indices
    // se contredisent, on ne touche à rien.
    expect(devinerLevee([n(0, 3756, 'p1'), n(42, 3756, 'p2')], BAR)).toBe(0);
  });

  it('ne conclut pas sur une seule note', () => {
    expect(devinerLevee([n(0, 12, 'p1')], BAR)).toBe(0);
  });
});


describe('Import MIDI → repliage des reprises', () => {

  /** Une mesure de quatre noires, à partir de la mesure `m`, sur les hauteurs données. */
  const mesure = (m: number, midis: number[]) => midis.map((h, i) => note(h, m * 4 + i, 1));

  /** Le déroulé d'un fichier : la suite des mesures telles qu'elles s'entendent. */
  const entendu = (p: Partition) => passages(p).map(x => x.mesure);

  /** Profil d'une partition : mesures écrites, et barres de reprise posées. */
  const profil = (p: Partition) => ({
    ecrites: p.mesures.length,
    entendues: passages(p).length,
    ouvre: p.mesures.map((m, i) => m.reprise?.ouvre ? i + 1 : 0).filter(Boolean),
    ferme: p.mesures.map((m, i) => m.reprise?.ferme ? i + 1 : 0).filter(Boolean),
    voltas: p.mesures.map((m, i) => m.volta ? `${i + 1}:${m.volta.numeros.join('.')}` : '').filter(Boolean)
  });

  const A = [60, 62, 64, 65];
  const B = [67, 69, 71, 72];
  const C = [72, 71, 69, 67];
  const D = [65, 64, 62, 60];

  it('replie une section jouée deux fois, et rejoue la même musique', () => {
    // A B A B C D, soit |: A B :| C D.
    const notes = [...mesure(0, A), ...mesure(1, B), ...mesure(2, A), ...mesure(3, B),
    ...mesure(4, C), ...mesure(5, D)];
    const { partition: p, rapport } = depuisMorceauMidi(morceau(notes));
    expect(profil(p)).toEqual({ ecrites: 4, entendues: 6, ouvre: [1], ferme: [2], voltas: [] });
    expect(entendu(p)).toEqual([0, 1, 0, 1, 2, 3]);
    expect(rapport).toContain('midiReprisesRepliees');
    // La musique entendue est inchangée : mêmes hauteurs, dans le même ordre.
    const sansRepli = depuisMorceauMidi(morceau(notes), { reprises: false }).partition;
    expect(notesJouees(p).map(n => n.midi)).toEqual(notesJouees(sansRepli).map(n => n.midi));
    expect(sansRepli.mesures.length).toBe(6);
  });

  it('prend le bloc le plus long, pas le plus court', () => {
    // A B A B : le bon repli est |: A B :|, pas |: A :| suivi de |: B :| — qui donnerait A A B B.
    const notes = [...mesure(0, A), ...mesure(1, B), ...mesure(2, A), ...mesure(3, B)];
    const p = depuisMorceauMidi(morceau(notes)).partition;
    expect(profil(p).ecrites).toBe(2);
    expect(entendu(p)).toEqual([0, 1, 0, 1]);
  });

  it('replie le premier bloc même si un plus long suit', () => {
    // A B A B (deux mesures) puis C D C' D C D C' D… : le bloc du début ne doit pas être oublié
    // au profit du plus long qui suit, car le repliage avance de gauche à droite.
    const E = [62, 64, 65, 67];
    const notes = [...mesure(0, A), ...mesure(1, B), ...mesure(2, A), ...mesure(3, B),
    ...mesure(4, C), ...mesure(5, D), ...mesure(6, E),
    ...mesure(7, C), ...mesure(8, D), ...mesure(9, E)];
    const p = depuisMorceauMidi(morceau(notes)).partition;
    expect(profil(p)).toEqual({ ecrites: 5, entendues: 10, ouvre: [1, 3], ferme: [2, 5], voltas: [] });
    expect(entendu(p)).toEqual([0, 1, 0, 1, 2, 3, 4, 2, 3, 4]);
  });

  it('reconnaît une première et une seconde fois', () => {
    // A B C A B D : les deux passages ne diffèrent que par leur dernière mesure.
    const notes = [...mesure(0, A), ...mesure(1, B), ...mesure(2, C),
    ...mesure(3, A), ...mesure(4, B), ...mesure(5, D)];
    const { partition: p, rapport } = depuisMorceauMidi(morceau(notes));
    expect(profil(p)).toEqual({
      ecrites: 4, entendues: 6, ouvre: [1], ferme: [3], voltas: ['3:1', '4:2']
    });
    expect(entendu(p)).toEqual([0, 1, 2, 0, 1, 3]);
    expect(rapport).toContain('midiReprisesRepliees');
    const sansRepli = depuisMorceauMidi(morceau(notes), { reprises: false }).partition;
    expect(notesJouees(p).map(n => n.midi)).toEqual(notesJouees(sansRepli).map(n => n.midi));
  });

  it('ne replie pas une seule mesure répétée', () => {
    // A A B C : une mesure d'accompagnement qui se répète n'est pas une reprise.
    const notes = [...mesure(0, A), ...mesure(1, A), ...mesure(2, B), ...mesure(3, C)];
    const { partition: p, rapport } = depuisMorceauMidi(morceau(notes));
    expect(p.mesures.length).toBe(4);
    expect(rapport).not.toContain('midiReprisesRepliees');
  });

  it('ne replie rien quand la répétition n\'est pas exacte', () => {
    // Deuxième passage joué une double croche plus tôt : un jeu humain ne se replie jamais.
    const notes = [...mesure(0, A), ...mesure(1, B), ...mesure(2, A), ...mesure(3, B)];
    notes[8] = { ...notes[8], tic: notes[8].tic - NOIRE / 4 };
    const { partition: p, rapport } = depuisMorceauMidi(morceau(notes));
    expect(p.mesures.length).toBe(4);
    expect(rapport).not.toContain('midiReprisesRepliees');
  });

  it('ne replie pas par-dessus un changement d\'armure', () => {
    // Mêmes notes des deux côtés, mais la seconde moitié change d'armure : ce n'est pas une reprise.
    const notes = [...mesure(0, A), ...mesure(1, B), ...mesure(2, A), ...mesure(3, B)];
    const { partition: p } = depuisMorceauMidi(morceau(notes, {
      armure: { quintes: 0, mineur: false },
      changementsArmure: 1,
      armures: [{ tic: 0, quintes: 0, mineur: false }, { tic: 8 * NOIRE, quintes: 2, mineur: false }]
    }));
    expect(p.mesures.length).toBe(4);
    expect(p.mesures.some(m => m.reprise)).toBe(false);
  });

  it('ne replie pas du silence', () => {
    const notes = [...mesure(0, A), ...mesure(3, A)];   // mesures 2 et 3 vides
    const p = depuisMorceauMidi(morceau(notes)).partition;
    expect(p.mesures.length).toBe(4);
    expect(p.mesures.some(m => m.reprise)).toBe(false);
  });

  it('distingue deux mesures par ce qui est écrit, pas par ce qui est entendu', () => {
    const p = depuisMorceauMidi(morceau([...mesure(0, A), ...mesure(1, A)])).partition;
    expect(signatureMesure(p.mesures[0])).toBe(signatureMesure(p.mesures[1]));
    const q = depuisMorceauMidi(morceau([...mesure(0, A), ...mesure(1, B)])).partition;
    expect(signatureMesure(q.mesures[0])).not.toBe(signatureMesure(q.mesures[1]));
  });

  it('replie un tableau de mesures sans toucher à ce qui précède ni à ce qui suit', () => {
    const p = depuisMorceauMidi(morceau([...mesure(0, A), ...mesure(1, B), ...mesure(2, C),
    ...mesure(3, B), ...mesure(4, C), ...mesure(5, D)]), { reprises: false }).partition;
    expect(p.mesures.length).toBe(6);
    expect(replierReprises(p.mesures)).toBe(1);
    expect(p.mesures.length).toBe(4);
    expect(p.mesures[0].reprise).toBeUndefined();     // la mesure A reste hors du bloc
    expect(p.mesures[1].reprise?.ouvre).toBe(true);
    expect(p.mesures[2].reprise?.ferme).toBe(true);
    expect(replierReprises(p.mesures)).toBe(0);       // rien de plus à replier
  });
});
