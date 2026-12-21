/**
 * Mise en place des tests (Vitest + jsdom).
 *
 * jsdom fournit un Blob sans `stream()` : la décompression des fichiers .mxl et le
 * partage de partitions en ont besoin. Celui de Node le fournit, et suit la norme.
 */
import { Blob as NodeBlob } from 'node:buffer';

if (typeof Blob.prototype.stream !== 'function') {
  globalThis.Blob = NodeBlob as unknown as typeof Blob;
}
