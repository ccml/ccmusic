# Phase 6 — Passerelle timbre → synthé (moteur additif complet)

Objectif : un timbre de la bibliothèque devient le « son de base » du synthé,
**complet** : enveloppes par partiel, inharmonicité, bruit de choc et de souffle
(décision D7 : pas d'étape `PeriodicWave`).

## 6a. Moteur additif piloté par CV

- [x] `additive-processor.js` (ou une variante `additive-cv-processor.js`) accepte
      en plus des messages des **entrées audio-rate** : hauteur (V/OCT) et gate,
      voix par voix, pour s'insérer dans la polyphonie du modulaire.
- [x] Tests du processeur réel : une gate ouverte à V/OCT = 0 joue la note de
      référence avec le timbre attendu ; fermeture = relâchement du timbre.

## 6b. Module modulaire « ADDITIF »

- [x] Définition dans `modular-defs.ts` : entrées V/OCT, GATE, VEL ; sortie audio ;
      choix du timbre (bibliothèque), nombre de partiels actifs.
- [x] Runtime dans `modular-runtimes.ts` : `AudioWorkletNode` additif.
- [x] Patch par défaut d'exemple : ADDITIF → VCF → VCA, enveloppe ADSR.
- [x] Polyphonie bornée ; mesure CPU à 8 voix × 32 partiels.

## 6c. Source « TIMBRE » du synthé analogique

- [x] Nouvelle section du panneau à côté des 3 VCO : timbre (bibliothèque) et niveau ;
      le son additif entre dans le mixeur avant le VCF.
- [x] Réglage de l'enveloppe qui pilote : celle du timbre, celle du synthé (VCA),
      ou les deux. À concevoir et à faire valider à l'oreille.
- [x] Descripteurs dans `synth-params.ts` (une seule description : UI, moteur, CC MIDI).

## 6d. Commun

- [x] Le patch (analogique ou modulaire) embarque une **copie** du timbre ; format
      de patch versionné, `migrate()` complété.
- [x] Bouton « Ouvrir dans le synthé » depuis l'éditeur de timbre.
- [x] Libellés nouveaux dans les trois langues.

## Critère de fin

Un timbre de cloche ou de flûte, filtré et modulé dans le synthé analogique et
dans le rack, sans clic ni saturation. Ce qui n'a pas pu être vérifié à
l'oreille est signalé.

## Bilan (21 décembre 2026)

Vérifié dans le navigateur, mesures de crête à l'appui :
- rack, preset « Additif » avec la flûte de « Mes sons » : sortie du module ~0,6, après VCF
  et VCA ~0,4, extinction propre au relâchement ; le patch enregistré garde la copie du
  timbre (format version 2) ;
- synthé analogique, flûte en source TIMBRE, VCO coupés, accord de trois notes : ~0,8 en
  crête avant limiteur ; mode AMP éteint avec AMP ENV, mode OWN garde le relâchement de la
  flûte ; aucun saut d'échantillon au-delà de ce que la forme d'onde explique ;
- « Ouvrir dans le synthé » depuis `/timbre` : la clarinette arrive en source TIMBRE.
749 tests, build vert. Charge : un processeur par voix, chacun au coût mesuré en phase 5
(12 voix × 32 partiels ≈ 4,4 % du temps réel) : 8 voix × 32 partiels restent légères.

**Non vérifié à l'oreille** : l'équilibre TIMBRE / VCO (`TIMBRE_GAIN` = 3, module ADDITIF ×3),
le choix des deux modes d'enveloppe (OWN / AMP) en jeu réel, la cloche (pas essayée),
l'absence de clic quand une 25ᵉ note reprend le processeur d'une note encore en relâchement.

## Écarts

- **6a** : pas de variante de processeur ; `additive-processor.js` a un mode
  `processorOptions.cv` (trois entrées mono : V/OCT, GATE, VEL). Une seule note par
  processeur, donc un processeur par voix (rack : un par canal ; analogique : une réserve
  de 24 prêtés aux voix). La hauteur est suivie à chaque bloc (128 trames), la gate à la
  trame. `noteOn` réécrit sans `find`/`filter`/`reduce` : plus aucune allocation dans
  `process()`.
- **6b** : « nombre de partiels actifs » non repris : le timbre se choisit dans « Mes sons »
  et se règle dans la section Timbre ; le module a OCTAVE et LEVEL. Sans timbre choisi, il
  joue `DEFAULT_TIMBRE` (12 harmoniques en 1/n, enveloppe d'orgue).
- **6c** : la voix analogique place désormais le VCA **avant** le VCF (VCO → VCA → VCF) pour
  que la source TIMBRE puisse garder sa propre enveloppe ; le filtre étant linéaire, le son
  des VCO ne change pas. Réglage ENV : OWN (enveloppe du timbre seule, la vélocité passe au
  processeur) ou AMP (× AMP ENV, défaut). Le mode « synthé seul » revient à AMP avec un timbre
  à enveloppe d'orgue. LFO (cible VCO) et pitch bend s'appliquent aussi au timbre.
- **6d** : le patch analogique n'était pas enregistré du tout (CCSynth ne le gardait pas
  entre deux visites) ; son format versionné arrive en phase 7 avec l'enregistrement dans la
  bibliothèque. Le timbre y est déjà une copie (`SynthPatchStore.timbre`).
  « Ouvrir dans le synthé » passe par `core/library/sound-handoff.service.ts` (une section
  n'importe jamais l'autre) et ne crée rien dans la bibliothèque.
- Texte en dur retrouvé et traduit : le message « Rack vide » du modulaire.
