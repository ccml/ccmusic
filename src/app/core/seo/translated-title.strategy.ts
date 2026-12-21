import { DestroyRef, Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';

const APP_NAME = 'CCMusic';

/**
 * Titre et description de chaque page, traduits. Une route déclare des **clés** :
 * `title: 'seo.accords.titre'` et `data: { description: 'seo.accords.description' }`.
 * Le titre et la description suivent les changements de langue.
 */
@Injectable({ providedIn: 'root' })
export class TranslatedTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly translate = inject(TranslateService);
  private titleKey: string | undefined;
  private descriptionKey: string | undefined;
  /** Page cachée (`data: { cachee: true }`) : hors des moteurs de recherche. */
  private hidden = false;

  constructor() {
    super();
    const sub = this.translate.onLangChange.subscribe(() => this.apply());
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.titleKey = this.buildTitle(snapshot);
    this.descriptionKey = deepestData(snapshot.root, 'description');
    this.hidden = hiddenRoute(snapshot.root);
    this.apply();
  }

  private apply(): void {
    const page = this.titleKey ? String(this.translate.instant(this.titleKey)) : '';
    this.title.setTitle(page && page !== APP_NAME ? `${page} · ${APP_NAME}` : APP_NAME);
    const description = this.descriptionKey ?? 'seo.accueil.description';
    this.meta.updateTag({
      name: 'description',
      content: String(this.translate.instant(description)),
    });
    if (this.hidden) this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    else this.meta.removeTag('name="robots"');
  }
}

function hiddenRoute(route: ActivatedRouteSnapshot): boolean {
  for (let r: ActivatedRouteSnapshot | null = route; r; r = r.firstChild) {
    if (r.data['cachee'] === true) return true;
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
