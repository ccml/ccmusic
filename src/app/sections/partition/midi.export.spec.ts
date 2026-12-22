import { CATALOGUE } from './partition.catalogue';
import { Partition, notesJouees, nouvellePartition, voixDe, evenement, copie } from './partition.modele';
import { nomFichierMidi, versMidi, vlq } from './midi.export';
import { lireMidi } from './midi.lecture';
import { depuisMorceauMidi } from './midi.import';

const NOMS = { droite: 'Right hand', gauche: 'Left hand' };

/** Ce qu'on entend : main, attaque, hauteur et durée de chaque note, dans un ordre stable. */
function entendu(p: Partition): string[] {
  return notesJouees(p).map(n => `${n.main}:${n.debut}:${n.midi}:${n.duree}`).sort();
}

describe('Export MIDI', () => {

  it('écrit un format 1 lisible : titre, tempo, chiffrage, armure, une piste par main', () => {
    const p = copie(CATALOGUE[0]);
    const m = lireMidi(versMidi(p, NOMS));
    expect(m.format).toBe(1);
    expect(m.titre).toBe(p.titre);
    expect(m.tempo).toBe(p.tempo);
    expect(m.chiffrage).toEqual(p.chiffrage);
    expect(m.ticsParNoire).toBe(480);
    expect(m.pistes.map(x => x.nom)).toEqual(['Right hand', 'Left hand']);
    expect(m.notes.length).toBe(notesJouees(p).length);
  });

  it('garde l\'armure et le mode', () => {
    const p = nouvellePartition('Essai', 1);
    p.tonalite = { tonique: 'E', alt: null, mode: 'mineur' };
    voixDe(p.mesures[0], 'droite', 1).evenements = [evenement([{ lettre: 'E', alt: null, octave: 4 }], 'ronde')];
    expect(lireMidi(versMidi(p, NOMS)).armure).toEqual({ quintes: 1, mineur: true });
  });

  it('fait l\'aller-retour avec l\'import sur tout le catalogue, triolets compris', () => {
    for (const p of CATALOGUE) {
      // Repliage coupé : l'aller-retour doit rendre la partition telle quelle, mesure pour mesure.
      const retour = depuisMorceauMidi(lireMidi(versMidi(p, NOMS)), { reprises: false }).partition;
      expect(entendu(retour), p.titre).toEqual(entendu(p));
      expect(retour.tonalite).toEqual(p.tonalite);
      expect(retour.mesures.length).toBe(p.mesures.length);
    }
  });

  it('replie les phrases répétées sans toucher à ce qu\'on entend', () => {
    for (const p of CATALOGUE) {
      // Repliage en marche : la partition peut raccourcir — une phrase jouée deux fois s'écrit
      // alors `|: :|` —, mais la musique entendue reste exactement la même.
      const replie = depuisMorceauMidi(lireMidi(versMidi(p, NOMS))).partition;
      expect(entendu(replie), p.titre).toEqual(entendu(p));
      expect(replie.mesures.length).toBeLessThanOrEqual(p.mesures.length);
    }
  });

  it('ne coupe pas une note refrappée au même instant', () => {
    const p = nouvellePartition('Répétée', 1);
    const do4 = { lettre: 'C' as const, alt: null, octave: 4 };
    voixDe(p.mesures[0], 'droite', 1).evenements = [evenement([do4], 'blanche'), evenement([do4], 'blanche')];
    const notes = lireMidi(versMidi(p, NOMS)).notes;
    expect(notes.map(n => [n.tic, n.ticsTouche])).toEqual([[0, 960], [960, 960]]);
  });

  it('code les quantités de longueur variable et nomme le fichier', () => {
    expect(vlq(0)).toEqual([0]);
    expect(vlq(127)).toEqual([0x7f]);
    expect(vlq(128)).toEqual([0x81, 0x00]);
    expect(vlq(0x0fffffff)).toEqual([0xff, 0xff, 0xff, 0x7f]);
    expect(nomFichierMidi('Hymne à la joie')).toBe('hymne-a-la-joie.mid');
  });
});
