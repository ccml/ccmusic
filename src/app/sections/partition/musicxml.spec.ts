import { CATALOGUE } from './partition.catalogue';
import {
  Evenement, Partition, chiffrageEn, cleEn, debutsMesures, dureeEvenement, estLevee, notesJouees,
  nouvellePartition, partitionValide, passages, tonaliteEn, voixDe
} from './partition.modele';
import { versMusicXml } from './musicxml.export';
import { analyserMusicXml, apercuMusicXml, depuisMusicXml } from './musicxml.import';

function allerRetour(p: Partition): Partition {
  return depuisMusicXml(versMusicXml(p)).partition;
}

describe('MusicXML', () => {

  it('produit un score-partwise avec deux portées et les divisions du modèle', () => {
    const xml = versMusicXml(CATALOGUE[0]);
    expect(xml).toContain('<score-partwise');
    expect(xml).toContain('<divisions>24</divisions>');
    expect(xml).toContain('<staves>2</staves>');
    expect(xml).toContain('<clef number="2"><sign>F</sign><line>4</line></clef>');
  });

  it('conserve les hauteurs, les durées et les doigtés d\'un aller-retour', () => {
    const avant = CATALOGUE[0];
    const apres = allerRetour(avant);
    expect(partitionValide(apres)).toBe(true);
    expect(apres.titre).toBe(avant.titre);
    expect(apres.chiffrage).toEqual(avant.chiffrage);
    expect(apres.tempo).toBe(avant.tempo);
    expect(apres.mesures.length).toBe(avant.mesures.length);
    expect(notesJouees(apres).map(n => n.midi)).toEqual(notesJouees(avant).map(n => n.midi));
    const doigtes = (p: Partition) => tousLesEvenements(p).map(e => e.doigte ?? 0);
    expect(doigtes(apres)).toEqual(doigtes(avant));
  });

  it('conserve l\'armure, les triolets et les deux voix', () => {
    const avant = CATALOGUE.find(p => p.id === 'catalogue-mecanismes')!;
    const xml = versMusicXml(avant);
    expect(xml).toContain('<fifths>4</fifths>');
    expect(xml).toContain('<actual-notes>3</actual-notes>');
    expect(xml).toContain('<voice>2</voice>');

    const apres = allerRetour(avant);
    expect(apres.tonalite).toEqual(avant.tonalite);
    const nolets = tousLesEvenements({ ...apres, mesures: [apres.mesures[0]] }).filter(e => e.nolet);
    expect(nolets.length).toBe(12);
    expect(dureeEvenement(nolets[0])).toBe(8);
    expect(apres.mesures[0].voix.filter(v => v.main === 'droite' && v.evenements.length).length).toBe(2);
  });

  it('conserve un accord plaqué et une liaison de prolongation', () => {
    const p = nouvellePartition('accord lié', 2);
    voixDe(p.mesures[0], 'droite', 1).evenements = [{
      id: 'a', figure: 'ronde', points: 0, voix: 1, liee: true,
      hauteurs: [{ lettre: 'C', alt: null, octave: 4 }, { lettre: 'E', alt: null, octave: 4 },
        { lettre: 'G', alt: null, octave: 4 }]
    }];
    voixDe(p.mesures[1], 'droite', 1).evenements = [{
      id: 'b', figure: 'ronde', points: 0, voix: 1,
      hauteurs: [{ lettre: 'C', alt: null, octave: 4 }, { lettre: 'E', alt: null, octave: 4 },
        { lettre: 'G', alt: null, octave: 4 }]
    }];
    const xml = versMusicXml(p);
    expect((xml.match(/<chord\/>/g) ?? []).length).toBe(4);
    expect(xml).toContain('<tie type="start"/>');
    expect(xml).toContain('<tie type="stop"/>');

    const apres = allerRetour(p);
    const premier = apres.mesures[0].voix.find(v => v.evenements.length)!.evenements[0];
    expect(premier.hauteurs.length).toBe(3);
    expect(premier.liee).toBe(true);
    // L'accord n'est attaqué qu'une fois : trois notes tenues sur les deux mesures.
    const notes = notesJouees(apres);
    expect(notes.length).toBe(3);
    expect(notes[0].duree).toBe(dureeEvenement(premier) * 2);
  });

  it('suit une voix qui change de portée, comble ses trous et ne garde que les altérations utiles', () => {
    // Quatre dièses sans <mode>, 4/4 barré, une voix de main droite qui descend en clé de fa,
    // un double dièse puis sa répétition sans signe, et un <forward> en début de mesure.
    const note = (step: string, alter: number, oct: number, dur: number, type: string, voix: number,
      portee: number, acc = '') => `<note><pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}` +
      `<octave>${oct}</octave></pitch><duration>${dur}</duration><voice>${voix}</voice><type>${type}</type>` +
      `${acc ? `<accidental>${acc}</accidental>` : ''}<staff>${portee}</staff></note>`;
    const xml = `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">
      <measure number="1"><attributes><divisions>1</divisions><key><fifths>4</fifths></key>
        <time symbol="cut"><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
        ${note('C', 1, 5, 1, 'quarter', 1, 1)}${note('F', 2, 4, 1, 'quarter', 1, 1, 'double-sharp')}
        ${note('G', 1, 3, 1, 'quarter', 1, 2)}${note('F', 2, 4, 1, 'quarter', 1, 1)}
        <backup><duration>4</duration></backup>${note('C', 1, 3, 4, 'whole', 5, 2)}</measure>
      <measure number="2"><forward><duration>2</duration></forward>${note('C', 1, 4, 2, 'half', 1, 1)}
        <backup><duration>4</duration></backup>${note('C', 1, 2, 4, 'whole', 5, 2)}</measure>
    </part></score-partwise>`;
    const r = depuisMusicXml(xml);
    const p = r.partition;

    expect(p.tonalite).toEqual({ tonique: 'C', alt: '#', mode: 'mineur' });
    expect(p.chiffrage).toEqual({ num: 2, den: 2 });
    expect(r.rapport).not.toContain('mesuresIncompletes');
    expect(r.rapport).not.toContain('plusDeDeuxVoix');

    const md = p.mesures[0].voix.find(v => v.main === 'droite' && v.numero === 1)!.evenements;
    expect(md.length).toBe(4);
    expect(md[2].portee).toBe('gauche');                        // dessinée en clé de fa, même voix
    expect(md.map(e => e.hauteurs[0].alt)).toEqual([null, 'x', null, null]);
    expect(notesJouees(p).filter(n => n.mesure === 0 && n.main === 'droite').map(n => n.midi))
      .toEqual([73, 67, 56, 67]);

    const m2 = p.mesures[1].voix.find(v => v.main === 'droite' && v.numero === 1)!.evenements;
    expect(m2[0].cache).toBe(true);                             // le <forward> devient un silence caché
    expect(notesJouees(p).find(n => n.mesure === 1 && n.main === 'droite')!.debut)
      .toBe(96 + dureeEvenement(m2[0]));

    // L'export redonne la hauteur réelle (<alter>) même quand rien n'est écrit, et la portée d'origine.
    const retour = versMusicXml(p);
    expect(retour).toContain('<alter>2</alter>');
    expect(retour).toContain('<time symbol="cut">');
    expect(notesJouees(allerRetour(p)).map(n => n.midi)).toEqual(notesJouees(p).map(n => n.midi));
  });

  it('signale ce que le modèle ne sait pas reprendre', () => {
    const xml = versMusicXml(nouvellePartitionAvecNote())
      .replace('</note>', '<notations><dynamics><f/></dynamics><slur type="start"/></notations></note>')
      .replace('<part id="P1">', '<part id="P1"><measure number="0">'
        + '<direction><direction-type><words>D.S. al Coda</words></direction-type></direction></measure>');
    const r = depuisMusicXml(xml);
    expect(r.rapport).toContain('liaisonsPhrase');
    // Les renvois écrits restent hors du modèle ; les barres de reprise, elles, sont reprises.
    expect(r.rapport).toContain('sautsTexte');
    expect(r.rapport).not.toContain('reprises');
  });

  // Une anacrouse : première mesure plus courte que le chiffrage. Elle se numérote 0 et
  // se marque `implicit`, sinon les autres logiciels lisent une mesure défectueuse.
  describe('levée', () => {

    it('exporte la levée en mesure 0 implicite', () => {
      const xml = versMusicXml(partitionAvecLevee());
      expect(xml).toContain('<measure number="0" implicit="yes">');
      expect(xml).toContain('<measure number="1">');
    });

    it('se relit comme une levée après un aller-retour', () => {
      const avant = partitionAvecLevee();
      const apres = allerRetour(avant);
      expect(estLevee(apres)).toBe(true);
      expect(apres.mesures.length).toBe(avant.mesures.length);
      expect(notesJouees(apres).map(n => n.midi)).toEqual(notesJouees(avant).map(n => n.midi));
    });

    it('numérote à partir de 1 et sans implicit quand il n\'y a pas de levée', () => {
      const xml = versMusicXml(CATALOGUE[0]);
      expect(xml).toContain('<measure number="1">');
      expect(xml).not.toContain('implicit');
      expect(estLevee(CATALOGUE[0])).toBe(false);
    });
  });

  it('refuse un fichier qui n\'est pas du MusicXML', () => {
    expect(() => depuisMusicXml('<html><body>bonjour</body></html>')).toThrowError('format');
  });

  // Une grande portée de piano notée en deux instruments : ce que produit Audiveris
  // quand il ne reconnaît pas l'accolade, donc le cas courant d'une photo scannée.
  // Sans la fusion, la main gauche disparaissait sans autre indice qu'une ligne de
  // compte rendu.
  describe('deux parties d\'une portée chacune', () => {

    it('réunit sol + fa en grande portée, sans perdre une note', () => {
      const r = depuisMusicXml(deuxParties(CLE_SOL, CLE_FA));
      expect(r.rapport).toContain('partiesFusionnees');
      expect(r.rapport).not.toContain('plusieursParties');
      expect(notesDe(r.partition, 'droite')).toEqual(['C5']);
      expect(notesDe(r.partition, 'gauche')).toEqual(['C3']);
    });

    it('garde les deux mains dans des voix distinctes', () => {
      const r = depuisMusicXml(deuxParties(CLE_SOL, CLE_FA));
      const mains = r.partition.mesures[0].voix.filter(v => v.evenements.length).map(v => v.main);
      expect(mains.sort()).toEqual(['droite', 'gauche']);
    });

    it('laisse tranquille un duo de deux clés de sol', () => {
      const r = depuisMusicXml(deuxParties(CLE_SOL, CLE_SOL));
      expect(r.rapport).toContain('plusieursParties');
      expect(r.rapport).not.toContain('partiesFusionnees');
      expect(notesDe(r.partition, 'gauche')).toEqual([]);
    });

    it('ne fusionne pas deux parties qui ne comptent pas le temps pareil', () => {
      const xml = deuxParties(CLE_SOL, CLE_FA).replace(
        '<part id="P2"><measure number="1"><attributes><divisions>1</divisions>',
        '<part id="P2"><measure number="1"><attributes><divisions>4</divisions>');
      const r = depuisMusicXml(xml);
      expect(r.rapport).toContain('plusieursParties');
      expect(r.rapport).not.toContain('partiesFusionnees');
    });

    it('ne touche pas à une partie déjà écrite sur deux portées', () => {
      const r = depuisMusicXml(versMusicXml(CATALOGUE[0]));
      expect(r.rapport).not.toContain('partiesFusionnees');
      expect(r.rapport).not.toContain('plusieursParties');
    });
  });

  // Plusieurs instruments : le piano d'abord, à défaut un instrument, la voix en
  // dernier. Le piège est le nom par défaut d'Audiveris, « Voice » pour toute
  // partie d'une portée : ce sont les paroles qui disent le chant, pas ce mot.
  describe('choix de la partie parmi plusieurs instruments', () => {

    it('retient le piano plutôt que la ligne de chant', () => {
      const r = depuisMusicXml(plusieursParties([
        { nom: 'Soprano', notes: [['C', 5]] },
        { nom: 'Piano', notes: [['E', 4]], portees: 2 }
      ]));
      expect(notesDe(r.partition, 'droite')).toEqual(['E4']);
      expect(r.rapport).toContain('partieClavierRetenue');
    });

    it('retient le piano même nommé « Klavier » et sans portées déclarées', () => {
      const r = depuisMusicXml(plusieursParties([
        { nom: 'Flûte', notes: [['C', 5]] },
        { nom: 'Klavier', notes: [['D', 4]] }
      ]));
      expect(notesDe(r.partition, 'droite')).toEqual(['D4']);
      expect(r.rapport).toContain('partieClavierRetenue');
    });

    it('reconnaît un piano à son instrument MIDI', () => {
      const r = depuisMusicXml(plusieursParties([
        { nom: 'Trompette', notes: [['C', 5]], programme: 57 },
        { nom: 'Sans nom', notes: [['F', 4]], programme: 1 }
      ]));
      expect(notesDe(r.partition, 'droite')).toEqual(['F4']);
    });

    it('écarte une partie chantée au profit d\'un instrument, sans piano', () => {
      const r = depuisMusicXml(plusieursParties([
        { nom: 'Voix', notes: [['C', 5]], paroles: 'Lux' },
        { nom: 'Violon', notes: [['G', 4]] }
      ]));
      expect(notesDe(r.partition, 'droite')).toEqual(['G4']);
      expect(r.rapport).toContain('partieInstrumentRetenue');
    });

    it('prend la première voix quand il n\'y a que des voix', () => {
      const r = depuisMusicXml(plusieursParties([
        { nom: 'Soprano', notes: [['C', 5]] },
        { nom: 'Ténor', notes: [['G', 3]] }
      ]));
      expect(notesDe(r.partition, 'droite')).toEqual(['C5']);
      expect(r.rapport).toContain('partieVoixRetenue');
      expect(r.rapport).not.toContain('partieClavierRetenue');
    });

    it('ne prend pas « Voice » d\'Audiveris pour du chant', () => {
      // Deux portées d'un scan, nommées « Voice » faute de mieux : c'est du piano
      // en deux parties, et la fusion doit les réunir, pas les écarter.
      const r = depuisMusicXml(deuxParties(CLE_SOL, CLE_FA));
      expect(r.rapport).toContain('partiesFusionnees');
      expect(r.rapport).not.toContain('partieVoixRetenue');
      expect(notesDe(r.partition, 'gauche')).toEqual(['C3']);
    });

    it('réunit les deux portées du piano sans y coudre le chant', () => {
      // Le cas d'un chant-piano scanné : trois parties d'une portée, dont deux de
      // piano que l'accolade n'a pas sauvées.
      const r = depuisMusicXml(plusieursParties([
        { nom: 'Voice', notes: [['A', 4]], paroles: 'Ky' },
        { nom: 'Voice', notes: [['E', 4]] },
        { nom: 'Voice', notes: [['C', 3]], cle: CLE_FA }
      ]));
      expect(r.rapport).toContain('partiesFusionnees');
      expect(r.rapport).toContain('partieInstrumentRetenue');
      expect(notesDe(r.partition, 'droite')).toEqual(['E4']);
      expect(notesDe(r.partition, 'gauche')).toEqual(['C3']);
    });
  });

  // Choisir soi-même la partie à reprendre, après l'avoir vue gravée. Ce que la
  // fenêtre d'import ajoute : l'automatique n'est plus qu'une proposition cochée
  // d'avance, et deux parties cochées forment une grande portée dans l'ordre voulu.
  describe('choix explicite des parties', () => {

    const chantPiano = () => plusieursParties([
      { nom: 'Soprano', notes: [['A', 4]], paroles: 'Ky' },
      { nom: 'Voice', notes: [['E', 4]] },
      { nom: 'Voice', notes: [['C', 3]], cle: CLE_FA }
    ]);

    it('liste les parties du fichier sans rien importer', () => {
      const a = analyserMusicXml(chantPiano(), 'essai');
      expect(a.parties.map(p => p.nom)).toEqual(['Soprano', 'Voice', 'Voice']);
      expect(a.parties.map(p => p.genre)).toEqual(['voix', 'instrument', 'instrument']);
      expect(a.parties[0].paroles).toBe(true);
      expect(a.parties[2].cles).toEqual(['fa']);
    });

    it('propose d\'avance ce que l\'import prendrait seul', () => {
      expect(analyserMusicXml(chantPiano(), 'essai').selection).toEqual(['P2', 'P3']);
    });

    it('reprend la partie demandée, même contre le choix automatique', () => {
      const r = depuisMusicXml(chantPiano(), 'essai', ['P1']);
      expect(notesDe(r.partition, 'droite')).toEqual(['A4']);
      expect(r.rapport).not.toContain('plusieursParties');
    });

    it('réunit deux parties dans l\'ordre coché', () => {
      const r = depuisMusicXml(chantPiano(), 'essai', ['P3', 'P2']);
      expect(r.rapport).toContain('partiesFusionnees');
      expect(notesDe(r.partition, 'droite')).toEqual(['C3']);
      expect(notesDe(r.partition, 'gauche')).toEqual(['E4']);
    });

    it('réunit deux clés de sol si on le demande, pas de soi-même', () => {
      const duo = plusieursParties([
        { nom: 'Flûte 1', notes: [['G', 5]] },
        { nom: 'Flûte 2', notes: [['C', 5]] }
      ]);
      expect(depuisMusicXml(duo, 'essai').rapport).not.toContain('partiesFusionnees');

      const r = depuisMusicXml(duo, 'essai', ['P1', 'P2']);
      expect(r.rapport).toContain('partiesFusionnees');
      expect(notesDe(r.partition, 'gauche')).toEqual(['C5']);
    });

    it('signale deux parties qu\'il n\'a pas su réunir', () => {
      // Mesures inégales : la fusion écrirait n'importe quoi, même demandée.
      const xml = plusieursParties([
        { nom: 'Violon', notes: [['G', 5]] },
        { nom: 'Violoncelle', notes: [['C', 3]], cle: CLE_FA }
      ]).replace('<part id="P2"><measure number="1">', '<part id="P2"><measure number="0"/><measure number="1">');
      const r = depuisMusicXml(xml, 'essai', ['P1', 'P2']);
      expect(r.rapport).toContain('fusionImpossible');
      expect(r.rapport).not.toContain('partiesFusionnees');
      expect(notesDe(r.partition, 'droite')).toEqual(['G5']);
    });

    it('ne se fie pas à une sélection caduque', () => {
      const r = depuisMusicXml(chantPiano(), 'essai', ['P9']);
      expect(notesDe(r.partition, 'droite')).toEqual(['E4']);
      expect(notesDe(r.partition, 'gauche')).toEqual(['C3']);
    });

    it('n\'aperçoit que les premières mesures, et c\'est le vrai import', () => {
      const p = apercuMusicXml(versMusicXml(CATALOGUE[0]), [], 2);
      expect(p.mesures.length).toBe(2);
      expect(p.mesures.every(m => !m.reprise && !m.volta)).toBe(true);
    });
  });
});

/** Une partie d'essai : son nom, ses notes, et ce qui aide à deviner sa nature. */
interface PartieEssai {
  nom: string;
  notes: [string, number][];
  cle?: string;
  portees?: number;
  programme?: number;
  paroles?: string;
}

/** Un fichier d'une mesure par partie, pour éprouver le choix de la partie. */
function plusieursParties(parties: PartieEssai[]): string {
  const declarations = parties.map((p, i) =>
    `<score-part id="P${i + 1}"><part-name>${p.nom}</part-name>`
    + (p.programme ? `<midi-instrument id="I${i + 1}"><midi-program>${p.programme}</midi-program></midi-instrument>` : '')
    + '</score-part>').join('');

  const corps = parties.map((p, i) => {
    const deuxPortees = !!p.portees && p.portees > 1;
    const portees = deuxPortees ? `<staves>${p.portees}</staves>` : '';
    const cles = deuxPortees
      ? '<clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>'
      : (p.cle ?? CLE_SOL);
    const attributs = '<attributes><divisions>1</divisions><key><fifths>0</fifths></key>'
      + '<time><beats>4</beats><beat-type>4</beat-type></time>' + portees + cles + '</attributes>';
    const notes = p.notes.map(([lettre, octave]) =>
      `<note><pitch><step>${lettre}</step><octave>${octave}</octave></pitch>`
      + '<duration>4</duration><voice>1</voice><type>whole</type>'
      + (deuxPortees ? '<staff>1</staff>' : '')
      + (p.paroles ? `<lyric><text>${p.paroles}</text></lyric>` : '')
      + '</note>').join('');
    return `<part id="P${i + 1}"><measure number="1">${attributs}${notes}</measure></part>`;
  }).join('');

  return '<?xml version="1.0"?><score-partwise version="4.0">'
    + `<part-list>${declarations}</part-list>${corps}</score-partwise>`;
}

const CLE_SOL = '<clef><sign>G</sign><line>2</line></clef>';
const CLE_FA = '<clef><sign>F</sign><line>4</line></clef>';

/** Deux parties d'une mesure et d'une note chacune, avec les clés demandées. */
function deuxParties(cleHaut: string, cleBas: string): string {
  const attributs = (clef: string) =>
    '<attributes><divisions>1</divisions><key><fifths>0</fifths></key>'
    + '<time><beats>4</beats><beat-type>4</beat-type></time>' + clef + '</attributes>';
  const note = (lettre: string, octave: number) =>
    `<note><pitch><step>${lettre}</step><octave>${octave}</octave></pitch>`
    + '<duration>4</duration><voice>1</voice><type>whole</type></note>';

  return '<?xml version="1.0"?><score-partwise version="4.0">'
    + '<part-list>'
    + '<score-part id="P1"><part-name>Voice</part-name></score-part>'
    + '<score-part id="P2"><part-name>Voice</part-name></score-part>'
    + '</part-list>'
    + `<part id="P1"><measure number="1">${attributs(cleHaut)}${note('C', 5)}</measure></part>`
    + `<part id="P2"><measure number="1">${attributs(cleBas)}${note('C', 3)}</measure></part>`
    + '</score-partwise>';
}

/** Les notes d'une main, sous la forme « C5 », dans l'ordre. */
function notesDe(p: Partition, main: 'droite' | 'gauche'): string[] {
  const res: string[] = [];
  p.mesures.forEach(m => m.voix.filter(v => v.main === main).forEach(
    v => v.evenements.forEach(e => e.hauteurs.forEach(h => res.push(h.lettre + (h.alt ?? '') + h.octave)))));
  return res;
}

/** Tous les évènements d'une partition, dans l'ordre des mesures et des voix. */
function tousLesEvenements(p: Partition): Evenement[] {
  const res: Evenement[] = [];
  p.mesures.forEach(m => m.voix.forEach(v => res.push(...v.evenements)));
  return res;
}

/** Deux mesures en 4/4 dont la première ne porte qu'une noire : une levée. */
function partitionAvecLevee(): Partition {
  const p = nouvellePartition('levée', 2);
  voixDe(p.mesures[0], 'droite', 1).evenements = [{
    id: 'l', hauteurs: [{ lettre: 'G', alt: null, octave: 4 }], figure: 'noire', points: 0, voix: 1
  }];
  voixDe(p.mesures[1], 'droite', 1).evenements = [{
    id: 'm', hauteurs: [{ lettre: 'C', alt: null, octave: 5 }], figure: 'ronde', points: 0, voix: 1
  }];
  return p;
}

function nouvellePartitionAvecNote(): Partition {
  const p = nouvellePartition('essai', 1);
  voixDe(p.mesures[0], 'droite', 1).evenements = [{
    id: 'a', hauteurs: [{ lettre: 'C', alt: null, octave: 4 }], figure: 'ronde', points: 0, voix: 1
  }];
  return p;
}


// ---------------------------------------------------------------- Changements en cours de morceau

/**
 * Noires d'une même hauteur, sur une portée et une voix données. `alter` donne la hauteur
 * *entendue*, comme le fait un vrai fichier : une note à l'armure n'a pas d'`<accidental>`.
 */
const noires = (step: string, oct: number, nb: number, staff = 1, voice = 1, alter = 0) =>
  Array.from({ length: nb }, () =>
    `<note><pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${oct}</octave></pitch>`
    + `<duration>24</duration>`
    + `<voice>${voice}</voice><type>quarter</type><staff>${staff}</staff></note>`).join('');

const mesureXml = (n: number, attrs: string, contenu: string, implicite = false) =>
  `<measure number="${n}"${implicite ? ' implicit="yes"' : ''}>${attrs}${contenu}</measure>`;

const partwise = (mesures: string) => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Changements</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">${mesures}</part>
</score-partwise>`;

const ATTRS_DEPART = `<attributes><divisions>24</divisions>
  <key><fifths>0</fifths><mode>major</mode></key>
  <time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves>
  <clef number="1"><sign>G</sign><line>2</line></clef>
  <clef number="2"><sign>F</sign><line>4</line></clef></attributes>`;

/** Les trois attributs résolus mesure par mesure : ce qu'un aller-retour doit conserver. */
const profil = (p: Partition) => p.mesures.map((_, i) => [
  tonaliteEn(p, i).tonique + (tonaliteEn(p, i).alt ?? ''),
  `${chiffrageEn(p, i).num}/${chiffrageEn(p, i).den}`,
  `${cleEn(p, i, 'droite')}-${cleEn(p, i, 'gauche')}`
].join(' '));

describe('MusicXML — changements en cours de morceau', () => {

  const xml = partwise(
    mesureXml(1, ATTRS_DEPART, noires('F', 4, 4) + '<backup><duration>96</duration></backup>' + noires('C', 3, 4, 2, 5))
    // Sol majeur : le fa sonne dièse par l'armure, sans altération écrite dans le fichier.
    + mesureXml(2, '<attributes><key><fifths>1</fifths><mode>major</mode></key></attributes>',
      noires('F', 4, 4, 1, 1, 1) + '<backup><duration>96</duration></backup>' + noires('C', 3, 4, 2, 5))
    + mesureXml(3, '<attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes>',
      noires('G', 4, 3) + '<backup><duration>72</duration></backup>' + noires('C', 3, 3, 2, 5))
    + mesureXml(4, '<attributes><clef number="2"><sign>G</sign><line>2</line></clef></attributes>',
      noires('G', 4, 3) + '<backup><duration>72</duration></backup>' + noires('C', 4, 3, 2, 5)));

  it('lit l\'armure, le chiffrage et la clé posés en cours de morceau', () => {
    const { partition: p, rapport } = depuisMusicXml(xml);
    expect(rapport).not.toContain('changementsEnCours');
    expect(p.mesures.length).toBe(4);
    expect(tonaliteEn(p, 0).tonique).toBe('C');
    expect(tonaliteEn(p, 1).tonique).toBe('G');
    expect(chiffrageEn(p, 2)).toEqual({ num: 3, den: 4 });
    expect(cleEn(p, 2, 'gauche')).toBe('fa');
    expect(cleEn(p, 3, 'gauche')).toBe('sol');
    expect(debutsMesures(p)).toEqual([0, 96, 192, 264, 336]);
  });

  it('n\'écrit pas l\'altération d\'une note déjà portée par la nouvelle armure', () => {
    const { partition: p } = depuisMusicXml(xml);
    const fa = voixDe(p.mesures[1], 'droite', 1).evenements[0].hauteurs[0];
    expect(fa.alt).toBeNull();
    const joues = notesJouees(p, ['droite']);
    expect(joues.filter(n => n.mesure === 0).map(n => n.midi)).toEqual([65, 65, 65, 65]);
    expect(joues.filter(n => n.mesure === 1).map(n => n.midi)).toEqual([66, 66, 66, 66]);
  });

  it('conserve les trois attributs dans un aller-retour', () => {
    const avant = depuisMusicXml(xml).partition;
    const apres = allerRetour(avant);
    expect(partitionValide(apres)).toBe(true);
    expect(profil(apres)).toEqual(profil(avant));
    expect(debutsMesures(apres)).toEqual(debutsMesures(avant));
    expect(notesJouees(apres).map(n => [n.midi, n.debut, n.duree]))
      .toEqual(notesJouees(avant).map(n => [n.midi, n.debut, n.duree]));
  });

  it('n\'écrit en <attributes> que ce qui change vraiment', () => {
    const sortie = versMusicXml(depuisMusicXml(xml).partition);
    // Quatre mesures, mais un seul changement de chacun des trois attributs après la première.
    expect((sortie.match(/<key>/g) ?? []).length).toBe(2);
    expect((sortie.match(/<time[ >]/g) ?? []).length).toBe(2);
    expect((sortie.match(/<clef /g) ?? []).length).toBe(3);   // deux au départ, une au changement
  });

  it('distingue une levée d\'une vraie première mesure courte', () => {
    const court = (implicite: boolean, changeDeChiffrage: boolean) => partwise(
      mesureXml(0, `<attributes><divisions>24</divisions><key><fifths>0</fifths></key>`
        + `<time><beats>${changeDeChiffrage ? 2 : 4}</beats><beat-type>4</beat-type></time></attributes>`,
        noires('G', 4, 2), implicite)
      + mesureXml(1, changeDeChiffrage
        ? '<attributes><time><beats>4</beats><beat-type>4</beat-type></time></attributes>' : '',
        noires('C', 4, 4))
      + mesureXml(2, '', noires('C', 4, 4)));

    const levee = depuisMusicXml(court(true, false)).partition;
    expect(estLevee(levee)).toBe(true);
    expect(debutsMesures(levee)[1]).toBe(48);

    // Un vrai 2/4 initial est aussi plus court que le chiffrage : sans la déclaration,
    // la déduction en ferait une anacrouse et tout le morceau glisserait.
    const vrai = depuisMusicXml(court(false, true)).partition;
    expect(estLevee(vrai)).toBe(false);
    expect(debutsMesures(vrai)).toEqual([0, 48, 144, 240]);
  });

  it('applique à la mesure suivante un bloc écrit après la dernière note', () => {
    const xmlFin = partwise(
      mesureXml(1, ATTRS_DEPART, noires('C', 4, 4)
        + '<attributes><key><fifths>2</fifths><mode>major</mode></key></attributes>')
      + mesureXml(2, '', noires('C', 4, 4)));
    const p = depuisMusicXml(xmlFin).partition;
    expect(tonaliteEn(p, 0).tonique).toBe('C');
    expect(tonaliteEn(p, 1).tonique).toBe('D');
  });
});


// ---------------------------------------------------------------- Barres de reprise

const OUVRE = '<barline location="left"><bar-style>heavy-light</bar-style>'
  + '<repeat direction="forward"/></barline>';
const FERME = '<barline location="right"><bar-style>light-heavy</bar-style>'
  + '<repeat direction="backward"/></barline>';

/** La suite des mesures telles qu'elles s'entendent, numérotées à partir de 1. */
const suite = (p: Partition) => passages(p).map(x => x.mesure + 1);

describe('MusicXML — barres de reprise', () => {

  it('lit |: et :| et les joue', () => {
    const xml = partwise(
      mesureXml(1, ATTRS_DEPART, noires('C', 4, 4))
      + mesureXml(2, OUVRE, noires('D', 4, 4))
      + mesureXml(3, '', noires('E', 4, 4) + FERME)
      + mesureXml(4, '', noires('F', 4, 4)));
    const { partition: p, rapport } = depuisMusicXml(xml);
    expect(p.mesures[1].reprise).toEqual({ ouvre: true });
    expect(p.mesures[2].reprise).toEqual({ ferme: true });
    expect(suite(p)).toEqual([1, 2, 3, 2, 3, 4]);
    expect(rapport).not.toContain('reprises');
  });

  it('lit les fins alternatives et les étend sur toutes leurs mesures', () => {
    const v1 = '<barline location="left"><ending number="1" type="start"/></barline>';
    const v1fin = '<barline location="right"><bar-style>light-heavy</bar-style>'
      + '<ending number="1" type="stop"/><repeat direction="backward"/></barline>';
    const v2 = '<barline location="left"><ending number="2" type="start"/></barline>';
    const xml = partwise(
      mesureXml(1, ATTRS_DEPART + OUVRE, noires('C', 4, 4))
      + mesureXml(2, '', noires('D', 4, 4))
      + mesureXml(3, v1, noires('E', 4, 4))
      + mesureXml(4, '', noires('F', 4, 4) + v1fin)
      + mesureXml(5, v2, noires('G', 4, 4))
      + mesureXml(6, '', noires('A', 4, 4)));
    const p = depuisMusicXml(xml).partition;
    expect(p.mesures[2].volta).toEqual({ numeros: [1], debut: true });
    expect(p.mesures[3].volta).toEqual({ numeros: [1], fin: true });
    expect(suite(p)).toEqual([1, 2, 3, 4, 1, 2, 5, 6]);
  });

  it('conserve reprises et volte dans un aller-retour', () => {
    const v1 = '<barline location="left"><ending number="1" type="start"/></barline>';
    const v1fin = '<barline location="right"><ending number="1" type="stop"/>'
      + '<repeat direction="backward"/></barline>';
    const v2 = '<barline location="left"><ending number="2" type="start"/></barline>';
    const xml = partwise(
      mesureXml(1, ATTRS_DEPART + OUVRE, noires('C', 4, 4))
      + mesureXml(2, v1, noires('D', 4, 4) + v1fin)
      + mesureXml(3, v2, noires('E', 4, 4)));
    const avant = depuisMusicXml(xml).partition;
    const apres = allerRetour(avant);
    expect(partitionValide(apres)).toBe(true);
    expect(apres.mesures.map(m => m.reprise ?? null)).toEqual(avant.mesures.map(m => m.reprise ?? null));
    expect(apres.mesures.map(m => m.volta ?? null)).toEqual(avant.mesures.map(m => m.volta ?? null));
    expect(suite(apres)).toEqual(suite(avant));
    expect(notesJouees(apres).map(n => [n.midi, n.debut]))
      .toEqual(notesJouees(avant).map(n => [n.midi, n.debut]));
  });

  it('lit et réécrit le nombre de passages', () => {
    const xml = partwise(
      mesureXml(1, ATTRS_DEPART + OUVRE, noires('C', 4, 4))
      + mesureXml(2, '', noires('D', 4, 4)
        + '<barline location="right"><repeat direction="backward" times="3"/></barline>')
      + mesureXml(3, '', noires('E', 4, 4)));
    const p = depuisMusicXml(xml).partition;
    expect(p.mesures[1].reprise?.fois).toBe(3);
    expect(suite(p)).toEqual([1, 2, 1, 2, 1, 2, 3]);
    expect(versMusicXml(p)).toContain('times="3"');
  });

  it('signale les renvois écrits, qui eux ne sont pas repris', () => {
    const xml = partwise(
      mesureXml(1, ATTRS_DEPART, noires('C', 4, 4))
      + mesureXml(2, '', noires('D', 4, 4)
        + '<direction placement="above"><direction-type><words>D.C. al Fine</words>'
        + '</direction-type></direction>'));
    expect(depuisMusicXml(xml).rapport).toContain('sautsTexte');
  });
});
