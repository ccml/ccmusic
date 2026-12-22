import { Routes } from '@angular/router';
import { CHAPTERS } from '../../core/manual/manual';

/** Manuel utilisateur : une adresse par chapitre publié ; `/manuel` ouvre le premier. */
export const MANUEL_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: CHAPTERS[0].id },
  ...CHAPTERS.map(({ id }) => ({
    path: id,
    title: `seo.manuel.${id}.titre`,
    data: { description: `seo.manuel.${id}.description`, chapitre: id },
    loadComponent: () => import('./manuel.component').then((m) => m.ManuelComponent),
  })),
];
