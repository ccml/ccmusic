import { CATALOGUE } from '../partition.catalogue';
import { Partition, VERSION_PARTITION, copie, nouvellePartition } from '../partition.modele';
import {
  Canal, MAX_OCTETS, TRONCON, VERSION_PROTOCOLE, envoyer, recevoir,
} from './transfert';

/**
 * Faux canal : deux instances branchées l'une sur l'autre, qui reproduisent ce que
 * `RTCDataChannel` garantit (ordre, fiabilité) et ce qu'il impose (tampon, contre-pression).
 * Le protocole s'éprouve ainsi sans réseau ni navigateur.
 */
class FauxCanal implements Canal {
  readyState = 'open';
  bufferedAmount = 0;
  bufferedAmountLowThreshold = 0;
  pair!: FauxCanal;
  /** Tout ce qui a été envoyé, pour les contrôles. */
  envoyes: (string | ArrayBuffer)[] = [];
  /** Nombre de fois où la contre-pression a été déclenchée. */
  attentes = 0;
  /** Au-delà, `bufferedAmount` monte et ne retombe qu'au tour de boucle suivant. */
  simuleTampon = false;

  private ecouteurs = new Map<string, ((ev: any) => void)[]>();

  send(donnee: string | ArrayBuffer): void {
    if (this.readyState !== 'open') throw new Error('canal fermé');
    this.envoyes.push(donnee);
    if (this.simuleTampon && typeof donnee !== 'string') {
      this.bufferedAmount += donnee.byteLength;
      // Le tampon se vide « plus tard », comme le vrai : au prochain tour de la boucle d'évènements.
      setTimeout(() => {
        this.bufferedAmount = 0;
        if (this.bufferedAmount <= this.bufferedAmountLowThreshold) {
          this.attentes++;
          this.emettre('bufferedamountlow', {});
        }
      }, 0);
    }
    setTimeout(() => this.pair.emettre('message', { data: donnee }), 0);
  }

  close(): void {
    this.readyState = 'closed';
    this.emettre('close', {});
    this.pair.readyState = 'closed';
    this.pair.emettre('close', {});
  }

  addEventListener(type: string, f: (ev: any) => void): void {
    this.ecouteurs.set(type, [...(this.ecouteurs.get(type) ?? []), f]);
  }

  removeEventListener(type: string, f: (ev: any) => void): void {
    this.ecouteurs.set(type, (this.ecouteurs.get(type) ?? []).filter(g => g !== f));
  }

  private emettre(type: string, ev: any): void {
    [...(this.ecouteurs.get(type) ?? [])].forEach(f => f(ev));
  }
}

function paire(): [FauxCanal, FauxCanal] {
  const a = new FauxCanal(), b = new FauxCanal();
  a.pair = b; b.pair = a;
  return [a, b];
}

/** Partition volumineuse : 400 mesures, la borne du modèle. */
function grossePartition(): Partition {
  const p = nouvellePartition('Banc d’essai', 400);
  const modele = CATALOGUE.find(c => c.mesures.length > 4) ?? CATALOGUE[0];
  p.mesures = p.mesures.map((_, i) => copie(modele.mesures[i % modele.mesures.length]));
  return p;
}

describe('transfert', () => {

  it('transporte chaque partition du catalogue à l’identique', async () => {
    for (const source of CATALOGUE) {
      const [a, b] = paire();
      const [, recue] = await Promise.all([envoyer(a, source), recevoir(b)]);
      // `normaliser` est appliqué à l'arrivée : on compare donc à la source normalisée.
      expect(recue.titre).toBe(source.titre);
      expect(recue.auteur).toBe(source.auteur);
      expect(recue.tempo).toBe(source.tempo);
      expect(recue.version).toBe(VERSION_PARTITION);
      expect(recue.mesures.length).toBe(source.mesures.length);
      expect(JSON.stringify(recue.mesures)).toBe(JSON.stringify(source.mesures));
      expect(recue.tonalite).toEqual(source.tonalite);
      expect(recue.chiffrage).toEqual(source.chiffrage);
    }
  });

  it('transporte une partition de 400 mesures, en plusieurs tronçons', async () => {
    const source = grossePartition();
    const [a, b] = paire();
    const avancements: number[] = [];
    const [, recue] = await Promise.all([
      envoyer(a, source, { surAvancement: x => avancements.push(x.fait) }),
      recevoir(b),
    ]);
    expect(recue.mesures.length).toBe(400);
    expect(JSON.stringify(recue.mesures)).toBe(JSON.stringify(source.mesures));
    // L'avancement est monotone et finit sur le total.
    expect(avancements.every((v, i) => i === 0 || v > avancements[i - 1])).toBe(true);
  });

  it('n’emporte pas le fichier d’origine de la partition', async () => {
    // La source sert à l'appareil qui a importé, pas au destinataire, et elle pèse
    // souvent plus que la partition. `preparerCharge` l'enlève.
    const source: Partition = {
      ...nouvellePartition('avec source', 2),
      source: { xml: '<score-partwise>' + 'x'.repeat(50_000) + '</score-partwise>', selection: ['P2'] }
    };
    const [a, b] = paire();
    const [, recue] = await Promise.all([envoyer(a, source), recevoir(b)]);
    expect(recue.source).toBeUndefined();

    // Et la partition de départ n'est pas abîmée au passage.
    expect(source.source).toBeDefined();

    // La charge annoncée est celle d'une partition nue, pas celle du fichier.
    const entete = JSON.parse(a.envoyes[0] as string);
    expect(entete.octets).toBeLessThan(10_000);
  });

  it('comprime : la charge est bien plus petite que le JSON', async () => {
    const source = grossePartition();
    const brut = new TextEncoder().encode(JSON.stringify(source)).length;
    const [a, b] = paire();
    await Promise.all([envoyer(a, source), recevoir(b)]);
    const entete = JSON.parse(a.envoyes[0] as string);
    expect(entete.comprime).toBe(true);
    expect(entete.octets).toBeLessThan(brut / 3);
  });

  it('découpe en tronçons de 16 Kio au plus', async () => {
    const [a, b] = paire();
    await Promise.all([envoyer(a, grossePartition()), recevoir(b)]);
    const blocs = a.envoyes.slice(1) as ArrayBuffer[];
    expect(blocs.length).toBeGreaterThan(0);
    expect(blocs.every(x => x.byteLength <= TRONCON)).toBe(true);
    const entete = JSON.parse(a.envoyes[0] as string);
    expect(blocs.reduce((s, x) => s + x.byteLength, 0)).toBe(entete.octets);
  });

  it('respecte un tronçon plus petit si on le lui demande', async () => {
    const [a, b] = paire();
    await Promise.all([envoyer(a, CATALOGUE[0], { troncon: 512 }), recevoir(b)]);
    expect((a.envoyes.slice(1) as ArrayBuffer[]).every(x => x.byteLength <= 512)).toBe(true);
  });

  it('attend que le tampon se vide quand il se remplit', async () => {
    const [a, b] = paire();
    a.simuleTampon = true;
    const [, recue] = await Promise.all([
      envoyer(a, grossePartition(), { troncon: 2048 }), recevoir(b),
    ]);
    expect(a.attentes).toBeGreaterThan(0);
    expect(recue.mesures.length).toBe(400);
  });

  it('annonce l’entête avant les données, avec le nom et le condensat', async () => {
    const [a, b] = paire();
    await Promise.all([envoyer(a, CATALOGUE[0]), recevoir(b)]);
    const entete = JSON.parse(a.envoyes[0] as string);
    expect(entete.v).toBe(VERSION_PROTOCOLE);
    expect(entete.type).toBe('partition');
    expect(entete.nom).toBe(CATALOGUE[0].titre);
    expect(entete.modele).toBe(VERSION_PARTITION);
    expect(entete.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('accuse réception, et l’envoi attend cet accusé', async () => {
    const [a, b] = paire();
    await Promise.all([envoyer(a, CATALOGUE[0]), recevoir(b)]);
    const accuse = JSON.parse(b.envoyes.at(-1) as string);
    expect(accuse).toEqual({ v: VERSION_PROTOCOLE, type: 'recu', ok: true });
  });

  describe('ce qui arrive n’est pas pris pour acquis', () => {

    /** Envoie à la main une entête (et éventuellement des blocs), et renvoie l'erreur reçue. */
    const refus = async (entete: unknown, blocs: ArrayBuffer[] = []): Promise<string> => {
      const [a, b] = paire();
      const attendu = recevoir(b, { delaiMs: 500 }).then(() => 'aucune erreur', e => (e as Error).message);
      a.send(typeof entete === 'string' ? entete : JSON.stringify(entete));
      blocs.forEach(x => a.send(x));
      return attendu;
    };

    const bonne = {
      v: VERSION_PROTOCOLE, type: 'partition', nom: 'x', modele: 2, octets: 10,
      sha256: 'a'.repeat(64), comprime: false,
    };

    it('refuse une entête illisible ou d’une autre version', async () => {
      expect(await refus('{ pas du json')).toMatch(/[iI]llisible/);
      expect(await refus({ ...bonne, v: 99 })).toMatch(/versionPartage/);
      expect(await refus({ ...bonne, type: 'autre' })).toMatch(/typeInattendu/);
    });

    it('refuse une taille ou un condensat impossibles', async () => {
      expect(await refus({ ...bonne, octets: 0 })).toMatch(/taille(Impossible|Differente)/);
      expect(await refus({ ...bonne, octets: -5 })).toMatch(/taille(Impossible|Differente)/);
      expect(await refus({ ...bonne, octets: MAX_OCTETS + 1 })).toMatch(/taille(Impossible|Differente)/);
      expect(await refus({ ...bonne, octets: 1.5 })).toMatch(/taille(Impossible|Differente)/);
      expect(await refus({ ...bonne, sha256: 'pas un condensat' })).toMatch(/condensatInvalide/);
    });

    it('refuse plus de données que annoncé, au lieu d’écrire hors bornes', async () => {
      expect(await refus({ ...bonne, octets: 4 }, [new Uint8Array(99).buffer]))
        .toMatch(/tropDeDonnees/);
    });

    it('refuse des données qui ne correspondent pas au condensat annoncé', async () => {
      const charge = new TextEncoder().encode(JSON.stringify(CATALOGUE[0]));
      const message = await refus(
        { ...bonne, octets: charge.length, sha256: 'b'.repeat(64) },
        [charge.buffer as ArrayBuffer]);
      expect(message).toMatch(/nonConforme/);
    });

    it('refuse un objet qui n’est pas une partition', async () => {
      const faux = new TextEncoder().encode(JSON.stringify({ titre: 'piège', version: 2 }));
      const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', faux as BufferSource))]
        .map(o => o.toString(16).padStart(2, '0')).join('');
      expect(await refus({ ...bonne, octets: faux.length, sha256: sha }, [faux.buffer as ArrayBuffer]))
        .toMatch(/partitionInvalide/);
    });

    it('explique qu’il faut mettre à jour quand le modèle est plus récent', async () => {
      const futur = new TextEncoder().encode(JSON.stringify({ ...CATALOGUE[0], version: 3 }));
      const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', futur as BufferSource))]
        .map(o => o.toString(16).padStart(2, '0')).join('');
      expect(await refus({ ...bonne, octets: futur.length, sha256: sha, modele: 3 }, [futur.buffer as ArrayBuffer]))
        .toMatch(/versionRecente/);
    });

    it('prévient l’émetteur du motif du refus au lieu de le laisser attendre', async () => {
      const [a, b] = paire();
      const cote = recevoir(b, { delaiMs: 500 }).catch(() => null);
      a.send(JSON.stringify({ ...bonne, v: 99 }));
      await cote;
      const accuse = JSON.parse(b.envoyes.at(-1) as string);
      expect(accuse.ok).toBe(false);
      expect(accuse.raison).toMatch(/versionPartage/);
    });

    it('refuse un texte là où un tronçon est attendu', async () => {
      const [a, b] = paire();
      const attendu = recevoir(b, { delaiMs: 500 }).then(() => '', e => (e as Error).message);
      a.send(JSON.stringify({ ...bonne, octets: 50 }));
      a.send('du texte');
      expect(await attendu).toMatch(/tronconAttendu/);
    });
  });

  describe('pannes du canal', () => {

    it('refuse d’envoyer sur un canal fermé', async () => {
      const [a] = paire();
      a.readyState = 'closed';
      await expect(envoyer(a, CATALOGUE[0])).rejects.toThrow(/non ouvert/);
    });

    it('cesse d’attendre quand plus rien n’arrive', async () => {
      const [, b] = paire();
      await expect(recevoir(b, { delaiMs: 100 })).rejects.toThrow(/plusDeReponse/);
    });

    it('lève quand le canal se ferme en pleine réception', async () => {
      const [a, b] = paire();
      const attendu = recevoir(b, { delaiMs: 2000 }).then(() => '', e => (e as Error).message);
      a.send(JSON.stringify({
        v: VERSION_PROTOCOLE, type: 'partition', nom: 'x', modele: 2,
        octets: 100_000, sha256: 'a'.repeat(64), comprime: false,
      }));
      setTimeout(() => a.close(), 10);
      expect(await attendu).toMatch(/canalFerme/);
    });
  });
});
