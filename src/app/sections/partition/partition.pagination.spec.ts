import { Evenement, Partition, nouvelId, nouvellePartition, voixDe } from './partition.modele';
import { graver } from './partition.gravure';
import { ECHELLE_CIBLE, MARGE_MM, PAPIERS, paginer } from './partition.pagination';

function note(lettre: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B', octave: number,
  figure: Evenement['figure'] = 'noire', extra: Partial<Evenement> = {}): Evenement {
  return { id: nouvelId(), hauteurs: [{ lettre, alt: null, octave }], figure, points: 0, voix: 1, ...extra };
}

function remplir(nbMesures: number): Partition {
  const p = nouvellePartition('essai', nbMesures);
  p.mesures.forEach(m => {
    voixDe(m, 'droite', 1).evenements = [
      note('G', 4, 'noire', { doigte: 1 }), note('A', 4, 'noire', { doigte: 2 }),
      note('B', 4, 'noire', { doigte: 3 }), note('C', 5, 'noire', { doigte: 4 })
    ];
    voixDe(m, 'gauche', 1).evenements = [note('C', 3, 'ronde')];
  });
  return p;
}

describe('partition.pagination', () => {

  it('tient une édition courante sur de l\'A4 : 4 mesures par système, 6 systèmes par page', () => {
    const i = paginer(remplir(24));
    expect(i.mesuresParSysteme).toBe(4);
    expect(i.systemesParPage).toEqual([6, 6]);
    expect(i.pages.length).toBe(1);
    // Rastral 4 : une portée entre 6 et 7 mm, comme une partition imprimée.
    expect(i.rastral).toBeGreaterThan(6);
    expect(i.rastral).toBeLessThan(7);
    expect(Math.abs(i.echelle - ECHELLE_CIBLE)).toBeLessThan(0.01);
  });

  it('remplit exactement la largeur utile du papier', () => {
    const i = paginer(remplir(8));
    const largeurGravee = i.feuille.largeur - 2 * i.marge;
    expect(largeurGravee * i.echelle).toBeCloseTo(PAPIERS.a4.largeur - 2 * MARGE_MM, 6);
  });

  it('répartit tous les systèmes, une fois chacun et dans l\'ordre', () => {
    const p = remplir(100);
    const i = paginer(p);
    const vus: number[] = [];
    i.pages.forEach(pg => pg.gravure.systemes.forEach(s => vus.push(s.premiere)));
    const attendus = graver(p, { mesuresParSysteme: i.mesuresParSysteme }).systemes.map(s => s.premiere);
    expect(vus).toEqual(attendus);
    expect(i.pages.length).toBe(Math.ceil(attendus.length / 6));
  });

  it('ne perd et ne duplique aucune primitive', () => {
    const p = remplir(100);
    const i = paginer(p);
    const total = i.pages.reduce((t, pg) => t + pg.gravure.primitives.length, 0);
    expect(total).toBe(graver(p, { mesuresParSysteme: i.mesuresParSysteme }).primitives.length);
  });

  it('pose le premier système de chaque page au même endroit, sous l\'en-tête', () => {
    const i = paginer(remplir(60));
    const y = i.pages.map(pg => pg.gravure.systemes[0].y + pg.dy);
    // La première page porte le bloc de titre, donc commence plus bas ; les suivantes s'alignent.
    expect(y[0]).toBeGreaterThan(y[1]);
    expect(new Set(y.slice(1)).size).toBe(1);
    // Rien ne dépasse de la feuille.
    i.pages.forEach(pg => {
      const dernier = pg.gravure.systemes[pg.gravure.systemes.length - 1];
      expect(dernier.y + dernier.hauteur + pg.dy).toBeLessThan(i.feuille.hauteur - i.marge);
    });
  });

  it('numérote les mesures de chaque page', () => {
    const i = paginer(remplir(50));
    expect(i.pages[0].premiereMesure).toBe(1);
    expect(i.pages[0].derniereMesure).toBe(24);
    expect(i.pages[1].premiereMesure).toBe(25);
    expect(i.pages[i.pages.length - 1].derniereMesure).toBe(50);
  });

  it('met plus de mesures par système en paysage, et moins de systèmes par page', () => {
    const portrait = paginer(remplir(40));
    const paysage = paginer(remplir(40), { orientation: 'paysage' });
    expect(paysage.mesuresParSysteme).toBeGreaterThan(portrait.mesuresParSysteme);
    expect(paysage.systemesParPage[0]).toBeLessThan(portrait.systemesParPage[0]);
    expect(paysage.feuille.largeur * paysage.echelle).toBeCloseTo(PAPIERS.a4.hauteur, 6);
  });

  it('grave les aides demandées, pas celles de l\'écran', () => {
    const avec = paginer(remplir(4), { doigtes: true });
    const sans = paginer(remplir(4), { doigtes: false });
    const doigtes = (i: ReturnType<typeof paginer>) =>
      i.pages[0].gravure.primitives.filter(x => x.c === 'doigte').length;
    expect(doigtes(avec)).toBeGreaterThan(0);
    expect(doigtes(sans)).toBe(0);
  });

  it('tient une partition d\'une seule mesure sur une page', () => {
    const i = paginer(remplir(1));
    expect(i.pages.length).toBe(1);
    expect(i.pages[0].gravure.systemes.length).toBe(1);
  });
});
