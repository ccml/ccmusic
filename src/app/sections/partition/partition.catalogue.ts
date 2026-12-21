/**
 * Catalogue fourni : les partitions livrées avec le site, gravées à partir du modèle interne
 * (aucune édition tierce n'est reprise). Les œuvres citées sont dans le domaine public ;
 * les accompagnements de main gauche des morceaux de niveau 1 sont des arrangements
 * d'apprentissage, pas des citations.
 *
 * Le reste du catalogue (voir doc projet `claude/section-partition-catalogue.md`) se saisit
 * dans la page ou s'importe en MusicXML : rien ici n'est écrit de mémoire.
 */

import {
  Alt, Chiffrage, Evenement, Figure, Lettre, Mesure, Mode, NumVoix, Partition, Tonalite,
  mesureVide, nouvelId, trier, voixDe
} from './partition.modele';

interface Entree {
  cle: string;
  titre: string;
  auteur: string;
  niveau: number;
  tempo: number;
  tonalite: Tonalite;
  chiffrage: Chiffrage;
  /** Une ligne par mesure : main droite, main gauche, doigtés de la main droite. */
  mesures: { d: string; g?: string; doigtes?: string }[];
}

/**
 * Notation compacte d'une voix : `E4:noire`, `E4:noire.` (pointée), `_:blanche` (silence),
 * `C3+G3:ronde` (accord plaqué), `C5:croche*3` (triolet de croches), `E4:blanche~` (liée à la suivante).
 */
function evenements(texte: string, voix: NumVoix): Evenement[] {
  const res: Evenement[] = [];
  for (const jeton of texte.split(/\s+/).filter(Boolean)) {
    const [hauteurs, duree] = jeton.split(':');
    const [fig, nolet] = duree.replace('~', '').split('*');
    const points = (fig.match(/\./g)?.length ?? 0) as 0 | 1 | 2;
    const figure = fig.replace(/\./g, '') as Figure;
    const e: Evenement = {
      id: nouvelId(),
      hauteurs: hauteurs === '_' ? [] : trier(hauteurs.split('+').map(hauteur)),
      figure,
      points,
      voix
    };
    if (nolet) e.nolet = { n: Number(nolet), dans: Number(nolet) === 3 ? 2 : Number(nolet) - 1 };
    if (duree.includes('~')) e.liee = true;
    res.push(e);
  }
  return res;
}

function hauteur(t: string): { lettre: Lettre; alt: Alt; octave: number } {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(t);
  if (!m) throw new Error(`hauteur illisible : ${t}`);
  return { lettre: m[1] as Lettre, alt: (m[2] || null) as Alt, octave: Number(m[3]) };
}

function construire(e: Entree): Partition {
  const mesures: Mesure[] = e.mesures.map(src => {
    const m = mesureVide();
    voixDe(m, 'droite', 1).evenements = evenements(src.d, 1);
    if (src.g) voixDe(m, 'gauche', 1).evenements = evenements(src.g, 1);
    if (src.doigtes) {
      const d = src.doigtes.split(/\s+/).filter(Boolean);
      voixDe(m, 'droite', 1).evenements.forEach((ev, i) => {
        if (d[i] && d[i] !== '-') ev.doigte = Number(d[i]);
      });
    }
    return m;
  });
  return {
    id: `catalogue-${e.cle}`,
    titre: e.titre,
    auteur: e.auteur,
    tonalite: e.tonalite,
    chiffrage: e.chiffrage,
    tempo: e.tempo,
    niveau: e.niveau,
    mesures,
    maj: 0,
    version: 2
  };
}

const ton = (tonique: Lettre, alt: Alt, mode: Mode): Tonalite => ({ tonique, alt, mode });

const ENTREES: Entree[] = [
  {
    cle: 'hymne-a-la-joie',
    titre: 'Hymne à la joie',
    auteur: 'Beethoven',
    niveau: 1,
    tempo: 92,
    tonalite: ton('C', null, 'majeur'),
    chiffrage: { num: 4, den: 4 },
    mesures: [
      { d: 'E4:noire E4:noire F4:noire G4:noire', g: 'C3+G3:ronde', doigtes: '3 3 4 5' },
      { d: 'G4:noire F4:noire E4:noire D4:noire', g: 'C3+G3:ronde', doigtes: '5 4 3 2' },
      { d: 'C4:noire C4:noire D4:noire E4:noire', g: 'C3+G3:ronde', doigtes: '1 1 2 3' },
      { d: 'E4:noire. D4:croche D4:blanche', g: 'G2+D3:ronde', doigtes: '3 2 2' },
      { d: 'E4:noire E4:noire F4:noire G4:noire', g: 'C3+G3:ronde', doigtes: '3 3 4 5' },
      { d: 'G4:noire F4:noire E4:noire D4:noire', g: 'C3+G3:ronde', doigtes: '5 4 3 2' },
      { d: 'C4:noire C4:noire D4:noire E4:noire', g: 'C3+G3:ronde', doigtes: '1 1 2 3' },
      { d: 'D4:noire. C4:croche C4:blanche', g: 'C3+G3:ronde', doigtes: '2 1 1' }
    ]
  },
  {
    cle: 'au-clair-de-la-lune',
    titre: 'Au clair de la lune',
    auteur: 'Traditionnel français',
    niveau: 1,
    tempo: 84,
    tonalite: ton('C', null, 'majeur'),
    chiffrage: { num: 4, den: 4 },
    mesures: [
      { d: 'C4:noire C4:noire C4:noire D4:noire', g: 'C3+G3:ronde', doigtes: '1 1 1 2' },
      { d: 'E4:blanche D4:blanche', g: 'C3+G3:ronde', doigtes: '3 2' },
      { d: 'C4:noire E4:noire D4:noire D4:noire', g: 'G2+D3:ronde', doigtes: '1 3 2 2' },
      { d: 'C4:ronde', g: 'C3+G3:ronde', doigtes: '1' },
      { d: 'C4:noire C4:noire C4:noire D4:noire', g: 'C3+G3:ronde', doigtes: '1 1 1 2' },
      { d: 'E4:blanche D4:blanche', g: 'C3+G3:ronde', doigtes: '3 2' },
      { d: 'C4:noire E4:noire D4:noire D4:noire', g: 'G2+D3:ronde', doigtes: '1 3 2 2' },
      { d: 'C4:ronde', g: 'C3+G3:ronde', doigtes: '1' }
    ]
  },
  {
    cle: 'frere-jacques',
    titre: 'Frère Jacques',
    auteur: 'Traditionnel',
    niveau: 1,
    tempo: 100,
    tonalite: ton('C', null, 'majeur'),
    chiffrage: { num: 4, den: 4 },
    mesures: [
      { d: 'C4:noire D4:noire E4:noire C4:noire', g: 'C3+G3:ronde', doigtes: '1 2 3 1' },
      { d: 'C4:noire D4:noire E4:noire C4:noire', g: 'C3+G3:ronde', doigtes: '1 2 3 1' },
      { d: 'E4:noire F4:noire G4:blanche', g: 'C3+G3:ronde', doigtes: '3 4 5' },
      { d: 'E4:noire F4:noire G4:blanche', g: 'C3+G3:ronde', doigtes: '3 4 5' },
      { d: 'G4:croche A4:croche G4:croche F4:croche E4:noire C4:noire', g: 'C3+G3:ronde', doigtes: '5 - 5 4 3 1' },
      { d: 'G4:croche A4:croche G4:croche F4:croche E4:noire C4:noire', g: 'C3+G3:ronde', doigtes: '5 - 5 4 3 1' },
      { d: 'C4:noire G3:noire C4:blanche', g: 'G2+D3:ronde', doigtes: '1 - 1' },
      { d: 'C4:noire G3:noire C4:blanche', g: 'C3+G3:ronde', doigtes: '1 - 1' }
    ]
  },
  {
    // Exemple de gravure, pas une citation : armure de quatre dièses, triolets ligaturés
    // et deux voix sur la portée de sol (voir `.plan/partition/mecanismes.png`).
    cle: 'mecanismes',
    titre: 'Mécanismes — armure, triolets, deux voix',
    auteur: 'Exemple de gravure',
    niveau: 5,
    tempo: 54,
    tonalite: ton('C', '#', 'mineur'),
    chiffrage: { num: 4, den: 4 },
    mesures: [
      {
        d: 'C4:croche*3 E4:croche*3 G4:croche*3 C4:croche*3 E4:croche*3 G4:croche*3 C4:croche*3 E4:croche*3 '
          + 'G4:croche*3 C4:croche*3 E4:croche*3 G4:croche*3',
        g: 'C2+C3:ronde'
      },
      {
        d: 'C4:croche*3 E4:croche*3 A4:croche*3 C4:croche*3 E4:croche*3 A4:croche*3 C4:croche*3 E4:croche*3 '
          + 'A4:croche*3 C4:croche*3 E4:croche*3 A4:croche*3',
        g: 'A1+A2:ronde'
      }
    ]
  }
];

/** Mélodie tenue de la main droite : voix 1, au-dessus de l'arpège en triolets (voix 2). */
const MELODIE_MECANISMES = ['G4:noire. G4:croche A4:blanche', 'A4:noire. A4:croche A4:blanche'];

export const CATALOGUE: Partition[] = ENTREES.map(e => {
  const p = construire(e);
  if (e.cle === 'mecanismes') {
    MELODIE_MECANISMES.forEach((src, i) => {
      const arpege = voixDe(p.mesures[i], 'droite', 1).evenements.map(ev => ({ ...ev, voix: 2 as const }));
      voixDe(p.mesures[i], 'droite', 2).evenements = arpege;
      voixDe(p.mesures[i], 'droite', 1).evenements = evenements(src, 1);
    });
  }
  return p;
});

export function partitionDuCatalogue(id: string): Partition | undefined {
  return CATALOGUE.find(p => p.id === id);
}
