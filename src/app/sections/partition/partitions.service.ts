import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TABLE_PARTITIONS, ouvrirBase, oublierBase } from '../../core/utils/indexeddb.utils';
import { Partition, migrer, normaliser, partitionValide } from './partition.modele';

/**
 * Partitions enregistrées dans le navigateur (IndexedDB « ccmusic », magasin `partitions`),
 * à côté de la bibliothèque de sons. Rien ne quitte l'appareil ; côté serveur (prérendu),
 * le service reste inactif. Tout ce qui est relu est validé : un enregistrement peut venir
 * d'une version antérieure du modèle.
 */
@Injectable({ providedIn: 'root' })
export class PartitionsService {

  private readonly navigateur = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _partitions = signal<Partition[]>([]);
  /** Partitions enregistrées, de la plus récente à la plus ancienne. */
  readonly partitions = this._partitions.asReadonly();
  /** false si le navigateur refuse le stockage (navigation privée stricte, IndexedDB absente…). */
  readonly disponible = signal(true);

  constructor() {
    void this.rafraichir();
  }

  /** Rend false si le navigateur a refusé l'écriture : le travail n'est alors que dans la page. */
  async enregistrer(p: Partition): Promise<boolean> {
    const cle = await this.transaction('readwrite', t => t.put({ ...p, maj: Date.now() }));
    await this.rafraichir();
    return cle !== null;
  }

  async supprimer(id: string): Promise<void> {
    await this.transaction('readwrite', t => t.delete(id));
    await this.rafraichir();
  }

  async rafraichir(): Promise<void> {
    const liste = await this.transaction<Partition[]>('readonly', t => t.getAll());
    if (liste) {
      // Un enregistrement peut venir d'une version antérieure du modèle : on le migre, puis on valide.
      this._partitions.set(liste.map(migrer).filter(partitionValide).map(normaliser)
        .sort((a, b) => b.maj - a.maj));
    }
  }

  private async transaction<T>(mode: IDBTransactionMode, action: (t: IDBObjectStore) => IDBRequest): Promise<T | null> {
    if (!this.navigateur || typeof indexedDB === 'undefined') {
      if (this.navigateur) this.disponible.set(false);
      return null;
    }
    try {
      const db = await ouvrirBase();
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(TABLE_PARTITIONS, mode);
        const req = action(tx.objectStore(TABLE_PARTITIONS));
        tx.oncomplete = () => resolve(req.result as T);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } catch (e) {
      console.error('[Partition] stockage indisponible', e);
      oublierBase();
      this.disponible.set(false);
      return null;
    }
  }
}
