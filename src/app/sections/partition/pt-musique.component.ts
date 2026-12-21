import {
  ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, afterRenderEffect, computed, inject, input, signal
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Gravure } from './partition.gravure';
import { Encre, mesurerEncres, placerGlyphe } from './glyphes';

/**
 * La musique gravée, seule : portées, clés, têtes, hampes, ligatures, liaisons.
 * Composant OnPush, posé sur un `<g>` du SVG de la portée : il n'est revérifié que lorsque
 * la gravure change. Sans cela, chaque note allumée pendant la lecture relançait la vérification
 * de milliers d'éléments (5 480 pour le Canon de Pachelbel).
 */
@Component({
  selector: 'g[appPtMusique]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (p of gravure().primitives; track $index) {
      @switch (p.k) {
        @case ('ligne') {
          <svg:line [attr.x1]="p.x1" [attr.y1]="p.y1" [attr.x2]="p.x2" [attr.y2]="p.y2"
                    [attr.class]="p.c" [attr.stroke-width]="p.ep || null" />
        }
        @case ('tete') {
          <svg:ellipse [attr.cx]="p.x" [attr.cy]="p.y" rx="6.6" ry="4.9"
                       [attr.transform]="'rotate(-20 ' + p.x + ' ' + p.y + ')'"
                       [attr.class]="p.c + (p.creuse ? ' creuse' : '')" />
        }
        @case ('chemin') {
          <svg:path [attr.d]="p.d" [attr.class]="p.c + (p.plein ? ' plein' : '')" [attr.stroke-width]="p.ep || null" />
        }
        @case ('point') {
          <svg:circle [attr.cx]="p.x" [attr.cy]="p.y" r="2.1" [attr.class]="p.c + ' plein'" />
        }
        @case ('texte') {
          @let pl = placer(p);
          <svg:text [attr.x]="p.x" [attr.y]="pl.y" [attr.class]="p.c" [attr.font-size]="pl.taille"
                    [attr.text-anchor]="p.ancre || 'start'">{{ p.t }}</svg:text>
        }
      }
    }
  `,
  /*
   * Les couleurs passent par des variables à valeur de repli : sans rien, c'est l'encre claire sur
   * fond sombre de l'écran ; un parent qui les redéfinit obtient une autre encre — le papier, en
   * noir (`pt-impression`). Les valeurs de repli sont écrites au point d'usage et non sur `:host`,
   * sinon la règle de l'hôte l'emporterait sur la redéfinition d'un ancêtre.
   */
  styles: `
    .portee, .barre, .supplementaire { stroke: var(--pt-ligne, #6f6a5e); stroke-width: 1; }
    .barre { stroke: var(--pt-barre, #8a8477); }
    .barre-fin { stroke: var(--pt-barre-forte, #cfc9bb); }
    .barre-reprise { stroke: var(--pt-barre-forte, #cfc9bb); }
    .point-reprise.plein { fill: var(--pt-barre-forte, #cfc9bb); }
    path.volta { fill: none; stroke: var(--pt-aide, var(--ink2)); stroke-width: 1.4; stroke-linecap: square; }
    text.volta { fill: var(--pt-aide, var(--ink2)); stroke: none; font-family: var(--mono); }
    .accolade { fill: none; stroke: var(--pt-barre-forte, #cfc9bb); stroke-width: 2.4; }
    .hampe { stroke: var(--pt-encre, var(--ink)); stroke-width: 1.6; fill: none; }
    .hampe.plein { fill: var(--pt-encre, var(--ink)); stroke: none; }
    .ligature.plein { fill: var(--pt-encre, var(--ink)); }
    .liaison { fill: none; stroke: var(--pt-encre, var(--ink)); stroke-width: 1.3; }
    .tete { fill: var(--pt-encre, var(--ink)); }
    .tete.creuse { fill: none; stroke: var(--pt-encre, var(--ink)); stroke-width: 1.7; }
    .tete-v2 { fill: var(--pt-encre-v2, #9d968a); }
    .tete-v2.creuse { fill: none; stroke: var(--pt-encre-v2, #9d968a); stroke-width: 1.7; }
    .silence { stroke: var(--pt-encre, var(--ink)); fill: none; stroke-width: 2; stroke-linecap: round; }
    .silence.plein { fill: var(--pt-encre, var(--ink)); stroke: none; }
    .glyphe { fill: var(--pt-encre, var(--ink)); font-family: "Noto Music", serif; }
    .chiffrage { fill: var(--pt-encre, var(--ink)); font-family: "Noto Music", serif; font-weight: 600; }
    .doigte { fill: var(--pt-doigte, var(--accentInk)); font-family: var(--mono); }
    .nom, .degre { fill: var(--pt-aide, var(--ink2)); font-family: var(--mono); }
    .nolet { fill: var(--pt-aide, var(--ink2)); font-family: var(--font); font-style: italic; stroke: none; }
    path.nolet { fill: none; stroke: var(--pt-aide, var(--ink2)); stroke-width: 1; }
    .numero { fill: var(--pt-aide, var(--ink2)); font-family: var(--mono); }
  `
})
export class PtMusiqueComponent {
  gravure = input.required<Gravure>();
  /**
   * Encres déjà mesurées, fournies par le parent. L'impression doit mesurer **avant** de rendre :
   * la mesure d'ici est asynchrone, et une page imprimée au premier rendu sortirait avec ses clés
   * à la position de repli. Absent, le composant mesure lui-même, comme à l'écran.
   */
  encresFournies = input<ReadonlyMap<string, Encre> | null>(null);

  /** Encre mesurée des glyphes de police (clés, altérations, chiffres), une fois la police chargée. */
  private mesurees = signal<ReadonlyMap<string, Encre> | null>(null);
  private encres = computed(() => this.encresFournies() ?? this.mesurees());
  /** Glyphes déjà mesurés (même sans succès) : évite de remesurer en boucle un glyphe sans encre. */
  private tentes = new Set<string>();

  /** Glyphes à mesurer : chaque couple (classe, texte) distinct qui porte un cadre. */
  private aMesurer = computed(() => {
    const vus = new Map<string, { classe: string; t: string }>();
    for (const p of this.gravure().primitives) {
      if (p.k === 'texte' && p.cadre) vus.set(`${p.c}|${p.t}`, { classe: p.c, t: p.t });
    }
    return [...vus.values()];
  });

  protected placer = (p: Parameters<typeof placerGlyphe>[0]) => placerGlyphe(p, this.encres());

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    // Remesure quand de nouveaux glyphes apparaissent (armure, altérations d'une autre pièce)…
    // Rien à mesurer quand le parent fournit ses mesures : ce serait écraser ce qu'il a mesuré exprès.
    afterRenderEffect(() => {
      if (this.encresFournies()) return;
      const nouveaux = this.aMesurer().filter(x => !this.tentes.has(`${x.classe}|${x.t}`));
      if (nouveaux.length) void this.mesurer(nouveaux);
    });
    // …et quand une police finit de charger (Noto Music arrive souvent après le premier rendu).
    const fonts = document.fonts;
    const recharger = () => {
      if (this.encresFournies()) return;
      this.tentes.clear();
      void this.mesurer(this.aMesurer());
    };
    fonts?.addEventListener?.('loadingdone', recharger);
    inject(DestroyRef).onDestroy(() => fonts?.removeEventListener?.('loadingdone', recharger));
  }

  private async mesurer(liste: { classe: string; t: string }[]): Promise<void> {
    if (!liste.length) return;
    liste.forEach(x => this.tentes.add(`${x.classe}|${x.t}`));
    const mesures = await mesurerEncres(liste);
    const tout = new Map(this.mesurees() ?? []);
    mesures.forEach((v, k) => tout.set(k, v));
    this.mesurees.set(tout);
  }
}
