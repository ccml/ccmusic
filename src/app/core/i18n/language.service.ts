import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

/** Langues de l'interface. Le français est la langue par défaut. */
export const LANGUAGES = ['fr', 'en', 'it'] as const;
export type Language = (typeof LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Language = 'fr';

/** Choix de l'utilisateur, retenu d'une visite à l'autre. */
export const LANGUAGE_KEY = 'ccmusic.lang';

export const isLanguage = (value: unknown): value is Language =>
  typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);

/** Langue enregistrée, sinon le français (pas de détection de la langue du navigateur). */
export function storedLanguage(storage: Pick<Storage, 'getItem'> | undefined): Language {
  try {
    const value = storage?.getItem(LANGUAGE_KEY);
    return isLanguage(value) ? value : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

/**
 * Langue de l'interface. La langue n'apparaît pas dans l'URL : elle est lue dans le
 * `localStorage` au démarrage (avant le premier affichage) et changée par le sélecteur
 * de la coque, sans recharger la page (ni le son ni l'édition en cours ne s'arrêtent).
 */
@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly translate = inject(TranslateService);
  private readonly document = inject(DOCUMENT);

  private readonly _current = signal<Language>(storedLanguage(this.storage()));
  readonly current = this._current.asReadonly();
  private readonly _loaded = signal<Language | null>(null);
  /** Langue dont les textes sont chargés (suit `current` une fois le fichier arrivé). */
  readonly loaded = this._loaded.asReadonly();

  /** Charge les textes de la langue retenue ; appelé avant le premier affichage. */
  async init(): Promise<void> {
    await this.apply(this._current());
  }

  async use(lang: Language): Promise<void> {
    if (!isLanguage(lang)) return;
    try {
      this.storage()?.setItem(LANGUAGE_KEY, lang);
    } catch {
      /* stockage indisponible (navigation privée) : le choix vaut pour la session */
    }
    this._current.set(lang);
    await this.apply(lang);
  }

  private async apply(lang: Language): Promise<void> {
    this.document.documentElement.lang = lang;
    try {
      await firstValueFrom(this.translate.use(lang));
      this._loaded.set(lang);
    } catch (error) {
      console.error(`Textes « ${lang} » indisponibles`, error);
    }
  }

  private storage(): Storage | undefined {
    try {
      return this.document.defaultView?.localStorage;
    } catch {
      return undefined;
    }
  }
}
