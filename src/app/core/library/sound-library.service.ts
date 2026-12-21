import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TABLE_SONS, oublierBase, ouvrirBase } from '../utils/indexeddb.utils';
import { MAX_NAME, Sound, SoundKind, importSounds, migrateSound, newSound } from './sound';

/**
 * Bibliothèque de sons de l'utilisateur (IndexedDB « ccmusic », magasin `sons`) : c'est par
 * elle que les sections échangent leurs sons (un timbre joué par la partition, demain par le
 * synthé). Rien ne quitte l'appareil, sauf par un export que l'utilisateur fait lui-même.
 */
@Injectable({ providedIn: 'root' })
export class SoundLibrary {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _sounds = signal<readonly Sound[]>([]);
  /** Sons enregistrés, du plus récent au plus ancien. */
  readonly sounds = this._sounds.asReadonly();
  /** false si le navigateur refuse le stockage (navigation privée stricte…). */
  readonly available = signal(true);
  private loaded: Promise<void> | null = null;

  /** Lit la bibliothèque (une fois ; `refresh` pour relire). */
  load(): Promise<void> {
    this.loaded ??= this.refresh();
    return this.loaded;
  }

  get(id: string): Sound | undefined {
    return this._sounds().find(s => s.id === id);
  }

  /** Enregistre un nouveau son ; renvoie ce qui a été enregistré. */
  async add(kind: SoundKind, name: string, data: unknown): Promise<Sound> {
    const sound = newSound(kind, name, data);
    await this.put(sound);
    return sound;
  }

  /** Remplace le contenu d'un son existant (même identifiant). */
  async update(id: string, data: unknown, name?: string): Promise<void> {
    const sound = this.get(id);
    if (!sound) return;
    await this.put({
      ...sound, data, name: name?.trim().slice(0, MAX_NAME) || sound.name, updatedAt: Date.now(),
    });
  }

  async rename(id: string, name: string): Promise<void> {
    const sound = this.get(id);
    const trimmed = name.trim().slice(0, MAX_NAME);
    if (!sound || !trimmed || trimmed === sound.name) return;
    await this.put({ ...sound, name: trimmed, updatedAt: Date.now() });
  }

  async remove(id: string): Promise<void> {
    await this.transaction('readwrite', store => store.delete(id));
    await this.refresh();
  }

  /**
   * Ajoute les sons d'un fichier d'export. Un son déjà présent (même identifiant) est remplacé
   * s'il est plus récent. Renvoie le nombre de sons ajoutés ou mis à jour, et d'écartés.
   */
  async importFile(text: string): Promise<{ added: number; rejected: number }> {
    const { sounds, rejected } = importSounds(text);
    let added = 0;
    for (const sound of sounds) {
      const existing = this.get(sound.id);
      if (existing && existing.updatedAt >= sound.updatedAt) continue;
      await this.transaction('readwrite', store => store.put(sound));
      added++;
    }
    await this.refresh();
    return { added, rejected };
  }

  async refresh(): Promise<void> {
    const stored = await this.transaction<unknown[]>('readonly', store => store.getAll());
    if (stored) {
      // Un son peut venir d'une version antérieure de CCMusic : on le migre, puis on valide.
      this._sounds.set(
        stored.map(migrateSound)
          .filter((s): s is Sound => !!s)
          .sort((a, b) => b.updatedAt - a.updatedAt),
      );
    }
  }

  private async put(sound: Sound): Promise<void> {
    await this.transaction('readwrite', store => store.put(sound));
    await this.refresh();
  }

  private async transaction<T>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => IDBRequest,
  ): Promise<T | null> {
    if (!this.browser || typeof indexedDB === 'undefined') {
      if (this.browser) this.available.set(false);
      return null;
    }
    try {
      const db = await ouvrirBase();
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(TABLE_SONS, mode);
        const req = action(tx.objectStore(TABLE_SONS));
        tx.oncomplete = () => resolve(req.result as T);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } catch (e) {
      console.warn('[Sons] stockage indisponible', e);
      oublierBase();
      this.available.set(false);
      return null;
    }
  }
}
