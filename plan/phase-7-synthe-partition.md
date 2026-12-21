# Phase 7 — Passerelle synthé → partition

Objectif : jouer une partition avec un patch du synthé.

## 7a. Synthé analogique

- [x] `Voice` (`synth/voice.ts`) et le moteur acceptent une heure de départ et de
      fin (`start(when)`, rampes d'enveloppe calées sur `when`).
- [x] Moteur instanciable **plusieurs fois** (un pour l'écran du synthé, un par
      instrument de partition), chacun avec son patch et sa sortie.
- [x] « Enregistrer le patch dans la bibliothèque » ; format de patch versionné.
- [x] `SubtractiveInstrument(patch)` ; apparaît dans le menu Instrument de la
      partition. Un patch avec source « TIMBRE » (phase 6) doit aussi être planifiable.
- [x] Tests : note planifiée, relâchement ; ~~pédale~~ ; ~~lecture du Canon~~ (voir Écarts).

## 7b. Instrument par portée (optionnel)

- [x] Un instrument par main dans la partition (la main gauche peut avoir son son).
- [x] Mixage simple : volume par main (fait le 21 décembre 2026).

## 7c. Synthé modulaire (optionnel, le plus coûteux)

- [x] `ModularEngine` instanciable hors de l'écran du rack, avec un patch donné.
- [x] Le module `MIDI → CV` reçoit les notes planifiées de la partition.
- [x] `ModularInstrument(patch)`.

## Critère de fin

Une partition jouée avec une basse du synthé analogique à la main gauche et un
timbre additif à la main droite (si 7b). Tests et build verts.

## Bilan (21 décembre 2026)

Critère de fin vérifié dans le navigateur : l'*Hymne à la joie* jouée avec la « Basse
synthé » (patch du synthé enregistré dans « Mes sons ») à la main gauche et la flûte
(timbre additif) à la main droite, chacune sur son instrument ; un patch avec source TIMBRE
(« Flûte filtrée ») joue aussi. La pause éteint tout, notes déjà planifiées comprises.
Planification vérifiée hors ligne (`OfflineAudioContext`, vraie classe) : silence avant,
son tenu, silence après le relâchement ; le départ arrive avec un retard **constant** de
289 trames (6 ms à 48 kHz), le retard fixe du limiteur du synthé, quelle que soit l'heure
demandée. 752 tests, build vert.

**Non vérifié à l'oreille** : l'équilibre du synthé dans la partition (`OUTPUT_LEVEL` 0,5,
réglé sur les crêtes : basse ~0,4, timbres ~0,3–0,6, piano ~0,5), le décalage de 6 ms entre
une main au synthé et l'autre au piano ou au timbre (sous le seuil de perception, a priori).

## Écarts

- Le moteur du synthé analogique (`synth-params`, `voice`, `default-timbre`, nouveau
  `SubtractiveSynth`) est **déplacé dans `core/instruments/subtractive/`** : la partition ne
  peut pas importer la section Synthé. Les anciens chemins ré-exportent. `SynthEngine` (écran
  du synthé) garde le jeu en direct (notes tenues, pédale, vol de voix) sur un
  `SubtractiveSynth` ; chaque instrument de partition a le sien (graphe, LFO, limiteur,
  réserve de processeurs TIMBRE).
- `Voice.release(patch, fast, at)` : un relâchement planifié peut être avancé (pause, coupure),
  grâce à `cancelAndHoldAtTime` ; sans lui (Firefox), une note plus courte que l'attaque peut
  rester muette.
- Format `SynthPatchData` (version 1 : réglages + copie du timbre) ; un réglage absent prend
  sa valeur par défaut, ce qui tient lieu de migration tant que le sens des réglages ne
  change pas. Sorte de son `'synth'` dans la bibliothèque.
- **Pédale** : elle est gérée par le lecteur, pas par l'instrument ; rien de nouveau à tester.
  **Canon de Pachelbel** : pas de fichier sous la main ; la pompe de lecture est inchangée.
- **7b** : un son et un volume par **main** (champs `sonGauche` et `volumes` de la
  partition), pas par partie : la partition n'a que deux mains. Volume de 0 à 150 %, par pas
  de 5 %, enregistré avec la partition (100 % efface le réglage ; double-clic sur le
  curseur : 100 %), appliqué à la lecture et à l'accompagnement de l'entraînement, pas à
  l'aperçu d'import ni à l'export MIDI. Le lecteur accepte une source d'instrument par note
  (`EvenementNote.instrument`) et attend que tous les instruments de la séquence soient prêts.
- **7c** (fait le 21 décembre 2026, à la demande de l'utilisateur) : `modular-defs`,
  `modular-patch`, `modular-runtimes` déplacés dans `core/instruments/modular/` (ré-exports
  aux anciens chemins) ; le câblage du patch devient `ModularGraph`, partagé par
  `ModularEngine` (écran du rack) et `ModularInstrument` (partition, un graphe par
  instrument, ANALOG IN branché sur une entrée muette). `MidiRuntime.scheduleNote` /
  `clearSchedule` posent les notes à l'heure ; les canaux sont attribués par l'instrument,
  qui sait quand chacun se libère (relâchement des ADSR compris). Sorte de son `'modular'`
  (patch enregistré avec sa version, rack vide refusé) ; le groupe « Mes sons » de la barre
  du synthé sert les deux écrans. Vérifié : « Pluck » enregistré depuis le rack joue la
  partition ; hors ligne, départ à l'heure, note rejouée qui relance l'enveloppe, note coupée
  avant son début muette. Une coupure (pause) ferme les gates : le son s'éteint avec le
  relâchement des ADSR du patch, pas en 10 ms comme les autres instruments. Un séquenceur
  du patch tourne librement pendant la lecture. Non vérifié à l'oreille : le niveau
  (`OUTPUT_LEVEL` 0,5).
- Clavier : les lettres (C D E…) dans toutes les langues sont **voulues** (décision de
  l'utilisateur : s'habituer à la notation internationale) ; un changement fait par erreur
  a été annulé. Seule la seconde ligne des leçons (`showFr`) change : en anglais, elle donne
  le nom latin (« DO » sous « C ») au lieu de répéter la lettre.
