import { Routes } from '@angular/router';

export const SONS_ROUTES: Routes = [
  {
    path: '',
    title: 'seo.sons.titre',
    data: { description: 'seo.sons.description', titre: 'menu.sons' },
    loadComponent: () => import('./sons.component').then((m) => m.SonsComponent),
  },
];
