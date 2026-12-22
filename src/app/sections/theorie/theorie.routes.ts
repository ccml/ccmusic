import { Routes } from '@angular/router';
import { providePrechargementPiano } from '../../core/audio/prechargement';
import { theorieRedirectGuard } from './lecons/theorie-redirect.guard';

/** Section Théorie (ex-MyPianoTool, sans le playground). */
export const THEORIE_ROUTES: Routes = [
  {
    path: '',
    providers: [providePrechargementPiano()],
    loadComponent: () =>
      import('./theorie-section.component').then((m) => m.TheorieSectionComponent),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'seo.theorie.titre',
        data: { description: 'seo.theorie.description' },
        loadComponent: () =>
          import('./vue-ensemble/accueil.component').then((m) => m.AccueilComponent),
      },
      {
        path: 'accords',
        title: 'seo.accords.titre',
        data: { description: 'seo.accords.description' },
        loadComponent: () => import('./accords/accords.component').then((m) => m.AccordsComponent),
      },
      {
        path: 'gammes',
        title: 'seo.gammes.titre',
        data: { description: 'seo.gammes.description' },
        loadComponent: () => import('./gammes/gammes.component').then((m) => m.GammesComponent),
      },
      {
        path: 'lecons',
        loadComponent: () => import('./lecons/theorie.component').then((m) => m.TheorieComponent),
        children: [
          { path: '', pathMatch: 'full', canActivate: [theorieRedirectGuard], children: [] },
          {
            path: 'notes',
            title: 'seo.lecons.notes.titre',
            data: { description: 'seo.lecons.notes.description' },
            loadComponent: () =>
              import('./lecons/theorie-notes/theorie-notes.component').then(
                (m) => m.TheorieNotesComponent,
              ),
          },
          {
            path: 'fonctions',
            title: 'seo.lecons.fonctions.titre',
            data: { description: 'seo.lecons.fonctions.description' },
            loadComponent: () =>
              import('./lecons/theorie-fonctions-notes/theorie-fonctions-notes.component').then(
                (m) => m.TheorieFonctionsNotesComponent,
              ),
          },
          {
            path: 'gammes',
            title: 'seo.lecons.gammes.titre',
            data: { description: 'seo.lecons.gammes.description' },
            loadComponent: () =>
              import('./lecons/theorie-gammes/theorie-gammes.component').then(
                (m) => m.TheorieGammesComponent,
              ),
          },
          {
            path: 'accords',
            title: 'seo.lecons.accords.titre',
            data: { description: 'seo.lecons.accords.description' },
            loadComponent: () =>
              import('./lecons/theorie-accords/theorie-accords.component').then(
                (m) => m.TheorieAccordsComponent,
              ),
          },
        ],
      },
    ],
  },
];
