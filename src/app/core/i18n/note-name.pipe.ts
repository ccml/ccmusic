import { Pipe, PipeTransform, inject } from '@angular/core';
import { noteName } from '../../music/note-names';
import { LanguageService } from './language.service';

/**
 * Nom d'une note interne (« C », « F# », « Bb ») dans la langue du site :
 * « Do », « Fa♯ » en français, « F♯ » en anglais, « Re♭ » en italien.
 * `'upper'` l'écrit en capitales (« RÉ »), comme dans les pages de théorie.
 *
 * Impur : il suit le changement de langue sans que la note change.
 */
@Pipe({ name: 'noteName', pure: false })
export class NoteNamePipe implements PipeTransform {
  private readonly language = inject(LanguageService);

  /**
   * `'solfege'` : le nom latin en capitales (« RÉ » en français, « RE » en italien et en
   * anglais), pour le montrer à côté de la lettre.
   */
  transform(note: string | null | undefined, casing?: 'upper' | 'solfege'): string {
    if (!note) return '';
    const lang = this.language.current();
    if (casing === 'solfege') {
      const solfege = lang === 'en' ? 'it' : lang;
      return noteName(note, solfege).toLocaleUpperCase(solfege);
    }
    const name = noteName(note, lang);
    return casing === 'upper' ? name.toLocaleUpperCase(lang) : name;
  }
}
