# CCMusic

**La musique, de la note au son.** Une application web pour comprendre le solfège, façonner
un timbre, jouer de deux synthétiseurs et écrire des partitions, le tout dans le navigateur,
sans compte ni serveur pour le son.

En ligne : <https://ccmusic.ccmlits.net> · en français, anglais et italien.

CCMusic réunit trois anciens sites (MyPianoTool, TimbreExplorer et CCSynth) en une seule
application, avec des passerelles nouvelles entre leurs sections.

## Les sections

| Section | Ce qu'on y fait |
|---|---|
| **Théorie** | Accords, gammes et leçons de solfège, expliqués sur un clavier et à écouter tout de suite. |
| **Timbre** | Voir de quoi un son est fait (partiels, enveloppes, bruit), le modifier et fabriquer son propre son. |
| **Synthé** | Un synthétiseur analogique, un rack modulaire et un looper, jouables au clavier de l'ordinateur ou au clavier MIDI. |
| **Partition** | Écrire, importer (MusicXML, MIDI, texte), scanner, imprimer et écouter une partition. |
| **Mes sons** | Les timbres et les patchs enregistrés, à écouter, renommer, exporter ou importer. |

Les sections communiquent par la bibliothèque **Mes sons** :

- un **timbre** peut servir de source au synthé analogique (section TIMBRE) et au rack
  (module ADDITIVE), avec le moteur additif complet ;
- un timbre, un patch du synthé analogique ou un patch du rack peut servir d'**instrument** à
  la partition, et la main gauche peut avoir le sien, avec un volume par main.

## Points forts

- **Tout le son est calculé dans le navigateur**, avec la Web Audio API et des AudioWorklets,
  sans bibliothèque audio.
- **Web MIDI** : un clavier MIDI branché joue sur toutes les pages.
- **Application installable (PWA), utilisable hors ligne.** Installée, elle télécharge une
  fois tous les échantillons d'instruments (~23 Mo) ; dans un simple onglet, ils restent
  chargés à la demande. Une nouvelle version est signalée au lancement.
- **Trois langues** sur tout le site, avec les noms de notes de chaque langue (Do Ré Mi, C D E).
- **Rien ne quitte l'appareil** : sons et partitions sont gardés dans le navigateur
  (IndexedDB), sauf export fait par l'utilisateur. Seuls le scan et le partage de partition
  passent par un service à part (backend OMR).

## Démarrer

Prérequis : Node.js 26 et npm.

```bash
npm ci
```

```bash
npm start
```

Le serveur de développement écoute sur <http://localhost:4230>. Les appels `/omr` (scan de
partition) sont relayés vers le backend OMR sur `localhost:8077` (`proxy.conf.json`) ; sans
lui, tout le reste du site fonctionne.

| Commande | Rôle |
|---|---|
| `npm start` | Serveur de développement, rechargement à chaud |
| `npm test` | Tests unitaires (Vitest, via `ng test`) |
| `npm run build` | Build de production dans `dist/ccmusic/browser`, puis un HTML par page et `sitemap.xml` (`scripts/pages-seo.mjs`) |
| `npm run piano:echantillons` (et `guitare`, `clavecin`, `accordeon`, `piano-droit`, `piano-fm`) | Télécharge et prépare une banque d'échantillons |
| `npm run timbre:presets` | Régénère les timbres d'exemple à partir des enregistrements de `samples/` |

Le service worker n'est actif qu'en production. Pour essayer le hors-ligne ou l'installation,
servir le build, par exemple :

```bash
npm run build && python3 -m http.server 4330 -d dist/ccmusic/browser
```

## Technique

- **Angular 22** : composants autonomes, sans zone.js, signals, TypeScript strict, routes
  chargées à la demande.
- **Web Audio API**, **AudioWorklet** (`public/worklets/`), **Web MIDI**.
- **@ngx-translate** : textes dans `public/i18n/{fr,en,it}.json` ; un test vérifie que les
  trois fichiers ont les mêmes clés.
- **Bootstrap 5** pour la coque et les pages ; les instruments ont leurs propres styles.
- **@angular/service-worker** pour la PWA.

```
src/app/
  core/       audio, instruments, MIDI, bibliothèque de sons, i18n, PWA, composants communs
  music/      TypeScript pur : solfège, noms de notes, modèle du timbre
  sections/   theorie, timbre, synthe, partition, sons, pratique
public/
  worklets/   processeurs AudioWorklet
  i18n/       traductions
  assets/samples/  banques d'échantillons d'instruments
```

Une section ne dépend jamais d'une autre (un test le vérifie) : elles passent par `core/`.
Les règles du projet sont détaillées dans [`CLAUDE.md`](CLAUDE.md) ; l'analyse et le plan de
la réunion des trois sites dans [`analyse/`](analyse/) et [`plan/`](plan/).

## Déploiement

L'image Docker construit le site (les tests doivent passer) puis le sert avec Nginx non
privilégié sur le port 8080, derrière un reverse proxy qui termine le HTTPS. HTTPS est
indispensable : Web MIDI, le micro, la caméra et le service worker l'exigent.

```bash
docker buildx build --platform linux/amd64,linux/arm64 -t ccmlits/ccmusic:latest --push .
```

La configuration Nginx est dans [`nginx.conf`](nginx.conf) : fichiers à nom haché mis en
cache un an, tout le reste revalidé, pour qu'une nouvelle version arrive toujours.

## Échantillons et crédits

Les instruments échantillonnés viennent de banques libres, en grande partie dans le domaine
public (CC0) ; chaque banque a son fichier `LICENCE.txt` dans `public/assets/samples/` :

- **Piano à queue** : Splendid Grand Piano (Steinway, Akai), domaine public.
- **Piano droit**, **piano électrique FM**, **accordéon**, **guitare classique** : projet
  [FreePats](https://freepats.zenvoid.org/), CC0.
- **Clavecin** : [Versilian Community Sample Library](https://versilian-studios.com/vcsl/), CC0.

Les enregistrements de `samples/` (VSCO 2 CE et VCSL, CC0) ne servent qu'à générer les
timbres d'exemple ; l'application ne les contient pas.
