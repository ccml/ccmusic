import { Routes } from '@angular/router';

/** Section Timbre (ex-TimbreExplorer) : éditeur additif, visite guidée et défi d'écoute. */
export const TIMBRE_ROUTES: Routes = [
  {
    path: '',
    title: 'seo.timbre.titre',
    data: { description: 'seo.timbre.description' },
    loadComponent: () => import('./timbre.component').then((m) => m.TimbreComponent),
  },
];
