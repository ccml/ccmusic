# 2. Ce qui rapproche les trois sites, et ce qui les sépare

## Convergences (ce qui rend la fusion faisable)

1. **Même socle** : Angular 22, composants standalone, zoneless, signals,
   TypeScript strict, PWA `@angular/service-worker`, Web Audio sans bibliothèque.
   Aucune migration de framework n'est nécessaire.
2. **Même domaine** : notes MIDI, clavier à l'écran, clavier MIDI, clavier
   d'ordinateur, ADSR. Les trois ont recodé les mêmes briques.
3. **Filiation déjà assumée** : TimbreExplorer a été écrit en copiant ccsynth
   (audio, MIDI, PWA, Docker) et en puisant ses sons dans MyPianoTool.
4. **Modèles purs et déclaratifs** : `solfege.ts`, `partition.modele.ts`,
   `synth-params.ts`, `modular-defs.ts`, `timbre.ts` ne dépendent pas de l'UI.
   Ils se déplacent sans douleur.
5. **Même hébergement**, même chaîne Docker, même reverse proxy.

## Doublons à résorber

| Brique | MyPianoTool | CCSynth | TimbreExplorer | Cible |
|---|---|---|---|---|
| Contexte audio | dans `PianoAudioService` | `AudioContextService` (bus, limiteur, worklets) | `AudioEngine` | **un seul** service, sur le modèle ccsynth |
| MIDI entrant | `ClavierMidiService` | `midi-input`, `midi-routing`, `midi-mapping` | `midi-input` | modèle ccsynth (routage par entrée vers l'écran actif) |
| Clavier écran | `shared/clavier` | `keyboard-2d` | `piano-keyboard` | un composant, deux habillages au besoin |
| Clavier PC | — | `computer-keyboard.service` | copie | un service |
| Mise à jour PWA | `site-loader` + `update-info` | `app-update.service` | copie | un service |
| Potentiomètre | — | `knob-2d` | barres maison | conserver les deux (usages différents) |

## Écarts à arbitrer

| Sujet | Écart | Recommandation |
|---|---|---|
| **Tests** | Karma/Jasmine vs Vitest | Vitest partout. Seuls 6 appels propres à Jasmine (`createSpyObj`, `and.returnValue`…) dans MyPianoTool : migration de quelques heures. |
| **UI / style** | Bootstrap + ng-bootstrap vs SCSS maison | Garder Bootstrap pour la coque (navigation, pages de théorie, partition) ; les instruments (panneau, rack, éditeur de timbre) gardent leur SCSS, isolé par composant. Unifier les **variables** (couleurs, typo) en CSS custom properties. |
| **Textes** | `ngx-translate` vs français en dur | **Décidé (D3)** : `ngx-translate` partout, en français, anglais et italien ; extraire les textes en dur de ccsynth et TimbreExplorer. |
| **Conventions de nommage** | identifiants en français (MyPianoTool) vs anglais (ccsynth, Timbre) | Ne pas renommer l'existant. Code nouveau partagé (`core/`) en anglais, commentaires en français. |
| **Navigation** | router vs écran unique | Router partout ; synthé et timbre deviennent des routes paresseuses. Leurs sous-écrans (analogique/modulaire, éditer/découvrir/défi) peuvent devenir des routes enfants. |
| **Serveur** | Express « hybride » vs Nginx | Nginx (statique), sur le modèle ccsynth. L'injection de meta d'Express n'apporte presque rien ; la langue n'étant pas dans l'URL (D9), seul le français est indexé ; un prérendu des pages de théorie reste possible plus tard. |
| **Préfixes de stockage** | `mypianotool.`, `ccsynth.`, `timbreexplorer.` | **Préfixe commun `ccmusic.`** dès le départ, base IndexedDB `ccmusic` : aucune donnée ancienne à relire (D2). |
| **Chargement** | 23 Mo d'échantillons, worklets, Web Worker | Tout charger **à la demande** par section ; le service worker précharge la coque, met les échantillons en `lazy`. |

## Obstacle principal : les données des utilisateurs

> **Point clos (D2)** : les données des anciens sites ne sont pas reprises. La
> section ci-dessous est conservée pour mémoire.

Les trois sites sont sur **trois origines différentes**. Un navigateur ne laisse
pas `ccmusic.…` lire l'IndexedDB ou le `localStorage` de `mypianotool.…`.
Morceaux du playground, partitions, patchs, mapping MIDI, timbres importés ne
suivront **pas** automatiquement.

Parades possibles, à combiner :

1. **Export/import de fichier** : ajouter à chaque ancien site un bouton
   « Exporter mes données » (JSON), et à la nouvelle app « Importer ».
   Simple, sûr, manuel.
2. **Transfert assisté** : l'ancien site, ouvert une dernière fois, envoie ses
   données à la nouvelle origine (`window.open` + `postMessage` vers une page
   d'accueil de migration, origine vérifiée des deux côtés). Transparent pour
   l'utilisateur, un peu plus de code.
3. **Garder l'origine de MyPianoTool** pour l'app unifiée (le site le plus
   utilisé) : ses données restent lisibles sans rien faire ; seuls ccsynth et
   TimbreExplorer, plus jeunes, passent par 1 ou 2.

La parade 3 est la plus économique si le nom de domaine importe peu.
