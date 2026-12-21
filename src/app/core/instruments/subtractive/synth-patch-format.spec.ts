import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMBRE } from './default-timbre';
import { createDefaultPatch } from './synth-params';
import { SYNTH_PATCH_VERSION, parseSynthPatch, synthPatchData } from './synth-patch-format';

describe('format du patch du synthé', () => {
  it('fait l’aller-retour JSON, timbre compris', () => {
    const data = synthPatchData({ ...createDefaultPatch(), 'timbre.level': 0.5 }, DEFAULT_TIMBRE);
    expect(parseSynthPatch(JSON.parse(JSON.stringify(data)))).toEqual(data);
  });

  it('complète un réglage absent et borne une valeur hors plage', () => {
    const { 'timbre.env': _absent, ...params } = createDefaultPatch();
    const parsed = parseSynthPatch({
      version: SYNTH_PATCH_VERSION,
      params: { ...params, 'vcf.cutoff': 1e9 },
    });
    expect(parsed?.params['timbre.env']).toBe(createDefaultPatch()['timbre.env']);
    expect(parsed?.params['vcf.cutoff']).toBe(18000);
    expect(parsed?.timbre).toBeUndefined();
  });

  it('refuse une version plus récente et un timbre illisible', () => {
    const data = synthPatchData(createDefaultPatch(), null);
    expect(parseSynthPatch({ ...data, version: SYNTH_PATCH_VERSION + 1 })).toBeUndefined();
    expect(parseSynthPatch({ ...data, timbre: { version: 3 } })).toBeUndefined();
  });
});
