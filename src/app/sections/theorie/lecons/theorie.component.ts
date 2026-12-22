import { Component, ChangeDetectionStrategy, OnInit, OnDestroy, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet, Router, NavigationEnd } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { THEORIE_TAB_KEY } from './theorie-redirect.guard';

const VALID_TABS = ['notes', 'fonctions', 'gammes', 'accords'];

@Component({
    selector: 'app-theorie',
    templateUrl: './theorie.component.html',
    styleUrls: ['./theorie.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [RouterLink, RouterLinkActive, RouterOutlet, TranslatePipe]
})
export class TheorieComponent implements OnInit, OnDestroy {
  private router = inject(Router);
  private sub?: Subscription;

  ngOnInit(): void {
    this.sub = this.router.events.pipe(
      filter(e => e instanceof NavigationEnd)
    ).subscribe(() => {
      const url = this.router.url;
      const tab = VALID_TABS.find(t => url.includes(t));
      if (tab) sessionStorage.setItem(THEORIE_TAB_KEY, tab);
    });
  }

  /** Sur écran étroit, les onglets défilent de côté : amène celui de la leçon ouverte au milieu. */
  protected montrer(lien: HTMLElement): void {
    const nav = lien.parentElement;
    if (nav) nav.scrollLeft = lien.offsetLeft - (nav.clientWidth - lien.offsetWidth) / 2;
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
