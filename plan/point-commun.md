# Point commun — fin de la phase 7 (21 décembre 2026)

Les phases 1 à 7 sont faites (détail et écarts dans chaque `phase-N-*.md`). Rien n'est
publié, aucune image Docker construite, git non touché. La phase 8 sera faite par l'utilisateur lui-même.

État : **752 tests verts, build vert.** Serveur de développement : `npm start`
(launch `ccmusic`, port 4230).

## Ce qu'il y a à essayer

1. **Timbre → Mes sons** : `/timbre`, choisir un timbre, « Enregistrer dans Mes sons ».
2. **Mes sons** (`/sons`) : écouter, renommer, supprimer, exporter, importer
   (fichier `*.ccmusic.json`).
3. **Timbre → synthé** : « Ouvrir dans le synthé » depuis `/timbre` ; dans le synthé
   analogique, section TIMBRE (LEVEL, OCTAVE, ENV : OWN / AMP) ; dans le rack, preset
   « Additif » (module ADDITIF, timbre choisi dans son afficheur).
4. **Synthé → Mes sons** : barre du synthé analogique, « Mes sons » / « Enregistrer ».
5. **Rack → Mes sons** : même groupe « Mes sons » dans la barre, écran Modulaire.
6. **Partition** : carte « Ce qui sonne », menu « Mes sons… » (timbre ou patch, gardé avec
   la partition) et « M.G. : … » (son propre à la main gauche).

## À écouter (rien de tout cela n'a pu être vérifié à l'oreille)

Les niveaux ont été réglés sur des mesures de crête, pas à l'oreille :
- timbre additif dans la partition (`core/instruments/additive-instrument.ts`,
  `OUTPUT_LEVEL` 1,5) et patch du synthé dans la partition
  (`core/instruments/subtractive/subtractive-instrument.ts`, `OUTPUT_LEVEL` 0,5), face au piano ;
- source TIMBRE face aux VCO (`TIMBRE_GAIN` 3 dans `voice.ts`), module ADDITIF (×3) ;
- les deux modes d'enveloppe de la source TIMBRE (OWN / AMP) : le choix de conception
  est à valider en jouant ;
- clic éventuel quand une 25ᵉ note reprend le processeur d'une note en relâchement ;
- décalage de 6 ms (limiteur) entre une main au synthé et l'autre au piano.

## Questions ouvertes

- **Pratique / hour-tracker** (phase 4) : tranché le 21 décembre 2026, page cachée (hors du
  menu et de l'accueil, `noindex`), joignable par `/hour-tracker` pour un usage personnel.
- **Phase 7c faite** après coup : un patch du rack joue la partition. La pause l'éteint avec
  le relâchement de ses ADSR (pas instantané) ; un séquenceur du patch tourne librement.
- **Phase 7b** : un son et un volume par main (curseurs M.D. / M.G. de la carte « Ce qui sonne »).
- **Théorie** : symboles d'accords et tableaux de gammes en lettres (C, Dm7…) dans les
  trois langues, comme MyPianoTool ; gardés, dans l'esprit du clavier (notation
  internationale voulue), sauf avis contraire.
- **Firefox** : sans `cancelAndHoldAtTime`, une note de partition plus courte que l'attaque
  du patch peut rester muette au synthé (rare).
- **Image Docker** : à construire et lancer en local avant la phase 8 (Docker n'était pas
  lancé sur ce poste) ; feu vert explicite nécessaire pour publier.

## Traductions à relire

`plan/relecture-traductions.csv` : toutes les clés (1 601), colonnes « en relu » /
« it relu » à cocher ; la colonne « depuis phase 4 » marque les **73 clés nouvelles** des
phases 5 à 7 :

| Groupe | Clés |
|---|---|
| `sons.*` (page Mes sons) | 25 |
| `timbre.bibliotheque.*`, `timbre.synthe.*` | 14 |
| `synthe.bibliotheque.*`, `synthe.timbre.*`, `synthe.additif.*` | 16 |
| `synthe.modules.additive.*`, `synthe.presetsModulaires.additif.*`, `synthe.rack.vide` | 5 |
| `partition.son.*` | 13 |
