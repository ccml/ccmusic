import { Routes } from '@angular/router';
import type { PartitionComponent } from './partition.component';
import { providePrechargementPiano } from '../../core/audio/prechargement';

/** Section Partition (ex-MyPianoTool/partition). */
export const PARTITION_ROUTES: Routes = [
  {
    path: '',
    providers: [providePrechargementPiano()],
    title: 'seo.partition.titre',
    data: { description: 'seo.partition.description' },
    // Un travail non enregistré ne se perd pas en changeant de page.
    canDeactivate: [(page: PartitionComponent) => page.peutRemplacer()],
    loadComponent: () => import('./partition.component').then((m) => m.PartitionComponent),
  },
];
