import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { testProviders } from '../../../testing/providers';
import { TheorieSectionComponent } from './theorie-section.component';

@Component({ template: '' })
class PageVide {}

describe('TheorieSectionComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ...testProviders(),
        provideRouter([
          {
            path: 'theorie',
            component: TheorieSectionComponent,
            children: [
              { path: '', pathMatch: 'full', component: PageVide },
              { path: 'accords', component: PageVide },
              { path: 'lecons/notes', component: PageVide },
            ],
          },
        ]),
      ],
    });
  });

  const actifs = async (url: string) => {
    const harness = await RouterTestingHarness.create(url);
    await harness.fixture.whenStable();
    const liens = [...harness.routeNativeElement!.querySelectorAll('nav a')];
    expect(liens.length).toBe(3);
    return liens
      .filter((a) => a.getAttribute('aria-current') === 'page')
      .map((a) => a.getAttribute('href'));
  };

  it('signale la page ouverte', async () => {
    expect(await actifs('/theorie/accords')).toEqual(['/theorie/accords']);
  });

  it('signale Solfège sur chaque leçon', async () => {
    expect(await actifs('/theorie/lecons/notes')).toEqual(['/theorie/lecons']);
  });

  it("n'en signale aucune sur la vue d'ensemble", async () => {
    expect(await actifs('/theorie')).toEqual([]);
  });
});
