/**
 * Encodeur de QR code, écrit à la main — comme le zip de `mxl.ts`, et pour la même raison : le
 * besoin est étroit et une bibliothèque entière serait disproportionnée.
 *
 * Périmètre volontairement réduit à ce que le partage demande :
 *
 * - **mode alphanumérique seulement** (`0-9 A-Z espace $ % * + - . / :`), qui est exactement le jeu
 *   de caractères que produit `base45.ts`. C'est 11 bits par 2 caractères, là où le mode octet en
 *   prendrait 16 ;
 * - **versions 1 à 10**, soit 311 caractères au plus : un code d'appairage en fait ~107. Au-delà,
 *   le code devient trop dense pour être lu commodément d'un écran, et l'on préfère lever ;
 * - **correction M** (≈ 15 % de redondance), le compromis d'usage pour un code lu à l'écran.
 *
 * La sortie est une matrice de booléens : au composant de la dessiner (`versSvg` est fourni).
 *
 * Référence : ISO/IEC 18004. Les valeurs des tableaux ci-dessous en viennent (nombre de blocs,
 * mots de correction, centres des motifs d'alignement, et les mots de format et de version, déjà
 * encodés en BCH par la norme).
 */

/** Jeu de caractères du mode alphanumérique, dans l'ordre qui donne leur valeur. */
const ALPHANUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

export const VERSION_MAX = 10;

/**
 * Par version (index 1 à 10), pour la correction M :
 * mots de correction par bloc, puis les groupes de blocs `[nombre, mots de données par bloc]`.
 */
const SPEC_M: { ec: number; groupes: [number, number][] }[] = [
  { ec: 0, groupes: [] },                                  // index 0 : inutilisé
  { ec: 10, groupes: [[1, 16]] },
  { ec: 16, groupes: [[1, 28]] },
  { ec: 26, groupes: [[1, 44]] },
  { ec: 18, groupes: [[2, 32]] },
  { ec: 24, groupes: [[2, 43]] },
  { ec: 16, groupes: [[4, 27]] },
  { ec: 18, groupes: [[4, 31]] },
  { ec: 22, groupes: [[2, 38], [2, 39]] },
  { ec: 22, groupes: [[3, 36], [2, 37]] },
  { ec: 26, groupes: [[4, 43], [1, 44]] },
];

/** Centres des motifs d'alignement, par version. */
const ALIGNEMENTS: number[][] = [
  [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
];

/** Mot de format (15 bits, BCH), correction M, par masque. */
const FORMATS_M = [0x5412, 0x5125, 0x5E7C, 0x5B4B, 0x45F9, 0x40CE, 0x4F97, 0x4AA0];

/** Mot de version (18 bits, BCH), à partir de la version 7. */
const VERSIONS: Record<number, number> = { 7: 0x07C94, 8: 0x085BC, 9: 0x09A99, 10: 0x0A4D3 };

export interface Matrice {
  /** Côté en modules, motifs compris, **sans** la marge blanche. */
  taille: number;
  version: number;
  masque: number;
  /** `taille × taille`, ligne par ligne. `true` = module sombre. */
  modules: boolean[];
}

// ------------------------------------------------------------------ GF(256)

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;      // polynôme primitif de QR
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}

const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** Polynôme générateur de degré `n`. */
function generateur(n: number): Uint8Array {
  let g = new Uint8Array([1]);
  for (let i = 0; i < n; i++) {
    const suivant = new Uint8Array(g.length + 1);
    for (let j = 0; j < g.length; j++) {
      suivant[j] ^= g[j];
      suivant[j + 1] ^= mul(g[j], EXP[i]);
    }
    g = suivant;
  }
  return g;
}

/** Mots de correction d'un bloc de données. */
function correction(donnees: Uint8Array, nbEc: number): Uint8Array {
  const g = generateur(nbEc);
  const reste = new Uint8Array(nbEc);
  for (const octet of donnees) {
    const tete = octet ^ reste[0];
    reste.copyWithin(0, 1);
    reste[nbEc - 1] = 0;
    if (tete) for (let j = 0; j < nbEc; j++) reste[j] ^= mul(g[j + 1], tete);
  }
  return reste;
}

// ------------------------------------------------------------------ Données

/** Écriture bit à bit, du plus significatif au moins. */
class Bits {
  private readonly bits: number[] = [];

  pousser(valeur: number, nb: number): void {
    for (let i = nb - 1; i >= 0; i--) this.bits.push((valeur >> i) & 1);
  }

  get longueur(): number { return this.bits.length; }

  /** Complète par des zéros jusqu'à l'octet, puis rend les octets. */
  versOctets(): Uint8Array {
    while (this.bits.length % 8) this.bits.push(0);
    const out = new Uint8Array(this.bits.length / 8);
    this.bits.forEach((b, i) => { if (b) out[i >> 3] |= 0x80 >> (i & 7); });
    return out;
  }
}

const motsDonnees = (v: number) => SPEC_M[v].groupes.reduce((s, [n, d]) => s + n * d, 0);

/** Bits nécessaires pour `n` caractères alphanumériques à cette version. */
const bitsNecessaires = (n: number, v: number) =>
  4 + (v <= 9 ? 9 : 11) + 11 * Math.floor(n / 2) + 6 * (n % 2);

/** Plus petite version qui contient le texte, ou `null` au-delà de la version 10. */
export function versionPour(texte: string): number | null {
  for (let v = 1; v <= VERSION_MAX; v++) {
    if (bitsNecessaires(texte.length, v) <= motsDonnees(v) * 8) return v;
  }
  return null;
}

function flux(texte: string, version: number): Uint8Array {
  const bits = new Bits();
  bits.pousser(0b0010, 4);                               // mode alphanumérique
  bits.pousser(texte.length, version <= 9 ? 9 : 11);
  for (let i = 0; i + 1 < texte.length; i += 2) {
    bits.pousser(valeur(texte[i]) * 45 + valeur(texte[i + 1]), 11);
  }
  if (texte.length % 2) bits.pousser(valeur(texte[texte.length - 1]), 6);

  const capacite = motsDonnees(version) * 8;
  bits.pousser(0, Math.min(4, capacite - bits.longueur));   // terminateur
  const octets = bits.versOctets();

  // Remplissage jusqu'à la capacité : 0xEC et 0x11 en alternance, comme la norme le prescrit.
  const plein = new Uint8Array(motsDonnees(version));
  plein.set(octets);
  for (let i = octets.length; i < plein.length; i++) plein[i] = (i - octets.length) % 2 ? 0x11 : 0xec;
  return plein;
}

function valeur(c: string): number {
  const v = ALPHANUM.indexOf(c);
  if (v < 0) throw new Error(`caractère « ${c} » hors du mode alphanumérique`);
  return v;
}

/** Découpe en blocs, calcule la correction, et entrelace comme la norme l'exige. */
function entrelacer(donnees: Uint8Array, version: number): Uint8Array {
  const { ec, groupes } = SPEC_M[version];
  const blocs: { d: Uint8Array; e: Uint8Array }[] = [];
  let i = 0;
  for (const [nb, taille] of groupes) {
    for (let k = 0; k < nb; k++) {
      const d = donnees.subarray(i, i + taille);
      i += taille;
      blocs.push({ d, e: correction(d, ec) });
    }
  }

  const out: number[] = [];
  const maxD = Math.max(...blocs.map(b => b.d.length));
  for (let c = 0; c < maxD; c++) for (const b of blocs) if (c < b.d.length) out.push(b.d[c]);
  for (let c = 0; c < ec; c++) for (const b of blocs) out.push(b.e[c]);
  return new Uint8Array(out);
}

// ------------------------------------------------------------------ Matrice

/** `null` = module encore libre ; les motifs sont posés avant les données. */
type Grille = (boolean | null)[];

function motifs(taille: number, version: number): { grille: Grille; reserve: boolean[] } {
  const grille: Grille = new Array(taille * taille).fill(null);
  const reserve = new Array(taille * taille).fill(false);
  const poser = (x: number, y: number, v: boolean) => {
    grille[y * taille + x] = v;
    reserve[y * taille + x] = true;
  };

  // Motifs de détection de position, aux trois coins, et leurs séparateurs.
  for (const [cx, cy] of [[0, 0], [taille - 7, 0], [0, taille - 7]] as [number, number][]) {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= taille || y >= taille) continue;
        const bord = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
        poser(x, y, bord !== 2 && bord <= 3);
      }
    }
  }

  // Motifs de synchronisation.
  for (let i = 8; i < taille - 8; i++) {
    poser(i, 6, i % 2 === 0);
    poser(6, i, i % 2 === 0);
  }

  // Motifs d'alignement, sauf là où ils chevaucheraient un motif de position.
  const centres = ALIGNEMENTS[version];
  for (const cy of centres) {
    for (const cx of centres) {
      const coin = (cx === 6 && cy === 6) || (cx === 6 && cy === taille - 7) || (cx === taille - 7 && cy === 6);
      if (coin) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          poser(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  // Module sombre, et réservation des zones de format (les deux copies) et de version.
  poser(8, taille - 8, true);
  const reserver = (colonne: number, ligne: number) => { reserve[ligne * taille + colonne] = true; };
  for (let i = 0; i < 9; i++) { reserver(8, i); reserver(i, 8); }
  for (let i = 0; i < 8; i++) { reserver(taille - 1 - i, 8); reserver(8, taille - 1 - i); }
  if (version >= 7) {
    for (let i = 0; i < 18; i++) {
      reserve[(Math.floor(i / 3)) * taille + (taille - 11 + (i % 3))] = true;
      reserve[(taille - 11 + (i % 3)) * taille + Math.floor(i / 3)] = true;
    }
  }
  return { grille, reserve };
}

/** Pose les données en zigzag, de la droite vers la gauche, en sautant la colonne 6. */
function poserDonnees(grille: Grille, reserve: boolean[], taille: number, octets: Uint8Array): void {
  let bit = 0;
  const suivant = () => {
    const v = bit < octets.length * 8 && ((octets[bit >> 3] >> (7 - (bit & 7))) & 1) === 1;
    bit++;
    return v;
  };
  let montant = true;
  for (let droite = taille - 1; droite > 0; droite -= 2) {
    if (droite === 6) droite--;                 // la colonne de synchronisation ne porte rien
    for (let k = 0; k < taille; k++) {
      const y = montant ? taille - 1 - k : k;
      for (const x of [droite, droite - 1]) {
        if (reserve[y * taille + x]) continue;
        grille[y * taille + x] = suivant();
      }
    }
    montant = !montant;
  }
}

const MASQUES: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function appliquer(grille: Grille, reserve: boolean[], taille: number, masque: number): boolean[] {
  const f = MASQUES[masque];
  return grille.map((v, i) => {
    const x = i % taille, y = Math.floor(i / taille);
    return !!v !== (!reserve[i] && f(x, y));
  });
}

/**
 * Pose les deux copies du mot de format, et le mot de version à partir de la version 7.
 *
 * Les deux copies **ne suivent pas le même ordre de bits** : c'est le piège de cette partie, et une
 * confusion entre colonne et ligne y est invisible sur les petites versions mais rend le code
 * illisible. Tout passe donc par `poser(colonne, ligne)`, jamais par un index calculé sur place.
 */
function poserFormat(modules: boolean[], taille: number, version: number, masque: number): void {
  const format = FORMATS_M[masque];
  const bit = (n: number) => ((format >> n) & 1) === 1;
  const poser = (colonne: number, ligne: number, v: boolean) => { modules[ligne * taille + colonne] = v; };

  // Première copie : bits 0 à 5 en colonne 8 (lignes 0 à 5), puis 6, 7, 8 au coin,
  // puis bits 9 à 14 en ligne 8 (colonnes 5 à 0).
  for (let i = 0; i <= 5; i++) poser(8, i, bit(i));
  poser(8, 7, bit(6));
  poser(8, 8, bit(7));
  poser(7, 8, bit(8));
  for (let i = 9; i < 15; i++) poser(14 - i, 8, bit(i));

  // Seconde copie : bits 0 à 7 en ligne 8 depuis la droite, bits 8 à 14 en colonne 8 depuis le bas.
  for (let i = 0; i < 8; i++) poser(taille - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) poser(8, taille - 15 + i, bit(i));
  poser(8, taille - 8, true);                                  // module sombre

  if (version >= 7) {
    const info = VERSIONS[version];
    for (let i = 0; i < 18; i++) {
      const v = ((info >> i) & 1) === 1;
      const a = taille - 11 + (i % 3), b = Math.floor(i / 3);
      poser(a, b, v);
      poser(b, a, v);
    }
  }
}

// ------------------------------------------------------------------ Pénalités

/** Le motif 1:1:3:1:1 d'un motif de position, et les quatre modules clairs de la règle 3. */
const FAUX_REPERE = [true, false, true, true, true, false, true];
const APRES = [...FAUX_REPERE, false, false, false, false];
const AVANT = [false, false, false, false, ...FAUX_REPERE];

/**
 * Les quatre règles de pénalité de la norme, rendues séparément : un masque se choisit sur leur
 * somme, mais chacune se vérifie exactement, ce qu'un seul nombre ne permettrait pas.
 * Exportée pour les tests.
 */
export function penalites(m: boolean[], taille: number): {
  regle1: number; regle2: number; regle3: number; regle4: number; total: number;
} {
  const a = (x: number, y: number) => m[y * taille + x];

  // 1. Séries de 5 modules de même couleur ou plus, en ligne comme en colonne : 3, puis 1 par
  //    module au-delà de 5.
  let regle1 = 0;
  for (let i = 0; i < taille; i++) {
    for (const enLigne of [true, false]) {
      let suite = 1;
      for (let j = 1; j < taille; j++) {
        const avant = enLigne ? a(j - 1, i) : a(i, j - 1);
        const ici = enLigne ? a(j, i) : a(i, j);
        if (ici === avant) { suite++; } else { if (suite >= 5) regle1 += suite - 2; suite = 1; }
      }
      if (suite >= 5) regle1 += suite - 2;
    }
  }

  // 2. Blocs 2 × 2 d'une seule couleur : 3 chacun.
  let regle2 = 0;
  for (let y = 0; y < taille - 1; y++) {
    for (let x = 0; x < taille - 1; x++) {
      const v = a(x, y);
      if (v === a(x + 1, y) && v === a(x, y + 1) && v === a(x + 1, y + 1)) regle2 += 3;
    }
  }

  // 3. Motif 1:1:3:1:1 suivi ou précédé de quatre modules clairs : il imiterait un motif de
  //    position et tromperait le détecteur. 40 chacun — de loin la règle la plus lourde.
  let regle3 = 0;
  const imite = (v: boolean[]) =>
    v.every((x, i) => x === APRES[i]) || v.every((x, i) => x === AVANT[i]);
  for (let i = 0; i < taille; i++) {
    for (let j = 0; j + 11 <= taille; j++) {
      const ligne: boolean[] = [], colonne: boolean[] = [];
      for (let k = 0; k < 11; k++) { ligne.push(a(j + k, i)); colonne.push(a(i, j + k)); }
      if (imite(ligne)) regle3 += 40;
      if (imite(colonne)) regle3 += 40;
    }
  }

  // 4. Déséquilibre entre sombres et clairs : 10 par tranche de 5 % d'écart à la moitié.
  const sombres = m.reduce((s, v) => s + (v ? 1 : 0), 0);
  const regle4 = Math.floor(Math.abs(sombres * 100 / m.length - 50) / 5) * 10;

  return { regle1, regle2, regle3, regle4, total: regle1 + regle2 + regle3 + regle4 };
}

// ------------------------------------------------------------------ Entrée

/**
 * Texte alphanumérique → matrice de QR code, le masque étant choisi par les pénalités de la norme.
 * Lève si le texte sort du mode alphanumérique ou s'il dépasse la version 10.
 */
export function encoder(texte: string, masqueForce?: number): Matrice {
  const version = versionPour(texte);
  if (version === null) {
    throw new Error(`${texte.length} caractères : trop pour un QR de version ${VERSION_MAX}`);
  }
  const taille = 17 + version * 4;
  const octets = entrelacer(flux(texte, version), version);

  const { grille, reserve } = motifs(taille, version);
  poserDonnees(grille, reserve, taille, octets);

  let meilleur: { modules: boolean[]; masque: number; score: number } | null = null;
  for (let masque = masqueForce ?? 0; masque <= (masqueForce ?? 7); masque++) {
    const modules = appliquer(grille, reserve, taille, masque);
    poserFormat(modules, taille, version, masque);
    const score = penalites(modules, taille).total;
    if (!meilleur || score < meilleur.score) meilleur = { modules, masque, score };
  }
  return { taille, version, masque: meilleur!.masque, modules: meilleur!.modules };
}

/** Marge claire autour du code. La norme en exige 4 modules pour qu'il soit lisible. */
export const MARGE = 4;

/**
 * Matrice → attribut `d` d'un seul `<path>`. Un `rect` par module ferait des milliers de nœuds.
 *
 * C'est cette forme que le gabarit emploie : un SVG **dessiné dans le gabarit**, avec `d` en
 * liaison d'attribut. Passer par `[innerHTML]` ne marcherait pas — le sanitizer HTML d'Angular ne
 * connaît pas les éléments SVG et les retire sans bruit, ne laissant que du vide.
 */
export function chemin(m: Matrice, marge = MARGE): string {
  const morceaux: string[] = [];
  for (let y = 0; y < m.taille; y++) {
    for (let x = 0; x < m.taille; x++) {
      if (m.modules[y * m.taille + x]) morceaux.push(`M${x + marge} ${y + marge}h1v1h-1z`);
    }
  }
  return morceaux.join('');
}

/** Côté du dessin, marge comprise. */
export const cote = (m: Matrice, marge = MARGE) => m.taille + marge * 2;

/**
 * Matrice → SVG autonome, en un seul chemin. Sert hors d'un gabarit Angular : un fichier à
 * télécharger, un dessin à coller ailleurs. Dans la page, c'est `chemin()` et `cote()` qu'on lie.
 */
export function versSvg(m: Matrice, options: { marge?: number; sombre?: string; clair?: string } = {}): string {
  const marge = options.marge ?? MARGE;
  const c = cote(m, marge);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${c} ${c}" shape-rendering="crispEdges">`
    + `<rect width="${c}" height="${c}" fill="${options.clair ?? '#fff'}"/>`
    + `<path d="${chemin(m, marge)}" fill="${options.sombre ?? '#000'}"/></svg>`;
}
