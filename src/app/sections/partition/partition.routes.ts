import { Routes } from '@angular/router';
import { providePrechargementPiano } from '../../core/audio/prechargement';

/** Section Partition (ex-MyPianoTool/partition). */
export const PARTITION_ROUTES: Routes = [
  {
    path: '',
    providers: [providePrechargementPiano()],
    title: 'seo.partition.titre',
    data: { description: 'seo.partition.description' },
    loadComponent: () => import('./partition.component').then((m) => m.PartitionComponent),
  },
];
