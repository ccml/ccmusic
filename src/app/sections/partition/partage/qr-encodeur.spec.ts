import { VERSION_MAX, chemin, cote, encoder, penalites, versSvg, versionPour } from './qr-encodeur';
import { versBase45 } from './base45';

/** Lit un module par ses coordonnées (colonne, ligne), comme la norme les nomme. */
const lire = (m: { taille: number; modules: boolean[] }, colonne: number, ligne: number) =>
  m.modules[ligne * m.taille + colonne];

describe('qr-encodeur', () => {

  describe('choix de la version', () => {

    /**
     * Capacités de la norme en mode alphanumérique, correction M. Elles ne sont pas codées en dur
     * dans le module — elles se déduisent du nombre de mots de données — donc ce test vérifie que
     * ce calcul retombe bien sur la table officielle.
     */
    it('retombe sur les capacités de la norme', () => {
      const capacites: [number, number][] = [
        [1, 20], [2, 38], [3, 61], [4, 90], [5, 122], [6, 154], [7, 178], [8, 221], [9, 262], [10, 311],
      ];
      for (const [version, max] of capacites) {
        expect(versionPour('A'.repeat(max))).toBe(version);
        // Un caractère de plus doit passer à la version suivante.
        if (version < VERSION_MAX) expect(versionPour('A'.repeat(max + 1))).toBe(version + 1);
      }
    });

    it('prend la plus petite version qui contient le code', () => {
      expect(versionPour('A')).toBe(1);
      expect(versionPour('A'.repeat(107))).toBe(5);     // un code d'appairage avec une IP
      expect(versionPour('A'.repeat(125))).toBe(6);     // un code d'appairage avec un nom mDNS
    });

    it('refuse au-delà de la version 10', () => {
      expect(versionPour('A'.repeat(312))).toBeNull();
      expect(() => encoder('A'.repeat(312))).toThrowError(/trop pour un QR/);
    });
  });

  describe('structure de la matrice', () => {

    const m = encoder(versBase45(new Uint8Array(71).map((_, i) => i * 3)));

    it('fait 17 + 4 × version modules de côté', () => {
      expect(m.taille).toBe(17 + m.version * 4);
      expect(m.modules.length).toBe(m.taille * m.taille);
    });

    it('porte les trois motifs de position, bordure claire comprise', () => {
      for (const [cx, cy] of [[0, 0], [m.taille - 7, 0], [0, m.taille - 7]]) {
        for (let dy = 0; dy < 7; dy++) {
          for (let dx = 0; dx < 7; dx++) {
            const bord = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
            expect(lire(m, cx + dx, cy + dy)).toBe(bord !== 2 && bord <= 3);
          }
        }
      }
    });

    it('porte les motifs de synchronisation, alternés', () => {
      for (let i = 8; i < m.taille - 8; i++) {
        expect(lire(m, i, 6)).toBe(i % 2 === 0);
        expect(lire(m, 6, i)).toBe(i % 2 === 0);
      }
    });

    it('porte le module sombre en (8, taille − 8)', () => {
      expect(lire(m, 8, m.taille - 8)).toBe(true);
    });

    it('sépare les motifs de position du reste par une ligne claire', () => {
      for (let i = 0; i < 8; i++) {
        expect(lire(m, i, 7)).toBe(false);
        expect(lire(m, 7, i)).toBe(false);
      }
    });

    it('est déterministe', () => {
      const a = encoder('HELLO WORLD'), b = encoder('HELLO WORLD');
      expect(a.modules).toEqual(b.modules);
      expect(a.masque).toBe(b.masque);
    });

    it('choisit un masque parmi les huit', () => {
      expect(m.masque).toBeGreaterThanOrEqual(0);
      expect(m.masque).toBeLessThanOrEqual(7);
    });

    it('produit une matrice différente par masque forcé', () => {
      const vus = new Set([0, 1, 2, 3, 4, 5, 6, 7].map(q => encoder('HELLO WORLD', q).modules.join('')));
      expect(vus.size).toBe(8);
    });
  });

  describe('pénalités — les quatre règles de la norme', () => {

    const TAILLE = 21;
    const claire = () => new Array(TAILLE * TAILLE).fill(false) as boolean[];

    /**
     * Sur une matrice entièrement claire, les quatre règles se calculent à la main :
     * - règle 1 : 42 séries (21 lignes + 21 colonnes) de 21 modules → 42 × (21 − 2) = 798
     * - règle 2 : 20 × 20 blocs d'une seule couleur → 1 200
     * - règle 3 : aucun faux repère, il demande des modules sombres → 0
     * - règle 4 : 0 % de sombre, soit 50 points d'écart → 10 tranches de 5 % → 100
     */
    it('compte juste sur une matrice entièrement claire', () => {
      expect(penalites(claire(), TAILLE)).toEqual({
        regle1: 798, regle2: 1200, regle3: 0, regle4: 100, total: 2098,
      });
    });

    it('compte une série de 5 pour 3, et 1 de plus par module au-delà', () => {
      const cinq = claire();
      for (let x = 0; x < 5; x++) cinq[0 * TAILLE + x] = true;     // 5 sombres puis 16 clairs
      // La ligne 0 donne deux séries (5 et 16) au lieu d'une de 21 : 3 + 14 au lieu de 19.
      // Les 5 colonnes touchées passent de 19 à (20 − 2) = 18, les autres sont inchangées.
      const d = penalites(cinq, TAILLE).regle1 - penalites(claire(), TAILLE).regle1;
      expect(d).toBe((3 + 14 - 19) + 5 * (18 - 19));
    });

    it('compte 40 par faux repère, en ligne comme en colonne', () => {
      const motif = [true, false, true, true, true, false, true, false, false, false, false];

      const enLigne = claire();
      motif.forEach((v, i) => { enLigne[5 * TAILLE + i] = v; });
      expect(penalites(enLigne, TAILLE).regle3).toBe(40);

      const enColonne = claire();
      motif.forEach((v, i) => { enColonne[i * TAILLE + 5] = v; });
      expect(penalites(enColonne, TAILLE).regle3).toBe(40);

      /*
       * Le même motif retourné — quatre clairs *avant* le repère — compte lui aussi. Il compte
       * même deux fois, et c'est voulu : posé en début de ligne, il a quatre modules clairs avant
       * **et** quatre après (le reste de la ligne est clair), donc les deux moitiés de la règle
       * s'appliquent. C'est bien une configuration deux fois plus trompeuse pour un détecteur.
       */
      const inverse = claire();
      [...motif].reverse().forEach((v, i) => { inverse[5 * TAILLE + i] = v; });
      expect(penalites(inverse, TAILLE).regle3).toBe(80);
    });

    it('ne compte pas un faux repère tronqué', () => {
      const presque = claire();
      // Le motif sans les quatre modules clairs qui le suivent : la règle ne s'applique pas.
      [true, false, true, true, true, false, true].forEach((v, i) => { presque[5 * TAILLE + i] = v; });
      presque[5 * TAILLE + 7] = true;
      expect(penalites(presque, TAILLE).regle3).toBe(0);
    });

    it('ne pénalise plus la répartition quand elle est équilibrée', () => {
      const moitie = claire();
      for (let i = 0; i < moitie.length / 2; i++) moitie[i] = true;
      expect(penalites(moitie, TAILLE).regle4).toBe(0);
    });

    it('pénalise la répartition par tranche de 5 %', () => {
      const m = claire();
      // 45 % de sombres : un écart de 5 %, soit une tranche.
      for (let i = 0; i < Math.round(m.length * 0.45); i++) m[i] = true;
      expect(penalites(m, TAILLE).regle4).toBe(10);
    });

    it('le masque retenu est celui de plus faible pénalité', () => {
      const texte = versBase45(new Uint8Array(71).map((_, i) => (i * 7) & 0xff));
      const choisi = encoder(texte);
      const scores = [0, 1, 2, 3, 4, 5, 6, 7].map(q => {
        const m = encoder(texte, q);
        return penalites(m.modules, m.taille).total;
      });
      expect(scores[choisi.masque]).toBe(Math.min(...scores));
    });
  });

  describe('entrée', () => {

    it('accepte tout ce que produit base45, et rien d’autre', () => {
      expect(() => encoder('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:')).not.toThrow();
      expect(() => encoder('minuscules')).toThrowError(/hors du mode alphanumérique/);
      expect(() => encoder('A~B')).toThrowError(/hors du mode alphanumérique/);
      expect(() => encoder('é')).toThrowError(/hors du mode alphanumérique/);
    });

    it('encode aussi bien une longueur paire qu’impaire', () => {
      expect(() => encoder('AB')).not.toThrow();
      expect(() => encoder('ABC')).not.toThrow();
      expect(encoder('A').taille).toBe(21);
    });
  });

  describe('dessin', () => {

    const m = encoder('HELLO WORLD');

    /**
     * C'est `chemin()` et `cote()` que le gabarit lie, et non `versSvg()` : le sanitizer HTML
     * d'Angular retire les éléments SVG passés par `[innerHTML]`, ce qui ne laissait que le code
     * en texte. Ces deux fonctions sont donc le chemin normal, et `versSvg` le cas autonome.
     */
    it('donne un chemin d’un carré par module sombre', () => {
      const d = chemin(m);
      expect((d.match(/M\d+ \d+h1v1h-1z/g) ?? []).length).toBe(m.modules.filter(v => v).length);
      expect(d).not.toContain('NaN');
    });

    it('décale le chemin de la marge', () => {
      expect(chemin(m, 0)).not.toBe(chemin(m, 4));
      // Sans marge, un module en (0, 0) commencerait le chemin à l'origine.
      expect(chemin(m, 0).startsWith('M0 0h1v1h-1z')).toBe(true);   // le motif de position y est sombre
    });

    it('donne un côté qui comprend les deux marges', () => {
      expect(cote(m)).toBe(m.taille + 8);
      expect(cote(m, 2)).toBe(m.taille + 4);
      expect(cote(m, 0)).toBe(m.taille);
    });

    it('réserve la marge claire de 4 modules qu’exige la norme', () => {
      expect(versSvg(m)).toContain(`viewBox="0 0 ${m.taille + 8} ${m.taille + 8}"`);
      expect(versSvg(m, { marge: 2 })).toContain(`viewBox="0 0 ${m.taille + 4} ${m.taille + 4}"`);
    });

    it('dessine les modules sombres en un seul chemin', () => {
      const svg = versSvg(m);
      expect((svg.match(/<path/g) ?? []).length).toBe(1);
      const sombres = m.modules.filter(v => v).length;
      expect((svg.match(/M\d+ \d+h1v1h-1z/g) ?? []).length).toBe(sombres);
    });

    it('accepte des couleurs, pour s’accorder au fond de la page', () => {
      expect(versSvg(m, { sombre: '#15140f', clair: '#f6f3ea' })).toContain('fill="#15140f"');
    });
  });
});
