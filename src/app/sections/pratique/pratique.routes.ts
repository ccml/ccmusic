import { Routes } from '@angular/router';

/**
 * Suivi de pratique (ex-MyPianoTool/hour-tracker). Page cachée : hors du menu et des moteurs
 * de recherche, joignable par son adresse (/hour-tracker) seulement.
 */
export const PRATIQUE_ROUTES: Routes = [
  {
    path: '',
    title: 'seo.pratique.titre',
    data: { description: 'seo.pratique.description', cachee: true },
    loadComponent: () => import('./hour-tracker.component').then((m) => m.HourTrackerComponent),
  },
];
