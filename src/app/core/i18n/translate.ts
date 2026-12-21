import { inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { LanguageService } from './language.service';
import { Message, isMessage } from './message';

/**
 * Traduit une clé, avec ses paramètres (`{{count}}`, `{{note}}`…), ou un `Message`.
 * Une chaîne passée seule est une clé ; un paramètre `Message` est traduit lui aussi.
 */
export type Translate = (key: string | Message, params?: Record<string, unknown>) => string;

/**
 * Traduction utilisable dans un `computed` ou un `effect` : l'appel lit la langue
 * chargée, si bien que le calcul est refait au changement de langue. À appeler dans un
 * contexte d'injection (champ ou constructeur d'un composant ou d'un service).
 */
export function injectTranslate(): Translate {
  const translate = inject(TranslateService);
  const language = inject(LanguageService);
  const t: Translate = (key, params) => {
    language.loaded();
    if (isMessage(key)) {
      return t(key.key, { ...key.params, ...params });
    }
    const resolved = params
      ? Object.fromEntries(
          Object.entries(params).map(([name, value]) => [
            name,
            isMessage(value) ? t(value) : value,
          ]),
        )
      : undefined;
    return translate.instant(key, resolved) as string;
  };
  return t;
}
