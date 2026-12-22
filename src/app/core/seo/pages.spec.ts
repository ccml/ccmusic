import type { Route, Routes } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { routes } from '../../app.routes';
import { SEO_ALIASES, SEO_PAGES } from './pages';

interface Found {
  path: string;
  title: unknown;
  description: unknown;
  hidden: boolean;
}

/** Parcourt toutes les routes, sections paresseuses comprises. */
async function walk(list: Routes, base = ''): Promise<{ pages: Found[]; redirects: string[] }> {
  const pages: Found[] = [];
  const redirects: string[] = [];
  for (const route of list as Route[]) {
    if (route.path === '**') continue;
    const path = route.path ? `${base}/${route.path}` : base;
    const children =
      route.children?.length || !route.loadChildren
        ? (route.children ?? [])
        : ((await route.loadChildren()) as Routes);
    if (children.length) {
      const inner = await walk(children, path);
      pages.push(...inner.pages);
      redirects.push(...inner.redirects);
    } else if (route.title) {
      pages.push({
        path: path || '/',
        title: route.title,
        description: route.data?.['description'],
        hidden: route.data?.['cachee'] === true,
      });
    } else {
      redirects.push(path);
    }
  }
  return { pages, redirects };
}

describe('pages vues par les moteurs de recherche', () => {
  it('suivent les routes : adresses, titres, descriptions, pages cachées', async () => {
    const { pages, redirects } = await walk(routes);
    const byPath = (a: { path: string }, b: { path: string }) => a.path.localeCompare(b.path);
    expect(pages.sort(byPath)).toEqual(
      SEO_PAGES.map((p) => ({
        path: p.path,
        title: `seo.${p.key}.titre`,
        description: `seo.${p.key}.description`,
        hidden: p.hidden === true,
      })).sort(byPath),
    );
    expect(redirects.sort()).toEqual(Object.keys(SEO_ALIASES).sort());
  });
});
