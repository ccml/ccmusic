/**
 * Base45 (RFC 9285) — codage d'octets en caractères du **mode alphanumérique** du QR code.
 *
 * Pourquoi pas base64 : le mode alphanumérique du QR ne connaît que
 * `0-9 A-Z espace $ % * + - . / :` et y range 2 caractères sur 11 bits. Base64 sortirait du jeu
 * (minuscules), donc tomberait en mode octet, à 8 bits par caractère — soit 1,33 caractère par
 * octet de données. Base45 code 2 octets en 3 caractères, donc 16 bits en 16,5 bits : à peu de
 * chose près l'optimum, et le résultat reste du texte.
 *
 * Rester du texte est la seconde raison : `BarcodeDetector` ne rend qu'une chaîne (`rawValue`),
 * décodée en UTF-8 — des octets bruts n'y survivraient pas.
 */

/** Les 45 caractères, dans l'ordre qui donne leur valeur (RFC 9285, § 4). */
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

/** Valeur de chaque caractère, pour le décodage. */
const VALEURS: Record<string, number> = {};
for (let i = 0; i < ALPHABET.length; i++) VALEURS[ALPHABET[i]] = i;

/**
 * Octets → base45. Les octets vont par paires : `a * 256 + b` s'écrit sur trois caractères en
 * base 45 (45³ = 91 125 > 65 536). Un octet seul à la fin s'écrit sur deux (45² = 2 025 > 255).
 */
export function versBase45(octets: Uint8Array): string {
  let sortie = '';
  let i = 0;
  for (; i + 1 < octets.length; i += 2) {
    const n = octets[i] * 256 + octets[i + 1];
    sortie += ALPHABET[n % 45] + ALPHABET[Math.floor(n / 45) % 45] + ALPHABET[Math.floor(n / 2025)];
  }
  if (i < octets.length) {
    const n = octets[i];
    sortie += ALPHABET[n % 45] + ALPHABET[Math.floor(n / 45)];
  }
  return sortie;
}

/**
 * base45 → octets. Lève `Error` sur une chaîne mal formée : caractère hors alphabet, longueur
 * impossible (un reste de 1 caractère), ou valeur qui dépasserait un octet. Ce qui arrive ici vient
 * d'une caméra ou d'un copier-coller, donc jamais pris pour acquis.
 */
export function depuisBase45(texte: string): Uint8Array {
  const n = texte.length;
  if (n % 3 === 1) throw new Error('base45 : longueur impossible');

  const octets = new Uint8Array(Math.floor(n / 3) * 2 + (n % 3 === 2 ? 1 : 0));
  let o = 0;

  for (let i = 0; i < n; i += 3) {
    const reste = Math.min(3, n - i);
    let valeur = 0;
    for (let j = reste - 1; j >= 0; j--) {
      const v = VALEURS[texte[i + j]];
      if (v === undefined) throw new Error(`base45 : caractère interdit « ${texte[i + j]} »`);
      valeur = valeur * 45 + v;
    }
    if (reste === 3) {
      if (valeur > 0xffff) throw new Error('base45 : groupe hors bornes');
      octets[o++] = valeur >> 8;
      octets[o++] = valeur & 0xff;
    } else {
      if (valeur > 0xff) throw new Error('base45 : groupe final hors bornes');
      octets[o++] = valeur;
    }
  }
  return octets;
}
