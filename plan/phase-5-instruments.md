# Phase 5 — Contrat `Instrument` et bibliothèque de sons

Objectif : la partition (et tout lecteur) joue n'importe quel son par un contrat
commun ; premier cas réel : **une partition jouée avec un timbre additif**.

## 5a. Contrat

- [x] `core/instruments/instrument.ts` : `load`, `noteOn(midi, velocity, when?)`,
      `noteOff(midi, when?)`, `sustain`, `allNotesOff`, `dispose`
      (voir `analyse/03-architecture-cible.md`).
- [x] `SampledInstrument` : extraire de `PianoAudioService` les banques et
      `creerVoixEchantillon` (boucles, relâchement, grattage de guitare, tessiture).
- [x] `SimpleSynthInstrument` : le petit synthé de repli (`creerVoixSynthese`).
- [x] `PianoAudioService` devient lecteur : garde `lireSequence` (pompe 1,2 s),
      `actives`, la pédale, et `utiliserInstrument(source, instrument)` accepte un
      `Instrument` au lieu d'un nom.
- [x] Tests : mêmes résultats qu'avant sur la partition (specs `midi.lecture`,
      lecture du Canon sans décrochage).

## 5b. Additif planifié

- [x] `additive-processor.js` : champ `time` (secondes, horloge du contexte) sur
      `noteOn`/`noteOff` ; file d'événements pré-allouée ; démarrage à la trame
      exacte dans `process()`. Rétrocompatible (sans `time` = immédiat).
- [x] Un worklet par instrument additif (chaque instrument a son timbre) ;
      borne de polyphonie et vol de voix inchangés.
- [x] `AdditiveInstrument(timbre: Timbre)`.
- [x] Tests du processeur réel : note planifiée à t → premier échantillon non nul
      à la trame `round(t × sampleRate)` ± 1.
- [x] Mesure CPU sur le Canon de Pachelbel avec un timbre de 32 partiels ;
      au besoin, ne garder que les N partiels les plus forts pour la partition.

## 5c. Bibliothèque de sons

- [x] `core/library` : IndexedDB `ccmusic`, entrées
      `{ id, kind, name, data, version, updatedAt }`, signal de la liste,
      import/export JSON d'un son ou de tout (sauvegarde personnelle et partage
      entre appareils ; sans rapport avec les anciens sites).
- [x] Timbre : « Enregistrer dans la bibliothèque » / « Ouvrir depuis la bibliothèque ».
- [x] Page `/sons` : liste, renommer, supprimer (avec confirmation), écouter,
      exporter, importer.
- [x] Partition : le menu Instrument liste les instruments échantillonnés **et**
      les timbres de la bibliothèque ; choix mémorisé par partition.

## Critère de fin

On crée un timbre dans `/timbre`, on l'enregistre, on ouvre une partition, on la
joue avec ce timbre, synchronisée avec le clavier allumé. Tests et build verts.

## Bilan (21 décembre 2026)

Critère de fin vérifié dans le navigateur : la flûte enregistrée depuis `/timbre` s'écoute
dans `/sons`, puis joue l'*Hymne à la joie* dans `/partition` par le moteur additif (crêtes
~0,9, touches du clavier allumées par le même lecteur). 735 tests, build vert.
Charge du processeur additif : 10 s de son à 12 voix × 32 partiels calculées en 0,44 s
(≈ 4,4 % du temps réel, hors navigateur) : inutile de réduire les partiels pour la partition.

**Non vérifié à l'oreille** : l'équilibre de volume entre timbre additif et piano
(`OUTPUT_LEVEL` = 1,5, réglé sur des mesures de crête), le rendu des timbres à long
relâchement sur un morceau rapide, et la lecture du Canon de Pachelbel (pas de fichier
de test sous la main ; la pompe de lecture est inchangée).

## Écarts

- **Contrat** : au lieu de `noteOn/noteOff/sustain/allNotesOff` par hauteur, `Instrument.play()`
  reçoit la note entière (heure, durée, volume) et rend une `Voice` (`cut`, `release`).
  Deux notes de même hauteur qui se chevauchent (une par main) restent deux voix, et c'est
  exactement le besoin du lecteur. La pédale et les notes tenues restent gérées par le
  lecteur (`PianoAudioService`), comme avant. `state` (signal), `ready()`, `strum`
  (égrenage de la guitare) et `holdLimit` complètent le contrat.
- **Modèle du timbre déplacé** dans `music/timbre/` (`timbre.ts`, `levels.ts`,
  `timbre-message.ts`) : `core/instruments` et `core/library` doivent le lire sans dépendre
  d'une section. Les anciens chemins de la section Timbre ré-exportent.
- **Processeur additif** : `note` est désormais un identifiant de voix (chaque note du lecteur
  a le sien) ; `cut` oublie aussi les événements encore en file pour cette note (une lecture
  arrêtée ne laisse pas partir les attaques déjà planifiées). File de 1 024 événements.
- **Base IndexedDB** renommée `ccmusic` (version 1 : `partitions`, `sons`) ; le magasin
  `morceaux` du playground disparaît. Les clés `localStorage` `mypianotool.*` restantes
  (sonorité, instrument de la partition) passent en `ccmusic.*`.
- **Bibliothèque** : enveloppe versionnée (`SOUND_VERSION`, `migrateSound`) autour du
  contenu, qui garde sa propre version (`TIMBRE_VERSION`) ; export/import en JSON
  (`*.ccmusic.json`), un son plus récent remplace l'ancien de même identifiant.
- **Partition** : le choix d'un son de la bibliothèque est enregistré avec la partition
  (champ optionnel `son`, sans changer `version` : absent = comportement d'avant). Les
  instruments échantillonnés restent une préférence de la page, comme dans MyPianoTool.
  Une partition reçue d'un autre appareil dont le son manque joue avec l'instrument de la page.
