import {
  Armure, Chiffrage, EtatAlterations, Evenement, Hauteur, Mesure, NumVoix, Partition, TICS_NOIRE, aimanter,
  armure, copie, debutMesure, debuts, decalageLevee, decouperDuree, deplacer, dureeEvenement,
  dureeMesureEntendue, dureeTotaleTics, dureeVoix, estLevee, estSilence, mesureComplete,
  midiHauteur, migrer, notesJouees, nouvelId, nouvellePartition, partitionValide, poserAuTic,
  nomTemps, quintesTonalite, ticsChiffrage, ticsGrille, voixDe, Voix,
  Tonalite, aDesChangements, aDesReprises, annulations, armureEn, changementVisible, chiffrageEn,
  cleEn, contexte, debutsMesures, effacerChangements, finMesure, mesureCompleteEn, nettoyerChangement,
  normaliser, normaliserReprises, passages, passagesDe, poserChangement, sousPartition, spanMesure,
  tonaliteEn, SOURCE_OCTETS_MAX, sansSource, sourceEstMidi
} from './partition.modele';
import { VOLUME_MAX, volumeMain } from './partition.modele';

const ton = (tonique: Tonalite['tonique'], alt: Tonalite['alt'] = null,
  mode: Tonalite['mode'] = 'majeur'): Tonalite => ({ tonique, alt, mode });

/** Partition de `nb` mesures à 4/4, chaque main remplie de quatre noires. */
function remplie(nb: number): Partition {
  const p = nouvellePartition('essai', nb);
  p.mesures.forEach(m => {
    voixDe(m, 'droite', 1).evenements = [note('C', 4), note('D', 4), note('E', 4), note('F', 4)];
    voixDe(m, 'gauche', 1).evenements = [note('C', 3), note('G', 2), note('C', 3), note('G', 2)];
  });
  return p;
}

function note(lettre: Hauteur['lettre'], octave: number, figure: Evenement['figure'] = 'noire',
  extra: Partial<Evenement> = {}): Evenement {
  return { id: nouvelId(), hauteurs: [{ lettre, alt: null, octave }], figure, points: 0, voix: 1, ...extra };
}

describe('partition.modele — durées', () => {

  it('compte les points de prolongation', () => {
    expect(dureeEvenement({ figure: 'noire', points: 0 })).toBe(TICS_NOIRE);
    expect(dureeEvenement({ figure: 'noire', points: 1 })).toBe(TICS_NOIRE * 1.5);
    expect(dureeEvenement({ figure: 'noire', points: 2 })).toBe(TICS_NOIRE * 1.75);
    expect(dureeEvenement({ figure: 'ronde', points: 0 })).toBe(TICS_NOIRE * 4);
  });

  it('garde les triolets de croches entiers', () => {
    const triolet = dureeEvenement({ figure: 'croche', points: 0, nolet: { n: 3, dans: 2 } });
    expect(triolet).toBe(8);
    expect(triolet * 3).toBe(TICS_NOIRE);
  });

  it('remplit une mesure à 4/4 avec quatre noires', () => {
    const m: Mesure = { voix: [{ main: 'droite', numero: 1, evenements: [0, 1, 2, 3].map(() => note('C', 4)) }] };
    expect(dureeVoix(m.voix[0])).toBe(ticsChiffrage({ num: 4, den: 4 }));
    expect(mesureComplete(m, { num: 4, den: 4 })).toBe(true);
    expect(mesureComplete(m, { num: 3, den: 4 })).toBe(false);
  });

  it('remplit une mesure avec quatre triolets de croches', () => {
    const evts = Array.from({ length: 12 }, () => note('E', 4, 'croche', { nolet: { n: 3, dans: 2 } }));
    const m: Mesure = { voix: [{ main: 'droite', numero: 1, evenements: evts }] };
    expect(mesureComplete(m, { num: 4, den: 4 })).toBe(true);
  });

  it('tolère une voix vide (main qui ne joue pas)', () => {
    const m: Mesure = {
      voix: [
        { main: 'droite', numero: 1, evenements: [note('C', 4, 'ronde')] },
        { main: 'gauche', numero: 1, evenements: [] }
      ]
    };
    expect(mesureComplete(m, { num: 4, den: 4 })).toBe(true);
  });
});

describe('partition.modele — armure', () => {

  it('compte les altérations des tonalités majeures', () => {
    expect(quintesTonalite({ tonique: 'C', alt: null, mode: 'majeur' })).toBe(0);
    expect(quintesTonalite({ tonique: 'G', alt: null, mode: 'majeur' })).toBe(1);
    expect(quintesTonalite({ tonique: 'A', alt: null, mode: 'majeur' })).toBe(3);
    expect(quintesTonalite({ tonique: 'F', alt: null, mode: 'majeur' })).toBe(-1);
    expect(quintesTonalite({ tonique: 'E', alt: 'b', mode: 'majeur' })).toBe(-3);
  });

  it('donne à une tonalité mineure l\'armure de sa relative majeure', () => {
    expect(quintesTonalite({ tonique: 'A', alt: null, mode: 'mineur' })).toBe(0);
    expect(quintesTonalite({ tonique: 'C', alt: '#', mode: 'mineur' })).toBe(4);
    expect(quintesTonalite({ tonique: 'E', alt: null, mode: 'mineur' })).toBe(1);
  });

  it('grave les altérations dans l\'ordre canonique', () => {
    expect(armure({ tonique: 'C', alt: '#', mode: 'mineur' }))
      .toEqual({ alt: '#', lettres: ['F', 'C', 'G', 'D'] } as Armure);
    expect(armure({ tonique: 'E', alt: 'b', mode: 'majeur' }))
      .toEqual({ alt: 'b', lettres: ['B', 'E', 'A'] } as Armure);
  });
});

describe('partition.modele — altérations', () => {

  const arm = armure({ tonique: 'D', alt: null, mode: 'majeur' }); // fa# et do#

  it('applique l\'armure aux notes sans altération écrite', () => {
    const etat = new EtatAlterations(arm);
    expect(midiHauteur({ lettre: 'F', alt: null, octave: 4 }, etat)).toBe(66); // fa#4
    expect(midiHauteur({ lettre: 'G', alt: null, octave: 4 }, etat)).toBe(67);
  });

  it('fait primer une accidentelle jusqu\'à la barre', () => {
    const etat = new EtatAlterations(arm);
    expect(midiHauteur({ lettre: 'F', alt: 'n', octave: 4 }, etat)).toBe(65); // bécarre
    expect(midiHauteur({ lettre: 'F', alt: null, octave: 4 }, etat)).toBe(65); // encore bécarre
    expect(midiHauteur({ lettre: 'F', alt: null, octave: 5 }, etat)).toBe(78); // autre octave : armure
    etat.barre();
    expect(midiHauteur({ lettre: 'F', alt: null, octave: 4 }, etat)).toBe(66); // l'armure reprend
  });

  it('remet les altérations à zéro à chaque mesure d\'une lecture', () => {
    const p = nouvellePartition('test', 2);
    p.tonalite = { tonique: 'D', alt: null, mode: 'majeur' };
    voixDe(p.mesures[0], 'droite', 1).evenements = [note('F', 4, 'ronde', { hauteurs: [{ lettre: 'F', alt: 'n', octave: 4 }] })];
    voixDe(p.mesures[1], 'droite', 1).evenements = [note('F', 4, 'ronde')];
    const notes = notesJouees(p);
    expect(notes.map(n => n.midi)).toEqual([65, 66]);
  });
});

describe('partition.modele — déplacements et validation', () => {

  it('déplace une note d\'un degré', () => {
    expect(deplacer({ lettre: 'B', alt: null, octave: 4 }, 1)).toEqual({ lettre: 'C', alt: null, octave: 5 });
    expect(deplacer({ lettre: 'C', alt: null, octave: 4 }, -1)).toEqual({ lettre: 'B', alt: null, octave: 3 });
  });

  it('joue toutes les notes d\'un accord, et une note liée une seule fois', () => {
    const p = nouvellePartition('accords', 2);
    const accord = note('C', 4, 'blanche', { hauteurs: [
      { lettre: 'C', alt: null, octave: 4 }, { lettre: 'E', alt: null, octave: 4 }, { lettre: 'G', alt: null, octave: 4 }
    ] });
    voixDe(p.mesures[0], 'droite', 1).evenements = [accord, note('B', 4, 'blanche', { liee: true })];
    voixDe(p.mesures[1], 'droite', 1).evenements = [note('B', 4, 'blanche'), note('C', 5, 'blanche')];
    const notes = notesJouees(p);
    // 3 notes d'accord + le si tenu (deux blanches liées = une seule attaque) + le do final.
    expect(notes.length).toBe(5);
    expect(notes.filter(n => n.debut === 0).map(n => n.midi)).toEqual([60, 64, 67]);
    const si = notes.find(n => n.midi === 71)!;
    expect(si.duree).toBe(TICS_NOIRE * 4);
  });

  it('valide une partition à deux voix après un aller-retour JSON', () => {
    const p = nouvellePartition('deux voix', 1);
    p.tonalite = { tonique: 'C', alt: '#', mode: 'mineur' };
    ([1, 2] as NumVoix[]).forEach(v => {
      voixDe(p.mesures[0], 'droite', v).evenements = v === 1
        ? [note('G', 4, 'blanche', { voix: 1, points: 1 })]
        : Array.from({ length: 6 }, () => note('C', 4, 'croche', { voix: 2, nolet: { n: 3, dans: 2 } }));
    });
    const relu = JSON.parse(JSON.stringify(p)) as Partition;
    expect(partitionValide(relu)).toBe(true);
    expect(relu).toEqual(copie(p));
  });

  it('garde le son de la bibliothèque choisi pour la partition, et refuse un son mal formé', () => {
    const p = { ...nouvellePartition('avec son', 1), son: 'id-du-son' };
    expect(partitionValide(JSON.parse(JSON.stringify(p)))).toBe(true);
    expect(partitionValide({ ...p, son: 42 })).toBe(false);
    expect(partitionValide({ ...p, son: '' })).toBe(false);
  });

  it('garde le volume de chaque main, et refuse un volume hors bornes', () => {
    const p = { ...nouvellePartition('équilibre', 1), volumes: { gauche: 0.6 } };
    expect(partitionValide(JSON.parse(JSON.stringify(p)))).toBe(true);
    expect(volumeMain(p, 'gauche')).toBe(0.6);
    expect(volumeMain(p, 'droite')).toBe(1);
    expect(partitionValide({ ...p, volumes: { gauche: VOLUME_MAX + 0.1 } })).toBe(false);
    expect(partitionValide({ ...p, volumes: { gauche: -1 } })).toBe(false);
    expect(partitionValide({ ...p, volumes: { pied: 1 } })).toBe(false);
    expect(partitionValide({ ...p, volumes: [1] })).toBe(false);
  });

  it('relit une partition enregistrée par la version 1 du modèle', () => {
    const v1 = {
      ...nouvellePartition('ancienne', 1), version: 1,
      mesures: [{ voix: [{ main: 'droite', numero: 1, evenements: [
        { id: 'a', hauteur: { lettre: 'C', alt: null, octave: 4 }, figure: 'ronde', points: 0, voix: 1 },
        { id: 'b', hauteur: null, figure: 'ronde', points: 0, voix: 1 }
      ] }] }]
    };
    const migre = migrer(v1) as Partition;
    expect(partitionValide(migre)).toBe(true);
    expect(migre.mesures[0].voix[0].evenements[0].hauteurs).toEqual([{ lettre: 'C', alt: null, octave: 4 }]);
    expect(migre.mesures[0].voix[0].evenements[1].hauteurs).toEqual([]);
  });

  it('refuse une partition abîmée', () => {
    const p = nouvellePartition('cassée', 1);
    expect(partitionValide({ ...p, version: 99 })).toBe(false);
    expect(partitionValide({ ...p, mesures: [] })).toBe(false);
    expect(partitionValide({ ...p, chiffrage: { num: 4, den: 3 } })).toBe(false);
    expect(partitionValide(null)).toBe(false);
  });
});

describe('partition.modele — pose aimantée', () => {

  const ch: Chiffrage = { num: 4, den: 4 };
  const total = ticsChiffrage(ch);
  const voix = (evts: Evenement[] = []): Voix => ({ main: 'droite', numero: 1, evenements: evts });

  it('aimante sur la division demandée, sans sortir de la mesure', () => {
    expect(aimanter(0, ch, 4)).toBe(0);
    expect(aimanter(5, ch, 4)).toBe(6);              // le quart de temps le plus proche
    expect(aimanter(5, ch, 1)).toBe(0);              // au temps
    expect(aimanter(20, ch, 1)).toBe(TICS_NOIRE);
    expect(aimanter(-30, ch, 4)).toBe(0);
    expect(aimanter(1000, ch, 4)).toBe(total - 6);   // la dernière division de la mesure
    expect(ticsGrille(ch, 1)).toEqual([24, 48, 72]);
  });

  it('dit la place d\'une attaque en temps', () => {
    expect(nomTemps(0, ch)).toBe('1');
    expect(nomTemps(TICS_NOIRE * 2, ch)).toBe('3');
    expect(nomTemps(TICS_NOIRE * 2 + 12, ch)).toBe('3 ½');
    expect(nomTemps(TICS_NOIRE * 2 + 6, ch)).toBe('3 ¼');
    expect(nomTemps(TICS_NOIRE * 3 + 18, ch)).toBe('4 ¾');
    expect(nomTemps(TICS_NOIRE + 8, ch)).toBe('2 ⅓');           // une attaque de triolet
    expect(nomTemps(12, { num: 6, den: 8 })).toBe('2');          // le temps suit le dénominateur
  });

  it('compte dans l\'unité du n-olet quand on en écrit un', () => {
    const croche = 8;                                       // une croche de triolet
    expect(aimanter(7, ch, 4, croche)).toBe(8);             // elle tombe sur 8, pas sur le 6 binaire
    expect(aimanter(15, ch, 1, croche)).toBe(16);
    expect(ticsGrille(ch, 4, croche).slice(0, 3)).toEqual([8, 16, 24]);
    expect(ticsGrille(ch, 4).slice(0, 3)).toEqual([6, 12, 18]);        // sans n-olet, rien ne change
    expect(aimanter(1000, ch, 4, croche)).toBe(88);                    // et la mesure borne toujours
  });

  it('découpe une durée en figures pointées', () => {
    expect(decouperDuree(TICS_NOIRE)).toEqual([{ figure: 'noire', points: 0 }]);
    expect(decouperDuree(TICS_NOIRE * 1.5)).toEqual([{ figure: 'noire', points: 1 }]);
    expect(decouperDuree(TICS_NOIRE * 3)).toEqual([{ figure: 'blanche', points: 1 }]);
  });

  it('pose une note dans une mesure vide et comble le reste en silences', () => {
    const v = voix();
    const r = poserAuTic(v, TICS_NOIRE, note('E', 4), ch);
    expect(r.accord).toBe(false);
    expect(dureeVoix(v)).toBe(total);
    const d = debuts(v);
    const i = v.evenements.indexOf(r.cible);
    expect(d[i]).toBe(TICS_NOIRE);
    expect(v.evenements.filter(estSilence).length).toBe(v.evenements.length - 1);
  });

  it('empile en accord quand l\'attaque est déjà occupée', () => {
    const v = voix();
    poserAuTic(v, 0, note('C', 4), ch);
    const r = poserAuTic(v, 0, note('E', 4), ch);
    expect(r.accord).toBe(true);
    expect(r.cible.hauteurs.map(h => h.lettre)).toEqual(['C', 'E']);
    expect(dureeVoix(v)).toBe(total);
  });

  it('écrase ce qu\'elle recouvre et raccourcit ce qu\'elle entame', () => {
    const v = voix([note('C', 4, 'ronde')]);           // une ronde occupe toute la mesure
    poserAuTic(v, TICS_NOIRE, note('G', 4), ch);
    expect(dureeVoix(v)).toBe(total);
    const d = debuts(v);
    const g = v.evenements.findIndex(e => e.hauteurs[0]?.lettre === 'G');
    expect(d[g]).toBe(TICS_NOIRE);
    expect(v.evenements[0].hauteurs[0].lettre).toBe('C');
    expect(dureeEvenement(v.evenements[0])).toBe(TICS_NOIRE);   // le do est réécrit en noire
    expect(new Set(v.evenements.map(e => e.id)).size).toBe(v.evenements.length);
  });

  it('réserve tout le groupe quand on pose une note de triolet', () => {
    const v = voix();
    const triolet = (l: Evenement['hauteurs'][0]['lettre']): Evenement =>
      ({ ...note(l, 4, 'croche'), nolet: { n: 3, dans: 2 } });
    poserAuTic(v, 0, triolet('C'), ch);
    expect(dureeVoix(v)).toBe(total);                       // la mesure tombe juste dès la 1re note
    const groupe = v.evenements.filter(e => e.nolet);
    expect(groupe.length).toBe(3);                          // note + deux silences de triolet
    expect(groupe.filter(estSilence).length).toBe(2);
    expect(debuts(v).slice(0, 3)).toEqual([0, 8, 16]);

    // La deuxième note du triolet prend la place de son silence, sans toucher à la première.
    poserAuTic(v, 8, triolet('E'), ch);
    // Une visée entre deux places est ramenée sur la plus proche, jamais perdue.
    const apres = v.evenements.filter(e => e.nolet);
    expect(apres.length).toBe(3);
    expect(apres.filter(estSilence).length).toBe(1);
    expect(apres.map(e => String(e.hauteurs[0]?.lettre ?? '—'))).toEqual(['C', 'E', '—']);
    expect(dureeVoix(v)).toBe(total);

    // Une visée entre deux places (14 au lieu de 16) est ramenée sur la plus proche, jamais perdue.
    poserAuTic(v, 14, triolet('G'), ch);
    const fin = v.evenements.filter(e => e.nolet);
    expect(fin.length).toBe(3);
    expect(fin.filter(estSilence).length).toBe(0);
    expect(fin.map(e => String(e.hauteurs[0]?.lettre))).toEqual(['C', 'E', 'G']);
    expect(dureeVoix(v)).toBe(total);
  });

  it('dissout le groupe quand une note binaire vient sur une place de triolet', () => {
    const v = voix();
    const triolet = (l: Evenement['hauteurs'][0]['lettre']): Evenement =>
      ({ ...note(l, 4, 'croche'), nolet: { n: 3, dans: 2 } });
    poserAuTic(v, 0, triolet('C'), ch);
    poserAuTic(v, 8, triolet('E'), ch);
    poserAuTic(v, 16, triolet('G'), ch);
    expect(v.evenements.filter(e => e.nolet).length).toBe(3);

    // La note du milieu quitte son triolet (ce que fait le bouton « 3 » sur une note choisie :
    // un silence tient sa place, puis elle est reposée sans n-olet). Le groupe se dissout et elle
    // rejoint le début du groupe, seule attaque binaire possible.
    const i = v.evenements.findIndex(e => String(e.hauteurs[0]?.lettre) === 'E');
    v.evenements[i] = { ...v.evenements[i], id: nouvelId(), hauteurs: [] };
    poserAuTic(v, 8, note('A', 4, 'croche'), ch);
    expect(v.evenements.some(e => e.nolet)).toBe(false);
    expect(debuts(v)[0]).toBe(0);
    expect(String(v.evenements[0].hauteurs[0].lettre)).toBe('A');
    expect(dureeVoix(v)).toBe(total);
  });

  it('ne laisse jamais déborder la mesure', () => {
    const v = voix();
    poserAuTic(v, total - 6, note('B', 4, 'ronde'), ch);
    expect(dureeVoix(v)).toBe(total);
  });

  it('remplace un silence de même attaque au lieu de s\'y empiler', () => {
    const v = voix();
    poserAuTic(v, 0, { id: nouvelId(), hauteurs: [], figure: 'noire', points: 0, voix: 1 }, ch);
    const r = poserAuTic(v, 0, note('D', 4), ch);
    expect(r.accord).toBe(false);
    expect(debuts(v)[v.evenements.indexOf(r.cible)]).toBe(0);
    expect(dureeVoix(v)).toBe(total);
  });
});

// Une levée est déduite de la partition : première mesure non vide et plus courte que
// le chiffrage. Rien n'est stocké, donc rien à migrer.
describe('partition.modele — levée', () => {

  /** Deux mesures en 4/4 dont la première ne porte qu'une noire. */
  function avecLevee(): Partition {
    const p = nouvellePartition('levée', 2);
    voixDe(p.mesures[0], 'droite', 1).evenements = [{
      id: 'l', hauteurs: [{ lettre: 'G', alt: null, octave: 4 }], figure: 'noire', points: 0, voix: 1
    }];
    voixDe(p.mesures[1], 'droite', 1).evenements = [{
      id: 'm', hauteurs: [{ lettre: 'C', alt: null, octave: 5 }], figure: 'ronde', points: 0, voix: 1
    }];
    return p;
  }

  it('reconnaît une première mesure courte, et seulement elle', () => {
    expect(estLevee(avecLevee())).toBe(true);
    expect(estLevee(nouvellePartition('vide', 2))).toBe(false);
    expect(estLevee(nouvellePartition('seule', 1))).toBe(false);
  });

  it('ignore les silences cachés de fin, que l\'import ajoute', () => {
    const p = avecLevee();
    const v = voixDe(p.mesures[0], 'droite', 1);
    v.evenements.push({
      id: 'c', hauteurs: [], figure: 'blanche', points: 1, voix: 1, cache: true
    });
    expect(dureeVoix(v)).toBe(ticsChiffrage(p.chiffrage));
    expect(dureeMesureEntendue(p.mesures[0])).toBe(TICS_NOIRE);
    expect(estLevee(p)).toBe(true);
  });

  it('donne le décalage de gravure et les débuts de mesure', () => {
    const p = avecLevee();
    expect(decalageLevee(p)).toBe(ticsChiffrage(p.chiffrage) - TICS_NOIRE);
    expect(debutMesure(p, 0)).toBe(0);
    expect(debutMesure(p, 1)).toBe(TICS_NOIRE);
    expect(dureeTotaleTics(p)).toBe(TICS_NOIRE + ticsChiffrage(p.chiffrage));
  });

  it('enchaîne la levée et la suite sans silence', () => {
    const notes = notesJouees(avecLevee());
    expect(notes.map(n => n.debut)).toEqual([0, TICS_NOIRE]);
  });

  it('ne change rien sans levée', () => {
    const p = nouvellePartition('plein', 3);
    const bar = ticsChiffrage(p.chiffrage);
    expect(decalageLevee(p)).toBe(0);
    expect([debutMesure(p, 0), debutMesure(p, 1), debutMesure(p, 2)]).toEqual([0, bar, 2 * bar]);
    expect(dureeTotaleTics(p)).toBe(3 * bar);
  });
});


describe('partition.modele — attributs en cours de morceau', () => {

  it('propage un changement jusqu\'au suivant', () => {
    const p = remplie(6);
    p.mesures[2].attributs = { tonalite: ton('G') };
    p.mesures[4].attributs = { cles: { gauche: 'sol' } };
    expect(p.mesures.map((_, i) => tonaliteEn(p, i).tonique)).toEqual(['C', 'C', 'G', 'G', 'G', 'G']);
    expect(p.mesures.map((_, i) => cleEn(p, i, 'gauche'))).toEqual(['fa', 'fa', 'fa', 'fa', 'sol', 'sol']);
    // Ce qui n'est pas dit est hérité : la main droite et le chiffrage ne bougent pas.
    expect(p.mesures.every((_, i) => cleEn(p, i, 'droite') === 'sol')).toBe(true);
    expect(chiffrageEn(p, 5)).toEqual({ num: 4, den: 4 });
  });

  it('n\'écrit un changement d\'armure que si l\'armure change vraiment', () => {
    const p = remplie(4);
    p.mesures[1].attributs = { tonalite: ton('A', null, 'mineur') };   // même armure que do majeur
    p.mesures[2].attributs = { tonalite: ton('D') };
    expect(changementVisible(p, 0)).toBeNull();        // la mesure 1 est la tête de système
    expect(changementVisible(p, 1)).toBeNull();        // do majeur → la mineur ne se voit pas
    expect(changementVisible(p, 2)?.tonalite?.tonique).toBe('D');
    expect(aDesChangements(p)).toBe(true);
  });

  it('annule l\'ancienne armure par des bécarres, dans l\'ordre canonique', () => {
    expect(annulations(armure(ton('D')), armure(ton('G')))).toEqual(['C']);
    expect(annulations(armure(ton('G')), armure(ton('C')))).toEqual(['F']);
    expect(annulations(armure(ton('G')), armure(ton('D')))).toEqual([]);        // on ajoute un dièse
    expect(annulations(armure(ton('G')), armure(ton('F')))).toEqual(['F']);     // dièses → bémols
    expect(annulations(armure(ton('E', 'b')), armure(ton('B', 'b')))).toEqual(['A']);
    expect(annulations(armure(ton('A', 'b')), armure(ton('C')))).toEqual(['B', 'E', 'A', 'D']);
  });

  it('enchaîne les mesures au chiffrage de chacune', () => {
    const p = nouvellePartition('temps', 4);
    p.mesures[2].attributs = { chiffrage: { num: 3, den: 4 } };
    expect(debutsMesures(p)).toEqual([0, 96, 192, 264, 336]);
    expect(dureeTotaleTics(p)).toBe(336);
    expect(debutMesure(p, 3)).toBe(264);
  });

  it('juge une mesure complète sur le chiffrage qui la régit', () => {
    const p = remplie(3);
    p.mesures[1].attributs = { chiffrage: { num: 3, den: 4 } };
    expect(mesureCompleteEn(p, 0)).toBe(true);
    expect(mesureCompleteEn(p, 1)).toBe(false);        // quatre noires dans un 3/4
    voixDe(p.mesures[1], 'droite', 1).evenements = [note('C', 4), note('D', 4), note('E', 4)];
    voixDe(p.mesures[1], 'gauche', 1).evenements = [];
    expect(mesureCompleteEn(p, 1)).toBe(true);
  });

  it('relit chaque mesure sous l\'armure qui la régit', () => {
    const p = remplie(4);
    p.mesures.forEach(m => {
      voixDe(m, 'droite', 1).evenements = [note('F', 4), note('F', 4), note('F', 4), note('F', 4)];
      voixDe(m, 'gauche', 1).evenements = [];
    });
    p.mesures[2].attributs = { tonalite: ton('G') };    // fa dièse à l'armure
    const midis = notesJouees(p, ['droite']).map(n => n.midi);
    expect(midis.slice(0, 4)).toEqual([65, 65, 65, 65]);
    expect(midis.slice(8, 12)).toEqual([66, 66, 66, 66]);
  });

  it('déclare une levée quand la déduction ne suffit pas', () => {
    const p = remplie(4);
    voixDe(p.mesures[0], 'droite', 1).evenements = [note('G', 4)];
    voixDe(p.mesures[0], 'gauche', 1).evenements = [];
    expect(estLevee(p)).toBe(true);
    expect(debutMesure(p, 1)).toBe(24);
    // Une pièce qui commence par un vrai 2/4 a aussi une première mesure courte.
    p.levee = false;
    expect(estLevee(p)).toBe(false);
    expect(debutMesure(p, 1)).toBe(96);
    delete p.levee;
    expect(estLevee(p)).toBe(true);
  });

  it('fige le contexte dans un extrait', () => {
    const p = remplie(8);
    p.mesures[4].attributs = { tonalite: ton('A'), chiffrage: { num: 3, den: 4 }, cles: { gauche: 'sol' } };
    const e = sousPartition(p, 5, 2);
    expect(e.tonalite.tonique).toBe('A');
    expect(e.chiffrage).toEqual({ num: 3, den: 4 });
    expect(e.cles).toEqual({ droite: 'sol', gauche: 'sol' });
    // Un extrait qui commence sur le changement le porte dans sa tête, plus dans sa mesure.
    const e2 = sousPartition(p, 4, 2);
    expect(e2.tonalite.tonique).toBe('A');
    expect(e2.mesures[0].attributs).toBeUndefined();
    expect(changementVisible(e2, 0)).toBeNull();
  });

  it('ne garde d\'un changement que ce qui change', () => {
    const p = remplie(6);
    poserChangement(p, 3, { tonalite: ton('G') });
    expect(tonaliteEn(p, 3).tonique).toBe('G');
    poserChangement(p, 4, { tonalite: ton('G') });
    expect(p.mesures[4].attributs).toBeUndefined();
    // La mesure 1 n'a pas de « avant » : c'est la partition elle-même qui change.
    poserChangement(p, 0, { chiffrage: { num: 3, den: 4 } });
    expect(p.chiffrage).toEqual({ num: 3, den: 4 });
    expect(p.mesures[0].attributs).toBeUndefined();
  });

  it('efface tous les changements d\'un attribut (« tout le morceau »)', () => {
    const p = remplie(6);
    p.mesures[2].attributs = { tonalite: ton('G'), chiffrage: { num: 3, den: 4 } };
    effacerChangements(p, 'tonalite');
    expect(tonaliteEn(p, 3).tonique).toBe('C');
    expect(chiffrageEn(p, 3)).toEqual({ num: 3, den: 4 });
    effacerChangements(p, 'chiffrage');
    expect(p.mesures[2].attributs).toBeUndefined();
  });

  it('nettoie à la normalisation les changements qui ne changent rien', () => {
    const p = remplie(4);
    p.mesures[1].attributs = { tonalite: ton('C') };
    p.mesures[2].attributs = { chiffrage: { num: 4, den: 4 } };
    p.mesures[3].attributs = { tonalite: ton('F') };
    const q = normaliser(p);
    expect(q.mesures[1].attributs).toBeUndefined();
    expect(q.mesures[2].attributs).toBeUndefined();
    expect(q.mesures[3].attributs?.tonalite?.tonique).toBe('F');
    nettoyerChangement(q, 3);
    expect(q.mesures[3].attributs?.tonalite?.tonique).toBe('F');
  });

  it('valide les attributs relus, et refuse ce qui n\'en est pas', () => {
    const p = remplie(4);
    expect(partitionValide(p)).toBe(true);            // sans changement : compatible avec l'existant
    p.cles = { droite: 'sol', gauche: 'fa' };
    p.levee = false;
    p.mesures[2].attributs = { tonalite: ton('G'), chiffrage: { num: 6, den: 8 }, cles: { gauche: 'ut' } };
    expect(partitionValide(p)).toBe(true);
    const q = copie(p);
    (q.mesures[2].attributs as { cles: Record<string, string> }).cles = { gauche: 'basse' };
    expect(partitionValide(q)).toBe(false);
    const r = copie(p);
    r.mesures[2].attributs!.chiffrage = { num: 3, den: 5 };
    expect(partitionValide(r)).toBe(false);
  });

  it('donne l\'armure et le contexte de n\'importe quelle mesure', () => {
    const p = remplie(4);
    p.mesures[1].attributs = { tonalite: ton('E', 'b') };
    expect(armureEn(p, 0).lettres.length).toBe(0);
    expect(armureEn(p, 2).alt).toBe('b');
    expect(armureEn(p, 2).lettres.length).toBe(3);
    // Un index hors bornes est ramené dans la partition plutôt que de rendre `undefined`.
    expect(contexte(p, 99).tonalite.tonique).toBe('E');
    expect(contexte(p, -5).tonalite.tonique).toBe('C');
  });
});


describe('partition.modele — barres de reprise', () => {

  /** La suite des mesures telles qu'elles s'entendent, numérotées à partir de 1. */
  const suite = (p: Partition) => passages(p).map(x => x.mesure + 1);

  it('ne change rien quand il n\'y a pas de reprise', () => {
    const p = remplie(4);
    expect(suite(p)).toEqual([1, 2, 3, 4]);
    expect(dureeTotaleTics(p)).toBe(4 * 96);
    expect(aDesReprises(p)).toBe(false);
  });

  it('rejoue le bloc compris entre |: et :|', () => {
    const p = remplie(6);
    p.mesures[1].reprise = { ouvre: true };
    p.mesures[3].reprise = { ferme: true };
    expect(suite(p)).toEqual([1, 2, 3, 4, 2, 3, 4, 5, 6]);
    expect(dureeTotaleTics(p)).toBe(9 * 96);
    expect(aDesReprises(p)).toBe(true);
    // Les bornes d'une mesure reprise : première occurrence, dernière occurrence, premier passage.
    expect(debutMesure(p, 1)).toBe(96);
    expect(finMesure(p, 3)).toBe(7 * 96);
    expect(spanMesure(p, 2)).toEqual([2 * 96, 3 * 96]);
    expect(passagesDe(p, 2).map(x => x.passe)).toEqual([1, 2]);
  });

  it('renvoie au début du morceau quand un :| n\'a pas de |:', () => {
    const p = remplie(4);
    p.mesures[1].reprise = { ferme: true };
    expect(suite(p)).toEqual([1, 2, 1, 2, 3, 4]);
  });

  it('répète une mesure qui s\'ouvre et se ferme elle-même', () => {
    // `ouvre` est la barre de gauche, `ferme` celle de droite : les deux font un bloc d'une mesure.
    const p = remplie(5);
    p.mesures[2].reprise = { ouvre: true, ferme: true };
    expect(suite(p)).toEqual([1, 2, 3, 3, 4, 5]);
  });

  it('compte les passages d\'un bloc joué plus de deux fois', () => {
    const p = remplie(4);
    p.mesures[0].reprise = { ouvre: true };
    p.mesures[1].reprise = { ferme: true, fois: 3 };
    expect(suite(p)).toEqual([1, 2, 1, 2, 1, 2, 3, 4]);
  });

  it('saute la fin alternative qui ne concerne pas ce passage', () => {
    const p = remplie(6);
    p.mesures[0].reprise = { ouvre: true };
    p.mesures[3].volta = { numeros: [1], debut: true, fin: true };
    p.mesures[3].reprise = { ferme: true };
    p.mesures[4].volta = { numeros: [2], debut: true, fin: true };
    expect(suite(p)).toEqual([1, 2, 3, 4, 1, 2, 3, 5, 6]);
    expect(passagesDe(p, 3).length).toBe(1);
    expect(passagesDe(p, 4).length).toBe(1);
  });

  it('saute le crochet entier, pas seulement sa première mesure', () => {
    const p = remplie(8);
    p.mesures[0].reprise = { ouvre: true };
    p.mesures[2].volta = { numeros: [1], debut: true };
    p.mesures[3].volta = { numeros: [1], fin: true };
    p.mesures[3].reprise = { ferme: true };
    p.mesures[4].volta = { numeros: [2], debut: true };
    p.mesures[5].volta = { numeros: [2], fin: true };
    expect(suite(p)).toEqual([1, 2, 3, 4, 1, 2, 5, 6, 7, 8]);
  });

  it('enchaîne deux blocs, chacun avec sa reprise', () => {
    const p = remplie(8);
    p.mesures[0].reprise = { ouvre: true };
    p.mesures[2].reprise = { ferme: true };
    p.mesures[3].reprise = { ouvre: true };
    p.mesures[6].reprise = { ferme: true };
    expect(suite(p)).toEqual([1, 2, 3, 1, 2, 3, 4, 5, 6, 7, 4, 5, 6, 7, 8]);
  });

  it('ne reprend pas la levée', () => {
    const p = remplie(4);
    voixDe(p.mesures[0], 'droite', 1).evenements = [note('G', 4)];
    voixDe(p.mesures[0], 'gauche', 1).evenements = [];
    p.mesures[1].reprise = { ouvre: true };
    p.mesures[2].reprise = { ferme: true };
    expect(estLevee(p)).toBe(true);
    expect(passages(p)[0].duree).toBe(24);
    expect(suite(p)).toEqual([1, 2, 3, 2, 3, 4]);
  });

  it('borne le déroulé d\'une partition mal formée', () => {
    const p = remplie(2);
    p.mesures[0].reprise = { ouvre: true, ferme: true, fois: 32 };
    expect(passages(p).length).toBeLessThanOrEqual(4000);
  });

  it('rend les notes une fois par passage, avec leur numéro', () => {
    const p = remplie(4);
    p.mesures[1].reprise = { ouvre: true };
    p.mesures[2].reprise = { ferme: true };
    const n = notesJouees(p, ['droite']);
    expect(n.length).toBe(6 * 4);
    expect([...new Set(n.map(x => x.passe))]).toEqual([1, 2]);
    expect(n.filter(x => x.mesure === 1 && x.passe === 2)[0].debut).toBe(3 * 96);
  });

  it('remet les crochets d\'aplomb à la normalisation', () => {
    const p = remplie(6);
    p.mesures[2].volta = { numeros: [1] };
    p.mesures[3].volta = { numeros: [1] };
    normaliserReprises(p);
    expect(p.mesures[2].volta).toEqual({ numeros: [1], debut: true });
    expect(p.mesures[3].volta).toEqual({ numeros: [1], fin: true });
  });

  it('retire les reprises d\'un extrait, qui n\'est pas une exécution', () => {
    const p = remplie(8);
    p.mesures[1].reprise = { ouvre: true };
    p.mesures[4].reprise = { ferme: true };
    const e = sousPartition(p, 3, 3);
    expect(e.mesures.map(m => m.reprise ?? null)).toEqual([null, null, null]);
    expect(passages(e).map(x => x.mesure)).toEqual([0, 1, 2]);
  });

  it('valide les reprises relues, et refuse ce qui n\'en est pas', () => {
    const p = remplie(4);
    p.mesures[1].reprise = { ouvre: true, fois: 3 };
    p.mesures[2].volta = { numeros: [1, 2], debut: true, fin: true };
    expect(partitionValide(p)).toBe(true);
    const q = copie(p);
    q.mesures[1].reprise!.fois = 1;
    expect(partitionValide(q)).toBe(false);
    const r = copie(p);
    r.mesures[2].volta!.numeros = [];
    expect(partitionValide(r)).toBe(false);
  });
});

// Le fichier d'origine gardé à côté de la partition, pour en reprendre une autre
// partie. Commodité locale : il est validé comme le reste, et il ne sort jamais.
describe('fichier d\'origine (source)', () => {

  function avecSource(xml = '<score-partwise/>', selection = ['P2']): Partition {
    return { ...nouvellePartition('avec source', 2), source: { xml, selection } };
  }

  it('une partition sans source reste valide', () => {
    expect(partitionValide(nouvellePartition('nue', 2))).toBe(true);
  });

  it('accepte une source bien formée', () => {
    expect(partitionValide(avecSource())).toBe(true);
    expect(partitionValide(avecSource('<x/>', ['P1', 'P2']))).toBe(true);
  });

  it('refuse une source abîmée', () => {
    expect(partitionValide(avecSource('', ['P1']))).toBe(false);
    expect(partitionValide(avecSource('<x/>', []))).toBe(false);
    // Plus de deux parties : le modèle n'a que deux portées.
    expect(partitionValide(avecSource('<x/>', ['P1', 'P2', 'P3']))).toBe(false);
    // Trop gros : la source n'avait pas à être gardée.
    expect(partitionValide(avecSource('x'.repeat(SOURCE_OCTETS_MAX + 1)))).toBe(false);
    expect(partitionValide({ ...nouvellePartition('x', 1), source: { xml: '<x/>' } } as unknown)).toBe(false);
  });

  it('survit à normaliser, comme le reste de la partition', () => {
    const q = normaliser(avecSource('<x/>', ['P3']));
    expect(q.source).toEqual({ xml: '<x/>', selection: ['P3'] });
  });

  it('sansSource rend une copie nue sans toucher l\'original', () => {
    const p = avecSource();
    const nu = sansSource(p);
    expect(nu.source).toBeUndefined();
    expect(p.source).toBeDefined();
    expect(nu.mesures).toBe(p.mesures);
  });

  it('sansSource rend la partition elle-même quand il n\'y a rien à enlever', () => {
    const p = nouvellePartition('nue', 1);
    expect(sansSource(p)).toBe(p);
  });

  // Une partition venue d'un MIDI garde son fichier et ses réglages, pour revenir
  // sur les pistes cochées. Même champ `source`, autre nature.
  describe('source MIDI', () => {

    function avecMidi(extra: Record<string, unknown> = {}): Partition {
      return {
        ...nouvellePartition('depuis midi', 2),
        source: {
          type: 'midi', octets: 'TVRoZAAAAAY=', pistes: [0, 2], pas: 6,
          triolets: true, reprises: false, titre: 'Morceau', ...extra
        }
      } as Partition;
    }

    it('est reconnue comme telle', () => {
      expect(sourceEstMidi(avecMidi().source)).toBe(true);
      expect(sourceEstMidi({ xml: '<x/>', selection: ['P1'] })).toBe(false);
      expect(sourceEstMidi(undefined)).toBe(false);
    });

    it('accepte une source MIDI bien formée', () => {
      expect(partitionValide(avecMidi())).toBe(true);
      expect(partitionValide(avecMidi({ pas: 12 }))).toBe(true);
    });

    it('refuse une source MIDI abîmée', () => {
      expect(partitionValide(avecMidi({ octets: '' }))).toBe(false);
      expect(partitionValide(avecMidi({ pistes: [] }))).toBe(false);
      expect(partitionValide(avecMidi({ pistes: ['a'] }))).toBe(false);
      // Le pas de la grille n'a que deux valeurs : la double croche ou la croche.
      expect(partitionValide(avecMidi({ pas: 7 }))).toBe(false);
      expect(partitionValide(avecMidi({ triolets: 'oui' }))).toBe(false);
      expect(partitionValide(avecMidi({ octets: 'x'.repeat(SOURCE_OCTETS_MAX + 1) }))).toBe(false);
    });

    it('survit à normaliser et disparaît au partage', () => {
      const p = avecMidi();
      expect(normaliser(p).source).toEqual(p.source);
      expect(sansSource(p).source).toBeUndefined();
    });
  });
});
