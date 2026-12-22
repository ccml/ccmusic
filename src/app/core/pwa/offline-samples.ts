/** Lecture du manifeste du service worker (ngsw.json) : TypeScript pur, testé à part. */

/** Groupe d'assets des échantillons d'instruments (ngsw-config.json, installMode lazy). */
export const SAMPLES_GROUP = 'samples';

export interface NgswManifest {
  readonly assetGroups?: readonly { readonly name: string; readonly urls: readonly string[] }[];
  readonly hashTable?: Readonly<Record<string, string>>;
}

/** Adresses des échantillons, dans l'ordre du manifeste (banque par banque). */
export function sampleUrls(manifest: NgswManifest): string[] {
  return [...(manifest.assetGroups?.find((g) => g.name === SAMPLES_GROUP)?.urls ?? [])];
}

/**
 * Empreinte de l'ensemble des échantillons (adresses et hachages) : elle change dès qu'une
 * banque est ajoutée, retirée ou modifiée, ce qui relance le préchargement.
 */
export function samplesKey(manifest: NgswManifest): string {
  const text = sampleUrls(manifest)
    .map((u) => `${u}=${manifest.hashTable?.[u] ?? ''}`)
    .join('\n');
  // FNV-1a 32 bits : il ne s'agit que de reconnaître un changement.
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16) + ':' + text.length;
}
