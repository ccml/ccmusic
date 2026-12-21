/**
 * Conteneur `.mxl` : un MusicXML compressé est un simple zip contenant
 * `META-INF/container.xml` (qui désigne le fichier principal) et la partition elle-même.
 *
 * Lecture et écriture sont faites ici à la main : le site n'embarque aucune bibliothèque de zip.
 * À l'écriture les entrées sont stockées telles quelles (méthode 0) ; à la lecture les entrées
 * compressées passent par `DecompressionStream('deflate-raw')`, présent dans les navigateurs visés.
 */

const encodeur = new TextEncoder();
const decodeur = new TextDecoder();

// ---------------------------------------------------------------- Lecture

interface EntreeZip {
  nom: string;
  methode: number;
  debut: number;
  taille: number;
}

function entrees(vue: DataView): EntreeZip[] {
  // Fin du répertoire central : signature 0x06054b50, cherchée depuis la fin.
  let fin = -1;
  for (let i = vue.byteLength - 22; i >= 0 && i > vue.byteLength - 65558; i--) {
    if (vue.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw new Error('zip');
  const nb = vue.getUint16(fin + 10, true);
  let p = vue.getUint32(fin + 16, true);
  const res: EntreeZip[] = [];
  for (let i = 0; i < nb; i++) {
    if (vue.getUint32(p, true) !== 0x02014b50) throw new Error('zip');
    const methode = vue.getUint16(p + 10, true);
    const taille = vue.getUint32(p + 20, true);
    const lNom = vue.getUint16(p + 28, true);
    const lExtra = vue.getUint16(p + 30, true);
    const lCom = vue.getUint16(p + 32, true);
    const offset = vue.getUint32(p + 42, true);
    const nom = decodeur.decode(new Uint8Array(vue.buffer, vue.byteOffset + p + 46, lNom));
    // En-tête local : la taille des champs variables peut différer de celle du répertoire central.
    const lNomL = vue.getUint16(offset + 26, true);
    const lExtraL = vue.getUint16(offset + 28, true);
    res.push({ nom, methode, debut: offset + 30 + lNomL + lExtraL, taille });
    p += 46 + lNom + lExtra + lCom;
  }
  return res;
}

async function contenu(octets: Uint8Array, e: EntreeZip): Promise<string> {
  const brut = octets.subarray(e.debut, e.debut + e.taille);
  if (e.methode === 0) return decodeur.decode(brut);
  if (e.methode !== 8) throw new Error('zip');
  const flux = new Blob([brut as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(flux).text();
}

/** Extrait le MusicXML d'un fichier `.mxl`. */
export async function lireMxl(buffer: ArrayBuffer): Promise<string> {
  const octets = new Uint8Array(buffer);
  const liste = entrees(new DataView(buffer));
  const conteneur = liste.find(e => e.nom === 'META-INF/container.xml');
  let cible: EntreeZip | undefined;
  if (conteneur) {
    const chemin = /full-path\s*=\s*"([^"]+)"/.exec(await contenu(octets, conteneur))?.[1];
    cible = liste.find(e => e.nom === chemin);
  }
  cible ??= liste.find(e => /\.(musicxml|xml)$/i.test(e.nom) && !e.nom.startsWith('META-INF/'));
  if (!cible) throw new Error('mxl');
  return contenu(octets, cible);
}

// ---------------------------------------------------------------- Écriture

const TABLE_CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(d: Uint8Array): number {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < d.length; i++) c = TABLE_CRC[(c ^ d[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

const CONTENEUR = '<?xml version="1.0" encoding="UTF-8"?>\n'
  + '<container><rootfiles><rootfile full-path="score.musicxml" '
  + 'media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>';

/** Construit un `.mxl` (entrées non compressées) à partir du MusicXML. */
export function construireMxl(xml: string): Blob {
  const fichiers = [
    { nom: 'META-INF/container.xml', data: encodeur.encode(CONTENEUR) },
    { nom: 'score.musicxml', data: encodeur.encode(xml) }
  ];
  const morceaux: Uint8Array[] = [];
  const centrale: Uint8Array[] = [];
  let offset = 0;

  for (const f of fichiers) {
    const nom = encodeur.encode(f.nom);
    const crc = crc32(f.data);
    const local = new Uint8Array(30 + nom.length);
    const vl = new DataView(local.buffer);
    vl.setUint32(0, 0x04034b50, true);
    vl.setUint16(4, 20, true);
    vl.setUint16(8, 0, true); // stocké
    vl.setUint32(14, crc, true);
    vl.setUint32(18, f.data.length, true);
    vl.setUint32(22, f.data.length, true);
    vl.setUint16(26, nom.length, true);
    local.set(nom, 30);
    morceaux.push(local, f.data);

    const cd = new Uint8Array(46 + nom.length);
    const vc = new DataView(cd.buffer);
    vc.setUint32(0, 0x02014b50, true);
    vc.setUint16(4, 20, true);
    vc.setUint16(6, 20, true);
    vc.setUint16(10, 0, true);
    vc.setUint32(16, crc, true);
    vc.setUint32(20, f.data.length, true);
    vc.setUint32(24, f.data.length, true);
    vc.setUint16(28, nom.length, true);
    vc.setUint32(42, offset, true);
    cd.set(nom, 46);
    centrale.push(cd);

    offset += local.length + f.data.length;
  }

  const tailleCentrale = centrale.reduce((t, c) => t + c.length, 0);
  const fin = new Uint8Array(22);
  const vf = new DataView(fin.buffer);
  vf.setUint32(0, 0x06054b50, true);
  vf.setUint16(8, fichiers.length, true);
  vf.setUint16(10, fichiers.length, true);
  vf.setUint32(12, tailleCentrale, true);
  vf.setUint32(16, offset, true);

  return new Blob([...morceaux, ...centrale, fin] as BlobPart[], { type: 'application/vnd.recordare.musicxml' });
}
