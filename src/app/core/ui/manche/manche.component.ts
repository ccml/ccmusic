import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { PianoAudioService } from '../../audio/piano-audio.service';
import { CORDES, NB_CASES, horsTessiture, placeMontree, places } from './manche';

/** Une note à montrer : « lue » (la note sélectionnée) ou tenue avec elle. */
export interface NoteManche {
  midi: number;
  lue: boolean;
}

interface Pastille {
  x: number;
  y: number;
  texte: string;
  /** lue | tenue | sonne | autre : la couleur, par ordre de priorité. */
  role: 'lue' | 'tenue' | 'sonne' | 'autre';
  /** Vrai si la note est en train de sonner (anneau, comme la touche enfoncée du clavier). */
  sonne: boolean;
}

interface Etiquette {
  x: number;
  y: number;
  largeur: number;
  cote: 'grave' | 'aigu';
  texte: string;
  d: string;
}

// Gabarit du dessin (px du viewBox). Les cases rétrécissent vers le corps, comme sur un vrai manche.
const LARGEUR = 660;
const COL_CORDES = 34;
const ZONE_VIDE = 28;
const SILLET = 5;
const MARGE_DROITE = 30;
const HAUT = 16;
const ECART_CORDES = 25;
const CASES_REPERES = [3, 5, 7, 9, 15, 17, 19];
const NUMEROS = [1, 3, 5, 7, 9, 12, 15, 17, 19];

const X_SILLET = COL_CORDES + ZONE_VIDE;
const X_CASE_1 = X_SILLET + SILLET;
/** Abscisse des frettes : FRETTES[n] ferme la case n (FRETTES[0] = le sillet). */
const FRETTES: number[] = (() => {
  const brutes = Array.from({ length: NB_CASES }, (_, i) => 40 - 17 * i / (NB_CASES - 1));
  const k = (LARGEUR - X_CASE_1 - MARGE_DROITE) / brutes.reduce((a, b) => a + b, 0);
  const xs = [X_CASE_1];
  brutes.forEach(b => xs.push(xs[xs.length - 1] + b * k));
  return xs;
})();
const Y_CORDES = CORDES.map((_, i) => HAUT + i * ECART_CORDES);
const Y_HAUT_BOIS = Y_CORDES[0] - 12;
const Y_BAS_BOIS = Y_CORDES[CORDES.length - 1] + 12;
const HAUTEUR = Y_BAS_BOIS + 30;

function centreCase(c: number): number {
  return c === 0 ? COL_CORDES + ZONE_VIDE / 2 : (FRETTES[c - 1] + FRETTES[c]) / 2;
}

/**
 * Manche de guitare, à la place du clavier quand la page joue à la guitare.
 * Chaque note s'allume à sa place la plus basse sur le manche ; les autres places de la note
 * sélectionnée sont cerclées. Une note sans place (hors tessiture) est signalée par une étiquette
 * au bout de la corde la plus proche. Un clic sur une case joue la note.
 */
@Component({
  selector: 'app-manche',
  templateUrl: './manche.component.html',
  styleUrls: ['./manche.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MancheComponent {
  /** Notes à allumer (la note lue et ce qui est tenu avec elle). */
  notes = input<NoteManche[]>([]);
  /** Hauteur de la note sélectionnée : ses autres places sont cerclées. */
  selection = input<number | null>(null);
  /** Nom d'une hauteur MIDI sans octave (Mi, Fa♯…). */
  nom = input<(midi: number) => string>(m => String(m));
  /** Nom avec octave, pour les étiquettes hors tessiture (Ré 2). */
  nomComplet = input<(midi: number) => string>(m => String(m));
  /** Source audio : les notes de cette source qui sonnent sont entourées, un clic joue sous cette source. */
  audioId = input.required<string>();
  etiquette = input('');

  private audio = inject(PianoAudioService);

  protected readonly largeur = LARGEUR;
  protected readonly hauteur = HAUTEUR;
  protected readonly bois = {
    x: X_CASE_1, y: Y_HAUT_BOIS, l: FRETTES[NB_CASES] - X_CASE_1 + 2, h: Y_BAS_BOIS - Y_HAUT_BOIS
  };
  protected readonly sillet = { x: X_SILLET, y: Y_HAUT_BOIS - 1, l: SILLET, h: Y_BAS_BOIS - Y_HAUT_BOIS + 2 };
  protected readonly frettes = FRETTES.slice(1);
  protected readonly yBois = { haut: Y_HAUT_BOIS, bas: Y_BAS_BOIS };
  protected readonly cordes = CORDES.map((vide, i) => ({
    y: Y_CORDES[i],
    epaisseur: [0.9, 1.1, 1.4, 1.7, 2.1, 2.5][i],
    filee: i >= 3,
    vide,
    x1: COL_CORDES + 4,
    x2: FRETTES[NB_CASES] + 2
  }));
  protected readonly reperes = [
    ...CASES_REPERES.map(c => ({ x: centreCase(c), y: (Y_CORDES[2] + Y_CORDES[3]) / 2 })),
    { x: centreCase(12), y: (Y_CORDES[1] + Y_CORDES[2]) / 2 },
    { x: centreCase(12), y: (Y_CORDES[3] + Y_CORDES[4]) / 2 }
  ];
  protected readonly numeros = NUMEROS.map(n => ({ n, x: centreCase(n), y: Y_BAS_BOIS + 19 }));
  /** Zones cliquables : une par corde et par case, case 0 comprise (corde à vide). */
  protected readonly zones = CORDES.flatMap((vide, i) => Array.from({ length: NB_CASES + 1 }, (_, c) => ({
    midi: vide + c,
    x: c === 0 ? COL_CORDES : FRETTES[c - 1],
    l: c === 0 ? ZONE_VIDE + SILLET : FRETTES[c] - FRETTES[c - 1],
    y: Y_CORDES[i] - ECART_CORDES / 2
  })));
  protected readonly hauteurZone = ECART_CORDES;

  /** Hauteurs de cette source en train de sonner. */
  private sonnent = computed(() => {
    const prefixe = this.audioId() + ':';
    const res: number[] = [];
    this.audio.actives().forEach(c => { if (c.startsWith(prefixe)) res.push(Number(c.slice(prefixe.length))); });
    return res;
  });

  protected pastilles = computed<Pastille[]>(() => {
    const parPlace = new Map<string, Pastille>();
    const rang = { lue: 0, tenue: 1, sonne: 2, autre: 3 } as const;
    const poser = (midi: number, corde: number, c: number, role: Pastille['role']) => {
      const cle = `${corde}:${c}`;
      const p = parPlace.get(cle);
      const sonne = role === 'sonne';
      if (!p) {
        parPlace.set(cle, { x: centreCase(c), y: Y_CORDES[corde - 1], texte: this.nom()(midi), role, sonne });
      } else {
        if (rang[role] < rang[p.role]) p.role = role;
        p.sonne ||= sonne;
      }
    };
    const sel = this.selection();
    if (sel !== null) places(sel).slice(1).forEach(p => poser(sel, p.corde, p.case, 'autre'));
    this.sonnent().forEach(m => { const p = placeMontree(m); if (p) poser(m, p.corde, p.case, 'sonne'); });
    this.notes().forEach(n => { const p = placeMontree(n.midi); if (p) poser(n.midi, p.corde, p.case, n.lue ? 'lue' : 'tenue'); });
    // Les notes allumées passent devant les places cerclées.
    return [...parPlace.values()].sort((a, b) => rang[b.role] - rang[a.role]);
  });

  /** Notes sans place sur le manche, regroupées par côté. */
  protected etiquettes = computed<Etiquette[]>(() => {
    const cotes: Record<'grave' | 'aigu', number[]> = { grave: [], aigu: [] };
    const toutes = new Set([...this.notes().map(n => n.midi), ...this.sonnent()]);
    toutes.forEach(m => { const h = horsTessiture(m); if (h) cotes[h].push(m); });
    const res: Etiquette[] = [];
    (['grave', 'aigu'] as const).forEach(cote => {
      if (!cotes[cote].length) return;
      const texte = cotes[cote].sort((a, b) => a - b).map(m => this.nomComplet()(m)).join(' · ');
      const largeur = Math.max(46, texte.length * 6.4 + 20);
      const y = cote === 'grave' ? Y_CORDES[CORDES.length - 1] : Y_CORDES[0];
      // Pointe vers l'extérieur du manche : à gauche pour le grave, à droite pour l'aigu.
      const d = cote === 'grave'
        ? `M1 ${y} L8 ${y - 10} H${largeur} a3 3 0 0 1 3 3 V${y + 7} a3 3 0 0 1 -3 3 H8 Z`
        : `M${LARGEUR - 1} ${y} L${LARGEUR - 8} ${y - 10} H${LARGEUR - largeur} a3 3 0 0 0 -3 3 V${y + 7} a3 3 0 0 0 3 3 H${LARGEUR - 8} Z`;
      const x = cote === 'grave' ? (largeur + 8) / 2 : LARGEUR - (largeur + 8) / 2;
      res.push({ x, y, largeur, cote, texte, d });
    });
    return res;
  });

  /** La 6e corde perd son nom quand l'étiquette « trop grave » se pose dessus. */
  protected nomCordeVisible(i: number): boolean {
    return !(i === CORDES.length - 1 && this.etiquettes().some(e => e.cote === 'grave'));
  }

  protected nomCorde(vide: number): string {
    return this.nom()(vide);
  }

  protected jouer(midi: number, ev: PointerEvent): void {
    if (ev.button > 0) return;
    this.audio.jouerNote(midi, this.audioId());
  }
}
