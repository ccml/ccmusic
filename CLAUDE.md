# CLAUDE.md — CCMusic

**CCMusic** (`https://ccmusic.ccmlits.net`) réunit en une seule application web
trois sites existants, qui disparaissent à sa mise en ligne :

| Section | Origine | Sources d'origine |
|---|---|---|
| (1) Théorie : solfège, gammes, accords | MyPianoTool | `../site_music/mypianotool` |
| (2) Timbre : explorer et fabriquer un son de base | TimbreExplorer | `../TimbreExplorer` |
| (3) Synthé analogique, modulaire, looper | CCSynth | `../ccsynth` |
| (4) Partition | MyPianoTool | `../site_music/mypianotool/src/app/pages/partition` |

Les passerelles nouvelles : un **timbre** (2) peut servir de source au **synthé** (3),
avec le moteur additif complet ; un timbre (2) ou un patch (3) peut servir
d'**instrument** à la **partition** (4).

État : phases 1 à 7 faites (voir `plan/`) ; point commun préparé dans
[`plan/point-commun.md`](plan/point-commun.md) ; la phase 8 (mise en ligne) est faite par l'utilisateur lui-même, le moment venu.
- Analyse : [`analyse/README.md`](analyse/README.md) ; décisions : [`analyse/05-decisions.md`](analyse/05-decisions.md)
- Plan d'exécution : [`plan/README.md`](plan/README.md) — à suivre phase par phase,
  et à tenir à jour (case cochée, décision prise, écart constaté).

Les anciens projets restent la référence de leur comportement tant qu'une
section n'a pas été reprise : en cas de doute, lire leur `CLAUDE.md` /
`AGENTS.md` / `README.md`.

## Décisions (21 décembre 2026)

- Domaine **`ccmusic.ccmlits.net`**, image Docker `ccmlits/ccmusic`.
- Les **données des anciens sites ne sont pas reprises** : aucun export/import,
  aucune compatibilité avec leurs clés de stockage.
- Site en **français, anglais et italien**, internationalisation sur **tout** le site.
  **Anglais par défaut** depuis le 23 décembre 2026 (français auparavant), sans détection de la
  langue du navigateur ; choix de l'utilisateur retenu dans `localStorage`
  (`ccmusic.lang`) ; la langue n'apparaît **pas dans l'URL**.
- **Coque Bootstrap** commune, à ajuster à l'usage.
- Dépôt propre, **sans l'historique** des anciens dépôts : le code est copié.
- **Pas de coexistence** : la mise en ligne retire les trois anciens sites le même jour.
- **Pas de site de test** ; **mise en ligne quand tout est fini** (après la phase 7).
- Le **backend OMR ne change pas** ; ses réponses sont traduites côté client
  quand c'est possible.
- Phases 1 à 7 exécutées en **autonomie** ; point avec l'utilisateur à la fin de la 7.
- Le **moteur additif complet** de TimbreExplorer est repris dans le synthé
  (modulaire et analogique), sans étape `PeriodicWave`.
- Le **playground** de MyPianoTool **n'est pas repris**.
- **Théorie** : barre « Accords · Gammes · Solfège » fixe en haut de chaque page
  (`theorie-section.component`), onglets des leçons fixes juste dessous ; pas d'intitulé
  répétant le nom de la page. Maquettes : canevas « Théorie CCMusic » (claude.ai).
- **Timbre** : pas de titre de page ; deux lignes de commandes au-dessus des partiels (le son :
  une seule liste, « Mes sons » compris ; puis comparer et retoucher), volume et coupure du
  son au-dessus du clavier, explication des retouches à la place de l'aide sous les barres.
  Maquettes : canevas « Timbre CCMusic » (claude.ai).
- **Menu en colonne à gauche** (logo, sections avec leurs pages, clavier MIDI, langue),
  repliable aux icônes (`ccmusic.menu.replie`) ; sous 900 px, barre de 56 px en haut et menu
  en tiroir. Maquettes : canevas « Menu CCMusic » (claude.ai). La section
  **Pratique** est une page **cachée** : ni au menu ni à l'accueil, `noindex`
  (`data: { cachee: true }` sur la route), joignable par son adresse (`/hour-tracker`) seulement.

- **Manuel utilisateur** (22 décembre 2026) : un seul contenu, deux accès — la page `/manuel/<chapitre>`
  (dernière entrée du menu) et un bouton « ? » sur chaque instrument, qui ouvre le chapitre dans un
  panneau à côté. Écrit en français, anglais et italien : une modification se reporte dans les
  trois langues (un nouveau chapitre non traduit s'affiche en français avec un avertissement). Suivi : [`plan/manuel.md`](plan/manuel.md).

## Stack technique

Celle des trois projets, sans changement de framework :

- **Angular 22** : standalone, zoneless, signals, SCSS, TypeScript strict, router
  avec routes paresseuses.
- **Web Audio API**, **AudioWorklet**, **Web Worker**, **Web MIDI**, sans
  bibliothèque audio.
- **i18n** : `@ngx-translate`, `public/i18n/{fr,en,it}.json`.
- **Tests** : Vitest via `ng test` (les specs Jasmine de MyPianoTool sont converties).
- **Formatage** : Prettier (`printWidth` 100, guillemets simples).
- **UI** : Bootstrap 5 pour la coque et les pages de contenu ; les instruments
  (panneau du synthé, rack, éditeur de timbre) gardent leur SCSS propre.
- **PWA** : `@angular/service-worker`, coque préchargée, échantillons à la demande dans un
  onglet ; **application installée** : tous les échantillons (~23 Mo) téléchargés une fois
  (`core/pwa/offline-samples.service.ts`, à `appinstalled` et à chaque lancement installé).
- **Stockage** : IndexedDB `ccmusic` (bibliothèque de sons, partitions),
  `localStorage` pour les petites préférences, clés préfixées `ccmusic.`.
- **SEO** : `core/seo/pages.ts` liste les pages (un test la compare aux routes : une page ajoutée s'y
  ajoute). Après `ng build`, `scripts/pages-seo.mjs` (`postbuild`) écrit un HTML par page (titre,
  description, adresse canonique, en anglais), `404.html` et `sitemap.xml`. Ne jamais modifier
  `index.html` après le build (empreinte dans `ngsw.json`). Nginx répond 404 aux adresses inconnues.
- **Déploiement** : image Docker Nginx non privilégié (port 8080) derrière
  nginx-proxy-manager sur `apps-network` ; backend OMR
  (`../site_music/mypianotool-backend`) joint via `/omr`.

## Architecture (cible)

```
src/app/
  core/          audio, instruments, midi, input, library, i18n, pwa, ui, glossary, manual — partagé
  music/         TypeScript pur (solfège, noms de notes par langue, modèle du timbre)
  sections/      theorie, timbre, synthe, partition, sons, manuel, pratique
public/worklets/ processeurs AudioWorklet
public/i18n/     fr.json, en.json, it.json
```

Règles :

- Une section ne **dépend jamais** d'une autre section. Elles communiquent par
  `core/library` (bibliothèque de sons) et `core/instruments` (contrat `Instrument`).
- Un seul `AudioContext` (`core/audio`), démarré après un geste de l'utilisateur.
- Les sons passent d'une section à l'autre par `core/library` (IndexedDB `ccmusic`,
  magasin `sons`) et se jouent par le contrat `core/instruments/instrument.ts`
  (`play()` rend une `Voice`) ; `PianoAudioService` est le lecteur commun.
- Le moteur du synthé analogique vit dans `core/instruments/subtractive/`, celui du rack
  dans `core/instruments/modular/` (la partition les joue) ; le moteur additif est `public/worklets/additive-processor.js` (mode messages
  planifiés, ou mode piloté par tension pour le rack et la source TIMBRE).
- Les modèles purs (`music/`, `sections/timbre/core/timbre`, `…/dsp`,
  `synth-params`, `modular-defs`, `partition.modele`) n'importent ni Angular, ni
  DOM, ni Web Audio.
- Tout format enregistré est **versionné** et a sa fonction `migrate()` (sur le
  modèle de `TIMBRE_VERSION`) : un son ou une partition enregistrés chez
  l'utilisateur doivent rester lisibles d'une version de CCMusic à l'autre.
- Les règles audio de TimbreExplorer s'appliquent partout : pas de saut de gain
  (rampes), limiteur en sortie, rien au-dessus de Nyquist, aucune allocation dans
  `process()`, ne jamais supposer 44,1 kHz.

## Textes et langues

- **Aucun texte affiché en dur** : tout passe par une clé de traduction, présente
  dans les **trois** fichiers (un test vérifie l'égalité des clés).
- Noms de notes, d'altérations, d'accords et de modes : toujours via
  `music/note-names.ts` (fr *Do Ré Mi*, it *Do Re Mi*, en *C D E*). La notation
  interne reste en lettres anglaises.
- Exception voulue : les **touches du clavier** (`core/ui/clavier`) portent la notation
  internationale (C D E…) dans toutes les langues, pour que l'utilisateur s'y habitue ;
  le nom latin s'affiche en dessous dans les leçons (`showFr`).
- **Textes du manuel** : hors des fichiers de traduction, dans
  `public/assets/manuel/<langue>/<chapitre>.json` (même structure dans chaque langue, vérifiée par
  `core/manual/manual.spec.ts`). Les commandes s'y citent par leur clé, `{timbre.ui.importer}`, jamais
  en toutes lettres (sauf les noms gravés sur les façades des synthés : CUTOFF, V/OCT…) ; `[mots|terme]` renvoie au lexique (`core/glossary`), `[mots|/adresse]` à une page.
  Une commande ajoutée, retirée ou changée : mettre à jour son chapitre. Chaque réglage et chaque module
  des synthés doit y avoir son explication (blocs `settings` et `module`, vérifiés par le même test). Ne pas nommer un dossier de
  `public/` comme une route (`public/manuel/` ferait répondre 403 à Nginx).
- Nombres et unités via `Intl` (virgule décimale en fr et it).
- `<title>` et meta de chaque page traduits.
- L'utilisateur relit lui-même l'anglais et l'italien : une clé nouvelle va dans
  les trois fichiers, et la liste des clés à relire lui est donnée.

## Reprise du code existant

- **Copier puis adapter** depuis les anciens dépôts ; ne jamais les importer.
- Déplacer d'abord **à l'identique**, tests verts, puis seulement factoriser.
- Ne pas renommer massivement l'existant (identifiants français dans
  MyPianoTool, anglais ailleurs). Le code nouveau de `core/` est en anglais ;
  commentaires en français.
- Les anciens dépôts ne sont **pas modifiés**.
- Ne pas reprendre `pages/playground/` de MyPianoTool, ni ses clés `playground.*`.

## Workflow

- **Ne pas s'occuper de git** : ni commit, ni branche, ni push, et ne pas le
  proposer. L'utilisateur gère git lui-même.
- Avant de déclarer une tâche terminée : tests et build passent. Pour un
  changement audible, dire ce qui n'a pas pu être vérifié à l'oreille.
- Demander avant d'ajouter un backend, un service externe ou une grosse dépendance,
  et avant de publier une image Docker ou de toucher au serveur.
- Tenir ce fichier et `plan/` à jour quand une décision est prise ou que
  l'architecture change.
