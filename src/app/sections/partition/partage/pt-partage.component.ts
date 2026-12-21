import { MessagePipe } from '../../../core/i18n/message.pipe';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, input, output,
  signal, viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { Partition } from '../partition.modele';
import { AppairageService } from './appairage.service';
import { Avancement, envoyer, recevoir } from './transfert';
import { chemin, cote, encoder } from './qr-encodeur';
import { EtatScan, SCAN_INTERROMPU, Scanner, etatScan, scanner } from './qr-lecteur';
import { PtRelaisComponent } from './pt-relais.component';
import { RelaisService } from './relais.service';

/**
 * Partage d'une partition entre deux appareils. **Deux voies**, et c'est ce composant qui choisit.
 *
 * ```
 * relais : le backend répond  → l'émetteur montre 4 chiffres, le receveur les tape
 * qr     : il ne répond pas   → deux QR codes à se montrer, puis RTCDataChannel direct
 * ```
 *
 * Le relais est préféré dès qu'il est joignable : il est plus rapide, et il demande à
 * l'utilisateur un geste au lieu de cinq — ni caméra, ni HTTPS, ni même réseau local. Le chemin
 * WebRTC n'est pas pour autant un vestige : il fonctionne **sans aucun service**, et il chiffre de
 * bout en bout par DTLS là où le relais voit la partition en clair. Il reste donc offert en toutes
 * circonstances, par un bouton — ce qui règle le cas que la sonde ne peut pas voir : le service
 * répond *ici*, mais pas sur l'appareil d'en face.
 *
 * La sonde est refaite à chaque ouverture de la fenêtre : le service peut avoir été démarré, ou
 * s'être arrêté, depuis la dernière fois.
 *
 * Ce qui suit décrit la voie `qr`. Le relais est dans `pt-relais.component.ts`.
 *
 * **Le rôle se choisit ici**, et il se dit par ce qu'on fait, non par l'appareil : l'appareil qui
 * détient la partition « envoie », l'autre « reçoit ». Un bureau peut donc être des deux côtés
 * selon le sens voulu, et le téléphone aussi.
 *
 * L'enchaînement est le même dans les deux sens, les rôles inversés :
 *
 * ```
 * envoyer  : mon QR (l'offre) → scanner la réponse → confirmer → transférer
 * recevoir : scanner l'offre  → mon QR (la réponse) → confirmer → recevoir
 * ```
 *
 * Les messages d'erreur viennent déjà rédigés du service et de `transfert.ts` — ils sont affichés
 * tels quels, et non traduits par une clé, parce qu'ils disent chacun quelque chose de précis
 * (« ce réseau isole les appareils », « ce code a expiré ») qu'une clé générique perdrait.
 */
@Component({
  selector: 'app-pt-partage',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [TranslatePipe, MessagePipe, NgTemplateOutlet, PtRelaisComponent],
  providers: [AppairageService],
  template: `
    @switch (ecran()) {

      @case ('sonde') {
        <p class="muted">{{ 'partition.partage.relais.sonde' | translate }}</p>
      }

      @case ('relais') {
        <!--
          L'échappatoire vers le QR code est portée par l'enfant, et non ici : lui seul sait
          sur quel écran il est, et un bouton « passer par le QR code » laissé sous un
          transfert déjà réussi n'a plus de sens.
        -->
        <app-pt-relais [partition]="partition()" [role]="role()!"
                       (ouverte)="ouverte.emit($event)" (termine)="termine.emit()"
                       (versQr)="versQr()" />
      }

      @case ('choix') {
        <p class="muted">{{ 'partition.partage.aide' | translate }}</p>
        <div class="chips">
          <button type="button" class="chip on" (click)="commencer('envoyer')">
            {{ 'partition.partage.envoyer' | translate: { titre: partition().titre } }}
          </button>
          <button type="button" class="chip" (click)="commencer('recevoir')">
            {{ 'partition.partage.recevoir' | translate }}
          </button>
        </div>
        <p class="muted petit">
          {{ (voie() === 'relais' ? 'partition.partage.relais.aide' : 'partition.partage.memeReseau') | translate }}
        </p>
      }

      @case ('mon-code') {
        <div class="eyebrow">{{ (role() === 'envoyer' ? 'partition.partage.montrezOffre' : 'partition.partage.montrezReponse') | translate }}</div>
        @if (qr(); as q) {
          <!--
            Le SVG est dessiné ici, et non injecté par [innerHTML] : le sanitizer HTML d'Angular
            ne connaît pas les éléments SVG et les retirerait sans bruit — il ne resterait que le
            code en texte.
          -->
          <div class="qr">
            <svg [attr.viewBox]="'0 0 ' + q.cote + ' ' + q.cote" shape-rendering="crispEdges"
                 [attr.aria-label]="'partition.partage.qrAria' | translate" role="img">
              <rect [attr.width]="q.cote" [attr.height]="q.cote" fill="#ffffff" />
              <path [attr.d]="q.chemin" fill="#15140f" />
            </svg>
          </div>
        }
        <p class="muted petit mono rupture">{{ appairage.monCode() }}</p>
        <div class="chips">
          <button type="button" class="chip" (click)="copier()">
            {{ (copie() ? 'partition.partage.copie' : 'partition.partage.copier') | translate }}
          </button>
          @if (!appairage.confirmation()) {
            @if (scanPossible()) {
              <button type="button" class="chip on" (click)="lancerScan()">
                {{ (role() === 'envoyer' ? 'partition.partage.scannerReponse' : 'partition.partage.scannerOffre') | translate }}
              </button>
            }
            <button type="button" class="chip" (click)="collage.set(!collage())">
              {{ 'partition.partage.collerPlutot' | translate }}
            </button>
          }
        </div>

        @if (appairage.confirmation(); as chiffres) {
          <!--
            Receveur : son code est la réponse, et l'émetteur doit encore le scanner. Il le montre
            donc, avec les quatre chiffres juste dessous — il les connaît déjà, puisqu'il détient
            les deux empreintes.
          -->
          <p class="muted">{{ 'partition.partage.attendezScan' | translate }}</p>
          <div class="eyebrow">{{ 'partition.partage.codeVerif' | translate }}</div>
          <p class="chiffres mono">{{ chiffres }}</p>
          <p class="muted">{{ 'partition.partage.comparez' | translate }}</p>
          <div class="chips">
            <button type="button" class="chip on" (click)="confirmer()">{{ 'partition.partage.memeCode' | translate }}</button>
            <button type="button" class="chip" (click)="abandonner()">{{ 'partition.partage.codeDifferent' | translate }}</button>
          </div>
          <p class="muted petit">{{ 'partition.partage.comparezAide' | translate }}</p>
        } @else {
          @if (restant(); as s) {
            <p class="muted petit">{{ 'partition.partage.expire' | translate: { s } }}</p>
          }
          @if (collage() || !scanPossible()) {
            <ng-container [ngTemplateOutlet]="blocCollage" />
          }
        }
      }

      @case ('coller') {
        <div class="eyebrow">{{ 'partition.partage.viserOffre' | translate }}</div>
        <ng-container [ngTemplateOutlet]="blocCollage" />
      }

      @case ('scan') {
        <div class="eyebrow">{{ (role() === 'envoyer' ? 'partition.partage.viserReponse' : 'partition.partage.viserOffre') | translate }}</div>
        <video #apercu class="apercu" playsinline muted></video>
        <div class="chips">
          <button type="button" class="chip" (click)="annulerScan()">{{ 'partition.partage.annuler' | translate }}</button>
        </div>
      }

      @case ('confirmation') {
        <div class="eyebrow">{{ 'partition.partage.codeVerif' | translate }}</div>
        <p class="chiffres mono">{{ appairage.confirmation() }}</p>
        <p class="muted">{{ 'partition.partage.comparez' | translate }}</p>
        <div class="chips">
          <button type="button" class="chip on" (click)="confirmer()">{{ 'partition.partage.memeCode' | translate }}</button>
          <button type="button" class="chip" (click)="abandonner()">{{ 'partition.partage.codeDifferent' | translate }}</button>
        </div>
        <p class="muted petit">{{ 'partition.partage.comparezAide' | translate }}</p>
      }

      @case ('transfert') {
        <div class="eyebrow">{{ (role() === 'envoyer' ? 'partition.partage.envoiEnCours' : 'partition.partage.receptionEnCours') | translate }}</div>
        @if (avancement(); as a) {
          <progress [value]="a.fait" [max]="a.total"></progress>
          <p class="muted petit mono">{{ 'partition.partage.octets' | translate: { fait: a.fait, total: a.total } }}</p>
        } @else {
          <p class="muted">{{ 'partition.partage.patience' | translate }}</p>
        }
      }

      @case ('fini') {
        <p class="fini">{{ (role() === 'envoyer' ? 'partition.partage.envoyee' : 'partition.partage.recue') | translate }}</p>
        @if (recue(); as p) {
          <p class="muted">{{ 'partition.partage.resume' | translate: { titre: p.titre, n: p.mesures.length } }}</p>
          <div class="chips">
            <button type="button" class="chip on" (click)="ouvrir()">{{ 'partition.partage.ouvrir' | translate }}</button>
          </div>
          <p class="muted petit">{{ 'partition.partage.pasEnregistree' | translate }}</p>
        }
      }

      @case ('echec') {
        <p class="rate" role="alert">{{ erreur() | message }}</p>
        <div class="chips">
          <button type="button" class="chip on" (click)="recommencer()">{{ 'partition.partage.reessayer' | translate }}</button>
        </div>
      }
    }

    <!-- Le collage sert dans deux écrans : quand on montre son code, et quand on n'a pas de caméra. -->
    <ng-template #blocCollage>
      <div class="collage">
        @if (motifSansScan(); as motif) {
          <p class="muted petit">{{ motif | translate }}</p>
        }
        <label class="muted petit" for="codeDistant">{{ 'partition.partage.collezIci' | translate }}</label>
        <textarea id="codeDistant" class="field mono" rows="3" [value]="colle()"
                  (input)="colle.set($any($event.target).value)"></textarea>
        <button type="button" class="chip on" [disabled]="!colle().trim()" (click)="lireColle()">
          {{ 'partition.partage.valider' | translate }}
        </button>
        @if (messageCollage(); as m) {
          <p class="rate petit" role="alert">{{ m | message }}</p>
        }
      </div>
    </ng-template>
  `,
  styles: `
    :host { display: block; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 16px; }
    .petit { font-size: 12px; }
    p.muted { margin: 10px 0 0; }
    .rupture { overflow-wrap: anywhere; max-width: 540px; }
    .qr {
      margin-top: 16px; width: min(280px, 72vw); background: #fff; padding: 10px;
      border-radius: 12px; line-height: 0;
      svg { width: 100%; height: auto; display: block; }
    }
    .apercu {
      margin-top: 16px; width: min(420px, 100%); aspect-ratio: 4 / 3; background: var(--bg);
      border: 1px solid var(--line); border-radius: 12px; object-fit: cover;
    }
    .chiffres { font-size: 44px; letter-spacing: .22em; margin: 12px 0 0; }
    .collage { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; margin-top: 16px; }
    .field {
      width: min(520px, 100%); border: 1px solid var(--line); background: var(--bg);
      color: var(--ink); border-radius: 10px; padding: 8px 10px; font-size: 12px; resize: vertical;
    }
    progress { margin-top: 16px; width: min(420px, 100%); }
    .fini { font-weight: 600; margin: 0; }
    .rate { color: #ff8f8f; margin: 0; max-width: 540px; }
    .chip:disabled { opacity: .5; cursor: default; }
  `
})
export class PtPartageComponent {

  /** La partition à envoyer, si l'on envoie. */
  partition = input.required<Partition>();

  /** Une partition reçue, que la page doit ouvrir. */
  ouverte = output<Partition>();
  /** La modale peut se fermer. */
  termine = output<void>();

  protected readonly appairage = inject(AppairageService);
  private readonly relais = inject(RelaisService);

  /**
   * La voie retenue. `sonde` le temps d'interroger le service — quelques dizaines de
   * millisecondes en même origine, et le temps d'un délai de connexion s'il est éteint.
   */
  protected voie = signal<'sonde' | 'relais' | 'qr'>('sonde');

  protected role = signal<'envoyer' | 'recevoir' | null>(null);
  protected recue = signal<Partition | null>(null);
  protected avancement = signal<Avancement | null>(null);
  protected erreurLocale = signal<string | null>(null);
  protected enScan = signal(false);
  protected collage = signal(false);
  protected colle = signal('');
  protected copie = signal(false);
  /** Erreur du collage, affichée sous le champ : elle se corrige sans tout recommencer. */
  protected messageCollage = signal<string | null>(null);
  /** `null` tant qu'on ne sait pas encore ; voir `etatScan()`. */
  protected scan0 = signal<EtatScan | null>(null);
  protected scanPossible = computed(() => this.scan0() === 'ok');
  protected fini = signal(false);
  /** L'utilisateur a confirmé : on passe à l'écran de transfert sans attendre l'ouverture du canal. */
  protected confirmation = signal(false);

  private apercu = viewChild<ElementRef<HTMLVideoElement>>('apercu');
  private scan: Scanner | null = null;
  /**
   * Réception déjà en cours, lancée dès l'ouverture du canal et non à la confirmation : voir
   * `AppairageService.attendreCanal()`. Son résultat n'est montré qu'après confirmation.
   */
  private ecoute: Promise<Partition> | null = null;
  private horloge: ReturnType<typeof setInterval> | null = null;
  private maintenant = signal(Date.now());

  protected erreur = computed(() => this.erreurLocale() ?? this.appairage.erreur());

  /**
   * Pourquoi le scan n'est pas proposé, s'il ne l'est pas. Affiché au-dessus du champ de collage :
   * sans ce motif, l'utilisateur croit à une caméra en panne alors qu'il suffit souvent de servir
   * la page en HTTPS.
   */
  protected motifSansScan = computed(() => {
    switch (this.scan0()) {
      case 'contexte-non-sur': return 'partition.partage.sansCameraHttp';
      case 'non-pris-en-charge': return 'partition.partage.sansCamera';
      default: return null;
    }
  });

  /**
   * Le QR de notre propre code, recalculé quand il change : le côté du dessin et le chemin des
   * modules, que le gabarit lie directement. Fond clair imposé dans le gabarit — un QR sombre sur
   * le fond sombre de la page ne se lirait pas.
   */
  protected qr = computed<{ cote: number; chemin: string } | null>(() => {
    const code = this.appairage.monCode();
    if (!code) return null;
    try {
      const m = encoder(code);
      return { cote: cote(m), chemin: chemin(m) };
    } catch (e) {
      this.erreurLocale.set((e as Error).message);
      return null;
    }
  });

  /** Secondes restantes avant péremption du code affiché. */
  protected restant = computed(() => {
    const fin = this.appairage.perimeA();
    if (!fin) return null;
    return Math.max(0, Math.ceil((fin - this.maintenant()) / 1000));
  });

  protected ecran = computed<'sonde' | 'relais' | 'choix' | 'mon-code' | 'scan' | 'coller' | 'confirmation' | 'transfert' | 'fini' | 'echec'>(() => {
    if (this.voie() === 'sonde') return 'sonde';
    // Le relais mène son propre déroulé, erreurs et écran final compris : rien de ce qui suit
    // ne le concerne, et le rôle est la seule chose qu'il attende de nous.
    if (this.voie() === 'relais') return this.role() ? 'relais' : 'choix';

    if (this.erreur()) return 'echec';
    if (this.fini()) return 'fini';
    if (!this.role()) return 'choix';
    if (this.enScan()) return 'scan';
    // Dès le clic sur « les mêmes » : sans cela l'écran resterait sur les deux boutons jusqu'à
    // l'ouverture du canal, et l'utilisateur pourrait confirmer deux fois.
    if (this.confirmation()) return 'transfert';

    /*
     * À partir d'ici, l'écran ne suit **que des faits durables** : les chiffres sont-ils connus,
     * avons-nous un code à montrer. Il ne suit surtout pas `appairage.etat()`.
     *
     * C'est la leçon du blocage du 4 octobre. Le canal s'ouvre de lui-même dès que les deux
     * descriptions sont posées — sur un réseau local, une fraction de seconde après la lecture du
     * code — et l'état du service passe alors de `confirmation` à `connecte`. Tout écran calculé
     * depuis cet état change donc tout seul sous les doigts de l'utilisateur : l'émetteur perdait
     * ses quatre chiffres avant d'avoir pu les comparer, ne confirmait jamais, n'envoyait rien, et
     * les deux appareils attendaient indéfiniment.
     *
     * Les chiffres sont connus dès que les deux empreintes le sont : c'est le moment de comparer,
     * et il ne se périme pas. Le receveur les montre **sous son QR**, que l'émetteur doit encore
     * scanner ; l'émetteur, qui n'a plus rien à faire voir, sur un écran à lui.
     */
    if (this.appairage.confirmation()) return this.role() === 'recevoir' ? 'mon-code' : 'confirmation';
    if (this.appairage.monCode()) return 'mon-code';
    // Receveur avant tout scan : il n'a encore rien à montrer. Sans caméra, le collage est le
    // seul chemin — et c'est un écran à part, sinon on afficherait un aperçu vidéo mort.
    return 'coller';
  });

  constructor() {
    // La sonde décide de la voie. Qu'elle échoue est un cas normal — service éteint, hors ligne,
    // `apiBackend` vide — et non une panne à montrer : on retombe simplement sur le QR code.
    void this.relais.verifier().then(ok => this.voie.set(ok ? 'relais' : 'qr'));
    void etatScan().then(e => this.scan0.set(e));
    this.horloge = setInterval(() => this.maintenant.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => {
      if (this.horloge) clearInterval(this.horloge);
      this.scan?.arreter();
      this.appairage.fermer();
    });
  }

  // ---------------------------------------------------------------- Déroulé

  protected async commencer(role: 'envoyer' | 'recevoir'): Promise<void> {
    this.role.set(role);
    // Voie relais : `pt-relais` prend la suite dès que le rôle est connu. Surtout, on ne
    // constitue aucune `RTCPeerConnection` — ce serait demander la caméra pour rien.
    if (this.voie() === 'relais') return;
    await this.demarrerWebrtc(role);
  }

  /** Le départ de la voie QR, appelé par le choix du rôle ou par la bascule depuis le relais. */
  private async demarrerWebrtc(role: 'envoyer' | 'recevoir'): Promise<void> {
    try {
      if (role === 'envoyer') {
        await this.appairage.emettre();
      } else {
        await this.appairage.recevoir();
        await this.lancerScan();
      }
      // La caméra est refusée (ou le contexte n'est pas sûr) : le collage est le seul chemin.
      if (this.appairage.cameraRefusee()) this.collage.set(true);
    } catch (e) {
      this.echouer(e);
    }
  }

  protected async lancerScan(): Promise<void> {
    if (!this.scanPossible()) { this.collage.set(true); return; }
    this.enScan.set(true);
    try {
      // On n'accepte que ce qui ressemble à un code : la caméra peut croiser d'autres QR.
      this.scan = await scanner(t => /^[0-9A-Z $%*+\-./:]{20,}$/.test(t.trim().toUpperCase()));
      const video = this.apercu()?.nativeElement;
      if (video) { video.srcObject = this.scan.flux; void video.play(); }
      const code = await this.scan.lu;
      this.scan = null;
      this.enScan.set(false);
      await this.appairage.lireCodeDistant(code);
      this.ecouterSiReceveur();
    } catch (e) {
      this.scan?.arreter();
      this.scan = null;
      this.enScan.set(false);
      // Un scan que l'utilisateur interrompt n'est pas une panne : on le ramène à son code.
      if ((e as Error).message !== SCAN_INTERROMPU) this.echouer(e);
      else this.collage.set(true);
    }
  }

  protected annulerScan(): void {
    this.scan?.arreter();
  }

  protected async lireColle(): Promise<void> {
    this.messageCollage.set(null);
    try {
      await this.appairage.lireCodeDistant(this.colle());
      this.colle.set('');
      this.ecouterSiReceveur();
    } catch (e) {
      // Un code mal collé se corrige sur place : il ne doit pas renvoyer à l'écran d'échec, qui
      // ferait tout recommencer alors qu'il manque peut-être un seul caractère.
      // Les erreurs de décodage du code (sdp-compact) sont techniques : seul compte de savoir
      // que le code n'est pas bon, ou qu'il vient d'une autre version du site.
      const m = (e as Error).message;
      this.messageCollage.set(m.startsWith('partition.') ? m
        : /version/.test(m) ? 'partition.partage.erreurs.versionPartage'
        : 'partition.partage.erreurs.codeIllisible');
    }
  }

  /**
   * Côté receveur : commence à écouter dès que le canal s'ouvre, sans attendre que l'utilisateur
   * ait comparé les chiffres. Rien ne sort de l'appareil, et la partition reçue n'est montrée
   * qu'après la confirmation — mais l'écouteur doit être en place avant que l'entête n'arrive.
   */
  private ecouterSiReceveur(): void {
    if (this.role() !== 'recevoir' || this.ecoute) return;
    this.ecoute = this.appairage.attendreCanal()
      .then(canal => recevoir(canal, { surAvancement: a => this.avancement.set(a) }));
    // Si l'utilisateur abandonne, cette promesse sera rejetée sans que personne ne l'attende.
    this.ecoute.catch(() => undefined);
  }

  protected async confirmer(): Promise<void> {
    this.confirmation.set(true);
    try {
      // Ouvrir la porte, puis l'attendre : `attendreConfirmation()` ne rend la main qu'une fois
      // `confirmer()` appelé **et** le canal ouvert. Sans ce premier appel, l'attente est sans fin.
      this.appairage.confirmer();
      await this.appairage.attendreConfirmation();
      if (this.role() === 'envoyer') {
        await envoyer(this.appairage.canalOuvert(), this.partition(),
          { surAvancement: a => this.avancement.set(a) });
      } else {
        this.recue.set(await this.ecoute!);
      }
      this.fini.set(true);
      this.appairage.fermer();
    } catch (e) {
      this.echouer(e);
    }
  }

  protected abandonner(): void {
    this.appairage.refuser();
  }

  /**
   * Bascule du relais vers le QR code, en gardant le rôle déjà choisi.
   *
   * Le cas qui justifie ce bouton : le service répond sur cet appareil, mais pas sur l'autre —
   * aucune sonde locale ne peut le savoir. L'utilisateur, lui, le constate tout de suite.
   */
  protected async versQr(): Promise<void> {
    const role = this.role();
    this.recommencer();
    this.voie.set('qr');
    if (role) {
      this.role.set(role);
      await this.demarrerWebrtc(role);
    }
  }

  protected ouvrir(): void {
    const p = this.recue();
    if (p) this.ouverte.emit(p);
    this.termine.emit();
  }

  protected recommencer(): void {
    this.scan?.arreter();
    this.scan = null;
    this.appairage.fermer();
    this.role.set(null);
    this.recue.set(null);
    this.avancement.set(null);
    this.erreurLocale.set(null);
    this.enScan.set(false);
    this.collage.set(false);
    this.colle.set('');
    this.fini.set(false);
    this.confirmation.set(false);
    this.messageCollage.set(null);
    this.ecoute = null;
  }

  protected async copier(): Promise<void> {
    const code = this.appairage.monCode();
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      this.copie.set(true);
      setTimeout(() => this.copie.set(false), 2000);
    } catch {
      // Presse-papiers refusé : le code reste affiché et sélectionnable à la main.
    }
  }

  private echouer(e: unknown): void {
    this.erreurLocale.set((e as Error).message || 'partition.partage.erreurs.echec');
  }
}
