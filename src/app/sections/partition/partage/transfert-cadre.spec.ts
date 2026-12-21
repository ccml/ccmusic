import { CATALOGUE } from '../partition.catalogue';
import { Partition, VERSION_PARTITION, copie, nouvellePartition } from '../partition.modele';
import {
  Charge, MAX_OCTETS, VERSION_PROTOCOLE, decadrer, encadrer, preparerCharge, relireCharge,
} from './transfert';

/**
 * Le **cadre** : la mise en un seul tampon de l'entête et de la charge, qui permet au relais
 * (`relais.service.ts`) de passer par un corps HTTP là où le canal direct envoie l'entête puis
 * les tronçons.
 *
 * Ce qui est éprouvé ici, et pourquoi :
 *
 * - l'**aller-retour** sur les quatre partitions du catalogue, à l'identique ;
 * - le **refus de tout ce qui est mal formé**, parce que `decadrer` lit dans le tampon une
 *   longueur qui vient du même tampon : c'est elle qui décide où couper, donc elle doit être
 *   contrôlée avant d'être crue ;
 * - le cas d'une **vue décalée** (`byteOffset` non nul), qui est la faute classique de ce genre de
 *   code : un `DataView` construit sur `.buffer` sans reporter l'offset lit les octets d'à côté,
 *   silencieusement et seulement quand la vue n'est pas au début de son tampon.
 */

/** Modifie la charge d'un cadre sans toucher à l'entête, pour éprouver le condensat. */
function abimerLaCharge(cadre: Uint8Array): Uint8Array {
  const copieCadre = cadre.slice();
  copieCadre[copieCadre.length - 1] ^= 0xff;
  return copieCadre;
}

/** Fabrique un cadre dont l'entête est remplacée par l'objet donné. */
function cadreAvecEntete(entete: unknown, charge: Uint8Array): Uint8Array {
  const tete = new TextEncoder().encode(JSON.stringify(entete));
  const sortie = new Uint8Array(4 + tete.length + charge.length);
  new DataView(sortie.buffer).setUint32(0, tete.length, false);
  sortie.set(tete, 4);
  sortie.set(charge, 4 + tete.length);
  return sortie;
}

describe('cadre du relais', () => {

  let prete: Charge;

  beforeEach(async () => {
    prete = await preparerCharge(CATALOGUE[0]);
  });

  // --------------------------------------------------------- aller-retour

  it('rend les quatre partitions du catalogue à l’identique', async () => {
    for (const origine of CATALOGUE) {
      const cadre = encadrer(await preparerCharge(origine));
      const { entete, charge } = decadrer(cadre);
      expect(entete.nom).toBe(origine.titre.slice(0, 120));
      expect(await relireCharge(entete, charge)).toEqual(origine);
    }
  });

  it('écrit la longueur de l’entête en gros-boutien sur quatre octets', () => {
    const cadre = encadrer(prete);
    const annoncee = new DataView(cadre.buffer, cadre.byteOffset).getUint32(0, false);
    const tete = JSON.parse(new TextDecoder().decode(cadre.subarray(4, 4 + annoncee)));
    expect(tete.v).toBe(VERSION_PROTOCOLE);
    expect(tete.sha256).toBe(prete.entete.sha256);
    expect(cadre.length).toBe(4 + annoncee + prete.charge.length);
  });

  it('se relit depuis une vue décalée dans un tampon plus grand', async () => {
    // La faute qu'on cherche : un `DataView` sur `.buffer` qui ignore `byteOffset` lirait ici
    // les sept octets de bourrage, et la longueur annoncée serait n'importe quoi.
    const cadre = encadrer(prete);
    const grand = new Uint8Array(7 + cadre.length + 5);
    grand.fill(0xab);
    grand.set(cadre, 7);
    const vue = grand.subarray(7, 7 + cadre.length);
    expect(vue.byteOffset).toBe(7);

    const { entete, charge } = decadrer(vue);
    expect(entete.sha256).toBe(prete.entete.sha256);
    expect(await relireCharge(entete, charge)).toEqual(CATALOGUE[0]);
  });

  it('survit à une partition vide et à une partition de 400 mesures', async () => {
    const vide = nouvellePartition('Essai');
    const aller = async (p: Partition) => {
      const { entete, charge } = decadrer(encadrer(await preparerCharge(p)));
      return relireCharge(entete, charge);
    };
    expect(await aller(vide)).toEqual(vide);

    const grande = copie(vide);
    while (grande.mesures.length < 400) grande.mesures.push(copie(vide).mesures[0]);
    const revenue = await aller(grande);
    expect(revenue.mesures.length).toBe(400);
  });

  // ------------------------------------------- ce qui arrive est non fiable

  describe('refuse ce qui est mal formé', () => {

    it('refuse un tampon trop court pour contenir ne serait-ce qu’une longueur', () => {
      for (const n of [0, 1, 4]) {
        expect(() => decadrer(new Uint8Array(n))).toThrowError(/incompletes/);
      }
    });

    it('refuse une longueur d’entête nulle, démesurée, ou plus grande que le tampon', () => {
      const faire = (longueur: number, total = 64) => {
        const cadre = new Uint8Array(total);
        new DataView(cadre.buffer).setUint32(0, longueur, false);
        return () => decadrer(cadre);
      };
      expect(faire(0)).toThrowError(/illisibles/);
      expect(faire(0xffffffff)).toThrowError(/illisibles/);
      expect(faire(64 * 1024 + 1)).toThrowError(/illisibles/);
      // La borne exacte : avec un tampon de 64 octets, `4 + longueur` ne doit pas le dépasser.
      // Un octet de trop est refusé sur la longueur…
      expect(faire(61, 64)).toThrowError(/illisibles/);
      // …et juste en dessous, ce n'est plus la longueur qui pèche mais le contenu. Le message
      // qui change est la preuve que les deux contrôles sont distincts, et que le second est
      // bien atteint.
      expect(faire(60, 64)).toThrowError(/enteteIllisible/);
    });

    it('refuse une entête qui n’est pas du JSON', () => {
      const cadre = new Uint8Array(4 + 3);
      new DataView(cadre.buffer).setUint32(0, 3, false);
      cadre.set(new TextEncoder().encode('{{{'), 4);
      expect(() => decadrer(cadre)).toThrowError(/enteteIllisible/);
    });

    it('refuse une autre version du protocole, et un autre type', () => {
      expect(() => decadrer(cadreAvecEntete({ ...prete.entete, v: 99 }, prete.charge)))
        .toThrowError(/versionPartage/);
      expect(() => decadrer(cadreAvecEntete({ ...prete.entete, type: 'autre' }, prete.charge)))
        .toThrowError(/typeInattendu/);
    });

    it('refuse une taille annoncée impossible', () => {
      for (const octets of [0, -1, 1.5, MAX_OCTETS + 1, NaN, '12' as unknown as number]) {
        expect(() => decadrer(cadreAvecEntete({ ...prete.entete, octets }, prete.charge)))
          .toThrowError(/tailleImpossible/);
      }
    });

    it('refuse un condensat annoncé qui n’est pas un SHA-256 hexadécimal', () => {
      for (const sha256 of ['', 'zz', 'A'.repeat(64), 'a'.repeat(63), 42 as unknown as string]) {
        expect(() => decadrer(cadreAvecEntete({ ...prete.entete, sha256 }, prete.charge)))
          .toThrowError(/condensatInvalide/);
      }
    });

    it('refuse une charge tronquée, ou plus longue que annoncé', async () => {
      const cadre = encadrer(prete);
      const { entete } = decadrer(cadre);

      const courte = cadre.subarray(0, cadre.length - 3);
      await expect(relireCharge(entete, decadrer(courte).charge)).rejects.toThrow(/tailleDifferente/);

      const longue = new Uint8Array(cadre.length + 3);
      longue.set(cadre);
      await expect(relireCharge(entete, decadrer(longue).charge)).rejects.toThrow(/tailleDifferente/);
    });

    it('refuse une charge dont un octet a changé', async () => {
      const { entete, charge } = decadrer(abimerLaCharge(encadrer(prete)));
      // Selon l'octet touché, `deflate-raw` échoue ou rend autre chose : les deux refus
      // conviennent, ce qui ne convient pas serait de laisser passer.
      await expect(relireCharge(entete, charge)).rejects.toThrow(/decompressionEchouee|nonConforme/);
    });

    it('refuse un objet qui n’est pas une partition', async () => {
      const faux = { ...nouvellePartition('Essai'), mesures: 'pas un tableau' } as unknown as Partition;
      const { entete, charge } = decadrer(encadrer(await preparerCharge(faux)));
      await expect(relireCharge(entete, charge)).rejects.toThrow(/partitionInvalide/);
    });

    it('dit de mettre à jour quand le modèle annoncé est plus récent', async () => {
      const future = { ...nouvellePartition('Essai'), version: VERSION_PARTITION + 5, mesures: null } as unknown as Partition;
      const { entete, charge } = decadrer(encadrer(await preparerCharge(future)));
      await expect(relireCharge(entete, charge)).rejects.toThrow(/versionRecente/);
    });
  });

  // ------------------------------------------------------------- l'émetteur

  it('refuse d’encadrer une entête anormalement longue', async () => {
    const p = nouvellePartition('Essai');
    // `preparerCharge` tronque le titre à 120 caractères, donc une entête démesurée ne peut
    // venir que d'un appelant qui l'a fabriquée lui-même. Le garde-fou est quand même là :
    // c'est lui qui borne ce que `decadrer` acceptera de l'autre côté.
    const enorme: Charge = {
      entete: { ...(await preparerCharge(p)).entete, nom: 'T'.repeat(70_000) },
      charge: new Uint8Array(4),
    };
    expect(() => encadrer(enorme)).toThrowError(/enteteLongue/);
  });

  it('annonce une taille de charge égale à ce qui est transmis', async () => {
    for (const partition of CATALOGUE) {
      const prete = await preparerCharge(partition);
      expect(prete.entete.octets).toBe(prete.charge.length);
      expect(prete.entete.modele).toBe(VERSION_PARTITION);
    }
  });
});
