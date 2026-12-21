import { MessagePipe } from '../../../core/i18n/message.pipe';
import { Message } from '../../../core/i18n/message';
import { messageServeur } from '../messages-serveur';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input,
  output, signal, viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Partition } from '../partition.modele';
import { EtatDepot, RelaisService, SuiviDepot } from './relais.service';

/**
 * Partage par le backend : l'émetteur montre quatre chiffres, le receveur les tape.
 *
 * C'est le chemin par défaut quand le service répond. L'écart avec le chemin WebRTC se mesure en
 * gestes : là où il fallait deux QR codes à scanner, une caméra, une page en HTTPS, le même réseau
 * local et une comparaison de chiffres, il reste un code à lire et un code à taper.
 *
 * Ce composant ne décide de rien : c'est `pt-partage.component.ts` qui a sondé le service et choisi
 * cette voie, et c'est lui qui offre de repasser par le QR code — utile quand le service répond ici
 * mais pas sur l'autre appareil.
 *
 * ## Deux points de conception
 *
 * **Pas de code de confirmation à comparer.** Le chemin WebRTC en avait besoin : qui photographie
 * l'écran peut répondre à l'offre affichée, et seule la comparaison des empreintes écartait
 * l'intrus. Ici les quatre chiffres **sont** le secret, à usage unique : les comparer n'ajouterait
 * rien et ferait un geste de plus, ce qui est précisément ce qu'on cherche à supprimer.
 *
 * **L'émetteur apprend si sa partition est partie.** Il interroge le backend avec son *jeton* — pas
 * avec le code — et voit « récupérée » ou « personne ne l'a prise ». Sans cela, il refermerait la
 * fenêtre sans savoir, et c'est bien la question qu'on se pose après un partage.
 */
@Component({
  selector: 'app-pt-relais',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [TranslatePipe, MessagePipe],
  template: `
    @switch (ecran()) {

      @case ('depot') {
        <p class="muted">{{ 'partition.partage.relais.depot' | translate }}</p>
      }

      @case ('code') {
        <div class="eyebrow">{{ 'partition.partage.relais.votreCode' | translate }}</div>
        <p class="chiffres mono">{{ groupe(depot()!.code) }}</p>
        <div class="chips">
          <button type="button" class="chip" (click)="copier()">
            {{ (copie() ? 'partition.partage.copie' : 'partition.partage.copier') | translate }}
          </button>
          <button type="button" class="chip" (click)="renoncer()">
            {{ 'partition.partage.relais.annuler' | translate }}
          </button>
          <button type="button" class="chip" (click)="versQr.emit()">
            {{ 'partition.partage.relais.versQr' | translate }}
          </button>
        </div>
        @if (restant(); as s) {
          <p class="muted petit">{{ 'partition.partage.relais.expire' | translate: { s } }}</p>
        }
        <p class="muted" aria-live="polite">{{ 'partition.partage.relais.attente' | translate }}</p>
      }

      @case ('saisie') {
        <div class="eyebrow">{{ 'partition.partage.relais.saisissez' | translate }}</div>
        <!--
          Un seul champ, et non quatre cases : le pavé numérique du téléphone, le collage et la
          saisie automatique y marchent sans rien d'écrit à la main, et il n'y a pas de piège de
          focus à gérer entre les cases.
        -->
        <input #champ class="code mono" type="text" inputmode="numeric" autocomplete="one-time-code"
               maxlength="4" [value]="saisi()" (input)="taper($any($event.target).value)"
               (keydown.enter)="recuperer()"
               [attr.aria-label]="'partition.partage.relais.saisissez' | translate" />
        <div class="chips">
          <button type="button" class="chip on" [disabled]="saisi().length !== 4" (click)="recuperer()">
            {{ 'partition.partage.relais.recuperer' | translate }}
          </button>
          <button type="button" class="chip" (click)="versQr.emit()">
            {{ 'partition.partage.relais.versQr' | translate }}
          </button>
        </div>
        @if (messageSaisie(); as m) {
          <p class="rate petit" role="alert">{{ m | message }}</p>
        }
      }

      @case ('recuperation') {
        <p class="muted">{{ 'partition.partage.relais.recuperation' | translate }}</p>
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
          <button type="button" class="chip" (click)="versQr.emit()">{{ 'partition.partage.relais.versQr' | translate }}</button>
        </div>
      }
    }
  `,
  styles: `
    :host { display: block; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 16px; }
    .petit { font-size: 12px; }
    p.muted { margin: 10px 0 0; }
    .chiffres { font-size: 56px; letter-spacing: .18em; margin: 12px 0 0; }
    .code {
      margin-top: 16px; width: 5.5em; font-size: 40px; letter-spacing: .22em; text-align: center;
      border: 1px solid var(--line); background: var(--bg); color: var(--ink);
      border-radius: 12px; padding: 6px 10px;
    }
    .fini { font-weight: 600; margin: 0; }
    .rate { color: #ff8f8f; margin: 0; max-width: 540px; }
    .chip:disabled { opacity: .5; cursor: default; }
  `
})
export class PtRelaisComponent {

  partition = input.required<Partition>();
  role = input.required<'envoyer' | 'recevoir'>();

  /** Une partition reçue, que la page doit ouvrir. */
  ouverte = output<Partition>();
  /** La modale peut se fermer. */
  termine = output<void>();
  /** L'utilisateur veut le chemin WebRTC : l'autre appareil n'a peut-être pas de réseau. */
  versQr = output<void>();

  private readonly relais = inject(RelaisService);

  protected depot = signal<{ code: string; jeton: string } | null>(null);
  protected recue = signal<Partition | null>(null);
  protected erreur = signal<Message | string | null>(null);
  protected messageSaisie = signal<Message | string | null>(null);
  protected saisi = signal('');
  protected copie = signal(false);
  protected fini = signal(false);
  protected enRecuperation = signal(false);
  /** Dernier suivi reçu du backend, pour le décompte et l'issue. */
  protected suivi = signal<SuiviDepot | null>(null);

  private champ = viewChild<ElementRef<HTMLInputElement>>('champ');
  private horloge: ReturnType<typeof setInterval> | null = null;
  private maintenant = signal(Date.now());
  private expireA: number | null = null;
  private clos = false;

  protected ecran = computed<'depot' | 'code' | 'saisie' | 'recuperation' | 'fini' | 'echec'>(() => {
    if (this.erreur()) return 'echec';
    if (this.fini()) return 'fini';
    if (this.role() === 'envoyer') return this.depot() ? 'code' : 'depot';
    if (this.enRecuperation()) return 'recuperation';
    return 'saisie';
  });

  /** Secondes avant que le dépôt ne s'éteigne, calculées localement pour que le chiffre bouge. */
  protected restant = computed(() => {
    if (!this.expireA) return null;
    return Math.max(0, Math.ceil((this.expireA - this.maintenant()) / 1000));
  });

  constructor() {
    this.horloge = setInterval(() => this.maintenant.set(Date.now()), 1000);

    // Le rôle vient du parent et ne change plus ensuite ; `effect` est seulement le moyen de
    // démarrer une fois l'entrée résolue, `input.required` n'étant pas lisible au constructeur.
    let demarre = false;
    effect(() => {
      const role = this.role();
      if (demarre) return;
      demarre = true;
      if (role === 'envoyer') void this.deposer();
      else queueMicrotask(() => this.champ()?.nativeElement.focus());
    });

    inject(DestroyRef).onDestroy(() => {
      this.clos = true;
      if (this.horloge) clearInterval(this.horloge);
      // La fenêtre se ferme alors que personne n'a rien récupéré : on ne laisse pas la
      // partition attendre trois minutes dans la mémoire du service.
      const d = this.depot();
      if (d && !this.fini()) void this.relais.annuler(d.jeton);
    });
  }

  // ------------------------------------------------------------ Émetteur

  private async deposer(): Promise<void> {
    try {
      const depot = await this.relais.deposer(this.partition());
      if (this.clos) { void this.relais.annuler(depot.jeton); return; }
      this.depot.set({ code: depot.code, jeton: depot.jeton });
      this.expireA = Date.now() + depot.resteS * 1000;
      void this.veiller(depot.jeton);
    } catch (e) {
      this.echouer(e);
    }
  }

  /** Suit le dépôt jusqu'à son issue, et la dit à l'utilisateur. */
  private async veiller(jeton: string): Promise<void> {
    let issue: EtatDepot;
    try {
      issue = await this.relais.attendreRetrait(jeton, {
        interrompu: () => this.clos,
        surSuivi: s => {
          this.suivi.set(s);
          // On recale sur l'horloge du serveur : c'est elle qui décide, et l'onglet
          // d'un téléphone mis en veille fait dériver la nôtre.
          this.expireA = Date.now() + s.resteS * 1000;
        },
      });
    } catch {
      return;
    }
    if (this.clos) return;
    if (issue === 'recuperee') this.fini.set(true);
    else if (issue === 'expiree') this.erreur.set('Personne n’a récupéré la partition : le transfert est annulé.');
  }

  protected async renoncer(): Promise<void> {
    const d = this.depot();
    if (d) await this.relais.annuler(d.jeton);
    this.termine.emit();
  }

  protected async copier(): Promise<void> {
    const code = this.depot()?.code;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      this.copie.set(true);
      setTimeout(() => this.copie.set(false), 2000);
    } catch {
      // Presse-papiers refusé : les chiffres restent affichés, et c'est le cas normal.
    }
  }

  // ------------------------------------------------------------ Receveur

  protected taper(valeur: string): void {
    this.saisi.set(valeur.replace(/\D+/g, '').slice(0, 4));
    this.messageSaisie.set(null);
  }

  protected async recuperer(): Promise<void> {
    if (this.saisi().length !== 4 || this.enRecuperation()) return;
    this.enRecuperation.set(true);
    this.messageSaisie.set(null);
    try {
      this.recue.set(await this.relais.recuperer(this.saisi()));
      this.fini.set(true);
    } catch (e) {
      // Un code mal tapé se corrige sur place : il ne doit pas renvoyer à l'écran d'échec, qui
      // ferait tout recommencer alors qu'il manque peut-être un chiffre. Attention toutefois :
      // la récupération **consomme** le dépôt côté serveur, donc un code juste suivi d'une
      // erreur de validation n'est pas rejouable — le message le dira de lui-même.
      this.messageSaisie.set(messageServeur((e as Error).message || 'partition.partage.erreurs.recuperation'));
      this.saisi.set('');
      queueMicrotask(() => this.champ()?.nativeElement.focus());
    } finally {
      this.enRecuperation.set(false);
    }
  }

  // ------------------------------------------------------------ Commun

  protected ouvrir(): void {
    const p = this.recue();
    if (p) this.ouverte.emit(p);
    this.termine.emit();
  }

  protected recommencer(): void {
    this.erreur.set(null);
    this.messageSaisie.set(null);
    this.saisi.set('');
    this.recue.set(null);
    this.fini.set(false);
    this.suivi.set(null);
    this.expireA = null;
    const d = this.depot();
    this.depot.set(null);
    if (d) void this.relais.annuler(d.jeton);
    if (this.role() === 'envoyer') void this.deposer();
    else queueMicrotask(() => this.champ()?.nativeElement.focus());
  }

  /** `4271` → `42 71` : deux groupes se lisent et se dictent mieux que quatre chiffres collés. */
  protected groupe(code: string): string {
    return `${code.slice(0, 2)} ${code.slice(2)}`;
  }

  private echouer(e: unknown): void {
    const message = (e as Error).message;
    this.erreur.set(
      message === 'injoignable'
        ? 'partition.partage.erreurs.relaisInjoignable'
        : messageServeur(message || 'partition.partage.erreurs.echec')
    );
  }
}
