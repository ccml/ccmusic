import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { Partition } from '../partition.modele';
import { decadrer, encadrer, preparerCharge, relireCharge } from './transfert';

/**
 * Partage d'une partition **par le backend**, quand il est joignable.
 *
 * Le chemin WebRTC d'`appairage.service.ts` ne demande aucun serveur, mais il demande beaucoup à
 * l'utilisateur : deux QR codes à se montrer, une caméra, une page servie en HTTPS, le même réseau
 * local, et une comparaison de quatre chiffres. Quand le backend répond, tout cela se réduit à un
 * dépôt et quatre chiffres tapés :
 *
 * ```
 * émetteur : dépose la partition + un code tiré au sort → montre le code
 * receveur : tape le code → reçoit la partition
 * ```
 *
 * ## Ce que le backend garantit, et ce qu'il ne garantit pas
 *
 * Il ne persiste rien : la partition vit en mémoire, trois minutes au plus, et disparaît dès
 * qu'elle est récupérée — un code ne sert **qu'une fois**. Mais il la voit en clair, là où DTLS
 * chiffrait le canal direct de bout en bout. C'est le compromis, et c'est une raison de garder le
 * chemin WebRTC au-delà du simple repli hors ligne.
 *
 * ## Deux choses dont ce service ne se charge pas
 *
 * **La validation de ce qui arrive** est dans `transfert.ts` (`decadrer` → `relireCharge`), partagée
 * avec le canal direct. Une partition reçue par le relais traverse exactement les mêmes contrôles —
 * condensat, puis `migrer` → `partitionValide` → `normaliser`. Dupliquer cette chaîne aurait été la
 * pire des économies.
 *
 * **L'enregistrement** : une partition reçue n'entre pas dans IndexedDB. Elle s'ouvre dans la page
 * avec la pastille « Modifiée · non enregistrée », comme un import de fichier.
 */

/** Ce que le dépôt rend à l'émetteur. Le jeton ne quitte pas cet appareil. */
export interface Depot {
  code: string;
  jeton: string;
  octets: number;
  resteS: number;
}

export type EtatDepot = 'en_attente' | 'recuperee' | 'expiree' | 'annulee';

export interface SuiviDepot {
  etat: EtatDepot;
  octets: number;
  resteS: number;
}

interface SanteRelais {
  actif: boolean;
  enAttente: number;
  ttlS: number;
  tailleMaxMo: number;
}

interface Sante {
  etat: string;
  relais?: SanteRelais;
}

/**
 * Nombre de codes essayés avant d'abandonner. Le backend refuse un code déjà pris (409) ; avec au
 * plus une centaine de dépôts simultanés sur dix mille codes, une collision est rare et deux
 * d'affilée improbables. Six essais mettent la probabilité d'échec hors de portée tout en bornant
 * la boucle, ce qui compte davantage : sans borne, un backend qui répondrait 409 à tout tournerait
 * sans fin.
 */
const ESSAIS_CODE = 6;

/** Période d'interrogation du suivi, côté émetteur. */
const PERIODE_SUIVI_MS = 2000;

/**
 * Détache les octets d'une vue en un `ArrayBuffer` à soi, et c'est **indispensable**, pas une
 * précaution de style.
 *
 * `HttpClient.serializeBody()` reconnaît un corps binaire par `value instanceof ArrayBuffer`
 * (`isArrayBuffer`, `@angular/common` v22). Une `Uint8Array` n'en est pas une : elle tombe sur la
 * branche suivante, « `typeof body === 'object'` », et part en **`JSON.stringify`**. Le corps
 * devient alors le texte `{"0":31,"1":139,…}`, que le backend stocke et rend fidèlement puisqu'il
 * relaie des octets opaques — et le receveur, lui, lit `{"0` comme une longueur d'entête
 * gros-boutienne et refuse « Données reçues illisibles ».
 *
 * C'est le défaut du 5 octobre, et il est passé sous une épreuve d'intégration qui employait
 * `fetch` : `fetch`, lui, accepte une `Uint8Array`. Éprouver le contrat du fil ne dit rien du
 * client qui le produit.
 *
 * Le `slice` reporte `byteOffset` et `byteLength` : une vue prise au milieu d'un tampon plus grand
 * ne doit pas emporter ce qui l'entoure.
 */
function versArrayBuffer(vue: Uint8Array): ArrayBuffer {
  return vue.buffer.slice(vue.byteOffset, vue.byteOffset + vue.byteLength) as ArrayBuffer;
}

@Injectable({ providedIn: 'root' })
export class RelaisService {

  private readonly http = inject(HttpClient);
  private readonly navigateur = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly base = (environment.apiBackend ?? '').replace(/\/$/, '');

  /** `null` tant qu'on n'a pas interrogé le service ; sinon, s'il peut relayer. */
  readonly disponible = signal<boolean | null>(null);

  /** Durée de vie d'un dépôt, telle que le backend l'annonce. */
  readonly ttlS = signal(180);

  /**
   * Interroge `/api/sante`.
   *
   * **On ne regarde pas `moteurPret`**, à la différence de `ScanService` : le relais ne touche ni
   * Audiveris ni le disque, et doit rester utilisable quand la reconnaissance, elle, ne l'est pas.
   */
  async verifier(): Promise<boolean> {
    if (!this.navigateur || !this.base) {
      this.disponible.set(false);
      return false;
    }
    try {
      const sante = await firstValueFrom(this.http.get<Sante>(`${this.base}/api/sante`));
      const pret = sante.etat === 'ok' && sante.relais?.actif === true;
      if (sante.relais?.ttlS) this.ttlS.set(sante.relais.ttlS);
      this.disponible.set(pret);
      return pret;
    } catch {
      this.disponible.set(false);
      return false;
    }
  }

  // ------------------------------------------------------------ Émetteur

  /**
   * Dépose la partition et rend le code à montrer. Réessaie tout seul avec un autre code si
   * celui-ci est déjà pris : l'utilisateur n'a pas à connaître ce détail.
   */
  async deposer(partition: Partition): Promise<Depot> {
    const corps = versArrayBuffer(encadrer(await preparerCharge(partition)));

    let derniere: unknown = null;
    for (let essai = 0; essai < ESSAIS_CODE; essai++) {
      const code = this.tirerCode();
      try {
        return await firstValueFrom(this.http.post<Depot>(`${this.base}/api/relais`, corps, {
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Code': code,
            'X-Nom': encodeURIComponent(partition.titre.slice(0, 120)),
          },
        }));
      } catch (erreur) {
        derniere = erreur;
        // 409 : le code était pris. Tous les autres refus sont définitifs — le
        // réessayer avec un code différent ne changerait rien et tournerait en rond.
        if (!(erreur instanceof HttpErrorResponse) || erreur.status !== 409) {
          throw new Error(await this.message(erreur));
        }
      }
    }
    throw new Error(await this.message(derniere));
  }

  /** Où en est le dépôt. Par jeton : le code ne doit jamais servir à interroger. */
  async suivre(jeton: string): Promise<SuiviDepot | null> {
    try {
      return await firstValueFrom(
        this.http.get<SuiviDepot>(`${this.base}/api/relais/jeton/${jeton}`)
      );
    } catch {
      return null;
    }
  }

  /**
   * Attend que le receveur ait pris la partition, ou que le dépôt s'éteigne. Rend l'état final.
   * `interrompu` permet à l'interface d'arrêter la boucle quand la modale se ferme.
   */
  async attendreRetrait(
    jeton: string,
    options: { interrompu?: () => boolean; surSuivi?: (s: SuiviDepot) => void } = {},
  ): Promise<EtatDepot> {
    for (;;) {
      if (options.interrompu?.()) return 'annulee';
      const suivi = await this.suivre(jeton);
      // Suivi introuvable : le backend a oublié le dépôt (redémarrage, ou purge du
      // suivi). On ne peut plus rien affirmer, et surtout pas tourner indéfiniment.
      if (!suivi) return 'expiree';
      options.surSuivi?.(suivi);
      if (suivi.etat !== 'en_attente') return suivi.etat;
      await new Promise(r => setTimeout(r, PERIODE_SUIVI_MS));
    }
  }

  /** L'émetteur renonce : la partition quitte la mémoire du backend tout de suite. */
  async annuler(jeton: string): Promise<void> {
    try {
      await firstValueFrom(this.http.delete(`${this.base}/api/relais/jeton/${jeton}`));
    } catch {
      // Déjà parti, déjà périmé, ou backend muet : dans les trois cas il n'y a
      // rien à faire, et le dépôt s'éteindra tout seul au bout du délai.
    }
  }

  // ------------------------------------------------------------ Receveur

  /**
   * Récupère la partition déposée sous ce code. L'appel **consomme** le dépôt : un échec de
   * validation après coup ne se rejoue pas, d'où l'intérêt d'avoir plafonné et vérifié avant de
   * croire quoi que ce soit.
   */
  async recuperer(code: string): Promise<Partition> {
    const propre = code.replace(/\D+/g, '');
    if (propre.length !== 4) throw new Error('Le code est composé de quatre chiffres.');

    let tampon: ArrayBuffer;
    try {
      tampon = await firstValueFrom(this.http.get(`${this.base}/api/relais/${propre}`, {
        responseType: 'arraybuffer',
      }));
    } catch (erreur) {
      throw new Error(await this.message(erreur));
    }

    const { entete, charge } = decadrer(new Uint8Array(tampon));
    return relireCharge(entete, charge);
  }

  // ------------------------------------------------------------ Outils

  /**
   * Quatre chiffres tirés du générateur du navigateur, et non de `Math.random` : c'est le seul
   * secret qui protège le transfert, et la limite d'essais du backend ne vaut que si le code n'est
   * pas devinable.
   */
  private tirerCode(): string {
    const octets = new Uint8Array(4);
    crypto.getRandomValues(octets);
    return [...octets].map(o => (o % 10).toString()).join('');
  }

  /**
   * Le message du serveur si on l'a. Avec `responseType: 'arraybuffer'`, le corps d'erreur arrive
   * lui aussi en octets : il faut le décoder à la main, sans quoi l'utilisateur ne lirait qu'un
   * code de statut là où le backend a pris la peine d'expliquer.
   */
  private async message(erreur: unknown): Promise<string> {
    if (!(erreur instanceof HttpErrorResponse)) return 'injoignable';
    if (erreur.status === 0) return 'injoignable';

    let corps: unknown = erreur.error;
    if (corps instanceof ArrayBuffer) {
      try { corps = JSON.parse(new TextDecoder().decode(new Uint8Array(corps))); } catch { corps = null; }
    } else if (corps instanceof Blob) {
      try { corps = JSON.parse(await corps.text()); } catch { corps = null; }
    } else if (typeof corps === 'string') {
      try { corps = JSON.parse(corps); } catch { /* laissé tel quel */ }
    }
    if (corps && typeof corps === 'object' && typeof (corps as { erreur?: string }).erreur === 'string') {
      return (corps as { erreur: string }).erreur;
    }
    if (erreur.status === 404) {
      return 'Aucune partition sous ce code. Il est peut-être expiré, déjà récupéré, ou mal saisi.';
    }
    return `Le service a répondu ${erreur.status}.`;
  }
}
