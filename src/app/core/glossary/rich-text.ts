import { GLOSSARY, TermKey } from './glossary';

export interface Segment {
  /** Texte affiché ; vide pour `label`, dont le texte est la traduction de la clé. */
  readonly text: string;
  /** Mot expliqué dans le lexique. */
  readonly term?: TermKey;
  /** Adresse d'une page du site. */
  readonly link?: string;
  /** Nom d'une commande de l'interface : clé de traduction, pour ne jamais s'en écarter. */
  readonly label?: string;
}

/**
 * Découpe un texte enrichi :
 * - « [mots affichés|terme] » renvoie au lexique ;
 * - « [mots affichés|/adresse] » renvoie à une page du site ;
 * - « {cle.de.traduction} » cite une commande telle qu'elle est écrite à l'écran.
 */
export function parseRichText(source: string): readonly Segment[] {
  return source
    .split(/(\[[^\]]+\]|\{[^{}]+\})/)
    .filter((part) => part !== '')
    .map((part) => {
      if (part.startsWith('{')) {
        return { text: '', label: part.slice(1, -1) };
      }
      if (!part.startsWith('[')) {
        return { text: part };
      }
      const [text, target] = part.slice(1, -1).split('|');
      if (target?.startsWith('/')) {
        return { text, link: target };
      }
      if (!isTerm(target)) {
        throw new Error(`Terme absent du lexique : ${part}`);
      }
      return { text, term: target };
    });
}

const isTerm = (key: string | undefined): key is TermKey =>
  key !== undefined && Object.hasOwn(GLOSSARY, key);
