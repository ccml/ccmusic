# Phase 1 — Socle de l'application

Objectif : une application vide mais complète dans sa structure, en trois
langues, déployable.

## Tâches

- [x] Générer le projet Angular 22 (standalone, zoneless, SCSS, strict) à la
      racine de `ccmusic`, versions alignées sur `../ccsynth/package.json`.
- [x] Vitest (`ng test`), Prettier (config de ccsynth), `.editorconfig`.
- [x] Bootstrap 5 + ng-bootstrap (versions de MyPianoTool) ; variables communes
      (couleurs, typo) en CSS custom properties dans `styles.scss`.
- [x] **i18n** (`core/i18n`) : `@ngx-translate` + loader HTTP,
      `public/i18n/{fr,en,it}.json` ; **français par défaut** ; sélecteur dans la
      coque ; choix enregistré dans `localStorage` (`ccmusic.lang`) et relu au
      démarrage, avant le premier affichage (pas de flash en français) ; attribut
      `lang` de `<html>` mis à jour. La langue n'apparaît pas dans l'URL.
- [x] Changer de langue ne recharge pas la page : ni le son ni l'édition en
      cours ne sont interrompus.
- [x] Test : les trois fichiers de traduction ont exactement les mêmes clés.
- [x] `music/note-names.ts` (pur, testé) : noms de notes, altérations, accords,
      modes en fr / en / it.
- [x] Router : routes paresseuses vides pour accueil, `theorie`, `timbre`,
      `synthe`, `partition`, `sons`, `pratique`, `**`.
- [x] Coque : barre de navigation entre sections, accueil provisoire, titre et
      meta **traduits** par route (service de SEO).
- [x] `core/audio` : reprise de `../ccsynth/src/app/core/audio/audio-context.service.ts`
      (contexte unique, bus, limiteur, chargement des worklets **par section**).
- [x] `core/pwa` : reprise de `app-update.service.ts` (bouton « Recharger »,
      jamais de rechargement forcé) ; `ngsw-config.json` avec groupes `app`
      (prefetch), `i18n` (prefetch) et `samples` (lazy).
- [x] `manifest.webmanifest` : nom « CCMusic », icônes.
- [x] `Dockerfile` + `nginx.conf` sur le modèle de ccsynth (tests au build,
      `Permissions-Policy` : `midi=(self), microphone=(self), camera=(self)` — la
      caméra sert au scan de partition) ; proxy `/omr` vers le backend.
- [x] `.claude/launch.json` pour le serveur de dev (port à choisir, ex. 4230).
- [x] Test d'architecture : aucune importation `sections/a` → `sections/b`.

## Critère de fin

`npm test` et `npm run build` passent ; l'app se lance, change de langue,
navigue entre des sections vides, s'installe en PWA ; l'image Docker se construit.

## Écarts

- `/omr` n'est **pas** relayé par le nginx de l'image : comme pour MyPianoTool, c'est
  une « custom location » de nginx-proxy-manager qui l'envoie au backend. En dev,
  `proxy.conf.json` relaie vers `localhost:8077`.
- Le langage est appliqué par un `provideAppInitializer` (lecture de `ccmusic.lang`,
  chargement du fichier de la langue) : pas de flash en français.
- Titres et descriptions : `TranslatedTitleStrategy` (clé `title` de la route, clé
  `data.description`), réappliqués au changement de langue.
- Icônes PNG générées depuis `icons/logo.svg` (sips).
- **Image Docker non construite** : Docker n'est pas lancé sur ce poste. Le Dockerfile
  est celui de ccsynth adapté ; à construire au point de fin de phase 7.
