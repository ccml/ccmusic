/**
 * Pages du site vues par les moteurs de recherche. Lu par l'application et, à la construction,
 * par `scripts/pages-seo.mjs`, qui écrit un fichier HTML par page et le sitemap : ce fichier
 * n'importe donc rien. `pages.spec.ts` vérifie que la liste suit les routes.
 */
export const SITE_URL = 'https://ccmusic.ccmlits.net';
export const APP_NAME = 'CCMusic';

export interface SeoPage {
  readonly path: string;
  /** Clé de traduction : `seo.<key>.titre` et `seo.<key>.description`. */
  readonly key: string;
  /** Page cachée : servie, mais hors des moteurs de recherche et du sitemap. */
  readonly hidden?: true;
}

export const SEO_PAGES: readonly SeoPage[] = [
  { path: '/', key: 'accueil' },
  { path: '/theorie', key: 'theorie' },
  { path: '/theorie/accords', key: 'accords' },
  { path: '/theorie/gammes', key: 'gammes' },
  { path: '/theorie/lecons/notes', key: 'lecons.notes' },
  { path: '/theorie/lecons/fonctions', key: 'lecons.fonctions' },
  { path: '/theorie/lecons/gammes', key: 'lecons.gammes' },
  { path: '/theorie/lecons/accords', key: 'lecons.accords' },
  { path: '/timbre', key: 'timbre' },
  { path: '/synthe/analogique', key: 'synthe.analogique' },
  { path: '/synthe/modulaire', key: 'synthe.modulaire' },
  { path: '/partition', key: 'partition' },
  { path: '/sons', key: 'sons' },
  { path: '/manuel/demarrer', key: 'manuel.demarrer' },
  { path: '/manuel/timbre', key: 'manuel.timbre' },
  { path: '/manuel/analogique', key: 'manuel.analogique' },
  { path: '/manuel/modulaire', key: 'manuel.modulaire' },
  { path: '/manuel/looper', key: 'manuel.looper' },
  { path: '/manuel/partition', key: 'manuel.partition' },
  { path: '/manuel/circuler', key: 'manuel.circuler' },
  { path: '/hour-tracker', key: 'pratique', hidden: true },
];

/** Adresses que l'application redirige : elles se déclarent copies de leur page d'arrivée. */
export const SEO_ALIASES: Readonly<Record<string, string>> = {
  '/theorie/lecons': '/theorie/lecons/notes',
  '/synthe': '/synthe/analogique',
  '/manuel': '/manuel/demarrer',
};

export const pageUrl = (path: string): string => SITE_URL + path;

export const pageTitle = (title: string): string =>
  title && title !== APP_NAME ? `${title} · ${APP_NAME}` : APP_NAME;
