import { Routes } from '@angular/router';

/**
 * Routes de CCMusic. Chaque section est chargée à la demande, avec son code, ses
 * processeurs audio et ses échantillons. Titres et descriptions sont des clés de
 * traduction (voir TranslatedTitleStrategy).
 */
export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'seo.accueil.titre',
    data: { description: 'seo.accueil.description' },
    loadComponent: () =>
      import('./sections/accueil/accueil.component').then((m) => m.AccueilComponent),
  },
  {
    path: 'theorie',
    loadChildren: () => import('./sections/theorie/theorie.routes').then((m) => m.THEORIE_ROUTES),
  },
  {
    path: 'timbre',
    loadChildren: () => import('./sections/timbre/timbre.routes').then((m) => m.TIMBRE_ROUTES),
  },
  {
    path: 'synthe',
    loadChildren: () => import('./sections/synthe/synthe.routes').then((m) => m.SYNTHE_ROUTES),
  },
  {
    path: 'partition',
    loadChildren: () =>
      import('./sections/partition/partition.routes').then((m) => m.PARTITION_ROUTES),
  },
  {
    path: 'sons',
    loadChildren: () => import('./sections/sons/sons.routes').then((m) => m.SONS_ROUTES),
  },
  {
    path: 'manuel',
    loadChildren: () => import('./sections/manuel/manuel.routes').then((m) => m.MANUEL_ROUTES),
  },
  {
    // Page cachée : même adresse que dans MyPianoTool.
    path: 'hour-tracker',
    loadChildren: () =>
      import('./sections/pratique/pratique.routes').then((m) => m.PRATIQUE_ROUTES),
  },
  {
    path: '**',
    title: 'seo.introuvable.titre',
    data: { introuvable: true },
    loadComponent: () =>
      import('./sections/no-page/no-page.component').then((m) => m.NoPageComponent),
  },
];
