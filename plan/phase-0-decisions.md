# Phase 0 — Décisions restantes et préparation

## Décisions prises le 21 décembre 2026

- [x] Domaine : `https://ccmusic.ccmlits.net`.
- [x] Données des anciens sites : **non reprises**.
- [x] Langues : français, anglais, italien, sur tout le site (`ngx-translate`).
- [x] Coque visuelle : Bootstrap commun, à corriger à l'usage.
- [x] Dépôt : `ccmusic`, historique propre, rien repris des anciens dépôts.
- [x] Coexistence : **aucune**.
- [x] Passerelle timbre → synthé : **moteur additif complet** de TimbreExplorer.
- [x] Playground de MyPianoTool : **non repris**.

## Décisions complémentaires

- [x] **Q8 — Langue et URL** : la langue **n'apparaît pas** dans l'adresse.
- [x] **Q9 — Langue par défaut** : **français** ; le choix de l'utilisateur est
      retenu dans le `localStorage`. Pas de détection de la langue du navigateur.
- [x] **Q10 — Relecture** des traductions anglaise et italienne : **l'utilisateur**.
- [x] **Q11 — Site de test** : **aucun** ; recette en local.
- [x] Moment de la mise en ligne : **quand tout est fini** (après la phase 7).

## Préparation

- [x] Noter les décisions dans `CLAUDE.md` et `analyse/05-decisions.md`.
- [ ] Créer le dépôt `ccmusic` (l'utilisateur gère git).
- [ ] Geler les fonctionnalités des trois anciens sites (correctifs seulement).
- [ ] Relever l'état de référence : `npm test` et `npm run build` dans chacun des
      trois dépôts ; noter durées de build et tailles des bundles.

## Écarts

_(à remplir)_
