# Phase 8 — Mise en ligne et retrait des anciens sites

Objectif : mettre `https://ccmusic.ccmlits.net` en ligne et retirer **le même
jour** les trois anciens sites (pas de coexistence, D6), sans laisser les
visiteurs réguliers bloqués sur une ancienne version en cache.
Les données des anciens sites ne sont pas reprises (D2).
**Chaque étape touchant au serveur ou publiant une image se fait sur demande
explicite de l'utilisateur.**

## Avant la bascule

- [ ] Phases 0 à 7 terminées (mise en ligne quand tout est fini).
- [ ] Recette complète en local, dans les trois langues : build de production
      servi en statique, puis image Docker lancée sur le poste (pas de site de test).
- [ ] Image `ccmlits/ccmusic` (amd64 + arm64) construite et testée.
- [ ] Conserver les dernières images `ccmlits/mypianotool`, `ccmlits/ccsynth`,
      `ccmlits/timbreexplorer` pour un retour arrière d'urgence.
- [ ] Préparer, pour les trois anciens domaines, la configuration de redirection
      et le service worker de désinscription (ci-dessous).

## Jour de la bascule

- [ ] Service `ccmusic` dans `srv_config/compose.yml` (sur `apps-network`) ;
      hôte `ccmusic.ccmlits.net` dans nginx-proxy-manager, certificat, Force SSL.
- [ ] Backend OMR joint par CCMusic via `/omr`.
- [ ] Retirer les conteneurs `mypianotool`, `ccsynth`, `timbreexplorer`.
- [ ] Anciens domaines servis par un petit conteneur Nginx (ou par
      nginx-proxy-manager) qui :
  - [ ] répond aux fichiers du service worker (`/ngsw-worker.js`,
        `/ngsw.json`) avec le `safety-worker.js` d'Angular, qui désinscrit
        l'ancien service worker et vide ses caches ;
  - [ ] redirige (301) toutes les autres URL vers leur équivalent :
        `mypianotool…/accords` → `ccmusic…/theorie/accords`, `/gammes` →
        `/theorie/gammes`, `/theorie/*` → `/theorie/lecons/*`, `/partition` →
        `/partition`, `/hour-tracker` →
        `/hour-tracker`, `/playground` → accueil ;
        `ccsynth…/*` → `/synthe` ; `timbre-explorer…/*` → `/timbre`
        (la langue n'est pas dans l'URL : mêmes chemins pour toutes les langues).
- [ ] Search Console / Bing : déclarer le changement d'adresse, soumettre le
      nouveau sitemap.

## Après

- [ ] Vérifier dans un navigateur qui avait installé chacun des anciens sites
      (PWA) qu'il arrive bien sur CCMusic après un ou deux rechargements.
- [ ] Garder les redirections au moins un an.

## Critère de fin

`ccmusic.ccmlits.net` en ligne ; les trois anciens domaines redirigent et ne
servent plus l'ancienne application, même aux visiteurs qui l'avaient installée.

## Écarts

- 23 décembre 2026 : site en ligne. Contrôle SEO : toutes les pages se déclaraient copies de
  l'accueil (`canonical` en dur), sans `robots.txt`, `sitemap.xml` ni réponse 404. Corrigé dans le
  code (un HTML par page à la construction) ; **à redéployer**, puis soumettre le sitemap.
- Constaté le même jour : les anciens domaines ne redirigent pas encore (`mypianotool` sans DNS,
  `ccsynth` et `timbre-explorer` en échec HTTPS).
