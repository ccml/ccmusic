# Phase 3 — Mutualisation

Objectif : une seule implémentation de chaque brique commune. Comportement
inchangé pour l'utilisateur, sauf le MIDI qui suit désormais la section affichée.

## Tâches

- [x] **Contexte audio unique** : `PianoAudioService` et `AudioEngine` n'ouvrent
      plus leur propre `AudioContext` ; tout passe par `core/audio`. Quitter une
      section coupe ses notes (panic) sans fermer le contexte.
- [x] **MIDI** : `core/midi` sur le modèle de ccsynth (accès, hot-plug, décodage,
      routage par entrée, learn) ; routage « section affichée » par défaut.
      `ClavierMidiService` (MyPianoTool) et `midi-input` (Timbre) deviennent des
      consommateurs de `core/midi`.
- [x] **Clavier d'ordinateur** : un service `core/input`, fondé sur `event.code`
      (position physique) pour fonctionner en AZERTY comme en QWERTY (anglais, italien).
- [x] **Clavier écran** : un composant `core/ui/keyboard` (multi-touch, glissando,
      touches allumées, noms de notes via `music/note-names.ts`) remplaçant
      `shared/clavier`, `keyboard-2d` et `piano-keyboard`.
- [x] **Noms de notes** : remplacer l'affichage en solfège codé en dur de
      `solfege.ts`, de la partition et du synthé par `music/note-names.ts`.
- [x] **Mise à jour PWA** : un seul service ; supprimer `site-loader`/`update-info`
      s'ils font doublon.
- [x] Résorber `sections/_mypianotool-shared/` : solfège pur → `music/`,
      composants → `core/ui/`.
- [x] Nouvelle **page d'accueil** présentant les quatre sections.

## Critère de fin

Plus aucun doublon listé dans `analyse/02-convergences-et-ecarts.md` ; un
clavier MIDI joue toutes les sections ; noms de notes corrects en fr / en / it ;
tests et build verts.

## Écarts

- **Contexte unique** : `AudioContextService` gagne `ensure()` (création synchrone
  dans le geste, reprise non attendue). Piano, timbre et synthé y sont branchés ; le
  piano et le timbre gardent leur compresseur/limiteur propre avant le mix commun.
  Le synthé passe par deux gains de section (`sectionMix`, `sectionOut`) : quitter
  `/synthe` coupe ses notes (panic) et le rend muet en fondu (50 ms), sans rien arrêter
  (rack, séquenceur et looper reprennent au retour). Le timbre coupe ses notes en
  partant ; la partition arrêtait déjà sa lecture.
- **MIDI** : `core/midi/midi-input.service.ts` (accès, branchement à chaud, décodage,
  préférence `ccmusic.midi.actif` pour se rebrancher seul). La « section affichée »
  est une **prise de main** (`claim(owner, destroyRef)`) : synthé et timbre la
  prennent ; ailleurs (théorie, partition, accueil…) c'est le piano
  (`ClavierMidiService`, devenu consommateur, même API pour les pages). Le routage
  par entrée de CCSynth reste interne au synthé. L'état « erreur » est distingué du
  refus.
- **Clavier d'ordinateur** : `core/input/computer-keyboard.service.ts`, même prise de
  main. Corrige un vrai défaut apparu à la fusion : les deux anciens services
  écoutaient `window` en même temps (une touche jouée au synthé faisait sonner le
  timbre). Aucune section de MyPianoTool ne le réclame (elle n'en avait pas).
- **Clavier écran** : `core/ui/keyboard` remplace `keyboard-2d` (synthé) et
  `piano-keyboard` (timbre), qui étaient identiques à la couleur près (variable
  `--keyboard-lit`). Le clavier de MyPianoTool (`core/ui/clavier`) **reste à part** :
  c'est un clavier d'explication (fonctions, degrés, noms, plusieurs claviers
  synchronisés), pas un instrument ; c'est le « second habillage » prévu.
- **Noms de notes** : pipe `noteName` (`core/i18n/note-name.pipe.ts`, sur
  `music/note-names.ts`) à la place des clés `solfege.noteNonAlteree.*` (retirées) ;
  capitales gardées dans les pages de théorie (« RÉ », désormais accentué). Synthé
  (octave du clavier PC, pads du looper) et timbre (note importée) passent la langue.
  Restent les tableaux écrits en dur des leçons (`theorie-notes`, `theorie-gammes`),
  traités avec l'extraction des textes en phase 4.
- `_mypianotool-shared/` n'a jamais existé (voir phase 2) ; la page d'accueil a été
  faite en phase 1/2.
