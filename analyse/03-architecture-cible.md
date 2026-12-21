# 3. Architecture cible

## Une seule application, quatre sections

```
/                       Accueil (choix de la section, reprise de la dernière activité)
/theorie/…              (1) Théorie : notes, fonctions, gammes, accords, explorateurs
/timbre/…               (2) Timbre : éditer, découvrir, défi, morphing
/synthe/analogique      (3) Synthé analogique
/synthe/modulaire       (3) Synthé modulaire
/synthe/looper          (3) Looper
/partition/…            (4) Partition
/sons                   Bibliothèque de sons (timbres et patchs de l'utilisateur)
/hour-tracker           Suivi de pratique (page cachée)
```

Chaque section est une **route paresseuse** : son code, ses worklets et ses
échantillons ne se chargent que lorsqu'on y entre. L'accueil et la théorie
restent légers.

## Découpage du code

```
src/app/
  core/                     Partagé, sans dépendance vers une section
    audio/                  AudioContext unique, bus, limiteur, chargement des worklets
    instruments/            Contrat Instrument + implémentations (voir plus bas)
    midi/                   Entrées MIDI, routage vers la section active, learn
    input/                  Clavier d'ordinateur, sources de notes
    library/                Bibliothèque de sons (IndexedDB), import/export JSON
    pwa/                    Mises à jour
    ui/                     Clavier écran, manche, potentiomètre, coque
    i18n/                   Langue courante, sélecteur, chargement des traductions
  music/                    TypeScript pur : solfege, notes MIDI, durées, noms de notes par langue
  sections/
    theorie/                ex-MyPianoTool (accords, gammes, théorie) — sans le playground (D8)
    timbre/                 ex-TimbreExplorer (core/timbre et core/dsp restent purs)
    synthe/                 ex-CCSynth (analogique, modulaire, looper)
    partition/              ex-MyPianoTool/partition
    pratique/
public/worklets/            additive, modular, looper, recorder
public/i18n/                fr.json, en.json, it.json
```

Règle de dépendance (à faire respecter par un test ou un lint) :
`sections/*` → `core/`, `music/` ; **jamais** une section vers une autre.
Les échanges entre sections passent par la **bibliothèque de sons** et le
**contrat Instrument**.

## La pièce maîtresse : le contrat `Instrument`

Les trois passerelles demandées (timbre → synthé, timbre → partition,
synthé → partition) reviennent à une seule question : *comment une section
joue-t-elle un son défini dans une autre ?* Réponse : un contrat commun.

```ts
interface Instrument {
  readonly id: string;
  readonly label: string;
  load(ctx: AudioContext, out: AudioNode): Promise<void>;
  /** `when` : heure de l'horloge audio ; absent = tout de suite. */
  noteOn(midi: number, velocity: number, when?: number): void;
  noteOff(midi: number, when?: number): void;
  sustain(down: boolean, when?: number): void;
  allNotesOff(): void;
  dispose(): void;
}
```

Implémentations :

| Instrument | Source | Effort |
|---|---|---|
| `SampledInstrument` | banques de `PianoAudioService` (piano, guitare, clavecin…) | extraction |
| `AdditiveInstrument` | un `Timbre` joué par `additive-processor.js` | moyen : planifier les messages dans le worklet |
| `SubtractiveInstrument` | un patch du synthé analogique (`SynthPatch`) | moyen : `Voice` doit accepter une heure de départ |
| `ModularInstrument` | un patch modulaire | élevé : l'instancier hors de l'écran du rack |

**Planification** : la partition joue par avance (fenêtre glissante de 1,2 s).
Aujourd'hui, le synthé et le worklet additif ne savent jouer que « maintenant ».
- Côté Web Audio (synthé) : passer `when` à `start()` et aux rampes — direct.
- Côté worklet (additif) : ajouter `time` aux messages, et faire démarrer la voix
  à la bonne trame dans `process()` (file d'événements pré-allouée, sans allocation).

`PianoAudioService` devient alors un **lecteur** : il garde la pompe de
`lireSequence` et le suivi des touches allumées, mais délègue le son à
l'`Instrument` choisi pour chaque source (le mécanisme
`utiliserInstrument(source, …)` existe déjà).

## Passerelle (2) → (3) : un timbre dans le synthé

**Décidé (D7) : le moteur additif complet de TimbreExplorer est repris**, sans
étape intermédiaire `PeriodicWave`. Le timbre garde ses enveloppes par partiel,
son inharmonicité et son bruit.

1. **Module modulaire « ADDITIF »** : un `AudioWorkletNode` additif, entrées
   V/OCT, GATE et VEL, sortie audio.
2. **Source « TIMBRE » du synthé analogique**, à côté des 3 VCO : le son
   additif passe ensuite par le VCF, le VCA et les ADSR du synthé. Le choix de
   l'enveloppe qui pilote (celle du timbre, celle du synthé, ou les deux) reste
   à concevoir.

Coût CPU plus élevé qu'un oscillateur natif : polyphonie à borner et à mesurer.

## Passerelle (2)/(3) → (4) : jouer une partition avec ses sons

Le menu « Instrument » de la partition liste :
- les instruments échantillonnés actuels ;
- les **timbres** enregistrés dans la bibliothèque ;
- les **patchs** du synthé analogique (puis modulaire).

Évolution naturelle ensuite : un instrument **par portée / par main** (main
droite au timbre de flûte, main gauche au patch de basse), le modèle de
partition ayant déjà la notion de parties.

## Bibliothèque de sons

Nouveau service commun (IndexedDB) : `{ id, kind: 'timbre' | 'analog' | 'modular', name, data, version, updatedAt }`.
- Le timbre utilise déjà un format versionné (`TIMBRE_VERSION`, `migrate()`) ;
  donner la même discipline aux patchs analogiques et modulaires.
- Import/export JSON d'un son ou de toute la bibliothèque (sert aussi à la
  migration des anciens sites).
- Chaque section **enregistre** dans la bibliothèque et **propose** ce qu'elle sait jouer.

## Audio et MIDI unifiés

- **Un seul `AudioContext`**, démarré au premier geste, partagé par toutes les
  sections ; changer de section n'interrompt pas le contexte mais coupe les notes
  de la section quittée.
- Graphe : `instruments → mixBus → limiteur → sortie`, avec les points d'écoute
  existants (looper, spectrogramme, oscilloscope).
- **MIDI** : le routage de ccsynth (entrée → écran affiché) se généralise :
  le clavier MIDI joue la section affichée, quelle qu'elle soit.

## Internationalisation (D3)

- `@ngx-translate` partout ; traductions dans `public/i18n/{fr,en,it}.json`,
  éventuellement découpées par section et chargées avec elle.
- Langue : français par défaut ; sélecteur dans la coque ; choix retenu dans
  `localStorage` (`ccmusic.lang`). La langue n'apparaît pas dans l'URL (D9, D10). Changer de langue ne coupe ni le son ni l'édition en cours.
- Noms de notes, d'altérations, d'accords et de modes par langue :
  `music/note-names.ts` (pur, testé), utilisé par la théorie, la partition,
  le synthé et le timbre.
- Formats de nombres et d'unités (`Intl.NumberFormat`) : virgule décimale en
  français et en italien, point en anglais.
- Backend OMR inchangé (D14) : le client traduit ce qu'il reconnaît de ses réponses.
- Un test vérifie que les trois fichiers ont **les mêmes clés**.

## Déploiement

Une image `ccmlits/ccmusic` sur **`https://ccmusic.ccmlits.net`** (Nginx non
privilégié, 8080, tests au build), le backend OMR inchangé derrière `/omr`.
**Pas de coexistence (D6)** : le jour de la mise en ligne, les trois anciens
conteneurs sont retirés et leurs sous-domaines redirigent (301) vers les routes
équivalentes de CCMusic. Les anciens service workers doivent être neutralisés
(voir `plan/phase-8-bascule.md`).
