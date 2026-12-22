# Manuel utilisateur

Un seul contenu, deux accès : la page `/manuel/<chapitre>` et le bouton « ? » de chaque
instrument, qui ouvre le même chapitre dans un panneau. Chaque chapitre suit le même plan :
premier son en une minute, les commandes, des recettes, les problèmes courants.

## Étapes

- [x] **1. Socle et chapitre Timbre** (22 décembre 2026) : page, panneau, bouton « ? » sur la
      page Timbre, chapitre Timbre en français, tests.
- [x] Relecture du chapitre Timbre par l'utilisateur (forme et ton) : approuvée le 22 décembre 2026.
- [x] **2. Autres chapitres en français** (22 décembre 2026) : Démarrer, Synthé analogique, Synthé
      modulaire, Looper, Partition, Faire circuler un son ; bouton « ? » dans la barre du synthé
      (chapitre de l'écran affiché), dans les réglages du looper, dans la Partition et dans Mes sons.
- [x] Français approuvé pour la traduction (22 décembre 2026).
- [x] **3. Anglais et italien** (23 décembre 2026) : les sept chapitres, dans
      `public/assets/manuel/{en,it}/`. Un chapitre modifié en français se corrige dans les trois langues ;
      `manual.spec.ts` compare structure, commandes citées et liens, et refuse une phrase restée en français.
      Les mots-clés de l'écriture en texte (titre, tonalite, Mesure, MD, MG) sont français partout : les
      versions traduites l'expliquent.
- [ ] Relecture de l'anglais et de l'italien par l'utilisateur.

## Ajouter un chapitre

1. Écrire `public/assets/manuel/fr/<id>.json` (types dans `src/app/core/manual/manual.ts`).
2. L'ajouter à `CHAPTERS`, avec ses langues : la route et le choix du chapitre suivent.
3. Ajouter `manuel.chapitres.<id>` et `seo.manuel.<id>` dans les trois fichiers de traduction.
4. Poser `<app-manual-button chapter="<id>" />` sur la page de l'instrument.

Pour les synthés, les fiches (blocs `settings` et `module`) tirent noms, plages, valeurs de départ et
prises de `synth-params.ts` et `modular-defs.ts` : seules les explications se rédigent. Un réglage ou
un module ajouté sans explication fait échouer `manual.spec.ts`. Les schémas en boîtes et en câbles
sont décrits dans `core/manual/diagrams.ts`. L'exemple de texte du chapitre Partition est relu par le
vrai analyseur (`partition.texte.spec.ts`).

## Écarts

- Le lexique et le texte enrichi du parcours « Découvrir » sont passés de `sections/timbre` à
  `core/glossary`, pour servir aussi au manuel. Leurs clés restent `timbre.lexique.*`.
- Le panneau se place à côté de l'instrument à partir de 1400 px de large ; en dessous, il passe
  par-dessus, sinon l'instrument serait trop étroit.

## Traductions à relire (anglais, italien)

`menu.manuel`, `manuel.*` (21 clés, dont `manuel.chapitres.*`, `manuel.plage`, `manuel.depart`,
`manuel.entrees`, `manuel.sorties`) et `seo.manuel.*` (14 clés).

## Défauts du site relevés en rédigeant, corrigés le 22 décembre 2026

- Partition : Ctrl + S enregistre (l'infobulle l'annonçait sans que le raccourci existe).
- Partition : remplacer un travail non enregistré ou quitter la page pose la question (enregistrer,
  ne pas enregistrer, annuler) ; à la fermeture de l'onglet, c'est le navigateur qui la pose.
  Un stockage refusé par le navigateur n'est plus annoncé comme un enregistrement réussi.
- Partitions imprimées et fichiers MusicXML : « CCMusic » au lieu de « MyPianoTool ».
- Synthé au téléphone : la barre passe à la ligne, le bouton d'allumage se place dessous.
- Clés à relire en anglais et en italien : `partition.quitter.*` (3).
