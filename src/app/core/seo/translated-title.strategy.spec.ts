import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, TitleStrategy, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { TranslatedTitleStrategy } from './translated-title.strategy';

@Component({ template: '' })
class PageComponent {}

const canonical = () =>
  [...document.head.querySelectorAll<HTMLLinkElement>('link[rel="canonical"]')].map((l) => l.href);
const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content');

describe('TranslatedTitleStrategy', () => {
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'timbre', title: 'Timbre', component: PageComponent },
          { path: 'cachee', title: 'x', data: { cachee: true }, component: PageComponent },
          { path: '**', title: 'x', data: { introuvable: true }, component: PageComponent },
        ]),
        provideTranslateService(),
        { provide: TitleStrategy, useClass: TranslatedTitleStrategy },
      ],
    });
    router = TestBed.inject(Router);
  });

  it('donne à chaque page son adresse canonique, sans paramètres ni ancre', async () => {
    await router.navigateByUrl('/timbre?a=1#b');
    expect(canonical()).toEqual(['https://ccmusic.ccmlits.net/timbre']);
    expect(robots()).toBeUndefined();
  });

  it('écarte des moteurs une page cachée ou introuvable, puis rétablit la suivante', async () => {
    for (const url of ['/cachee', '/nexiste-pas']) {
      await router.navigateByUrl(url);
      expect(canonical()).toEqual([]);
      expect(robots()).toBe('noindex, nofollow');
    }
    await router.navigateByUrl('/timbre');
    expect(canonical()).toEqual(['https://ccmusic.ccmlits.net/timbre']);
    expect(robots()).toBeUndefined();
  });
});
