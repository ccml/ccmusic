import {
  Evenement, Partition, Tonalite, Voix, armureEn, changementVisible, decalageLevee,
  nouvelId, nouvellePartition, voixDe
} from './partition.modele';
import { INTERLIGNE, LARGEUR_TETE, graver, grouper, ticSousPointeur, xDuTic, xGrille } from './partition.gravure';

function note(lettre: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B', octave: number,
  figure: Evenement['figure'] = 'noire', extra: Partial<Evenement> = {}): Evenement {
  return { id: nouvelId(), hauteurs: [{ lettre, alt: null, octave }], figure, points: 0, voix: 1, ...extra };
}

describe('partition.gravure', () => {

  it('grave l\'armure après la clé, à la hauteur des notes altérées', () => {
    const p = nouvellePartition('sol majeur', 1);
    p.tonalite = { tonique: 'G', alt: null, mode: 'majeur' };
    const g = graver(p);
    const dieses = g.primitives.filter(x => x.k === 'texte' && x.t === '♯');
    expect(dieses.length).toBe(2); // un dièse par portée
    const portee = g.zones.find(z => z.main === 'droite')!;
    // Fa dièse en clé de sol : sur la ligne du haut de la portée.
    const enCleDeSol = dieses.filter(d => d.k === 'texte' && Math.abs(d.y - 5 - portee.yHaut) < 0.001);
    expect(enCleDeSol.length).toBe(1);
  });

  it('place les notes d\'un degré par demi-interligne', () => {
    const p = nouvellePartition('gamme', 1);
    voixDe(p.mesures[0], 'droite', 1).evenements = [note('C', 4), note('D', 4), note('E', 4), note('F', 4)];
    const g = graver(p);
    const ys = g.notes.map(n => n.y);
    expect(ys[0] - ys[1]).toBe(INTERLIGNE / 2);
    expect(ys[0] - ys[3]).toBe(INTERLIGNE * 1.5);
    expect(g.notes.map(n => n.x)).toEqual([...g.notes.map(n => n.x)].sort((a, b) => a - b));
  });

  it('ligature les croches d\'un même temps et sépare les temps', () => {
    const v: Voix = {
      main: 'droite', numero: 1,
      evenements: Array.from({ length: 8 }, () => note('B', 4, 'croche'))
    };
    const groupes = grouper(v, { num: 4, den: 4 });
    expect(groupes.length).toBe(4);
    expect(groupes.every(g => g.indices.length === 2)).toBe(true);
  });

  it('fait d\'un triolet un groupe à lui seul, avec son chiffre', () => {
    const v: Voix = {
      main: 'droite', numero: 1,
      evenements: [
        ...Array.from({ length: 3 }, () => note('C', 5, 'croche', { nolet: { n: 3, dans: 2 } })),
        note('D', 5, 'croche'), note('E', 5, 'croche')
      ]
    };
    const groupes = grouper(v, { num: 4, den: 4 });
    expect(groupes[0].indices.length).toBe(3);
    expect(groupes[0].nolet).toEqual({ n: 3, dans: 2 });
    expect(groupes[1].nolet).toBeUndefined();
  });

  it('oppose les hampes des deux voix d\'une même portée', () => {
    const p = nouvellePartition('deux voix', 1);
    voixDe(p.mesures[0], 'droite', 1).evenements = [note('G', 5, 'ronde')];
    voixDe(p.mesures[0], 'droite', 2).evenements = [note('E', 4, 'blanche', { voix: 2 }), note('G', 4, 'blanche', { voix: 2 })];
    const g = graver(p);
    const hampes = g.primitives.filter(x => x.k === 'ligne' && x.c === 'hampe');
    // La voix 2 (blanches) a deux hampes, dirigées vers le bas : y2 > y1.
    expect(hampes.length).toBe(2);
    expect(hampes.every(h => h.k === 'ligne' && h.y2 > h.y1)).toBe(true);
  });

  it('empile les têtes d\'un accord sur une seule hampe', () => {
    const p = nouvellePartition('accord', 1);
    voixDe(p.mesures[0], 'droite', 1).evenements = [note('C', 4, 'blanche', {
      hauteurs: [{ lettre: 'C', alt: null, octave: 4 }, { lettre: 'E', alt: null, octave: 4 },
        { lettre: 'G', alt: null, octave: 4 }]
    })];
    const g = graver(p);
    expect(g.notes.length).toBe(3);
    expect(g.primitives.filter(x => x.k === 'ligne' && x.c === 'hampe').length).toBe(1);
    // Les trois têtes sont sur le même axe : aucune seconde à décaler.
    expect(new Set(g.notes.map(n => n.x)).size).toBe(1);
  });

  it('décale la seconde d\'un accord de l\'autre côté de la hampe', () => {
    const p = nouvellePartition('seconde', 1);
    voixDe(p.mesures[0], 'droite', 1).evenements = [note('C', 4, 'blanche', {
      hauteurs: [{ lettre: 'C', alt: null, octave: 4 }, { lettre: 'D', alt: null, octave: 4 }]
    })];
    const g = graver(p);
    expect(new Set(g.notes.map(n => n.x)).size).toBe(2);
    expect(Math.abs(g.notes[0].x - g.notes[1].x)).toBeCloseTo(LARGEUR_TETE, 3);
  });

  it('trace une liaison de prolongation entre deux notes de même hauteur', () => {
    const p = nouvellePartition('liaison', 2);
    voixDe(p.mesures[0], 'droite', 1).evenements = [note('B', 4, 'ronde', { liee: true })];
    voixDe(p.mesures[1], 'droite', 1).evenements = [note('B', 4, 'ronde')];
    const g = graver(p);
    expect(g.primitives.filter(x => x.c === 'liaison').length).toBe(1);
  });

  it('met la ligature en pente quand le groupe monte', () => {
    const p = nouvellePartition('pente', 1);
    voixDe(p.mesures[0], 'droite', 1).evenements = [
      note('C', 4, 'croche'), note('A', 4, 'croche'),
      note('C', 5, 'croche'), note('E', 5, 'croche'),
      note('C', 4, 'noire'), note('C', 4, 'noire')
    ];
    const g = graver(p);
    const ligatures = g.primitives.filter(x => x.k === 'chemin' && x.c === 'ligature');
    expect(ligatures.length).toBeGreaterThan(0);
    const d = (ligatures[0] as { d: string }).d;
    const [, y1, , y2] = /M \S+ (\S+) L (\S+) (\S+)/.exec(d)!;
    expect(Number(y1)).not.toBe(Number(y2)); // barre inclinée
  });

  it('referme un groupe de triolets après trois notes, même en 2/2', () => {
    const v: Voix = {
      main: 'droite', numero: 1,
      evenements: Array.from({ length: 6 }, () => note('C', 5, 'croche', { nolet: { n: 3, dans: 2 } }))
    };
    const groupes = grouper(v, { num: 2, den: 2 });
    expect(groupes.map(g => g.indices.length)).toEqual([3, 3]);
  });

  it('passe la ligature entre les portées quand un groupe les enjambe', () => {
    const p = nouvellePartition('coudée', 1);
    voixDe(p.mesures[0], 'droite', 1).evenements = [
      note('G', 3, 'croche', { nolet: { n: 3, dans: 2 }, portee: 'gauche' }),
      note('C', 4, 'croche', { nolet: { n: 3, dans: 2 } }),
      note('E', 4, 'croche', { nolet: { n: 3, dans: 2 } }),
      note('C', 4, 'blanche'), note('C', 4, 'noire', { cache: true, hauteurs: [] })
    ];
    const g = graver(p);
    const zones = g.zones.filter(z => z.mesure === 0);
    const basSol = zones.find(z => z.main === 'droite')!.yHaut + 40;
    const hautFa = zones.find(z => z.main === 'gauche')!.yHaut;
    const ligature = g.primitives.find(x => x.k === 'chemin' && x.c === 'ligature') as { d: string };
    const y = Number(/M \S+ (\S+)/.exec(ligature.d)![1]);
    expect(y > basSol && y < hautFa).toBe(true);
    // La tête descendue est dessinée sur la portée de fa, et le silence caché ne se voit pas.
    expect(g.notes.find(n => n.rang === 3 * 7 + 4)!.main).toBe('gauche');
    expect(g.primitives.filter(x => x.c === 'silence').length).toBe(0);
  });

  it('ajoute les lignes supplémentaires sous le do central', () => {
    const p = nouvellePartition('do central', 1);
    voixDe(p.mesures[0], 'droite', 1).evenements = [note('C', 4, 'ronde')];
    const g = graver(p);
    expect(g.primitives.filter(x => x.c === 'supplementaire').length).toBe(1);
  });

  it('pose les altérations à gauche des têtes, même celle qu\'une seconde décale', () => {
    const p = nouvellePartition('seconde altérée', 1);
    const accord = note('C', 4, 'noire');
    accord.hauteurs = [{ lettre: 'C', alt: '#', octave: 4 }, { lettre: 'D', alt: '#', octave: 4 }];
    voixDe(p.mesures[0], 'droite', 1).evenements = [accord];
    const g = graver(p);
    const dieses = g.primitives.filter(x => x.k === 'texte' && x.t === '♯') as { x: number }[];
    expect(dieses.length).toBe(2);
    // Une seconde décale une tête d'une largeur de tête : aucune altération ne doit l'atteindre.
    const gaucheDesTetes = Math.min(...g.notes.map(n => n.x)) - LARGEUR_TETE / 2;
    expect(Math.max(...dieses.map(d => d.x))).toBeLessThanOrEqual(gaucheDesTetes);
    // Deux dièses voisins verticalement : deux colonnes distinctes.
    expect(dieses[0].x).not.toBe(dieses[1].x);
  });

  it('range dans la même colonne deux altérations qui ne se chevauchent pas', () => {
    const p = nouvellePartition('octave altérée', 1);
    const accord = note('C', 4, 'noire');
    accord.hauteurs = [{ lettre: 'C', alt: '#', octave: 4 }, { lettre: 'C', alt: '#', octave: 5 }];
    voixDe(p.mesures[0], 'droite', 1).evenements = [accord];
    const g = graver(p);
    const dieses = g.primitives.filter(x => x.k === 'texte' && x.t === '♯') as { x: number }[];
    expect(dieses.length).toBe(2);
    expect(dieses[0].x).toBe(dieses[1].x);
  });
});

// Une anacrouse se lit comme un élan vers le premier temps fort : ses notes s'appuient
// contre la barre, le vide est devant elles. La mesure reste pleine largeur ; seul le
// placement change.
describe('partition.gravure — levée', () => {

  /** Deux mesures en 4/4 dont la première ne porte qu'une noire. */
  function avecLevee() {
    const p = nouvellePartition('levée', 2);
    voixDe(p.mesures[0], 'droite', 1).evenements = [note('G', 4)];
    voixDe(p.mesures[1], 'droite', 1).evenements = [note('C', 5, 'ronde')];
    return p;
  }

  const zoneDe = (g: ReturnType<typeof graver>, mesure: number) =>
    g.zones.find(z => z.mesure === mesure && z.main === 'droite')!;

  it('pousse la levée contre la barre, sans toucher aux mesures suivantes', () => {
    const p = avecLevee();
    const decalage = decalageLevee(p);
    expect(decalage).toBe(72); // une mesure de 4/4 (96 tics) moins une noire (24)

    const avec = graver(p, { decalageLevee: decalage });
    const sans = graver(p, {});
    const z = zoneDe(avec, 0);

    const premiere = avec.notes.filter(n => n.mesure === 0)[0];
    expect(Math.round(premiere.x)).toBe(Math.round(z.xContenu + z.wContenu * 0.75));
    expect(Math.round(sans.notes.filter(n => n.mesure === 0)[0].x)).toBe(Math.round(z.xContenu));

    const x1 = (g: ReturnType<typeof graver>) => g.notes.filter(n => n.mesure === 1).map(n => Math.round(n.x));
    expect(x1(avec)).toEqual(x1(sans));
  });

  it('fait correspondre le clic et la date d\'attaque dans la levée', () => {
    const p = avecLevee();
    const g = graver(p, { decalageLevee: decalageLevee(p) });
    const z = zoneDe(g, 0);
    // Aller-retour x ↔ tic : sans cela, on écrirait à côté dans une levée.
    expect(ticSousPointeur(z, xDuTic(z, 0, p.chiffrage), p.chiffrage, 1)).toBe(0);
    // Un clic avant le début de la levée ne peut pas donner un tic négatif.
    expect(ticSousPointeur(z, z.xContenu, p.chiffrage, 1)).toBe(0);
  });

  it('n\'affiche pas les divisions qui tomberaient après la barre', () => {
    const p = avecLevee();
    const g = graver(p, { decalageLevee: decalageLevee(p) });
    const fin = zoneDe(g, 0).xContenu + zoneDe(g, 0).wContenu;
    const traits = xGrille(zoneDe(g, 0), p.chiffrage, 1);
    expect(traits.every(x => x <= fin + 0.5)).toBe(true);
    expect(traits.length).toBeLessThan(xGrille(zoneDe(g, 1), p.chiffrage, 1).length);
  });

  it('ne décale rien quand il n\'y a pas de levée', () => {
    const p = nouvellePartition('plein', 2);
    expect(decalageLevee(p)).toBe(0);
    expect(graver(p, { decalageLevee: 0 }).zones[0].decalageTic).toBe(0);
  });
});


// ---------------------------------------------------------------- Changements en cours de morceau

const DIESE = '♯', BEMOL = '♭', BECARRE = '♮', CLE_SOL = '\u{1D11E}';
const ton = (tonique: Tonalite['tonique'], alt: Tonalite['alt'] = null,
  mode: Tonalite['mode'] = 'majeur'): Tonalite => ({ tonique, alt, mode });

function remplie(nb: number): Partition {
  const p = nouvellePartition('essai', nb);
  p.mesures.forEach(m => {
    voixDe(m, 'droite', 1).evenements = [note('C', 4), note('D', 4), note('E', 4), note('F', 4)];
    voixDe(m, 'gauche', 1).evenements = [note('C', 3), note('G', 2), note('C', 3), note('G', 2)];
  });
  return p;
}

/** Glyphes gravés dans un rectangle (un bloc de changement, une tête de système). */
function glyphes(g: ReturnType<typeof graver>, x0: number, x1: number, y0: number, y1: number): string[] {
  return g.primitives
    .filter(x => x.k === 'texte' && (x.c === 'glyphe' || x.c === 'chiffrage')
      && x.x >= x0 && x.x < x1 && x.y > y0 && x.y < y1)
    .map(x => (x as Extract<typeof x, { k: 'texte' }>).t);
}

/** Systèmes tels que la gravure les a réellement découpés — à lire, pas à deviner. */
function systemes(g: ReturnType<typeof graver>): { yHaut: number; zones: typeof g.zones }[] {
  const parY = new Map<number, typeof g.zones>();
  for (const z of g.zones.filter(x => x.main === 'droite')) {
    parY.set(z.yHaut, [...(parY.get(z.yHaut) ?? []), z]);
  }
  return [...parY.entries()].sort((a, b) => a[0] - b[0])
    .map(([yHaut, zones]) => ({ yHaut, zones: [...zones].sort((a, b) => a.x - b.x) }));
}

describe('partition.gravure — changements en cours de morceau', () => {

  it('grave la nouvelle armure au début de la mesure qui change', () => {
    const p = remplie(6);
    p.mesures[2].attributs = { tonalite: ton('A') };          // trois dièses
    const g = graver(p);
    const z = g.zones.find(x => x.mesure === 2 && x.main === 'droite')!;
    const bloc = glyphes(g, z.x, z.xContenu, z.yHaut - 30, z.yHaut + 80);
    expect(bloc.filter(t => t === DIESE).length).toBe(3);
    expect(bloc.filter(t => t === BECARRE).length).toBe(0);   // do majeur n'avait rien à annuler
  });

  it('écrit les bécarres d\'annulation avant la nouvelle armure', () => {
    const p = remplie(6);
    p.tonalite = ton('E', 'b');                                // trois bémols
    p.mesures[2].attributs = { tonalite: ton('G') };           // un dièse
    const g = graver(p);
    const z = g.zones.find(x => x.mesure === 2 && x.main === 'droite')!;
    const bloc = glyphes(g, z.x, z.xContenu, z.yHaut - 30, z.yHaut + 80);
    expect(bloc.filter(t => t === BECARRE).length).toBe(3);
    expect(bloc.filter(t => t === DIESE).length).toBe(1);
    expect(bloc.lastIndexOf(BECARRE)).toBeLessThan(bloc.indexOf(DIESE));
    expect(bloc.filter(t => t === BEMOL).length).toBe(0);
  });

  it('change la clé d\'une seule portée, et la grave plus petite qu\'en tête de système', () => {
    const p = remplie(6);
    p.mesures[2].attributs = { cles: { gauche: 'sol' } };
    const g = graver(p);
    const zg = g.zones.find(x => x.mesure === 2 && x.main === 'gauche')!;
    const zd = g.zones.find(x => x.mesure === 2 && x.main === 'droite')!;
    expect(glyphes(g, zg.x, zg.xContenu, zg.yHaut - 40, zg.yHaut + 90)).toEqual([CLE_SOL]);
    expect(glyphes(g, zd.x, zd.xContenu, zd.yHaut - 40, zd.yHaut + 90)).toEqual([]);

    const tete = g.primitives.find(x => x.k === 'texte' && x.t === CLE_SOL && x.x < 60);
    const chg = g.primitives.find(x => x.k === 'texte' && x.t === CLE_SOL && x.x >= zg.x && x.x < zg.xContenu);
    expect(chg).toBeDefined();
    if (chg?.k === 'texte' && tete?.k === 'texte') {
      expect(chg.taille).toBeLessThan(tete.taille);
      // C'est le cadre d'encre, et non la taille demandée, qui fixe la taille finale du glyphe.
      expect(chg.cadre!.bas - chg.cadre!.haut).toBeLessThan(tete.cadre!.bas - tete.cadre!.haut);
    }
  });

  it('place la note à la hauteur que lui donne la clé en vigueur', () => {
    const p = remplie(6);
    p.mesures.forEach(m => {
      voixDe(m, 'gauche', 1).evenements = [note('C', 4), note('C', 4), note('C', 4), note('C', 4)];
    });
    p.mesures[2].attributs = { cles: { gauche: 'sol' } };
    const g = graver(p);
    const y = (mesure: number, main: 'droite' | 'gauche') =>
      g.notes.find(n => n.mesure === mesure && n.main === main)!.y
      - g.zones.find(z => z.mesure === mesure && z.main === main)!.yHaut;
    expect(y(0, 'gauche')).not.toBe(y(2, 'gauche'));
    // Passée en clé de sol, la portée du bas place le do exactement comme celle du haut.
    expect(y(2, 'gauche')).toBe(y(2, 'droite'));
    expect(g.zones.find(z => z.mesure === 2 && z.main === 'gauche')!.rangHaut)
      .toBe(g.zones.find(z => z.mesure === 2 && z.main === 'droite')!.rangHaut);
  });

  it('rappelle en fin de ligne le changement qui ouvre le système suivant, et pas un autre', () => {
    const p = remplie(16);
    [ton('G'), ton('D'), ton('A'), ton('C'), ton('F')]
      .forEach((t, k) => { p.mesures[2 + k * 3].attributs = { tonalite: t }; });
    const g = graver(p);
    const sys = systemes(g);
    expect(sys.length).toBeGreaterThan(2);

    let enTete = 0;
    for (let k = 0; k + 1 < sys.length; k++) {
      const derniere = sys[k].zones[sys[k].zones.length - 1];
      const premiere = sys[k + 1].zones[0];
      const apres = glyphes(g, derniere.x + derniere.w, Infinity, sys[k].yHaut - 10, sys[k].yHaut + 50);
      if (changementVisible(p, premiere.mesure)) {
        enTete++;
        expect(apres.length, `fin du système ${k + 1}`).toBeGreaterThan(0);
        // La tête du système suivant porte l'armure complète, pas seulement ce qui change.
        const tete = glyphes(g, 0, premiere.x, sys[k + 1].yHaut - 10, sys[k + 1].yHaut + 50)
          .filter(t => t === DIESE || t === BEMOL);
        expect(tete.length).toBe(armureEn(p, premiere.mesure).lettres.length);
      } else {
        expect(apres, `fin du système ${k + 1}`).toEqual([]);
      }
    }
    expect(enTete).toBeGreaterThan(0);
  });

  it('garde les mesures dans le dessin, en les serrant plutôt qu\'en les renvoyant à la ligne', () => {
    const p = remplie(12);
    p.mesures[2].attributs = { tonalite: ton('C', '#') };        // sept dièses
    p.mesures[5].attributs = { chiffrage: { num: 3, den: 4 } };
    p.mesures[8].attributs = { cles: { gauche: 'sol' }, tonalite: ton('C') };
    for (let i = 5; i < 12; i++) {
      voixDe(p.mesures[i], 'droite', 1).evenements = [note('C', 4), note('D', 4), note('E', 4)];
      voixDe(p.mesures[i], 'gauche', 1).evenements = [note('C', 3), note('G', 2), note('C', 3)];
    }
    const g = graver(p);
    expect(g.zones.filter(z => z.x + z.w > g.largeur + 0.5)).toEqual([]);
    expect(g.zones.filter(z => z.wContenu < 60)).toEqual([]);
    // Le nombre de mesures par système ne baisse pas à cause d'un bloc de changement.
    expect(systemes(g)[0].zones.length).toBe(4);
    // Toutes les têtes restent dans la largeur utile de leur mesure.
    const hors = g.notes.filter(nt => {
      const z = g.zones.find(x => x.mesure === nt.mesure && x.main === nt.main)!;
      return nt.x < z.xContenu - 1 || nt.x > z.xContenu + z.wContenu + 1;
    });
    expect(hors).toEqual([]);
  });

  it('suit le chiffrage de la mesure pour placer les dates d\'attaque', () => {
    const p = remplie(4);
    p.mesures[2].attributs = { chiffrage: { num: 3, den: 4 } };
    voixDe(p.mesures[2], 'droite', 1).evenements = [note('C', 4), note('D', 4), note('E', 4)];
    voixDe(p.mesures[2], 'gauche', 1).evenements = [];
    const g = graver(p);
    const z = g.zones.find(x => x.mesure === 2 && x.main === 'droite')!;
    // Le deuxième temps d'un 3/4 tombe au tiers de la largeur utile, pas au quart.
    const notes = g.notes.filter(n => n.mesure === 2 && n.main === 'droite').sort((a, b) => a.x - b.x);
    expect((notes[1].x - z.xContenu) / z.wContenu).toBeCloseTo(1 / 3, 3);
  });
});


describe('partition.gravure — barres de reprise', () => {

  it('grave la barre |: au bord gauche de la mesure, et pousse sa musique', () => {
    const p = remplie(6);
    p.mesures[2].reprise = { ouvre: true };
    const g = graver(p);
    const z = g.zones.find(x => x.mesure === 2 && x.main === 'droite')!;
    const avant = g.zones.find(x => x.mesure === 1 && x.main === 'droite')!;
    const points = g.primitives.filter(x => x.k === 'point' && x.c === 'point-reprise'
      && x.x > z.x && x.x < z.xContenu && x.y > z.yHaut && x.y < z.yHaut + 40);
    expect(points.length).toBe(2);
    expect(g.primitives.some(x => x.k === 'ligne' && x.c === 'barre-reprise'
      && x.x1 > z.x && x.x1 < z.xContenu)).toBe(true);
    // Le bloc de reprise prend de la place : la musique commence plus loin du bord.
    expect(z.xContenu - z.x).toBeGreaterThan(avant.xContenu - avant.x);
  });

  it('grave la barre :| au bord droit, et garde les notes en deçà', () => {
    const p = remplie(6);
    p.mesures[2].reprise = { ferme: true };
    const g = graver(p);
    const z = g.zones.find(x => x.mesure === 2 && x.main === 'droite')!;
    const xBarre = z.x + z.w;
    const points = g.primitives.filter(x => x.k === 'point' && x.c === 'point-reprise'
      && x.x < xBarre && x.x > xBarre - 20 && x.y > z.yHaut && x.y < z.yHaut + 40);
    expect(points.length).toBe(2);
    // Les deux points sont de part et d'autre de la ligne médiane.
    expect(points.map(x => x.k === 'point' ? x.y - z.yHaut : 0).sort((a, b) => a - b))
      .toEqual([INTERLIGNE * 1.5, INTERLIGNE * 2.5]);
    // Aucune tête ne déborde sur la barre de reprise.
    const têtes = g.notes.filter(n => n.mesure === 2 && n.main === 'droite');
    expect(têtes.every(n => n.x <= z.xContenu + z.wContenu + 1)).toBe(true);
    expect(z.xContenu + z.wContenu).toBeLessThan(xBarre - 10);
  });

  it('grave un crochet de volta numéroté au-dessus du système', () => {
    const p = remplie(8);
    p.mesures[2].volta = { numeros: [1], debut: true, fin: true };
    p.mesures[3].volta = { numeros: [2], debut: true, fin: true };
    const g = graver(p);
    const crochets = g.primitives.filter(x => x.k === 'chemin' && x.c === 'volta');
    expect(crochets.length).toBe(2);
    const chiffres = g.primitives.filter(x => x.k === 'texte' && x.c === 'volta')
      .map(x => (x as Extract<typeof x, { k: 'texte' }>).t);
    expect(chiffres).toEqual(['1.', '2.']);
    // Le crochet passe au-dessus des numéros de mesure, sans les croiser.
    const yCrochet = Math.min(...g.primitives
      .filter(x => x.k === 'texte' && x.c === 'volta')
      .map(x => (x as Extract<typeof x, { k: 'texte' }>).y));
    const yNumero = Math.min(...g.primitives
      .filter(x => x.k === 'texte' && x.c === 'numero')
      .map(x => (x as Extract<typeof x, { k: 'texte' }>).y));
    expect(yCrochet).toBeLessThan(yNumero);
    // Et il reste dans le dessin.
    expect(yCrochet).toBeGreaterThan(0);
  });

  it('coupe un crochet de volta au saut de système sans le refermer', () => {
    const p = remplie(8);
    // 4 mesures par système : le crochet enjambe la frontière.
    p.mesures[3].volta = { numeros: [1], debut: true };
    p.mesures[4].volta = { numeros: [1], fin: true };
    const g = graver(p);
    const crochets = g.primitives.filter(x => x.k === 'chemin' && x.c === 'volta')
      .map(x => (x as Extract<typeof x, { k: 'chemin' }>).d);
    expect(crochets.length).toBe(2);
    // Le premier s'ouvre et ne se referme pas ; le second se referme sans s'ouvrir.
    expect(crochets[0].split('L').length - 1).toBe(2);
    expect(crochets[1].split('L').length - 1).toBe(2);
    // Un seul chiffre : le crochet ne se renumérote pas sur le système suivant.
    expect(g.primitives.filter(x => x.k === 'texte' && x.c === 'volta').length).toBe(1);
  });

  it('laisse de la place en haut du dessin pour les crochets', () => {
    const sans = graver(remplie(4));
    const avec = remplie(4);
    avec.mesures[1].volta = { numeros: [1], debut: true, fin: true };
    const g = graver(avec);
    // Le dessin grandit d'autant, et le crochet tient dedans.
    expect(g.hauteur).toBeGreaterThan(sans.hauteur);
    const yChiffre = Math.min(...g.primitives
      .filter(x => x.k === 'texte' && x.c === 'volta')
      .map(x => (x as Extract<typeof x, { k: 'texte' }>).y));
    expect(yChiffre).toBeGreaterThan(0);
    // Aucune coordonnée négative dans le tracé : le crochet ne sort pas par le haut.
    const traits = g.primitives.filter(x => x.k === 'chemin' && x.c === 'volta')
      .map(x => (x as Extract<typeof x, { k: 'chemin' }>).d);
    expect(traits.length).toBe(1);
    expect(traits[0]).not.toContain('-');
  });

  it('ne laisse pas une reprise déborder du dessin', () => {
    const p = remplie(12);
    for (let i = 0; i < 12; i += 3) p.mesures[i].reprise = { ouvre: true };
    for (let i = 2; i < 12; i += 3) p.mesures[i].reprise = { ferme: true };
    const g = graver(p);
    expect(g.zones.filter(z => z.x + z.w > g.largeur + 0.5)).toEqual([]);
    expect(g.zones.filter(z => z.wContenu < 60)).toEqual([]);
    const hors = g.notes.filter(nt => {
      const z = g.zones.find(x => x.mesure === nt.mesure && x.main === nt.main)!;
      return nt.x < z.xContenu - 1 || nt.x > z.xContenu + z.wContenu + 1;
    });
    expect(hors).toEqual([]);
  });

  it('remplace la double barre finale par la barre de reprise quand la dernière mesure ferme', () => {
    const p = remplie(4);
    p.mesures[3].reprise = { ferme: true };
    const g = graver(p);
    expect(g.primitives.some(x => x.c === 'barre-fin')).toBe(false);
    expect(g.primitives.some(x => x.c === 'barre-reprise')).toBe(true);
  });
});
