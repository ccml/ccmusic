import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

const VALID_TABS = ['notes', 'fonctions', 'gammes', 'accords'];
export const THEORIE_TAB_KEY = 'ccmusic.theorie.onglet';

export const theorieRedirectGuard: CanActivateFn = () => {
  const router = inject(Router);
  const lastTab = sessionStorage.getItem(THEORIE_TAB_KEY) ?? 'notes';
  const tab = VALID_TABS.includes(lastTab) ? lastTab : 'notes';
  return router.createUrlTree(['/theorie/lecons', tab]);
};
