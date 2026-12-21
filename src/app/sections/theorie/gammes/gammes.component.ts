import { Component, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { UpperCasePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { Alteration, Degree, Gamme, Note, NoteNonAlteree, Solfege, ToucheClavier, TypeAccord, TypeGamme } from '../../../music/solfege';
import { ClavierComponent } from '../../../core/ui/clavier/clavier.component';
import { PianoAudioService } from '../../../core/audio/piano-audio.service';
import { NoteNamePipe } from '../../../core/i18n/note-name.pipe';

type Cercle = 'majeur' | 'mineur';

interface PointCercle {
  note: NoteNonAlteree;
  alteration: Alteration;
  armure: string;
}

const DEMI_TONS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const CERCLE_MAJEUR: PointCercle[] = [
  { note: 'C', alteration: null, armure: '' },   { note: 'G', alteration: null, armure: '1♯' },
  { note: 'D', alteration: null, armure: '2♯' }, { note: 'A', alteration: null, armure: '3♯' },
  { note: 'E', alteration: null, armure: '4♯' }, { note: 'B', alteration: null, armure: '5♯' },
  { note: 'F', alteration: '#', armure: '6♯' },  { note: 'D', alteration: 'b', armure: '5♭' },
  { note: 'A', alteration: 'b', armure: '4♭' },  { note: 'E', alteration: 'b', armure: '3♭' },
  { note: 'B', alteration: 'b', armure: '2♭' },  { note: 'F', alteration: null, armure: '1♭' }
];

const CERCLE_MINEUR: PointCercle[] = [
  { note: 'A', alteration: null, armure: '' },   { note: 'E', alteration: null, armure: '1♯' },
  { note: 'B', alteration: null, armure: '2♯' }, { note: 'F', alteration: '#', armure: '3♯' },
  { note: 'C', alteration: '#', armure: '4♯' },  { note: 'G', alteration: '#', armure: '5♯' },
  { note: 'D', alteration: '#', armure: '6♯' },  { note: 'B', alteration: 'b', armure: '5♭' },
  { note: 'F', alteration: null, armure: '4♭' }, { note: 'C', alteration: null, armure: '3♭' },
  { note: 'G', alteration: null, armure: '2♭' }, { note: 'D', alteration: null, armure: '1♭' }
];

/** Nom de type de gamme (modèle) -> clé de traduction. */
const CLES_GAMMES: Record<string, string> = {
  [Solfege.NOM_FORMULE_GAMME_MODE_IONIEN]: 'typeGammes.ionien',
  [Solfege.NOM_FORMULE_GAMME_MODE_DORIEN]: 'typeGammes.dorien',
  [Solfege.NOM_FORMULE_GAMME_MODE_PHRYGIEN]: 'typeGammes.phrygien',
  [Solfege.NOM_FORMULE_GAMME_MODE_LYDIEN]: 'typeGammes.lydien',
  [Solfege.NOM_FORMULE_GAMME_MODE_MIXOLYDIEN]: 'typeGammes.mixolydien',
  [Solfege.NOM_FORMULE_GAMME_MODE_EOLIEN]: 'typeGammes.eolien',
  [Solfege.NOM_FORMULE_GAMME_MODE_LOCRIEN]: 'typeGammes.locrien',
  [Solfege.NOM_FORMULE_GAMME_MINEURE_HARMONIQUE]: 'typeGammes.mineureHarmonique',
  [Solfege.NOM_FORMULE_GAMME_PENTATONIQUE_MINEURE]: 'typeGammes.pentatoniqueMineure',
  [Solfege.NOM_FORMULE_GAMME_PENTATONIQUE_MAJEURE]: 'typeGammes.pentatoniqueMajeure',
};

@Component({
    selector: 'app-gammes',
    templateUrl: './gammes.component.html',
    styleUrls: ['./gammes.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NoteNamePipe, ReactiveFormsModule, TranslatePipe, ClavierComponent, UpperCasePipe]
})
export class GammesComponent implements OnInit {

  public fb = inject(FormBuilder);
  public solfege = inject(Solfege);
  public audio = inject(PianoAudioService);
  public readonly audioId = 'gammes';

  public NOM_FORMULE_GAMME_MODE_IONIEN = Solfege.NOM_FORMULE_GAMME_MODE_IONIEN;
  public NOM_FORMULE_GAMME_MODE_EOLIEN = Solfege.NOM_FORMULE_GAMME_MODE_EOLIEN;

  /** Ordre d'affichage des fondamentales (DO → SI). */
  public readonly notes = [ Solfege.NOTE_C, Solfege.NOTE_D, Solfege.NOTE_E, Solfege.NOTE_F, Solfege.NOTE_G, Solfege.NOTE_A, Solfege.NOTE_B ];
  /** Clé de traduction du nom d'un type de gamme. */
  public cleGamme(nom: string | undefined): string {
    return CLES_GAMMES[nom ?? ''] ?? '';
  }

  public readonly alterationChoices = [
    { value: ' ', label: '♮' },
    { value: Solfege.ALTERATION_BEMOL, label: '♭' },
    { value: Solfege.ALTERATION_DIESE, label: '♯' }
  ];

  public gamme: Gamme = <Gamme>{};
  public degrees: Degree[] | null = null;
  selectionForm: FormGroup = new FormGroup({});

  /** Cercle des quintes affiché (ou null). */
  public cercle: Cercle | null = null;
  /** Index du degré sélectionné dans l'harmonisation (ou null). */
  public selectedDegree: number | null = null;

  public clavierPiano: ToucheClavier[] = [];
  private litIndexes = new Set<number>();

  ngOnInit(): void {
    //
    this.selectionForm = this.fb.group({
      note: [ Solfege.NOTE_C ],
      alteration: [ " " ],
      typeGamme: [ Solfege.MODE_IONIEN ]
    });
    this.refreshGamme();
  }

  refreshGamme() {
    this.selectedDegree = null;
    this.degreeClavier = [];
    this.degreeChords = [];
    let alteration = this.selectionForm.controls.alteration.value;
    this.gamme = this.solfege.getGamme(
      {
        noteNonAlteree: this.selectionForm.controls.note.value,
        alteration: alteration === " " ? null : alteration,
        nbrAlteration: alteration === " " ? 0 : 1
      } as Note,
      this.selectionForm.controls.typeGamme.value
    );
    if(this.gamme && this.gamme.notes.length === 7 && this.gamme.type != Solfege.GAMME_MINEURE_HARMONIQUE) {
      this.degrees = this.gamme.notes.map(note => this.solfege.getDegree(this.gamme, note.fonctionNote));
    } else {
      this.degrees = null;
    }
    this.clavierPiano = this.solfege.getClavierPiano({ ...this.gamme.notes[0] });
    this.refreshLitKeys();
  }

  // ---------- Sélection ----------

  setNote(note: NoteNonAlteree) {
    this.selectionForm.controls.note.setValue(note);
    this.refreshGamme();
  }

  setAlteration(alteration: string) {
    this.selectionForm.controls.alteration.setValue(alteration);
    this.refreshGamme();
  }

  setTypeGamme(typeGamme: TypeGamme) {
    this.selectionForm.controls.typeGamme.setValue(typeGamme);
    this.refreshGamme();
  }

  isSelectedType(typeGamme: TypeGamme): boolean {
    return this.selectionForm.controls.typeGamme.value.nom === typeGamme.nom;
  }

  private applyGamme(note: NoteNonAlteree, alteration: Alteration, typeGamme: TypeGamme) {
    this.selectionForm.controls.note.setValue(note);
    this.selectionForm.controls.alteration.setValue(alteration ?? " ");
    this.selectionForm.controls.typeGamme.setValue(typeGamme);
    this.refreshGamme();
  }

  relativeMineure() {
    if(this.gamme?.type.nom === Solfege.NOM_FORMULE_GAMME_MODE_IONIEN) {
      const gammeMineure = this.solfege.getRelativeMineure(this.gamme);
      this.applyGamme(gammeMineure.notes[0].noteNonAlteree, gammeMineure.notes[0].alteration, gammeMineure.type);
    }
  }

  relativeMajeure() {
    if(this.gamme?.type.nom === Solfege.NOM_FORMULE_GAMME_MODE_EOLIEN) {
      const gammeMajeure = this.solfege.getRelativeMajeure(this.gamme);
      this.applyGamme(gammeMajeure.notes[0].noteNonAlteree, gammeMajeure.notes[0].alteration, gammeMajeure.type);
    }
  }

  // ---------- Cercle des quintes ----------

  toggleCercle(cercle: Cercle) {
    this.cercle = this.cercle === cercle ? null : cercle;
  }

  get cerclePoints(): PointCercle[] {
    return this.cercle === 'mineur' ? CERCLE_MINEUR : CERCLE_MAJEUR;
  }

  pointLeft(i: number): number {
    return 50 + 37 * Math.cos((-90 + i * 30) * Math.PI / 180);
  }

  pointTop(i: number): number {
    return 50 + 37 * Math.sin((-90 + i * 30) * Math.PI / 180);
  }

  isPointActive(p: PointCercle): boolean {
    const alteration = this.selectionForm.controls.alteration.value;
    return p.note === this.selectionForm.controls.note.value
      && (p.alteration ?? ' ') === alteration;
  }

  selectPoint(p: PointCercle) {
    this.applyGamme(p.note, p.alteration, this.cercle === 'mineur' ? Solfege.MODE_EOLIEN : Solfege.MODE_IONIEN);
  }

  // ---------- Harmonisation ----------

  /** Clavier et accords (5te et 7e) du degré sélectionné. */
  public degreeClavier: ToucheClavier[] = [];
  public degreeChords: { titre: string; type: TypeAccord | undefined; notes: Note[]; lit: (t: ToucheClavier, i: number) => boolean; audioId: string; cles: number[] }[] = [];

  selectDegree(index: number) {
    this.selectedDegree = this.selectedDegree === index ? null : index;
    this.refreshDegreeChords();
  }

  getTypeTriade(degree: Degree): TypeAccord | undefined {
    return this.solfege.getTypeAccord(degree.accord.notes, 3);
  }

  private refreshDegreeChords() {
    const degree = this.selectedDegree !== null ? this.degrees?.[this.selectedDegree] : undefined;
    if(!degree) {
      this.degreeClavier = [];
      this.degreeChords = [];
      return;
    }
    const notes = degree.accord.notes;
    // Clavier vu depuis la fondamentale de l'accord (les fonctions sont relatives à l'accord)
    this.degreeClavier = this.solfege.getClavierPiano({ ...notes[0], fonctionNote: Solfege.FONCTION_NOTE_FONDAMENTALE });
    const triade = notes.slice(0, 3);
    const litTriade = this.chordIndexes(triade, this.degreeClavier.length);
    const litSeptieme = this.chordIndexes(notes, this.degreeClavier.length);
    const base = PianoAudioService.midi(this.degreeClavier[0], 0);
    this.degreeChords = [
      { titre: 'theorie.gammes.accordQuinte', type: this.getTypeTriade(degree), notes: triade, lit: (_t, i) => litTriade.has(i),
        audioId: 'degre-triade', cles: [...litTriade].map(i => base + i) },
      { titre: 'theorie.gammes.accordSeptieme', type: this.getTypeAccord(degree), notes, lit: (_t, i) => litSeptieme.has(i),
        audioId: 'degre-septieme', cles: [...litSeptieme].map(i => base + i) }
    ];
  }

  /** Positions (sur un clavier commençant par DO) des notes d'un accord empilées à partir de sa fondamentale. */
  private chordIndexes(notes: Note[], length: number): Set<number> {
    const set = new Set<number>();
    let index = this.demiTon(notes[0]);
    set.add(index);
    for(let i = 1; i < notes.length; i++) {
      index += (this.demiTon(notes[i]) - this.demiTon(notes[i - 1]) + 12) % 12;
      set.add(index >= length ? index - 12 : index);
    }
    return set;
  }

  // ---------- Écoute ----------

  /** Joue la gamme en montant puis en descendant. */
  ecouterGamme() {
    if(!this.clavierPiano.length) return;
    const base = PianoAudioService.midi(this.clavierPiano[0], 0);
    const montee = [...this.litIndexes].sort((a, b) => a - b).map(i => base + i);
    montee.push(montee[0] + 12);
    const suite = [...montee, ...montee.slice(0, -1).reverse()];
    this.audio.jouerSuite(suite, this.audioId);
  }

  /** Joue un accord de l'harmonisation (les touches allumées sont les positions repliées sur le clavier). */
  ecouterAccord(cles: number[], audioId: string, arpege: boolean) {
    this.audio.jouerAccord(PianoAudioService.ascendant(cles), audioId, arpege, cles);
  }

  getTypeAccord(degree: Degree): TypeAccord | undefined {
    return this.solfege.getTypeAccord(degree.accord.notes);
  }

  // ---------- Clavier ----------

  isLit = (_touche: ToucheClavier, index: number): boolean => this.litIndexes.has(index);

  /** Position (0-11) d'une note dans l'octave, à partir de DO. */
  private demiTon(note: Note): number {
    const offset = note.alteration === Solfege.ALTERATION_DIESE ? note.nbrAlteration
      : note.alteration === Solfege.ALTERATION_BEMOL ? -note.nbrAlteration : 0;
    return ((DEMI_TONS[note.noteNonAlteree] + offset) % 12 + 12) % 12;
  }

  /** Allume les notes de la gamme à partir de la fondamentale (indépendant du degré sélectionné). */
  private refreshLitKeys() {
    this.litIndexes = new Set<number>();
    if(!this.gamme?.notes?.length) return;
    const rootIndex = this.demiTon(this.gamme.notes[0]);
    this.gamme.notes.forEach(note =>
      this.litIndexes.add(rootIndex + (this.demiTon(note) - rootIndex + 12) % 12));
  }

  // ---------- Affichage ----------

  alt(note: Note): string {
    return note.alteration ? note.alteration.repeat(note.nbrAlteration) : '';
  }

  glyph(alteration: Alteration): string {
    return alteration === Solfege.ALTERATION_BEMOL ? '♭' : alteration === Solfege.ALTERATION_DIESE ? '♯' : '';
  }

}
