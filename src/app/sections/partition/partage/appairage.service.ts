import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Appairage, Role, compacterSdp, decompacter, versSdp } from './sdp-compact';
import { depuisBase45, versBase45 } from './base45';

/**
 * Appairage de deux appareils par QR code, et ouverture d'un `RTCDataChannel` direct.
 *
 * Aucun serveur : `iceServers: []`, donc **candidats host seulement** et liaison sur le réseau
 * local. L'appareil qui détient la partition est l'**émetteur** (il fait l'offre), l'autre le
 * **receveur**. Chacun montre un code à l'autre : l'émetteur d'abord, le receveur en réponse.
 *
 * Rien n'est envoyé avant que l'utilisateur ait confirmé le code à 4 chiffres (voir
 * `attendreConfirmation`). La liaison DTLS, elle, s'établit dès que les deux descriptions sont
 * posées — c'est le propre de WebRTC ; ce qui est retenu, c'est la **donnée**.
 */

export type EtatAppairage =
  | 'repos'
  /** On tient notre code, on attend celui de l'autre appareil. */
  | 'mon-code'
  /** Receveur : il faut d'abord scanner l'offre. */
  | 'attente-offre'
  /** Les deux descriptions sont posées : l'utilisateur compare les 4 chiffres. */
  | 'confirmation'
  | 'connecte'
  | 'echec';

/** Durée de validité d'un code. Au-delà, les identifiants ICE sont périmés et l'on recommence. */
export const PEREMPTION_MS = 90_000;

/** Délai au-delà duquel on cesse d'attendre les candidats (sans STUN, c'est immédiat). */
const DELAI_GATHERING_MS = 1_500;

/** Délai d'ouverture du canal après confirmation. */
const DELAI_CANAL_MS = 15_000;

@Injectable()
export class AppairageService {

  private readonly navigateur = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _etat = signal<EtatAppairage>('repos');
  readonly etat = this._etat.asReadonly();

  /** Le code à montrer, en base45. `null` tant qu'il n'y a rien à montrer. */
  private readonly _monCode = signal<string | null>(null);
  readonly monCode = this._monCode.asReadonly();

  /** Les 4 chiffres à comparer de visu avec l'autre appareil. */
  private readonly _confirmation = signal<string | null>(null);
  readonly confirmation = this._confirmation.asReadonly();

  private readonly _erreur = signal<string | null>(null);
  readonly erreur = this._erreur.asReadonly();

  /** Vrai si la caméra n'est pas utilisable : l'interface doit alors proposer le collage du code. */
  private readonly _cameraRefusee = signal(false);
  readonly cameraRefusee = this._cameraRefusee.asReadonly();

  /** Instant de péremption du code affiché, pour le décompte dans l'interface. */
  private readonly _perimeA = signal<number | null>(null);
  readonly perimeA = this._perimeA.asReadonly();

  readonly pret = computed(() => this._etat() === 'connecte');

  private pc: RTCPeerConnection | null = null;
  private canal: RTCDataChannel | null = null;
  private role: Role = 'offre';
  private mien: Appairage | null = null;
  private sien: Appairage | null = null;
  private minuterie: ReturnType<typeof setTimeout> | null = null;
  /**
   * L'accord de l'utilisateur, posé **dès le démarrage** et non à la première attente : sinon un
   * `confirmer()` appelé avant `attendreConfirmation()` serait perdu, et l'attente ne finirait
   * jamais. L'ordre des deux appels ne doit rien changer.
   */
  private porte: Promise<void> | null = null;
  private ouvrirPorte: (() => void) | null = null;
  /**
   * Tenue quand le canal est ouvert. Elle est posée dès la création de la connexion, **avant** que
   * le canal existe : côté receveur il n'arrive que par `ondatachannel`, donc après la poignée de
   * main DTLS — soit bien après que l'utilisateur a confirmé les chiffres.
   */
  private canalPret: Promise<RTCDataChannel> | null = null;
  private ouvrir: ((c: RTCDataChannel) => void) | null = null;
  private echouerCanal: ((e: Error) => void) | null = null;

  // ---------------------------------------------------------------- Démarrage

  /**
   * Émetteur : prépare l'offre et le code à montrer.
   *
   * La caméra est demandée **avant** de constituer les candidats : Chrome masque les candidats host
   * derrière un nom mDNS `<uuid>.local` tant que l'origine n'a pas de permission média persistante.
   * En la demandant d'abord, on obtient les vraies adresses locales et la liaison ne dépend plus de
   * la résolution mDNS. Si elle est refusée, on continue quand même : le format porte le nom mDNS,
   * et l'interface bascule sur le collage du code.
   */
  async emettre(): Promise<void> {
    this.reinitialiser();
    this.role = 'offre';
    await this.autoriserCamera();
    const pc = this.creerPc();
    this.brancherCanal(pc.createDataChannel('partition', { ordered: true }));
    await pc.setLocalDescription(await pc.createOffer());
    await this.attendreGathering(pc);
    this.poserMonCode(pc);
    this._etat.set('mon-code');
  }

  /** Receveur : il n'a rien à montrer tant qu'il n'a pas lu l'offre. */
  async recevoir(): Promise<void> {
    this.reinitialiser();
    this.role = 'reponse';
    await this.autoriserCamera();
    this.creerPc().addEventListener('datachannel', ev => this.brancherCanal(ev.channel));
    this._etat.set('attente-offre');
  }

  // ---------------------------------------------------------------- Code de l'autre appareil

  /**
   * Reçoit le code de l'autre appareil, qu'il vienne de la caméra ou d'un collage.
   * Lève un message lisible : c'est lui que l'interface affiche.
   */
  async lireCodeDistant(code: string): Promise<void> {
    const pc = this.pc;
    if (!pc) throw new Error('appairage non démarré');

    const sien = decompacter(depuisBase45(code.trim().toUpperCase()));
    if (sien.role === this.role) {
      throw new Error(sien.role === 'offre'
        ? 'partition.partage.erreurs.codeOffre'
        : 'partition.partage.erreurs.codeReponse');
    }
    if (!sien.candidats.length) {
      throw new Error('partition.partage.erreurs.adresseAutre');
    }
    this.sien = sien;

    await pc.setRemoteDescription({
      type: sien.role === 'offre' ? 'offer' : 'answer',
      sdp: versSdp(sien),
    });

    if (this.role === 'reponse') {
      await pc.setLocalDescription(await pc.createAnswer());
      await this.attendreGathering(pc);
      this.poserMonCode(pc);
    }

    this._confirmation.set(await this.chiffresConfirmation());
    this._etat.set('confirmation');
  }

  // ---------------------------------------------------------------- Confirmation

  /**
   * Promesse tenue quand l'utilisateur a confirmé les 4 chiffres **et** que le canal est ouvert.
   * Le transfert l'attend : c'est ce qui garantit qu'aucune donnée ne part vers un appareil
   * qui aurait seulement photographié l'écran.
   *
   * Les deux conditions sont attendues dans cet ordre, et non ensemble : la poignée de main DTLS
   * part dès que les deux descriptions sont posées — c'est le propre de WebRTC, on ne peut pas la
   * retenir. Ce qui est retenu, c'est la **donnée**.
   */
  async attendreConfirmation(): Promise<void> {
    if (!this.porte) throw new Error('appairage non démarré');
    await this.porte;

    const pret = this.canalPret;
    if (!pret) throw new Error('appairage non démarré');
    const limite = new Promise<never>((_, non) => setTimeout(
      () => non(new Error('partition.partage.erreurs.canalNonOuvert')),
      DELAI_CANAL_MS));
    await Promise.race([pret, limite]);
  }

  /** L'utilisateur a vu les mêmes 4 chiffres des deux côtés. */
  confirmer(): void {
    this.arreterPeremption();
    this.ouvrirPorte?.();
  }

  /** Les chiffres diffèrent, ou l'utilisateur renonce : on ferme sans rien envoyer. */
  refuser(): void {
    this.echouer('partition.partage.erreurs.abandonne');
  }

  /** Le canal ouvert, pour le transfert. */
  canalOuvert(): RTCDataChannel {
    if (!this.canal || this.canal.readyState !== 'open') throw new Error('canal non ouvert');
    return this.canal;
  }

  /**
   * Le canal dès qu'il s'ouvre, **sans attendre la confirmation de l'utilisateur**.
   *
   * C'est ce dont le receveur a besoin : un `RTCDataChannel` ne tamponne rien, et l'émetteur
   * envoie son entête dès que **son** utilisateur a confirmé. Si le receveur n'attachait son
   * écouteur qu'après **sa** propre confirmation, cette entête serait perdue et la réception
   * resterait à attendre jusqu'au délai. Il écoute donc tout de suite — rien ne sort de l'appareil
   * pour autant — et ne montre la partition qu'une fois les chiffres confirmés.
   */
  attendreCanal(): Promise<RTCDataChannel> {
    if (!this.canalPret) return Promise.reject(new Error('appairage non démarré'));
    return this.canalPret;
  }

  fermer(): void {
    this.arreterPeremption();
    try { this.canal?.close(); } catch { /* déjà fermé */ }
    try { this.pc?.close(); } catch { /* déjà fermé */ }
    this.canal = null;
    this.pc = null;
  }

  // ---------------------------------------------------------------- Interne

  private reinitialiser(): void {
    this.fermer();
    this.mien = this.sien = null;
    this.canalPret = null;
    this.ouvrir = this.echouerCanal = null;
    this.porte = new Promise<void>(ok => { this.ouvrirPorte = ok; });
    this._monCode.set(null);
    this._confirmation.set(null);
    this._erreur.set(null);
    this._perimeA.set(null);
    this._etat.set('repos');
    if (!this.navigateur || typeof RTCPeerConnection === 'undefined') {
      throw new Error('partition.partage.erreurs.navigateur');
    }
  }

  private creerPc(): RTCPeerConnection {
    this.canalPret = new Promise<RTCDataChannel>((ok, non) => {
      this.ouvrir = ok;
      this.echouerCanal = non;
    });
    // Aucun serveur : on ne veut que des candidats host, et aucune requête ne doit sortir.
    const pc = new RTCPeerConnection({ iceServers: [] });
    pc.addEventListener('iceconnectionstatechange', () => {
      if (pc.iceConnectionState === 'failed') {
        this.echouer('partition.partage.erreurs.memeReseau');
      }
    });
    this.pc = pc;
    return pc;
  }

  private brancherCanal(canal: RTCDataChannel): void {
    canal.binaryType = 'arraybuffer';
    this.canal = canal;
    const pret = () => { this._etat.set('connecte'); this.ouvrir?.(canal); };
    if (canal.readyState === 'open') return pret();
    canal.addEventListener('open', pret, { once: true });
    canal.addEventListener('error', () => this.echouerCanal?.(new Error('partition.partage.erreurs.canalEchoue')), { once: true });
  }

  /** Demande la permission caméra, puis relâche aussitôt : seule la permission nous intéresse ici. */
  private async autoriserCamera(): Promise<void> {
    try {
      const flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      flux.getTracks().forEach(p => p.stop());
      this._cameraRefusee.set(false);
    } catch {
      // Pas de caméra, refusée, ou contexte non sûr (http sur une IP locale) : on continue sans.
      this._cameraRefusee.set(true);
    }
  }

  /** Sans STUN le gathering est immédiat ; le délai n'est qu'un garde-fou. */
  private attendreGathering(pc: RTCPeerConnection): Promise<void> {
    return new Promise(ok => {
      if (pc.iceGatheringState === 'complete') return ok();
      const limite = setTimeout(ok, DELAI_GATHERING_MS);
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(limite); ok(); }
      });
    });
  }

  private poserMonCode(pc: RTCPeerConnection): void {
    const sdp = pc.localDescription?.sdp;
    if (!sdp) throw new Error('description locale absente');
    const octets = compacterSdp(sdp, this.role);
    this.mien = decompacter(octets);
    if (!this.mien.candidats.length) {
      this.echouer('partition.partage.erreurs.aucuneAdresse');
      throw new Error(this._erreur()!);
    }
    this._monCode.set(versBase45(octets));
    this.lancerPeremption();
  }

  /**
   * Quatre chiffres tirés des deux empreintes DTLS, **triées** pour que les deux appareils
   * calculent la même valeur. Comparaison numérique, comme un appairage Bluetooth : elle écarte
   * l'appareil qui aurait seulement photographié l'écran.
   */
  private async chiffresConfirmation(): Promise<string> {
    if (!this.mien || !this.sien) throw new Error('empreintes incomplètes');
    const hexa = (e: Uint8Array) => [...e].map(o => o.toString(16).padStart(2, '0')).join('');
    const [a, b] = [hexa(this.mien.empreinte), hexa(this.sien.empreinte)].sort();
    const graine = new TextEncoder().encode(a + b);
    const condensat = new Uint8Array(await crypto.subtle.digest('SHA-256', graine));
    const n = ((condensat[0] << 24) | (condensat[1] << 16) | (condensat[2] << 8) | condensat[3]) >>> 0;
    return String(n % 10_000).padStart(4, '0');
  }

  private lancerPeremption(): void {
    this.arreterPeremption();
    this._perimeA.set(Date.now() + PEREMPTION_MS);
    this.minuterie = setTimeout(
      () => this.echouer('partition.partage.erreurs.codeExpire'), PEREMPTION_MS);
  }

  private arreterPeremption(): void {
    if (this.minuterie) clearTimeout(this.minuterie);
    this.minuterie = null;
    this._perimeA.set(null);
  }

  private echouer(message: string): void {
    if (this._etat() === 'echec') return;
    this._erreur.set(message);
    this._etat.set('echec');
    this.fermer();
  }
}
