import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { WorkspaceService } from './core/workspace/workspace.service';

/** Section Synthé (ex-CCSynth). Les deux synthés tournent ensemble ; l'adresse choisit l'écran. */
export const SYNTHE_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: () =>
      inject(Router).createUrlTree([
        '/synthe',
        inject(WorkspaceService).last() === 'modular' ? 'modulaire' : 'analogique',
      ]),
  },
  {
    path: 'analogique',
    title: 'seo.synthe.analogique.titre',
    data: { description: 'seo.synthe.analogique.description', ecran: 'analog' },
    loadComponent: () => import('./synthe.component').then((m) => m.SyntheComponent),
  },
  {
    path: 'modulaire',
    title: 'seo.synthe.modulaire.titre',
    data: { description: 'seo.synthe.modulaire.description', ecran: 'modular' },
    loadComponent: () => import('./synthe.component').then((m) => m.SyntheComponent),
  },
];
