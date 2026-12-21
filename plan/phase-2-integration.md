# Phase 2 — Intégration à l'identique

Objectif : les sections fonctionnent **comme sur les sites actuels**, le
playground en moins. On déplace, on adapte les chemins, on ne refactorise pas.
Seule exception : les textes en dur deviennent des **clés de traduction**
(en français d'abord ; l'anglais et l'italien viennent en phase 4).
Chaque sous-étape est indépendante et livrable seule.

## 2a. Théorie, partition, pratique (MyPianoTool)

- [x] Copier `models/`, `shared/`, `services/`, `core/` de MyPianoTool vers
      `sections/theorie/` et `sections/partition/` (ce qui est commun aux deux
      vers un `sections/_mypianotool-shared/` **provisoire**, résorbé en phase 3).
- [x] Copier `accords`, `gammes`, `theorie` → `sections/theorie/` ;
      `partition` → `sections/partition/` ; `tools/hour-tracker` → `sections/pratique/`.
      `accueil` sert de base à la nouvelle page d'accueil.
- [x] **Ne pas copier** `pages/playground/` ; retirer ses liens (menu, accueil)
      et les clés `playground.*`.
- [x] Routes : `/theorie/accords`, `/theorie/gammes`, `/theorie/lecons/…`,
      `/partition`, `/pratique`.
- [x] `fr.json` de MyPianoTool fusionné dans `public/i18n/fr.json` (clés
      préfixées par section si collision) ; `en.json` et `it.json` reçoivent les
      mêmes clés (valeur française provisoire, marquée à traduire).
- [x] Clés de stockage renommées en `ccmusic.*`, base IndexedDB `ccmusic`
      (aucune donnée ancienne à relire).
- [x] Assets : échantillons (`piano`, `piano-droit`, `piano-fm`, `guitare`,
      `clavecin`, `accordeon`) + `LICENCE.txt`, scripts `telecharger-*.mjs`,
      icônes, exemples de partitions.
- [x] Convertir les specs Karma/Jasmine en Vitest (6 appels propres à Jasmine),
      sauf celles du playground.
- [ ] Vérifier : scan OMR et partage par code via `/omr`, impression, import/export
      MusicXML et MIDI, clavier MIDI.

## 2b. Synthé (CCSynth)

- [x] Copier `core/synth`, `core/modular`, `core/looper`, `core/input`, `core/midi`,
      `flat/`, `modular/`, `ui/` → `sections/synthe/`.
- [x] Routes enfants `/synthe/analogique`, `/synthe/modulaire`, `/synthe/looper` ;
      les deux synthés continuent de tourner ensemble.
- [x] Worklets `modular-processors.js`, `looper-processor.js` → `public/worklets/`.
- [ ] Passer en clés : gabarits (≈ 50 lignes), libellés de `synth-params.ts`,
      `modular-defs.ts`, noms des presets, afficheur LCD. Les sigles de matériel
      (VCO, VCF, ADSR, LFO, V/OCT…) restent tels quels dans toutes les langues.
- [x] Brancher sur `core/audio`. Les 11 specs passent.

## 2c. Timbre (TimbreExplorer)

- [x] Copier `core/timbre`, `core/dsp`, `core/import`, `core/lessons`, `core/morph`,
      `core/storage`, `editor/`, `learn/` → `sections/timbre/`.
- [x] Routes : `/timbre` (éditeur), `/timbre/decouvrir`, `/timbre/defi`.
- [x] Worklets `additive-processor.js`, `recorder-processor.js` et le Web Worker
      d'analyse ; `AudioEngine` sur le contexte de `core/audio`.
- [ ] Passer en clés : gabarits, libellés des paramètres, noms des 32 timbres,
      et les **textes pédagogiques** de `core/lessons/` (étapes, lexique, défi,
      explications de « Rendre plus… »). Les tests de `lessons.spec.ts` doivent
      continuer à vérifier ce que les textes affirment du son.
- [x] Script `generate-presets.mjs` : chemins vers les échantillons du dépôt ;
      `samples/` reste hors du build.
- [x] Les 22 specs passent.

## Critère de fin

Démonstration côte à côte avec les trois sites en ligne : mêmes fonctions (moins
le playground), même son. Aucun texte affiché en dur. Tests et build verts.

## Écarts

- **Textes en dur reportés en phase 4.** MyPianoTool contient bien plus de français
  en dur que prévu (≈ 420 lignes dans `partition.component.html`, les leçons, ≈ 640
  chaînes dans le TypeScript), CCSynth et TimbreExplorer n'ont aucune clé. Extraire
  pendant le déplacement aurait mélangé « à l'identique » et réécriture : la phase 2
  déplace tel quel, la phase 4 fait toute l'extraction (fr d'abord, puis en/it).
- **Pas de dossier `_mypianotool-shared/` provisoire** : le code commun de MyPianoTool
  est allé directement à sa place définitive (`music/solfege.ts`, `core/audio`,
  `core/midi`, `core/ui`, `core/utils`).
- **Routes.** Leçons : `/theorie/lecons/{notes,fonctions,gammes,accords}` (onglet
  retenu sous `ccmusic.theorie.onglet`). Synthé : `/synthe/analogique` et
  `/synthe/modulaire` ; `/synthe` mène au dernier écran affiché. **Pas de
  `/synthe/looper`** : dans CCSynth le looper vit dans la barre de contrôle, commun aux
  deux synthés, et le reste. Timbre : `/timbre` seul ; la visite (« Découvrir ») et le
  défi s'ouvrent depuis l'éditeur comme avant, des routes propres viendront si utile.
- **Contexte audio.** Pris dès la phase 2 pour le synthé et le timbre (pas d'étape
  intermédiaire avec deux contextes) : `SynthAudioService` (bus du synthé) et
  `AudioEngine` s'appuient sur `core/audio/AudioContextService`, qui gagne `ensure()`
  (contexte créé dans le geste, reprise non attendue — nécessaire au tactile).
  `PianoAudioService` garde son contexte jusqu'en phase 3.
- **Styles globaux des instruments** (CCSynth, TimbreExplorer) limités à leur élément
  racine (`src/styles/_instruments.scss`) ; la hauteur plein écran du synthé est
  calculée sous l'en-tête (`--entete-h`).
- **Préchargement du piano** : à l'entrée de `/theorie` et `/partition` seulement
  (`providePrechargementPiano`), plus au démarrage du site.
- **Clés de stockage** : `ccmusic.synthe.*`, `ccmusic.timbre.*` ; base IndexedDB des
  brouillons de timbre `ccmusic.timbre` (réunie à `ccmusic` en phase 5).
- **TypeScript** : `noPropertyAccessFromIndexSignature` désactivé (code de MyPianoTool).
- **Polices** : Google Fonts (Work Sans, Noto Music) gardées, la partition en dépend.
- **Échantillons** sous `public/assets/samples/` ; ceux de TimbreExplorer dans
  `samples/` (hors build, pour `npm run timbre:presets`). Le générateur relancé donne
  les mêmes timbres à une valeur près (souffle du piano à queue, 0,0079 → 0,0062) :
  le fichier d'origine est gardé.
- **Serveur de dev** : les fichiers d'échantillons dont le nom contient `#`
  (`Mf A#4.ogg`) répondent 404 sous `ng serve` (Vite) mais 200 sous un serveur
  statique et nginx ; sans effet en production, à garder en tête en dev.
- **Specs** : les 4 échecs restants sous jsdom réglés — deux corps d'erreur du relais
  envoyés en vrai `ArrayBuffer`, et un vrai défaut corrigé dans l'import MusicXML
  (le compte rendu disait à la fois « plusieurs parties » et « parties fusionnées »).
- **Restent à vérifier** avec le backend lancé : scan OMR, partage par code,
  impression ; à l'oreille : piano, synthé, timbre (vérifié : les pages se chargent,
  le contexte du timbre démarre et tourne à 48 kHz).
