/**
 * Après `ng build` (postbuild) : un fichier HTML par page, avec son titre, sa description et son
 * adresse canonique, pour les robots qui n'exécutent pas JavaScript ; plus 404.html et
 * sitemap.xml. Les textes sont ceux de la langue par défaut (anglais).
 *
 * index.html n'est PAS modifié : ngsw.json contient son empreinte, et un écart casserait le
 * service worker. Ses balises sont écrites dans src/index.html ; ce script vérifie qu'elles suivent
 * les textes de l'accueil.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { SEO_ALIASES, SEO_PAGES, pageTitle, pageUrl } from '../src/app/core/seo/pages.ts';

const root = join(import.meta.dirname, '..');
const out = join(root, 'dist/ccmusic/browser');
const index = await readFile(join(out, 'index.html'), 'utf8');
const { seo } = JSON.parse(await readFile(join(root, 'public/i18n/en.json'), 'utf8'));

const texts = (key) => key.split('.').reduce((node, k) => node[k], seo);
const escape = (s) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Remplace exactement une balise ; un index.html qui a changé de forme arrête la construction. */
function replaceOne(html, pattern, value) {
  const count = html.match(new RegExp(pattern, 'g'))?.length ?? 0;
  if (count !== 1) throw new Error(`pages-seo : ${count} balise(s) pour ${pattern}, 1 attendue`);
  return html.replace(new RegExp(pattern), () => value);
}

function render({ title, description, canonical }) {
  const t = escape(pageTitle(title));
  const d = escape(description);
  let html = index;
  html = replaceOne(html, '<title>[^<]*</title>', `<title>${t}</title>`);
  html = replaceOne(
    html,
    '<meta name="description"[^>]*>',
    `<meta name="description" content="${d}">`,
  );
  html = replaceOne(
    html,
    '<meta property="og:title"[^>]*>',
    `<meta property="og:title" content="${t}">`,
  );
  html = replaceOne(
    html,
    '<meta property="og:description"[^>]*>',
    `<meta property="og:description" content="${d}">`,
  );
  html = replaceOne(
    html,
    '<meta property="og:url"[^>]*>',
    canonical ? `<meta property="og:url" content="${canonical}">` : '',
  );
  return replaceOne(
    html,
    '<link rel="canonical"[^>]*>',
    canonical
      ? `<link rel="canonical" href="${canonical}">`
      : '<meta name="robots" content="noindex, nofollow">',
  );
}

async function write(path, html) {
  const file = join(out, `${path}.html`);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
}

const page = ({ key, path, hidden }) => {
  const { titre, description } = texts(key);
  return render({ title: titre, description, canonical: hidden ? null : pageUrl(path) });
};

if (page(SEO_PAGES[0]) !== index) {
  throw new Error('pages-seo : src/index.html ne porte pas les textes de seo.accueil (en.json)');
}
for (const p of SEO_PAGES) if (p.path !== '/') await write(p.path, page(p));
for (const [alias, target] of Object.entries(SEO_ALIASES)) {
  await write(alias, page(SEO_PAGES.find((p) => p.path === target)));
}
await write(
  '/404',
  render({ title: seo.introuvable.titre, description: seo.accueil.description, canonical: null }),
);

const urls = SEO_PAGES.filter((p) => !p.hidden).map(
  (p) => `  <url><loc>${pageUrl(p.path)}</loc></url>`,
);
await writeFile(
  join(out, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`,
);
console.log(`pages-seo : ${urls.length} pages dans le sitemap`);
