# 1. État des lieux des trois sites

Relevé fait le 21 décembre 2026 sur les sources locales.

## Vue d'ensemble

| | MyPianoTool | CCSynth | TimbreExplorer |
|---|---|---|---|
| Site | mypianotool.ccmlits.net | ccsynth.ccmlits.net | timbre-explorer.ccmlits.net |
| Sources | `../site_music/mypianotool` (+ `mypianotool-backend`, `srv_config`) | `../ccsynth` | `../TimbreExplorer` |
| Version | 2.8.2 (180 commits) | 1.0.25 (18 commits) | 1.0.4 (5 commits) |
| Angular | 22, zoneless, signals | 22, zoneless, signals | 22, zoneless, signals |
| Code TS (hors tests) | ≈ 18 400 lignes | ≈ 7 200 lignes | ≈ 7 800 lignes |
| Fichiers de test | 31 (Karma / Jasmine) | 11 (Vitest) | 22 (Vitest) |
| Routage | `@angular/router`, 8 routes paresseuses | aucun (onglets par signal) | aucun (écran unique + modes) |
| UI | Bootstrap 5 + ng-bootstrap | SCSS maison (panneau, rack) | SCSS maison |
| Textes | `@ngx-translate`, `fr.json` (≈ 1 100 lignes) | français en dur | français en dur |
| Audio | `PianoAudioService` : échantillons FLAC + petit synthé, Web Audio pur | `AudioContextService` + moteur soustractif + modulaire, 2 AudioWorklets | `AudioEngine` : synthèse additive en AudioWorklet, analyse en Web Worker |
| MIDI | `ClavierMidiService` | `core/midi/` (learn, routage par entrée) | `core/midi/` (copie adaptée de ccsynth) |
| Stockage | IndexedDB `mypianotool`, `localStorage` `mypianotool.*` | `localStorage` `ccsynth.*` | IndexedDB + `localStorage` `timbreexplorer.*` |
| Service | Express 5 (`server-hybrid.js`), port 4000 | Nginx non privilégié, port 8080 | Nginx non privilégié, port 8080 |
| Backend | `mypianotool-backend` (Python + Audiveris : OMR, relais de partage) | aucun | aucun |
| Assets | ≈ 23 Mo d'échantillons (6 instruments, domaine public) | ≈ 300 Ko | ≈ 50 Ko (les 71 Mo de `samples/` ne sont pas embarqués) |

## MyPianoTool

Fonctions : accueil, **accords**, **gammes** (cercle des quintes, harmonisation),
**théorie** (4 leçons), **playground** (suites d'accords par degrés, rythmique,
séquence de parties), **partition** (éditeur deux mains, lecture, import
MusicXML/MIDI, scan OMR, impression, partage QR / code à 4 chiffres, export
MusicXML/MIDI), **suivi de pratique**.

Points structurants :

- `models/solfege.ts` (1 000 lignes) : modèle de théorie, notation interne
  anglaise, affichage en solfège français.
- `pages/partition/` est de loin le plus gros bloc (≈ 9 000 lignes) avec son
  modèle (`partition.modele.ts`), sa gravure SVG, ses imports/exports.
- `services/piano-audio.service.ts` (800 lignes) : banques d'échantillons
  (`Banque`), voix échantillonnée ou synthétique (`creerVoix`), lecture longue
  par pompe à fenêtre glissante (`lireSequence`, 1,2 s d'avance, toutes les 100 ms),
  instrument choisi **par source** (`utiliserInstrument(source, nom)`).
  C'est **le point d'entrée naturel** pour brancher d'autres instruments dans la
  partition.
- Le rendu « hybride » ne fait pas de vrai SSR : `angular.json` ne déclare pas de
  prérendu, le serveur Express sert `index.html` et y injecte des balises meta pour
  les robots. Le gain SEO réel tient surtout au `<title>`/meta posés par chaque page.
- Composants partagés réutilisables : `shared/clavier`, `shared/manche` (guitare),
  `shared/ecouter`, `shared/clavier-midi`.

## CCSynth

Fonctions : **synthé analogique** (3 VCO, VCF passe-bas, 2 ADSR, LFO, 16 voix,
presets, MIDI learn), **synthé modulaire** (rack de 16 types de modules, câbles,
polyphonie façon VCV Rack, module `ANALOG IN`), **looper** (enregistrement des
synthés et de l'entrée audio, grille de tempo, pads).

Points structurants :

- `synth-params.ts` : chaque paramètre décrit une fois (UI, moteur, CC MIDI).
- `AudioContextService` : un contexte, des bus (`analogBus` → `mixBus` →
  `outputBus` → limiteur), entrée externe pour le looper.
- `modular-defs.ts` / `modular-runtimes.ts` : catalogue déclaratif + implémentation
  Web Audio par voix ; ajouter un module = une définition + un runtime.
- Le moteur reçoit des notes **en temps réel** (`noteOn` immédiat) : pas de
  planification à une heure audio future, ce que la partition exigera.

## TimbreExplorer

Fonctions : édition d'un timbre **additif** (1 à 32 partiels, ratio, niveau,
enveloppe par partiel en facteurs, bruit de choc et de souffle), 32 timbres
fournis, **import d'une note** (fichier ou micro) analysée en partiels, A/B,
spectrogramme, parcours « Découvrir », défi, « Rendre plus… », morphing.

Points structurants :

- `core/timbre/timbre.ts` : modèle **sérialisable et versionné**
  (`TIMBRE_VERSION = 3`, `migrate()`) — idéal comme format d'échange entre modules.
- `core/timbre` et `core/dsp` sont du TypeScript pur (ni Angular, ni DOM).
- `public/worklets/additive-processor.js` : 12 voix × 32 partiels ; messages
  `timbre`, `noteOn`, `noteOff`, `cut`, `panic` — eux aussi **immédiats**.
- Les « pistes à confirmer » incluaient déjà : bibliothèque locale de timbres,
  export WAV, export/import JSON. La fusion les rend nécessaires.

## Déploiement commun

Les trois tournent sur le même serveur, dans `apps-network`, derrière
nginx-proxy-manager (TLS, Force SSL). Images Docker multi-architecture
`ccmlits/*` publiées à la main. Le backend OMR est joint par `/omr`.
