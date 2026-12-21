/**
 * Base IndexedDB de CCMusic (« ccmusic »), partagée par les partitions et la bibliothèque de
 * sons. Un seul endroit connaît la version et la liste des magasins : deux services qui
 * ouvriraient la base avec des versions différentes se bloqueraient l'un l'autre.
 *
 * Les données des anciens sites (base « mypianotool ») ne sont pas reprises (décision D2).
 * Le brouillon de l'éditeur de timbre garde sa propre petite base (`ccmusic.timbre`).
 */

export const BASE = 'ccmusic';
export const TABLE_PARTITIONS = 'partitions';
export const TABLE_SONS = 'sons';

const TABLES = [TABLE_PARTITIONS, TABLE_SONS];
/** v1 : partitions et sons. */
export const VERSION_BASE = 1;

let base: Promise<IDBDatabase> | null = null;

export function ouvrirBase(): Promise<IDBDatabase> {
  base ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(BASE, VERSION_BASE);
    req.onupgradeneeded = () => {
      const db = req.result;
      // Les magasins déjà présents sont conservés tels quels : une mise à jour du site
      // ne doit rien faire perdre à quelqu'un qui avait déjà enregistré quelque chose.
      TABLES.filter(t => !db.objectStoreNames.contains(t))
        .forEach(t => db.createObjectStore(t, { keyPath: 'id' }));
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB bloquée'));
  });
  return base;
}

/** À appeler après une erreur : la prochaine demande rouvrira la base. */
export function oublierBase(): void {
  base = null;
}
