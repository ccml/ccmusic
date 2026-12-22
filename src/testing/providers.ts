import { EnvironmentProviders, Provider, provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { DEFAULT_LANGUAGE } from '../app/core/i18n/language.service';

/** Fournisseurs communs aux tests de composants : traduction (clés brutes), routeur, HTTP factice. */
export function testProviders(): (Provider | EnvironmentProviders)[] {
  return [
    provideZonelessChangeDetection(),
    provideTranslateService({ fallbackLang: DEFAULT_LANGUAGE }),
    provideRouter([]),
    provideHttpClient(),
    provideHttpClientTesting(),
  ];
}
