import { versBase45, depuisBase45 } from './base45';

/** Les quatre vecteurs de la RFC 9285 (§ 4.3 et 4.4). */
const VECTEURS: [string, string][] = [
  ['AB', 'BB8'],
  ['Hello!!', '%69 VD92EX0'],
  ['base-45', 'UJCLQE7W581'],
  ['ietf!', 'QED8WEX0'],
];

const enOctets = (s: string) => new Uint8Array([...s].map(c => c.charCodeAt(0)));

describe('base45', () => {

  it('code les vecteurs de la RFC 9285', () => {
    for (const [clair, code] of VECTEURS) expect(versBase45(enOctets(clair))).toBe(code);
  });

  it('décode les vecteurs de la RFC 9285', () => {
    for (const [clair, code] of VECTEURS) expect(depuisBase45(code)).toEqual(enOctets(clair));
  });

  it('fait l’aller-retour sur des tampons aléatoires de toutes les longueurs', () => {
    for (let n = 0; n <= 200; n++) {
      const octets = new Uint8Array(n);
      for (let i = 0; i < n; i++) octets[i] = Math.floor(Math.random() * 256);
      expect(depuisBase45(versBase45(octets))).toEqual(octets);
    }
  });

  it('n’emploie que des caractères du mode alphanumérique du QR', () => {
    const permis = /^[0-9A-Z $%*+\-./:]*$/;
    const octets = new Uint8Array(256).map((_, i) => i);
    expect(versBase45(octets)).toMatch(permis);
  });

  it('reste compact : 3 caractères pour 2 octets', () => {
    expect(versBase45(new Uint8Array(70)).length).toBe(105);
    expect(versBase45(new Uint8Array(71)).length).toBe(107);
  });

  it('refuse une chaîne mal formée plutôt que de rendre n’importe quoi', () => {
    expect(() => depuisBase45('A')).toThrowError(/longueur/);          // reste de 1 caractère
    expect(() => depuisBase45('BB8A')).toThrowError(/longueur/);
    expect(() => depuisBase45('bb8')).toThrowError(/interdit/);        // minuscules hors alphabet
    expect(() => depuisBase45('BB~')).toThrowError(/interdit/);
    expect(() => depuisBase45(':::')).toThrowError(/hors bornes/);     // 44 + 44·45 + 44·2025 > 0xffff
    expect(() => depuisBase45('::')).toThrowError(/hors bornes/);      // groupe final > 0xff
  });

  it('rend un tampon vide pour une chaîne vide', () => {
    expect(depuisBase45('')).toEqual(new Uint8Array(0));
    expect(versBase45(new Uint8Array(0))).toBe('');
  });
});
