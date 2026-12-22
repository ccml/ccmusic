import manuelEn from '../../../../public/assets/manuel/en/partition.json';
import manuelFr from '../../../../public/assets/manuel/fr/partition.json';
import manuelIt from '../../../../public/assets/manuel/it/partition.json';
import { CATALOGUE } from './partition.catalogue';
import {
  Partition, TICS_NOIRE, chiffrageEn, cleEn, notesJouees, passages, tonaliteEn, voixDe
} from './partition.modele';
import { dureeJeton, ecrireTemps, ecrireTexte, lireTexte, lireTonalite } from './partition.texte';

/** L'exemple de `doc/text_to_musicsheet.md`. */
const EXEMPLE = `titre: Hymne à la joie
auteur: Beethoven
tonalite: C
chiffrage: 4/4
tempo: 92
niveau: 1

Mesure 1
 MD: E4:4@3 E4:4@3 F4:4@4 G4:4@5
 MG: C3+G3:1

Mesure 2
 MD: G4:4@5 F4#:4@4 E4b:4@3 D4,E4,F4:c3
 MG: C3+G3:1

Mesure 3
 MD: _:8 C4:8 D4:4. E4b:8 E4:4~
 MG: C3+G3:1

Mesure 4
 MD: E4:4. D4:8 D4:2
 MG: G2+D3:1
`;

const entete = (corps: string, chiffrage = '4/4') => `chiffrage: ${chiffrage}\n\n${corps}`;

/** Une partition sans ce qui change à chaque lecture (identifiants, date). */
function contenu(p: Partition): unknown {
  return JSON.parse(JSON.stringify({ ...p, id: '', maj: 0 }, (k, v) => k === 'id' ? undefined : v));
}

describe('partition.texte — lecture', () => {

  it('lit l\'exemple de la spécification sans erreur', () => {
    const r = lireTexte(EXEMPLE);
    expect(r.diagnostics).toEqual([]);
    const p = r.partition!;
    expect(p.titre).toBe('Hymne à la joie');
    expect(p.auteur).toBe('Beethoven');
    expect(p.tonalite).toEqual({ tonique: 'C', alt: null, mode: 'majeur' });
    expect(p.chiffrage).toEqual({ num: 4, den: 4 });
    expect(p.tempo).toBe(92);
    expect(p.mesures.length).toBe(4);
  });

  it('lit notes, altérations, doigtés, accords, silences et points', () => {
    const p = lireTexte(EXEMPLE).partition!;
    const md2 = voixDe(p.mesures[1], 'droite', 1).evenements;
    expect(md2[0]).toEqual(expect.objectContaining({ figure: 'noire', doigte: 5 }));
    expect(md2[1].hauteurs).toEqual([{ lettre: 'F', alt: '#', octave: 4 }]);
    expect(md2[2].hauteurs).toEqual([{ lettre: 'E', alt: 'b', octave: 4 }]);
    const mg = voixDe(p.mesures[0], 'gauche', 1).evenements;
    expect(mg.length).toBe(1);
    expect(mg[0].figure).toBe('ronde');
    expect(mg[0].hauteurs.map(h => h.lettre)).toEqual(['C', 'G']);
    const md3 = voixDe(p.mesures[2], 'droite', 1).evenements;
    expect(md3[0].hauteurs).toEqual([]);
    expect(md3[2]).toEqual(expect.objectContaining({ figure: 'noire', points: 1 }));
  });

  it('lit un triolet de croches : trois évènements, une noire en tout', () => {
    const p = lireTexte(EXEMPLE).partition!;
    const md2 = voixDe(p.mesures[1], 'droite', 1).evenements;
    const triolet = md2.slice(3);
    expect(triolet.length).toBe(3);
    expect(triolet.every(e => e.figure === 'croche' && e.nolet?.n === 3 && e.nolet?.dans === 2)).toBe(true);
    expect(triolet.map(e => e.hauteurs[0].lettre)).toEqual(['D', 'E', 'F']);
    expect(dureeJeton('D4,E4,F4:c3')).toBe(TICS_NOIRE);
    expect(dureeJeton('D4,E4,F4:n3')).toBe(TICS_NOIRE * 2);
    expect(dureeJeton('D4,E4,F4:d3')).toBe(TICS_NOIRE / 2);
  });

  it('accepte un accord et un silence dans un triolet', () => {
    const r = lireTexte(entete('Mesure 1\n MD: C4+E4,_,F4:c3 G4:4. A4:8 B4:4'));
    expect(r.diagnostics).toEqual([]);
    const e = voixDe(r.partition!.mesures[0], 'droite', 1).evenements;
    expect(e[0].hauteurs.length).toBe(2);
    expect(e[1].hauteurs).toEqual([]);
  });

  it('lie la note au-delà de la barre : une seule note entendue', () => {
    const p = lireTexte(entete('Mesure 1\n MD: C4:2 E4:2~\n\nMesure 2\n MD: E4:4. D4:8 D4:2')).partition!;
    expect(voixDe(p.mesures[0], 'droite', 1).evenements[1].liee).toBe(true);
    const mi = notesJouees(p, ['droite']).filter(n => n.hauteur.lettre === 'E');
    expect(mi.length).toBe(1);
    expect(mi[0].duree).toBe(TICS_NOIRE * 3.5);
  });

  it('applique la règle du papier : une altération vaut jusqu\'à la barre', () => {
    // Mesure 3 de l'exemple : après E4b, un E4 sans altération sonne encore mi bémol.
    const p = lireTexte(EXEMPLE).partition!;
    const mi = notesJouees(p, ['droite']).filter(n => n.mesure === 2 && n.hauteur.lettre === 'E');
    expect(mi.map(n => n.midi)).toEqual([63, 63]);
    const q = lireTexte(entete('Mesure 1\n MD: E4b:2 E4/:2')).partition!;
    expect(notesJouees(q).map(n => n.midi)).toEqual([63, 64]);
  });

  it('lit minuscules, bécarre, double dièse et double bémol', () => {
    const r = lireTexte(entete('Mesure 1\n MD: c4/:4 d4x:4 e4bb:4 b3b:4'));
    expect(r.diagnostics).toEqual([]);
    const e = voixDe(r.partition!.mesures[0], 'droite', 1).evenements;
    expect(e.map(x => x.hauteurs[0].alt)).toEqual(['n', 'x', 'bb', 'b']);
    expect(e[3].hauteurs[0]).toEqual({ lettre: 'B', alt: 'b', octave: 3 });
  });

  it('lit la voix 2 de chaque main', () => {
    const r = lireTexte(entete(`Mesure 1
 MD:  G4:2 A4:2
 MD2: C4,E4,G4:c3 C4,E4,G4:c3 C4,E4,A4:c3 C4,E4,A4:c3
 MG:  C3:1
 MG2: _:2 G2:2`));
    expect(r.diagnostics).toEqual([]);
    const m = r.partition!.mesures[0];
    expect(voixDe(m, 'droite', 2).evenements.length).toBe(12);
    expect(voixDe(m, 'droite', 2).evenements.every(e => e.voix === 2)).toBe(true);
    expect(voixDe(m, 'gauche', 2).evenements.length).toBe(2);
  });

  it('lit les tonalités', () => {
    expect(lireTonalite('C')).toEqual({ tonique: 'C', alt: null, mode: 'majeur' });
    expect(lireTonalite('Cm')).toEqual({ tonique: 'C', alt: null, mode: 'mineur' });
    expect(lireTonalite('Bbm')).toEqual({ tonique: 'B', alt: 'b', mode: 'mineur' });
    expect(lireTonalite('F#')).toEqual({ tonique: 'F', alt: '#', mode: 'majeur' });
    expect(lireTonalite('D#')).toBeNull(); // neuf dièses : pas d'armure possible
    expect(lireTonalite('H')).toBeNull();
  });

  it('accepte « tonalité » avec accent et le chiffrage 3/4 ou 6/8', () => {
    const r = lireTexte('tonalité: Gm\nchiffrage: 6/8\n\nMesure 1\n MD: G4:4. B4b:4.');
    expect(r.diagnostics).toEqual([]);
    expect(r.partition!.tonalite.mode).toBe('mineur');
    expect(r.partition!.chiffrage).toEqual({ num: 6, den: 8 });
  });

  it('prend les valeurs par défaut quand l\'en-tête manque', () => {
    const p = lireTexte('Mesure 1\n MD: C4:1').partition!;
    expect(p.chiffrage).toEqual({ num: 4, den: 4 });
    expect(p.tonalite.tonique).toBe('C');
    expect(p.tempo).toBe(92);
  });
});

describe('partition.texte — erreurs', () => {

  const cles = (src: string) => lireTexte(src).diagnostics.map(d => d.cle);

  it('signale une mesure incomplète ou trop longue, avec sa ligne et ses temps', () => {
    const r = lireTexte(entete('Mesure 1\n MD: C4:4 D4:4 E4:4\n\nMesure 2\n MD: C4:2 D4:2 E4:4'));
    expect(r.partition).toBeNull();
    expect(r.diagnostics).toEqual([
      { ligne: 4, cle: 'mesureIncomplete', params: { mesure: 1, voix: 'MD', temps: '3', attendu: '4' } },
      { ligne: 7, cle: 'mesureTropLongue', params: { mesure: 2, voix: 'MD', temps: '5', attendu: '4' } }
    ]);
  });

  it('compte les fractions de temps dans le message', () => {
    expect(ecrireTemps(TICS_NOIRE * 3 + 8, { num: 4, den: 4 })).toBe('3 ⅓');
    expect(ecrireTemps(TICS_NOIRE / 2, { num: 4, den: 4 })).toBe('½');
    const r = lireTexte(entete('Mesure 1\n MD: C4:4 D4:4 E4:8.'));
    expect(r.diagnostics[0].params['temps']).toBe('2 ¾');
  });

  it('refuse les notes, durées et doigtés illisibles', () => {
    expect(cles(entete('Mesure 1\n MD: H4:1'))).toEqual(['noteIllisible']);
    expect(cles(entete('Mesure 1\n MD: C9:1'))).toEqual(['noteIllisible']);
    expect(cles(entete('Mesure 1\n MD: C4:3'))).toEqual(['dureeIllisible']);
    expect(cles(entete('Mesure 1\n MD: C4'))).toContain('dureeManquante');
    expect(cles(entete('Mesure 1\n MD: C4:1@6'))).toEqual(['doigteIllisible']);
  });

  it('exige trois notes par triolet, et un code de triolet pour les virgules', () => {
    expect(cles(entete('Mesure 1\n MD: C4,D4:c3 E4:4 F4:2'))).toContain('trioletTroisNotes');
    expect(cles(entete('Mesure 1\n MD: C4,D4,E4:4 F4:2.'))).toContain('virgulesSansTriolet');
    expect(cles(entete('Mesure 1\n MD: _+C4:1'))).toEqual(['silenceEnAccord']);
  });

  it('signale les en-têtes faux, les lignes illisibles et les voix mal placées', () => {
    expect(cles('tonalite: D#\nMesure 1\n MD: C4:1')).toEqual(['tonalite']);
    expect(cles('chiffrage: 4/3\nMesure 1\n MD: C4:1')).toEqual(['chiffrage']);
    expect(cles('tempo: rapide\nMesure 1\n MD: C4:1')).toEqual(['tempo']);
    expect(cles('couleur: bleu\nMesure 1\n MD: C4:1')).toEqual(['cleInconnue']);
    expect(cles('MD: C4:1\nMesure 1\n MD: C4:1')).toEqual(['voixHorsMesure']);
    expect(cles('Mesure 1\n MD: C4:1\n MD: C4:1')).toEqual(['voixEnDouble']);
    expect(cles('Mesure 1\n MD: C4:1\nn\'importe quoi')).toEqual(['ligneIllisible']);
    expect(cles('titre: vide')).toEqual(['aucuneMesure']);
  });

  it('relève toutes les erreurs en une fois, triées par ligne', () => {
    const r = lireTexte(entete('Mesure 1\n MD: H4:4 C4:4 D4:4 E4:4\n MG: C3:2'));
    expect(r.diagnostics.map(d => d.ligne)).toEqual([4, 5]);
    expect(r.apercu).not.toBeNull();
  });
});

describe('partition.texte — écriture', () => {

  it('réécrit l\'exemple de la spécification à l\'identique', () => {
    const e = ecrireTexte(lireTexte(EXEMPLE).partition!);
    expect(e.texte).toBe(EXEMPLE);
    expect(e.pertes).toEqual([]);
  });

  for (const p of CATALOGUE) {
    it(`fait l'aller-retour sans perte : ${p.titre}`, () => {
      const e = ecrireTexte(p);
      expect(e.pertes).toEqual([]);
      const r = lireTexte(e.texte);
      expect(r.diagnostics).toEqual([]);
      expect(contenu(r.partition!)).toEqual(contenuMesuresPleines(p));
    });
  }

  it('signale ce que le texte ne sait pas dire', () => {
    const p = lireTexte(entete('Mesure 1\n MD: C4:1')).partition!;
    const e = voixDe(p.mesures[0], 'droite', 1).evenements[0];
    e.portee = 'gauche';
    expect(ecrireTexte(p).pertes).toEqual(['porteeCroisee']);
  });
});

/** Le catalogue, ramené aux quatre voix que la lecture produit toujours (les vides comprises). */
function contenuMesuresPleines(p: Partition): unknown {
  const ordre = ['droite1', 'droite2', 'gauche1', 'gauche2'];
  const q = {
    ...p, mesures: p.mesures.map(m => ({
      voix: ordre.map(k => {
        const v = m.voix.find(x => x.main + x.numero === k);
        return { main: k.slice(0, -1), numero: Number(k.slice(-1)), evenements: v?.evenements ?? [] };
      })
    }))
  };
  return contenu(q as Partition);
}


describe('partition.texte — changements en cours de morceau', () => {

  const AVEC_CHANGEMENTS = `titre: Essai
auteur:
tonalite: C
chiffrage: 4/4
tempo: 92
niveau: 1

Mesure 1
 MD: C4:4 D4:4 E4:4 F4:4

Mesure 2
 tonalite: G
 cles: MG sol
 MD: C4:4 D4:4 E4:4 F4:4

Mesure 3
 chiffrage: 3/4
 MD: C4:4 D4:4 E4:4
`;

  it('lit sous un « Mesure N » les mêmes clés qu\'en tête, comme changements', () => {
    const { partition: p, diagnostics } = lireTexte(AVEC_CHANGEMENTS);
    expect(diagnostics).toEqual([]);
    expect(p).not.toBeNull();
    expect(tonaliteEn(p!, 0).tonique).toBe('C');
    expect(tonaliteEn(p!, 1).tonique).toBe('G');
    expect(cleEn(p!, 1, 'gauche')).toBe('sol');
    expect(cleEn(p!, 1, 'droite')).toBe('sol');
    expect(chiffrageEn(p!, 2)).toEqual({ num: 3, den: 4 });
  });

  it('juge chaque mesure sur le chiffrage qui la régit', () => {
    // Trois noires dans un 3/4 : complète, et aucun diagnostic.
    expect(lireTexte(AVEC_CHANGEMENTS).diagnostics).toEqual([]);
    // Quatre noires dans le même 3/4 : trop long.
    const trop = AVEC_CHANGEMENTS.replace(' MD: C4:4 D4:4 E4:4\n', ' MD: C4:4 D4:4 E4:4 F4:4\n');
    expect(lireTexte(trop).diagnostics.map(d => d.cle)).toContain('mesureTropLongue');
  });

  it('réécrit les changements et les relit à l\'identique', () => {
    const p = lireTexte(AVEC_CHANGEMENTS).partition!;
    const { texte } = ecrireTexte(p);
    expect(texte).toContain(' tonalite: G');
    expect(texte).toContain(' chiffrage: 3/4');
    expect(texte).toContain(' cles: MG sol');
    const relu = lireTexte(texte);
    expect(relu.diagnostics).toEqual([]);
    const profil = (x: Partition) => x.mesures.map((_, i) =>
      `${tonaliteEn(x, i).tonique}|${chiffrageEn(x, i).num}/${chiffrageEn(x, i).den}|${cleEn(x, i, 'gauche')}`);
    expect(profil(relu.partition!)).toEqual(profil(p));
  });

  it('signale une ligne de clés illisible', () => {
    const mauvais = AVEC_CHANGEMENTS.replace(' cles: MG sol', ' cles: MG ténor');
    expect(lireTexte(mauvais).diagnostics.map(d => d.cle)).toContain('cles');
  });
});


describe('partition.texte — barres de reprise', () => {

  const AVEC_REPRISES = `titre: Reprises
auteur:
tonalite: C
chiffrage: 4/4
tempo: 92
niveau: 1

Mesure 1
 MD: C4:4 D4:4 E4:4 F4:4

Mesure 2
 reprise: ouvre
 MD: C4:4 D4:4 E4:4 F4:4

Mesure 3
 volta: 1.2 debut fin
 reprise: ferme x3
 MD: C4:4 D4:4 E4:4 F4:4

Mesure 4
 volta: 3 debut fin
 MD: C4:4 D4:4 E4:4 F4:4
`;

  const suite = (p: Partition) => passages(p).map(x => x.mesure + 1);

  it('lit les reprises écrites sous un « Mesure N »', () => {
    const { partition: p, diagnostics } = lireTexte(AVEC_REPRISES);
    expect(diagnostics).toEqual([]);
    expect(p!.mesures[1].reprise).toEqual({ ouvre: true });
    expect(p!.mesures[2].reprise).toEqual({ ferme: true, fois: 3 });
    expect(p!.mesures[2].volta).toEqual({ numeros: [1, 2], debut: true, fin: true });
    // Le `:|` n'est franchi que les passages où sa mesure se joue : « 1.2. » puis « 3. ».
    expect(suite(p!)).toEqual([1, 2, 3, 2, 3, 2, 4]);
  });

  it('réécrit les reprises et les relit à l\'identique', () => {
    const p = lireTexte(AVEC_REPRISES).partition!;
    const { texte } = ecrireTexte(p);
    expect(texte).toContain(' reprise: ouvre');
    expect(texte).toContain(' reprise: ferme x3');
    expect(texte).toContain(' volta: 1.2 debut fin');
    const relu = lireTexte(texte);
    expect(relu.diagnostics).toEqual([]);
    expect(relu.partition!.mesures.map(m => [m.reprise ?? null, m.volta ?? null]))
      .toEqual(p.mesures.map(m => [m.reprise ?? null, m.volta ?? null]));
    expect(suite(relu.partition!)).toEqual(suite(p));
  });

  it('signale une reprise illisible ou mal placée', () => {
    expect(lireTexte(AVEC_REPRISES.replace(' reprise: ferme x3', ' reprise: ferme x1'))
      .diagnostics.map(d => d.cle)).toContain('reprise');
    expect(lireTexte(AVEC_REPRISES.replace(' volta: 1.2 debut fin', ' volta: zéro'))
      .diagnostics.map(d => d.cle)).toContain('volta');
    expect(lireTexte(AVEC_REPRISES.replace('Mesure 1\n', 'reprise: ouvre\nMesure 1\n'))
      .diagnostics.map(d => d.cle)).toContain('repriseHorsMesure');
  });
});

describe('exemple du manuel', () => {
  it.each([manuelFr, manuelEn, manuelIt])('se lit sans erreur', manuel => {
    const blocs = manuel.sections.flatMap(s => s.blocks as { type: string; text?: string }[]);
    const exemples = blocs.filter(b => b.type === 'code');
    expect(exemples.length).toBeGreaterThan(0);
    for (const e of exemples) expect(lireTexte(e.text ?? '').diagnostics).toEqual([]);
  });
});
