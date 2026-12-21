import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, PLATFORM_ID, afterNextRender, computed,
  inject, input, signal
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Hauteur, Main, Partition } from './partition.modele';
import { PtMusiqueComponent } from './pt-musique.component';
import { Encre, mesurerEncres } from './glyphes';
import { FormatPapier, Impression, Orientation, PageImprimee, paginer } from './partition.pagination';

/**
 * Classe posée sur `<body>` le temps de l'impression. La règle qui masque le reste de la page est
 * dans `styles.scss` : elle doit atteindre `app-root`, que les styles d'un composant ne voient pas.
 */
const CLASSE_IMPRESSION = 'impression-partition';

/**
 * La partition sur papier — ce que l'« Enregistrer en PDF » du navigateur enregistre.
 *
 * Le navigateur imprime le document entier : cette vue est donc **déplacée sous `<body>`**, hors
 * de `<app-root>` qu'une règle `@media print` masque. Elle reste hors écran le reste du temps :
 * rendue (les polices doivent être mesurables) mais invisible.
 *
 * Rien n'est regravé pour le papier. `paginer()` grave une fois et distribue les systèmes ;
 * ici, chaque feuille est un SVG dont le `viewBox` est la feuille entière en unités de gravure,
 * et dont la taille CSS est en mm. Les couleurs ne sont pas dupliquées non plus : les variables
 * `--pt-*` de `pt-musique` sont redéfinies en noir sur l'hôte.
 */
@Component({
  selector: 'app-pt-impression',
  /* `encre-papier` (styles.scss) : la même encre que la portée de l'écran. */
  host: { class: 'encre-papier' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PtMusiqueComponent],
  template: `
    @if (impression(); as imp) {
      @for (pg of imp.pages; track pg.numero) {
        <svg class="feuille" [attr.viewBox]="'0 0 ' + imp.feuille.largeur + ' ' + imp.feuille.hauteur"
             [style.width.mm]="imp.papier.largeur" [style.height.mm]="imp.papier.hauteur"
             [attr.aria-hidden]="true">

          <rect class="fond" x="0" y="0" [attr.width]="imp.feuille.largeur" [attr.height]="imp.feuille.hauteur" />

          @if (pg.numero === 1) {
            <text class="titre" [attr.x]="imp.feuille.largeur / 2" [attr.y]="imp.marge + 34"
                  text-anchor="middle">{{ titre() }}</text>
            @if (sousTitre()) {
              <text class="sous" [attr.x]="imp.feuille.largeur / 2" [attr.y]="imp.marge + 60"
                    text-anchor="middle">{{ sousTitre() }}</text>
            }
            @if (auteur()) {
              <text class="auteur" [attr.x]="imp.feuille.largeur - imp.marge" [attr.y]="imp.marge + 78"
                    text-anchor="end">{{ auteur() }}</text>
            }
          } @else {
            <text class="courant" [attr.x]="imp.marge" [attr.y]="imp.marge + 20">{{ titre() }}</text>
            <text class="courant" [attr.x]="imp.feuille.largeur - imp.marge" [attr.y]="imp.marge + 20"
                  text-anchor="end">{{ mesuresDe(pg) }}</text>
          }

          <g appPtMusique [gravure]="pg.gravure" [encresFournies]="encres()"
             [attr.transform]="'translate(' + pg.dx + ' ' + pg.dy + ')'"></g>

          <text class="pied" [attr.x]="imp.feuille.largeur / 2"
                [attr.y]="imp.feuille.hauteur - imp.marge" text-anchor="middle">{{ pied(pg) }}</text>
          @if (mention()) {
            <text class="mention" [attr.x]="imp.marge" [attr.y]="imp.feuille.hauteur - imp.marge">{{ mention() }}</text>
          }
        </svg>
      }
    }
  `,
  styles: `
    /*
     * Hors écran, mais rendu : une feuille en « display: none » n'a pas de mise en page, et les
     * glyphes de police ne s'y mesureraient pas.
     */
    /*
     * L'encre vient de la classe encre-papier posée sur l'hôte : la même qu'à l'écran. Le support,
     * lui, n'est pas le même — la feuille est d'un blanc franc, sans le papier feutré de l'écran :
     * une texture imprimée serait de l'encre dépensée pour rien.
     */
    :host {
      position: fixed;
      left: -30000px;
      top: 0;
      display: block;
      background: #fff;
    }
    .feuille { display: block; background: #fff; }
    .fond { fill: #fff; }
    .titre { fill: #000; font-family: var(--font); font-size: 30px; font-weight: 600; }
    .sous { fill: #333; font-family: var(--mono); font-size: 13px; }
    .auteur { fill: #333; font-family: var(--font); font-size: 14px; font-style: italic; }
    .courant { fill: #555; font-family: var(--mono); font-size: 11px; }
    .pied { fill: #555; font-family: var(--mono); font-size: 11px; }
    .mention { fill: #888; font-family: var(--mono); font-size: 9px; }

    @media print {
      :host { position: static; left: auto; }
      /* Une feuille par page ; la dernière ne pousse pas une page blanche derrière elle. */
      .feuille { break-after: page; page-break-after: always; }
      .feuille:last-of-type { break-after: auto; page-break-after: auto; }
    }
  `
})
export class PtImpressionComponent {

  partition = input.required<Partition>();
  titre = input('');
  /** Tonalité, chiffrage et tempo, déjà traduits par la page. */
  sousTitre = input('');
  auteur = input('');
  /** Mention discrète en pied de page (le site), ou vide. */
  mention = input('');
  /** « page » et « mes. », traduits par la page. */
  motPage = input('page');
  motMesures = input('mes.');

  format = input<FormatPapier>('a4');
  orientation = input<Orientation>('portrait');
  doigtes = input(true);
  noms = input(false);
  degres = input(false);
  portees = input<Main[]>(['droite', 'gauche']);
  numeroDebut = input(0);
  decalageLevee = input(0);
  nomDeNote = input<((h: Hauteur) => string) | null>(null);
  degreDeNote = input<((h: Hauteur) => string) | null>(null);

  private platformId = inject(PLATFORM_ID);
  private hote = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Les feuilles ne sont calculées qu'une impression demandée : la page n'en porte pas le coût. */
  private actif = signal(false);
  protected encres = signal<ReadonlyMap<string, Encre> | null>(null);
  private style: HTMLStyleElement | null = null;

  protected impression = computed<Impression | null>(() => {
    if (!this.actif()) return null;
    return paginer(this.partition(), {
      format: this.format(),
      orientation: this.orientation(),
      doigtes: this.doigtes(),
      noms: this.noms(),
      degres: this.degres(),
      portees: this.portees(),
      numeroDebut: this.numeroDebut(),
      decalageLevee: this.decalageLevee(),
      nomDeNote: this.nomDeNote() ?? undefined,
      degreDeNote: this.degreDeNote() ?? undefined
    });
  });

  /** Nombre de pages qu'on obtiendra, pour l'annoncer dans la fenêtre d'export. */
  pages = computed(() => this.impression()?.pages.length ?? 0);
  /** Mesures par système et rastral obtenus : ce que la fenêtre d'export montre de la mise en page. */
  mise = computed(() => {
    const i = this.impression();
    return i ? { mesures: i.mesuresParSysteme, rastral: i.rastral, pages: i.pages.length } : null;
  });

  /**
   * Calcule la mise en page sans imprimer : la fenêtre d'export annonce ainsi le nombre de pages
   * et la taille de portée avant qu'on ouvre la boîte du navigateur.
   */
  preparer(): void {
    this.actif.set(true);
  }

  protected pied = (pg: PageImprimee) => `${this.motPage()} ${pg.numero} / ${this.pages()}`;
  protected mesuresDe = (pg: PageImprimee) =>
    `${this.motMesures()} ${pg.premiereMesure}–${pg.derniereMesure}`;

  constructor() {
    if (!isPlatformBrowser(this.platformId)) return;
    const el = this.hote.nativeElement as HTMLElement;
    afterNextRender(() => document.body.appendChild(el));
    const apres = () => this.nettoyer();
    window.addEventListener('afterprint', apres);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('afterprint', apres);
      this.nettoyer();
      // Le nœud a changé de parent : Angular ne le retirera pas de `<body>` lui-même.
      el.remove();
      this.style?.remove();
    });
  }

  /**
   * Prépare les feuilles et ouvre la boîte d'impression du navigateur. L'ordre compte : mesurer
   * les glyphes **avant** le rendu (`mesurerEncres` attend le chargement de la police), sinon la
   * première peinture — la seule que l'impression voit — sort avec ses clés mal calées.
   */
  async imprimer(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    this.actif.set(true);
    const imp = this.impression();
    if (!imp) return;

    const vus = new Map<string, { classe: string; t: string }>();
    for (const pg of imp.pages) {
      for (const p of pg.gravure.primitives) {
        if (p.k === 'texte' && p.cadre) vus.set(`${p.c}|${p.t}`, { classe: p.c, t: p.t });
      }
    }
    this.encres.set(await mesurerEncres([...vus.values()]));
    try { await document.fonts?.ready; } catch { /* police indisponible : l'encre de repli fera foi */ }

    this.reglePage(imp);
    document.body.classList.add(CLASSE_IMPRESSION);
    // Laisser le navigateur peindre les feuilles avant d'ouvrir la boîte : deux trames suffisent,
    // la première portant la bascule de classe et la seconde le dessin.
    await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    window.print();
  }

  /**
   * Le format du papier, qui n'est pas exprimable en variable CSS : la règle est écrite en mm,
   * ce qui couvre A4, Letter et le paysage sans les nommer.
   */
  private reglePage(imp: Impression): void {
    this.style ??= document.head.appendChild(document.createElement('style'));
    // Marge nulle : les marges du papier sont dans le SVG, et c'est la géométrie calculée qui fait foi.
    this.style.textContent =
      `@page { size: ${imp.papier.largeur.toFixed(1)}mm ${imp.papier.hauteur.toFixed(1)}mm; margin: 0 }`;
  }

  private nettoyer(): void {
    document.body.classList.remove(CLASSE_IMPRESSION);
    this.actif.set(false);
  }
}
