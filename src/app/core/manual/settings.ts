import { MODULE_DEFS, ModuleKind, visibleParams } from '../instruments/modular/modular-defs';
import {
  KnobSpec,
  SectionId,
  formatParamValue,
  paramsOfSection,
  sectionTitle,
} from '../instruments/subtractive/synth-params';

/**
 * Tableaux de réglages du manuel : noms, plages et valeurs de départ viennent des descripteurs
 * des synthés. Seules les explications sont rédigées, une par réglage.
 */

/** Groupe de réglages du synthé analogique ; les trois VCO, identiques, n'en font qu'un. */
export type PanelGroup = 'vco' | Exclude<SectionId, 'vco1' | 'vco2' | 'vco3'>;

const SECTIONS_OF: Partial<Record<PanelGroup, readonly SectionId[]>> = {
  vco: ['vco1', 'vco2', 'vco3'],
};
const sectionsOf = (group: PanelGroup): readonly SectionId[] =>
  SECTIONS_OF[group] ?? [group as SectionId];

export interface SettingRow {
  readonly id: string;
  readonly label: string;
  /** Valeurs possibles : « SIN · TRI… », ou les deux bornes. */
  readonly options?: readonly string[];
  readonly min?: string;
  readonly max?: string;
  /** Valeur de départ, une par VCO quand elles diffèrent ; absente si elle dépend du pas. */
  readonly initial?: string;
}

function row(
  id: string,
  label: string,
  spec: KnobSpec,
  initial: string | undefined,
  locale: string,
) {
  const range =
    spec.kind === 'stepped'
      ? { options: spec.options }
      : {
          min: formatParamValue(spec, spec.min, locale),
          max: formatParamValue(spec, spec.max, locale),
        };
  return { id, label, ...range, initial };
}

const distinct = (values: readonly string[]) => [...new Set(values)];

export const panelTitle = (group: PanelGroup): string =>
  group === 'vco' ? 'VCO 1 · 2 · 3' : sectionTitle(group);

export function panelRows(group: PanelGroup, locale: string): SettingRow[] {
  const sections = sectionsOf(group).map(paramsOfSection);
  return sections[0].map((param, i) => {
    const initials = sections.map((s) => formatParamValue(s[i], s[i].defaultValue, locale));
    const initial = (distinct(initials).length > 1 ? initials : initials.slice(0, 1)).join(' / ');
    return row(param.key.split('.')[1], param.label, param, initial, locale);
  });
}

/** Réglages d'un module ; ceux qui se suivent (STEP 1, STEP 2…) tiennent en une ligne. */
export function moduleRows(kind: ModuleKind, locale: string): SettingRow[] {
  const families = new Map<string, ReturnType<typeof visibleParams>[number][]>();
  for (const param of visibleParams(MODULE_DEFS[kind])) {
    const id = param.id.replace(/\d+$/, '');
    families.set(id, [...(families.get(id) ?? []), param]);
  }
  return [...families].map(([id, params]) => {
    const [first] = params;
    const last = params[params.length - 1];
    const label =
      params.length > 1 ? `${first.label} – ${last.label.replace(/^\D+/, '')}` : first.label;
    const initials = distinct(params.map((p) => formatParamValue(p, p.defaultValue, locale)));
    return row(id, label, first, initials.length > 1 ? undefined : initials[0], locale);
  });
}
