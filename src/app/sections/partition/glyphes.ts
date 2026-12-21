/**
 * Glyphes empruntés à une police (clés, altérations, chiffrage) : chaque police place ses symboles
 * musicaux à sa façon par rapport à la ligne de base — Noto Music ne suit pas la convention SMuFL
 * qui pose une clé sur la ligne qu'elle nomme. Plutôt que de régler des décalages pour une police
 * donnée, la gravure dit *où* l'encre du glyphe doit tomber (un cadre vertical), et on mesure
 * l'encre réelle dans le navigateur pour en déduire la taille et la ligne de base.
 */

/** Hauteur verticale que l'encre d'un glyphe doit occuper, en coordonnées de la portée. */
export interface Cadre {
  haut: number;
  bas: number;
}

/** Encre d'un glyphe pour une taille de 1 : au-dessus et au-dessous de la ligne de base. */
export interface Encre {
  monte: number;
  descend: number;
}

/** Police utilisée par chaque classe de glyphe (doit correspondre aux styles de la portée). */
export const POLICES: Record<string, string> = {
  glyphe: '"Noto Music", serif',
  chiffrage: '600 {taille} "Noto Music", serif'
};

const TAILLE_MESURE = 200;

function police(classe: string, taille: number): string {
  const p = POLICES[classe] ?? POLICES['glyphe'];
  return p.includes('{taille}') ? p.replace('{taille}', `${taille}px`) : `${taille}px ${p}`;
}

/**
 * Mesure l'encre de chaque texte (clé `classe|texte`), après avoir attendu que la police soit chargée.
 * Un texte dont la police ne donne aucune encre mesurable est simplement omis.
 */
export async function mesurerEncres(textes: { classe: string; t: string }[]): Promise<Map<string, Encre>> {
  const res = new Map<string, Encre>();
  if (typeof document === 'undefined') return res;
  const tous = textes.map(x => x.t).join('');
  try {
    await Promise.all(Object.keys(POLICES).map(c => document.fonts?.load(police(c, TAILLE_MESURE), tous)));
  } catch { /* police indisponible : on mesure le repli */ }
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return res;
  for (const { classe, t } of textes) {
    ctx.font = police(classe, TAILLE_MESURE);
    const m = ctx.measureText(t);
    const hauteur = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    if (hauteur > 0) {
      res.set(`${classe}|${t}`, {
        monte: m.actualBoundingBoxAscent / TAILLE_MESURE,
        descend: m.actualBoundingBoxDescent / TAILLE_MESURE
      });
    }
  }
  return res;
}

/**
 * Taille de police et ligne de base qui font tomber l'encre exactement dans le cadre.
 * Sans mesure (rendu serveur, police pas encore chargée), on garde la position de repli.
 */
export function placerGlyphe(
  p: { t: string; c: string; y: number; taille: number; cadre?: Cadre },
  encres: ReadonlyMap<string, Encre> | null
): { y: number; taille: number } {
  const e = p.cadre ? encres?.get(`${p.c}|${p.t}`) : undefined;
  if (!p.cadre || !e) return { y: p.y, taille: p.taille };
  const taille = (p.cadre.bas - p.cadre.haut) / (e.monte + e.descend);
  return { taille, y: p.cadre.haut + e.monte * taille };
}
