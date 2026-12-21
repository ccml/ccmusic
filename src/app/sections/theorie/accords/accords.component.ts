import { Component, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { Accord, Alteration, Note, Solfege, ToucheClavier, TypeAccord } from '../../../music/solfege';
import { ClavierComponent } from '../../../core/ui/clavier/clavier.component';
import { PianoAudioService } from '../../../core/audio/piano-audio.service';
import { NoteNamePipe } from '../../../core/i18n/note-name.pipe';

@Component({
    selector: 'app-accords',
    templateUrl: './accords.component.html',
    styleUrls: ['./accords.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NoteNamePipe, ReactiveFormsModule, TranslatePipe, ClavierComponent]
})
export class AccordsComponent implements OnInit {

  public fb = inject(FormBuilder);
  public solfege = inject(Solfege);
  public audio = inject(PianoAudioService);
  public readonly audioId = 'accords';

  /** Ordre d'affichage des fondamentales (DO → SI). */
  public readonly notes = [ Solfege.NOTE_C, Solfege.NOTE_D, Solfege.NOTE_E, Solfege.NOTE_F, Solfege.NOTE_G, Solfege.NOTE_A, Solfege.NOTE_B ];
  public readonly alterationChoices = [
    { value: ' ', label: '♮' },
    { value: Solfege.ALTERATION_BEMOL, label: '♭' },
    { value: Solfege.ALTERATION_DIESE, label: '♯' }
  ];
  public readonly typeGroups = [
    { titre: 'theorie.accords.majeurs', types: this.solfege.typeAccordsMajeurs },
    { titre: 'theorie.accords.mineurs', types: this.solfege.typeAccordsMineurs },
    { titre: 'theorie.accords.autres', types: this.solfege.typeAccordsAutres }
  ];

  public accords: Accord[] = [];

  public clavierPiano: ToucheClavier[] = [];
  public selectedTouches: ToucheClavier[] = [];

  selectionForm: FormGroup = new FormGroup({});

  public selectedAccord: Accord | undefined;

  ngOnInit(): void {
    //
    this.selectionForm = this.fb.group({
      note: [ Solfege.NOTE_C ],
      alteration: [ " " ],
      selectedTypeAccord: [ this.solfege.typeAccords[0] ]
    });
    this.refreshAccords();
  }

  refreshAccords() {
    let alteration = this.selectionForm.controls.alteration.value;
    this.accords = this.solfege.getAccords(
      {
        noteNonAlteree: this.selectionForm.controls.note.value,
        alteration: alteration === " " ? null : alteration
      } as Note
    );
    this.selectedAccord = this.accords.find(
      accord => accord.type == this.selectionForm.controls.selectedTypeAccord.value
    );    
    this.clavierPiano = this.solfege.getClavierPiano(this.selectedAccord?.notes[0]);
    this.selectTouchesAccord();
  }

  setNote(note: string) {
    this.selectionForm.controls.note.setValue(note);
    this.refreshAccords();
  }

  setAlteration(alteration: string) {
    this.selectionForm.controls.alteration.setValue(alteration);
    this.refreshAccords();
  }

  selectTypeAccord(typeAccord: TypeAccord) {
    this.selectionForm.controls.selectedTypeAccord.setValue(typeAccord);
    this.refreshAccords();
  }

  /** Altération(s) d'une note, répétée(s) autant de fois que nécessaire (ex. "##"). */
  alt(note: Note): string {
    return note.alteration ? note.alteration.repeat(note.nbrAlteration) : '';
  }

  glyph(alteration: Alteration): string {
    return alteration === Solfege.ALTERATION_BEMOL ? '♭' : alteration === Solfege.ALTERATION_DIESE ? '♯' : '';
  }

  isLit = (touche: ToucheClavier): boolean => this.isInchord(touche);

  /** Sur le clavier, la quinte augmentée occupe la touche de la sixte mineure. */
  fnOverride = (fn: string): string =>
    fn === Solfege.FONCTION_NOTE_SIXTE_MINEURE && this.selectedAccord?.type.nom === Solfege.NOM_ACCORD_QUINTE_AUGMENTEE
      ? Solfege.FONCTION_NOTE_QUINTE_AUGMENTEE
      : fn;

  selectTouchesAccord() {
    this.selectedTouches = [];
    if(!this.selectedAccord) return;
    let indexNoteAccord = 0;
    let indexToucheClavier = 0;
    // Trouver la fondamentale sur le clavier
    let isFondamentaleFound = false;
    while(!isFondamentaleFound) {
      if(this.clavierPiano[indexToucheClavier].note.fonctionNote != Solfege.FONCTION_NOTE_FONDAMENTALE) {
        indexToucheClavier++;
      } else {
        isFondamentaleFound = true;
      }
    }
    do {
      var currentAccordFonctionNote = this.selectedAccord.notes[indexNoteAccord].fonctionNote;
      if(currentAccordFonctionNote == Solfege.FONCTION_NOTE_QUINTE_AUGMENTEE) {
        currentAccordFonctionNote = Solfege.FONCTION_NOTE_SIXTE_MINEURE;
      }
      if(this.clavierPiano[indexToucheClavier].note.fonctionNote == currentAccordFonctionNote) {
        this.selectedTouches.push(this.clavierPiano[indexToucheClavier]);
        indexNoteAccord++;
      }
      indexToucheClavier++;
      if(indexToucheClavier >= this.clavierPiano.length) {
        indexToucheClavier = 0;
      }
    } while(indexNoteAccord < this.selectedAccord.notes.length);
  }

  /** Joue l'accord sélectionné, plaqué ou arpégé, en allumant les touches correspondantes. */
  ecouter(arpege: boolean) {
    const cles = this.selectedTouches.map(t => PianoAudioService.midi(t, this.clavierPiano.indexOf(t)));
    this.audio.jouerAccord(PianoAudioService.ascendant(cles), this.audioId, arpege, cles);
  }

  isInchord(touche: ToucheClavier): boolean {
    if(!this.selectedAccord) return false;
    return this.selectedTouches.indexOf(touche) !== -1;
  }

}
