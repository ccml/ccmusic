import { Pipe, PipeTransform } from '@angular/core';
import { Message } from './message';
import { injectTranslate } from './translate';

/**
 * Affiche un `Message` (ou une chaîne déjà prête) dans la langue du site.
 * Impur : il suit le changement de langue.
 */
@Pipe({ name: 'message', pure: false })
export class MessagePipe implements PipeTransform {
  private readonly t = injectTranslate();

  transform(value: Message | string | null | undefined): string {
    return value == null ? '' : this.t(value);
  }
}
