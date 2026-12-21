import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpRequest } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { CATALOGUE } from '../partition.catalogue';
import { RelaisService } from './relais.service';
import { decadrer, relireCharge } from './transfert';

/**
 * `RelaisService` vu **à travers `HttpClient`**, et c'est tout l'objet de ce fichier.
 *
 * Le défaut du 5 octobre est passé sous une épreuve d'intégration bout en bout qui marchait :
 * elle employait `fetch`, et `fetch` accepte une `Uint8Array` comme corps. `HttpClient`, non.
 * `serializeBody()` reconnaît un corps binaire par `value instanceof ArrayBuffer` — une
 * `Uint8Array` n'en est pas une, elle tombe sur la branche « objet » et part en
 * **`JSON.stringify`**. Le backend relayait donc fidèlement le texte `{"0":31,"1":139,…}`, et le
 * receveur refusait « Données reçues illisibles ».
 *
 * **Éprouver le contrat du fil ne dit rien du client qui le produit.** D'où ces tests, qui
 * regardent ce que `HttpClient` emporte vraiment : le type du corps, et ses octets.
 */
/**
 * La charge est comprimée de façon asynchrone avant l'envoi : la requête ne part qu'après
 * quelques tours de boucle. On l'attend au lieu d'exiger qu'elle soit déjà partie.
 */
async function attendreRequete(
  http: HttpTestingController,
  critere: (r: HttpRequest<unknown>) => boolean,
): Promise<TestRequest> {
  for (let tour = 0; tour < 200; tour++) {
    const trouvees = http.match(critere);
    if (trouvees.length) return trouvees[0];
    await new Promise((fin) => setTimeout(fin, 0));
  }
  return http.expectOne(critere);
}

/**
 * Corps JSON en octets, pour une requête en `responseType: 'arraybuffer'` : le backend répond
 * en JSON, mais le client le reçoit en octets. Construit avec l'`ArrayBuffer` global, que
 * `HttpTestingController` reconnaît (celui de `TextEncoder` peut venir d'un autre domaine JS).
 */
function enOctets(valeur: unknown): ArrayBuffer {
  const encode = new TextEncoder().encode(JSON.stringify(valeur));
  const tampon = new ArrayBuffer(encode.length);
  new Uint8Array(tampon).set(encode);
  return tampon;
}

describe('RelaisService', () => {

  let service: RelaisService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), RelaisService],
    });
    service = TestBed.inject(RelaisService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  // ------------------------------------------------------ le corps du dépôt

  describe('le dépôt', () => {

    it('envoie un ArrayBuffer, et non un objet que HttpClient sérialiserait en JSON', async () => {
      const promesse = service.deposer(CATALOGUE[0]);
      const requete = await attendreRequete(http, r => r.url.endsWith('/api/relais'));

      // Le cœur du test. `instanceof ArrayBuffer` est exactement le prédicat
      // d'`isArrayBuffer` dans `@angular/common` : c'est lui qui décide si le corps
      // part tel quel ou passe par `JSON.stringify`.
      expect(requete.request.body instanceof ArrayBuffer).toBe(true);
      expect(requete.request.body instanceof Uint8Array).toBe(false);

      // Et la preuve par le résultat : ce que `serializeBody` rendra n'est pas du texte.
      expect(typeof requete.request.serializeBody()).not.toBe('string');

      requete.flush({ code: '4271', jeton: 'j'.repeat(32), octets: 10, resteS: 180 });
      expect((await promesse).code).toBe('4271');
    });

    it('envoie un corps relisible : decadrer le reconnaît et rend la partition', async () => {
      const promesse = service.deposer(CATALOGUE[0]);
      const requete = await attendreRequete(http, r => r.url.endsWith('/api/relais'));

      // On fait au corps envoyé ce que le receveur fera des octets reçus. Si le corps
      // avait été sérialisé en JSON, `decadrer` lèverait « Données reçues illisibles ».
      const { entete, charge } = decadrer(new Uint8Array(requete.request.body as ArrayBuffer));
      expect(entete.nom).toBe(CATALOGUE[0].titre);
      expect(await relireCharge(entete, charge)).toEqual(CATALOGUE[0]);

      requete.flush({ code: '4271', jeton: 'j'.repeat(32), octets: 10, resteS: 180 });
      await promesse;
    });

    it('annonce le type et le code dans les en-têtes', async () => {
      const promesse = service.deposer(CATALOGUE[0]);
      const requete = await attendreRequete(http, r => r.url.endsWith('/api/relais'));
      expect(requete.request.headers.get('Content-Type')).toBe('application/octet-stream');
      expect(requete.request.headers.get('X-Code')).toMatch(/^[0-9]{4}$/);
      requete.flush({ code: '4271', jeton: 'j'.repeat(32), octets: 10, resteS: 180 });
      await promesse;
    });

    it('réessaie avec un autre code sur un 409, et pas sur un autre refus', async () => {
      const promesse = service.deposer(CATALOGUE[0]);

      const premier = await attendreRequete(http, r => r.url.endsWith('/api/relais'));
      const code1 = premier.request.headers.get('X-Code');
      premier.flush({ erreur: 'Ce code est déjà pris' }, { status: 409, statusText: 'Conflict' });

      const second = await attendreRequete(http, r => r.url.endsWith('/api/relais'));
      expect(second.request.headers.get('X-Code')).toMatch(/^[0-9]{4}$/);
      // Le corps est réemployé tel quel : on ne recomprime pas la partition à chaque essai.
      expect((second.request.body as ArrayBuffer).byteLength)
        .toBe((premier.request.body as ArrayBuffer).byteLength);
      second.flush({ code: second.request.headers.get('X-Code'), jeton: 'j'.repeat(32), octets: 10, resteS: 180 });

      const depot = await promesse;
      expect(depot.jeton.length).toBe(32);
      expect(code1).toMatch(/^[0-9]{4}$/);
    });

    it('abandonne tout de suite sur un refus définitif, sans tirer d’autre code', async () => {
      const promesse = service.deposer(CATALOGUE[0]);
      (await attendreRequete(http, r => r.url.endsWith('/api/relais')))
        .flush({ erreur: 'Trop de partages en cours ; réessayez dans trois minutes.' },
          { status: 503, statusText: 'Service Unavailable' });
      await expect(promesse).rejects.toThrow(/Trop de partages en cours/);
      http.expectNone(r => r.url.endsWith('/api/relais'));
    });
  });

  // -------------------------------------------------------- la récupération

  describe('la récupération', () => {

    it('demande un arraybuffer et rend la partition', async () => {
      // On fabrique le corps exactement comme le dépôt le ferait, en passant par le service.
      const envoi = service.deposer(CATALOGUE[1]);
      const depot = await attendreRequete(http, r => r.url.endsWith('/api/relais'));
      const cadre = depot.request.body as ArrayBuffer;
      depot.flush({ code: '1234', jeton: 'j'.repeat(32), octets: cadre.byteLength, resteS: 180 });
      await envoi;

      const promesse = service.recuperer('1234');
      const requete = await attendreRequete(http, r => r.url.endsWith('/api/relais/1234'));
      expect(requete.request.responseType).toBe('arraybuffer');
      requete.flush(cadre);

      expect(await promesse).toEqual(CATALOGUE[1]);
    });

    it('refuse un code qui n’est pas quatre chiffres, sans toucher au réseau', async () => {
      for (const mauvais of ['', '12', '12345', 'abcd']) {
        await expect(service.recuperer(mauvais)).rejects.toThrow(/quatre chiffres/);
      }
      http.expectNone(() => true);
    });

    it('ne garde que les chiffres de ce qui est tapé', async () => {
      const promesse = service.recuperer(' 12-34 ');
      (await attendreRequete(http, r => r.url.endsWith('/api/relais/1234')))
        .flush(enOctets({ erreur: 'Aucune partition sous ce code.' }), { status: 404, statusText: 'Not Found' });
      await expect(promesse).rejects.toThrow(/Aucune partition/);
    });

    it('décode le message d’erreur du backend malgré le responseType arraybuffer', async () => {
      // Le piège symétrique du précédent : avec `responseType: 'arraybuffer'`, le **corps
      // d'erreur** arrive lui aussi en octets. Sans le décodage à la main, l'utilisateur ne
      // lirait qu'un code de statut là où le backend a pris la peine d'expliquer.
      const promesse = service.recuperer('9999');
      (await attendreRequete(http, r => r.url.endsWith('/api/relais/9999')))
        .flush(enOctets({ erreur: 'Trop de codes erronés ; patientez avant de réessayer.' }),
          { status: 429, statusText: 'Too Many Requests' });
      await expect(promesse).rejects.toThrow(/Trop de codes erronés/);
    });
  });

  // ---------------------------------------------------------------- la sonde

  describe('la sonde', () => {

    it('ne regarde pas moteurPret : le relais ne dépend pas d’Audiveris', async () => {
      const promesse = service.verifier();
      (await attendreRequete(http, r => r.url.endsWith('/api/sante'))).flush({
        etat: 'ok',
        moteurPret: false,   // la reconnaissance est en panne…
        relais: { actif: true, enAttente: 0, ttlS: 180, tailleMaxMo: 8 },
      });
      expect(await promesse).toBe(true);   // …le partage, non
      expect(service.disponible()).toBe(true);
      expect(service.ttlS()).toBe(180);
    });

    it('retient le ttl annoncé par le backend', async () => {
      const promesse = service.verifier();
      (await attendreRequete(http, r => r.url.endsWith('/api/sante'))).flush({
        etat: 'ok', relais: { actif: true, enAttente: 0, ttlS: 90, tailleMaxMo: 8 },
      });
      await promesse;
      expect(service.ttlS()).toBe(90);
    });

    it('conclut à l’indisponibilité quand le relais est désactivé ou absent', async () => {
      for (const corps of [
        { etat: 'ok', relais: { actif: false, enAttente: 0, ttlS: 180, tailleMaxMo: 8 } },
        { etat: 'ok' },                 // un backend d'avant le relais
        { etat: 'degrade', relais: { actif: true, enAttente: 0, ttlS: 180, tailleMaxMo: 8 } },
      ]) {
        const promesse = service.verifier();
        (await attendreRequete(http, r => r.url.endsWith('/api/sante'))).flush(corps);
        expect(await promesse).toBe(false);
      }
    });

    it('conclut à l’indisponibilité quand le service ne répond pas', async () => {
      const promesse = service.verifier();
      (await attendreRequete(http, r => r.url.endsWith('/api/sante')))
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
      expect(await promesse).toBe(false);
    });
  });

  // ------------------------------------------------------------------ suivi

  describe('le suivi et l’annulation', () => {

    it('interroge par jeton, jamais par code', async () => {
      const promesse = service.suivre('a'.repeat(32));
      const requete = await attendreRequete(http, r => r.url.includes('/api/relais/jeton/'));
      expect(requete.request.url).toContain('a'.repeat(32));
      requete.flush({ etat: 'en_attente', octets: 1518, resteS: 174 });
      expect((await promesse)?.etat).toBe('en_attente');
    });

    it('rend null sur un jeton inconnu plutôt que de lever', async () => {
      const promesse = service.suivre('b'.repeat(32));
      (await attendreRequete(http, r => r.url.includes('/api/relais/jeton/')))
        .flush({ erreur: 'inconnu' }, { status: 404, statusText: 'Not Found' });
      expect(await promesse).toBeNull();
    });

    it('annule par DELETE, et avale l’échec : il n’y a rien à faire de plus', async () => {
      const promesse = service.annuler('c'.repeat(32));
      const requete = await attendreRequete(http, r => r.url.includes('/api/relais/jeton/'));
      expect(requete.request.method).toBe('DELETE');
      requete.flush({ erreur: 'inconnu' }, { status: 404, statusText: 'Not Found' });
      await promesse;
    });

    it('cesse d’attendre dès que le dépôt n’est plus en attente', async () => {
      const promesse = service.attendreRetrait('d'.repeat(32));
      (await attendreRequete(http, r => r.url.includes('/api/relais/jeton/')))
        .flush({ etat: 'recuperee', octets: 1518, resteS: 0 });
      expect(await promesse).toBe('recuperee');
    });

    it('rend « expiree » quand le backend a oublié le dépôt, au lieu de tourner sans fin', async () => {
      const promesse = service.attendreRetrait('e'.repeat(32));
      (await attendreRequete(http, r => r.url.includes('/api/relais/jeton/')))
        .flush({ erreur: 'inconnu' }, { status: 404, statusText: 'Not Found' });
      expect(await promesse).toBe('expiree');
    });

    it('s’arrête quand l’interface le demande, sans interroger', async () => {
      expect(await service.attendreRetrait('f'.repeat(32), { interrompu: () => true }))
        .toBe('annulee');
      http.expectNone(() => true);
    });
  });
});
