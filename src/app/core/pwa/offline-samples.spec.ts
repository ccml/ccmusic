import { describe, expect, it } from 'vitest';
import { NgswManifest, sampleUrls, samplesKey } from './offline-samples';

const manifest: NgswManifest = {
  assetGroups: [
    { name: 'app', urls: ['/index.html'] },
    { name: 'samples', urls: ['/assets/samples/piano/a.flac', '/assets/samples/piano/b.flac'] },
  ],
  hashTable: { '/assets/samples/piano/a.flac': 'h1', '/assets/samples/piano/b.flac': 'h2' },
};

describe('préchargement des échantillons', () => {
  it('lit les adresses du groupe des échantillons, et rien d’autre', () => {
    expect(sampleUrls(manifest)).toEqual(['/assets/samples/piano/a.flac', '/assets/samples/piano/b.flac']);
    expect(sampleUrls({})).toEqual([]);
  });

  it('change d’empreinte quand un échantillon change, pas autrement', () => {
    const autre = { ...manifest, hashTable: { ...manifest.hashTable, '/assets/samples/piano/b.flac': 'h3' } };
    expect(samplesKey(manifest)).toBe(samplesKey(JSON.parse(JSON.stringify(manifest))));
    expect(samplesKey(autre)).not.toBe(samplesKey(manifest));
  });
});
