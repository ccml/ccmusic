import { Component, ChangeDetectionStrategy, input, computed, inject } from '@angular/core';
import { NgbTooltip } from '@ng-bootstrap/ng-bootstrap';
import { TranslatePipe } from '@ngx-translate/core';
import { ToucheClavier } from '../../../music/solfege';
import { PianoAudioService } from '../../audio/piano-audio.service';
import { ClavierMidiService } from '../../midi/clavier-midi.service';
import { NoteNamePipe } from '../../i18n/note-name.pipe';

let compteur = 0;

/** Quelles touches portent un libellé (nom de note). */
export type ClavierLabels = 'all' | 'root' | 'fourth' | 'white' | 'none';

/** Gabarits de touches repris de la maquette (largeur/hauteur blanche, largeur/hauteur noire). */
const SIZES = {
  home:    [46, 150, 28,  94],
  explore: [52, 224, 32, 140],
  lesson:  [50, 176, 30, 110],
  chord:   [50, 190, 30, 118],
  wide:    [54, 200, 32, 124],
  xl:      [70, 200, 40, 124],
  compact: [46, 176, 28, 110]
} as const;
export type ClavierSize = keyof typeof SIZES;

@Component({
  selector: 'app-clavier',
  templateUrl: './clavier.component.html',
  styleUrls: ['./clavier.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [NoteNamePipe, NgbTooltip, TranslatePipe],
  host: {
    '[class.centered]': 'centered()',
    '[attr.data-size]': 'size()',
    '[class.ajuste]': 'ajuster()',
    '[style.--ww]': 'gabarit().ww',
    '[style.--wh]': 'gabarit().wh',
    '[style.--bw]': 'gabarit().bw',
    '[style.--bh]': 'gabarit().bh'
  }
})
export class ClavierComponent {
  /** Touches à afficher (voir Solfege.getClavierPiano*). */
  touches = input.required<ToucheClavier[]>();
  /** Prédicat : la touche est-elle mise en évidence ? */
  lit = input<(touche: ToucheClavier, index: number) => boolean>(() => false);
  size = input<ClavierSize>('lesson');
  labels = input<ClavierLabels>('all');
  /** Affiche le nom latin (DO, RE…) sous le nom international. */
  showFr = input(false);
  /** Affiche la fonction (1, b3, 5…) de chaque touche. */
  showFn = input(false);
  /** Affiche le nom complet de la fonction sur les touches libellées. */
  showFnLabel = input(false);
  /** Remplace l'affichage d'une fonction (ex. b6 → #5 pour un accord augmenté). */
  fnOverride = input<(fn: string) => string>((fn) => fn);
  /** Info-bulle (note + fonction) au survol. */
  tooltips = input(false);
  centered = input(false);
  /** Un clic sur une touche joue la note. */
  playable = input(true);
  /**
   * Les touches rétrécissent pour que tout le clavier tienne dans la largeur disponible, sans
   * défilement (dans la limite de la taille choisie). Sert quand la plage n'est pas connue d'avance :
   * le lecteur MIDI peut devoir montrer sept octaves.
   */
  ajuster = input(false);
  /** Identifiant utilisé pour allumer les touches pendant une lecture (voir PianoAudioService). */
  audioId = input(`clavier-${++compteur}`);

  private audio = inject(PianoAudioService);
  private clavierMidi = inject(ClavierMidiService);

  dims = computed(() => SIZES[this.size()]);

  /**
   * Dimensions des touches, en CSS. Ajusté, la blanche prend sa part de la largeur (`cqw` : l'hôte
   * est un conteneur) sans dépasser le gabarit ; le reste suit dans les proportions du gabarit.
   */
  protected gabarit = computed(() => {
    const [ww, wh, bw, bh] = this.dims();
    if (!this.ajuster()) return { ww: `${ww}px`, wh: `${wh}px`, bw: `${bw}px`, bh: `${bh}px` };
    const blanches = Math.max(1, this.touches().filter(t => !this.isBlack(t)).length);
    return {
      ww: `min(${ww}px, calc(100cqw / ${blanches}))`,
      wh: `min(${wh}px, calc(var(--ww) * 4.2))`,
      bw: `calc(var(--ww) * ${(bw / ww).toFixed(3)})`,
      bh: `calc(var(--wh) * ${(bh / wh).toFixed(3)})`
    };
  });

  midi(t: ToucheClavier, index: number): number {
    return PianoAudioService.midi(t, index);
  }

  /** La touche sonne : jouée par la page, ou enfoncée sur le clavier MIDI branché (sur tous les claviers du site). */
  isSounding(t: ToucheClavier, index: number): boolean {
    const midi = this.midi(t, index);
    return this.audio.estActive(this.audioId(), midi) || this.clavierMidi.enfoncees().has(midi);
  }

  play(t: ToucheClavier, index: number, event: PointerEvent): void {
    if (!this.playable() || event.button > 0) return;
    this.audio.jouerNote(this.midi(t, index), this.audioId());
  }

  isBlack(t: ToucheClavier): boolean {
    return !!t.touche.alteration;
  }

  hasLabel(t: ToucheClavier): boolean {
    const fn = t.note.fonctionNote;
    switch (this.labels()) {
      case 'root': return fn === '1';
      case 'fourth': return fn === '4';
      case 'white': return fn.charAt(0) !== 'b';
      case 'none': return false;
      default: return true;
    }
  }

  alt(t: ToucheClavier): string {
    return t.note.alteration ? t.note.alteration.repeat(t.note.nbrAlteration) : '';
  }
}
