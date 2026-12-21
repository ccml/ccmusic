import { EnvironmentProviders, Provider, provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';

/** Fournisseurs communs aux tests de composants : traduction (clés brutes), routeur, HTTP factice. */
export function testProviders(): (Provider | EnvironmentProviders)[] {
  return [
    provideZonelessChangeDetection(),
    provideTranslateService({ fallbackLang: 'fr' }),
    provideRouter([]),
    provideHttpClient(),
    provideHttpClientTesting(),
  ];
}
