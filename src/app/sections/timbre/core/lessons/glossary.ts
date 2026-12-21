/** Mots techniques de l'application, expliqués en une ou deux phrases (clés de traduction). */
export interface Term {
  readonly title: string;
  readonly definition: string;
}

export const GLOSSARY = {
  timbre: {
    title: 'timbre.lexique.timbre.titre',
    definition: 'timbre.lexique.timbre.definition',
  },
  partiel: {
    title: 'timbre.lexique.partiel.titre',
    definition: 'timbre.lexique.partiel.definition',
  },
  harmonique: {
    title: 'timbre.lexique.harmonique.titre',
    definition: 'timbre.lexique.harmonique.definition',
  },
  fondamentale: {
    title: 'timbre.lexique.fondamentale.titre',
    definition: 'timbre.lexique.fondamentale.definition',
  },
  enveloppe: {
    title: 'timbre.lexique.enveloppe.titre',
    definition: 'timbre.lexique.enveloppe.definition',
  },
  bruit: {
    title: 'timbre.lexique.bruit.titre',
    definition: 'timbre.lexique.bruit.definition',
  },
  onde: {
    title: 'timbre.lexique.onde.titre',
    definition: 'timbre.lexique.onde.definition',
  },
  spectrogramme: {
    title: 'timbre.lexique.spectrogramme.titre',
    definition: 'timbre.lexique.spectrogramme.definition',
  },
  morphing: {
    title: 'timbre.lexique.morphing.titre',
    definition: 'timbre.lexique.morphing.definition',
  },
} as const satisfies Record<string, Term>;

export type TermKey = keyof typeof GLOSSARY;
