import { ErreurMidi, horloge, lireMidi, titreDuFichier } from './midi.lecture';

/** Quantité de longueur variable. */
function vlq(n: number): number[] {
  const o = [n & 0x7f];
  while ((n >>= 7)) o.unshift((n & 0x7f) | 0x80);
  return o;
}

function piste(evenements: number[]): number[] {
  const b = [...evenements, 0, 0xff, 0x2f, 0];
  const l = b.length;
  return [0x4d, 0x54, 0x72, 0x6b, (l >>> 24) & 255, (l >> 16) & 255, (l >> 8) & 255, l & 255, ...b];
}

function fichier(format: number, pistes: number[][], division = 480): Uint8Array {
  const entete = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, format, 0, pistes.length, division >> 8, division & 255];
  return new Uint8Array(entete.concat(...pistes));
}

const nom = (s: string) => [0xff, 0x03, s.length, ...[...s].map(c => c.charCodeAt(0))];
const tempo = (us: number) => [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255];

describe('Lecture MIDI', () => {

  it('lit un format 0 : hauteurs, durées en secondes et vélocité', () => {
    const m = lireMidi(fichier(0, [piste([
      0, ...nom('Gamme'),
      0, 0x90, 60, 127, ...vlq(480), 0x80, 60, 0,
      0, 0x90, 62, 64, ...vlq(240), 0x80, 62, 0
    ])]));
    expect(m.titre).toBe('Gamme');
    expect(m.tempo).toBe(120);
    expect(m.notes.map(n => [n.midi, n.debut, n.duree])).toEqual([[60, 0, 0.5], [62, 0.5, 0.25]]);
    expect(m.notes[0].velocite).toBe(1);
    expect(m.duree).toBe(0.75);
  });

  it('comprend le statut courant et le note-on à vélocité nulle', () => {
    const m = lireMidi(fichier(0, [piste([0, 0x90, 60, 100, ...vlq(480), 60, 0, 0, 64, 100, ...vlq(480), 64, 0])]));
    expect(m.notes.map(n => [n.midi, n.debut, n.duree])).toEqual([[60, 0, 0.5], [64, 0.5, 0.5]]);
  });

  it('suit la carte des tempos d\'une piste de conducteur (format 1)', () => {
    const conducteur = piste([0, ...tempo(500_000), ...vlq(960), ...tempo(1_000_000)]);
    const notes = piste([...vlq(960), 0x90, 67, 90, ...vlq(480), 0x80, 67, 0]);
    const m = lireMidi(fichier(1, [conducteur, notes]));
    // 2 noires à 120 = 1 s ; puis une noire à 60 = 1 s.
    expect(m.notes[0].debut).toBe(1);
    expect(m.notes[0].duree).toBe(1);
    expect(m.changementsTempo).toBe(1);
    // La piste de conducteur, sans note, n'est pas proposée.
    expect(m.pistes.map(p => p.index)).toEqual([1]);
  });

  it('prolonge les notes tenues par la pédale, jusqu\'à la note refrappée', () => {
    const m = lireMidi(fichier(0, [piste([
      0, 0xb0, 64, 127,
      0, 0x90, 60, 80, ...vlq(240), 0x80, 60, 0,
      ...vlq(720), 0x90, 60, 80, ...vlq(240), 0x80, 60, 0,
      ...vlq(240), 0xb0, 64, 0
    ])]));
    // Première note : refrappée au tic 960 (1 s) ; seconde : jusqu'au relevé de pédale (1,5 s).
    expect(m.notes.map(n => [n.debut, n.duree])).toEqual([[0, 1], [1, 0.5]]);
    const sans = lireMidi(fichier(0, [piste([0, 0xb0, 64, 127, 0, 0x90, 60, 80, ...vlq(240), 0x80, 60, 0])]), { pedale: false });
    expect(sans.notes[0].duree).toBe(0.25);
  });

  it('repère le programme et les pistes de batterie', () => {
    const piano = piste([0, ...nom('Main droite'), 0, 0xc0, 0, 0, 0x90, 72, 90, ...vlq(480), 0x80, 72, 0]);
    const batterie = piste([0, 0x99, 36, 100, ...vlq(120), 0x89, 36, 0]);
    const m = lireMidi(fichier(1, [piano, batterie]));
    expect(m.pistes).toEqual([
      { index: 0, nom: 'Main droite', programme: 0, nbNotes: 1, percussions: false },
      { index: 1, nom: '', programme: null, nbNotes: 1, percussions: true }
    ]);
  });

  it('ferme les notes jamais relâchées à la fin de la piste', () => {
    const m = lireMidi(fichier(0, [piste([0, 0x90, 60, 100, ...vlq(960), 0xff, 0x01, 0])]));
    expect(m.notes[0].duree).toBe(1);
  });

  it('refuse ce qui n\'est pas un MIDI', () => {
    expect(() => lireMidi(new TextEncoder().encode('<score-partwise/>'))).toThrowError(ErreurMidi);
  });

  it('compte le temps SMPTE sans tenir compte du tempo', () => {
    // -25 images par seconde, 40 tics par image : 1 000 tics par seconde.
    const s = horloge([{ tic: 0, us: 1_000_000 }], (0xe7 << 8) | 40);
    expect(s(2500)).toBe(2.5);
  });

  it('titre un morceau d\'après le nom du fichier', () => {
    expect(titreDuFichier('Pour_Elise.MID')).toBe('Pour Elise');
  });
});
