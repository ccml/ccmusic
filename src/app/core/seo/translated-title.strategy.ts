import { DestroyRef, Injectable, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { pageTitle, pageUrl } from './pages';

/**
 * Titre et description de chaque page, traduits. Une route déclare des **clés** :
 * `title: 'seo.accords.titre'` et `data: { description: 'seo.accords.description' }`.
 * Le titre et la description suivent les changements de langue. L'adresse canonique et les
 * balises de partage (Open Graph) suivent la page ; le HTML servi au départ les porte déjà
 * (`scripts/pages-seo.mjs`).
 */
@Injectable({ providedIn: 'root' })
export class TranslatedTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly document = inject(DOCUMENT);
  private readonly translate = inject(TranslateService);
  private titleKey: string | undefined;
  private descriptionKey: string | undefined;
  /** Page cachée (`data: { cachee: true }`) ou introuvable : hors des moteurs de recherche. */
  private hidden = false;
  private path = '/';

  constructor() {
    super();
    const sub = this.translate.onLangChange.subscribe(() => this.apply());
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.titleKey = this.buildTitle(snapshot);
    this.descriptionKey = deepestData(snapshot.root, 'description');
    this.hidden = hiddenRoute(snapshot.root);
    this.path = snapshot.url.split(/[?#]/)[0];
    this.apply();
  }

  private apply(): void {
    const page = this.titleKey ? String(this.translate.instant(this.titleKey)) : '';
    const title = pageTitle(page);
    const description = String(
      this.translate.instant(this.descriptionKey ?? 'seo.accueil.description'),
    );
    this.title.setTitle(title);
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ property: 'og:title', content: title });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ property: 'og:url', content: pageUrl(this.path) });
    this.setCanonical(this.hidden ? null : pageUrl(this.path));
    if (this.hidden) this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    else this.meta.removeTag('name="robots"');
  }

  private setCanonical(href: string | null): void {
    let link = this.document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!href) {
      link?.remove();
      return;
    }
    if (!link) {
      link = this.document.createElement('link');
      link.rel = 'canonical';
      this.document.head.append(link);
    }
    link.href = href;
  }
}

function hiddenRoute(route: ActivatedRouteSnapshot): boolean {
  for (let r: ActivatedRouteSnapshot | null = route; r; r = r.firstChild) {
    if (r.data['cachee'] === true || r.data['introuvable'] === true) return true;
  }
  return false;
}

function deepestData(route: ActivatedRouteSnapshot, key: string): string | undefined {
  let found: string | undefined;
  for (let r: ActivatedRouteSnapshot | null = route; r; r = r.firstChild) {
    const value = r.data[key];
    if (typeof value === 'string') found = value;
  }
  return found;
}
