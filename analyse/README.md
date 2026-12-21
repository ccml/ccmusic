# Analyse : réunir MyPianoTool, CCSynth et TimbreExplorer en une seule application

21 décembre 2026.

> **Décisions du 21 décembre 2026** : voir [05-decisions.md](05-decisions.md).
> Domaine `ccmusic.ccmlits.net`, données des anciens sites non reprises,
> site en français, anglais et italien, coque Bootstrap, dépôt neuf, pas de
> coexistence, module additif complet dans le synthé, playground abandonné.

## La demande

Une seule application musicale en quatre parties :

1. **Théorie** : solfège, gammes, accords (aujourd'hui MyPianoTool, sans le playground) ;
2. **Timbre** : explorer et fabriquer un son de base (aujourd'hui TimbreExplorer) ;
3. **Synthé** analogique et modulaire (aujourd'hui CCSynth), capable de recevoir
   un timbre créé en (2) ;
4. **Partition** (aujourd'hui dans MyPianoTool), capable de jouer avec un son
   venu de (2) ou de (3).

## Verdict : le projet a du sens

- **Techniquement peu risqué pour la fusion elle-même** : les trois sites partagent
  déjà Angular 22 zoneless/signals, Web Audio sans bibliothèque, PWA, Docker,
  le même serveur. Aucun changement de framework. TimbreExplorer est d'ailleurs
  déjà en partie une copie de ccsynth.
- **Gain réel** : trois implémentations du contexte audio, du MIDI, du clavier
  écran et de la mise à jour PWA se réduisent à une ; un seul déploiement.
- **La valeur nouvelle vient des passerelles**, et elles reposent toutes sur une
  même abstraction à créer : un contrat `Instrument` (jouer une note, maintenant
  ou à une heure donnée) plus une **bibliothèque de sons** commune. Le timbre
  additif a déjà un format JSON versionné qui s'y prête.
- **Deux vrais points durs**, identifiés et bornés :
  1. les **données des utilisateurs** ne traversent pas les origines
     (sous-domaines) — *point clos : décision de ne pas les reprendre (D2)* ;
  2. le synthé et le moteur additif ne savent jouer que « maintenant » ; la
     partition a besoin de notes **planifiées** à l'avance.
- **Un nouveau chantier conséquent** depuis les décisions : la **traduction en
  anglais et en italien** de tout le site, y compris les textes pédagogiques de
  TimbreExplorer et les noms de notes.

Ordre de grandeur : ≈ 33 000 lignes de TypeScript existant à déplacer, dont
l'essentiel tel quel. Le plan (`../plan/`) découpe le travail en phases livrables
une à une, la fusion « à iso-fonctionnalité » d'abord, les passerelles ensuite.

## Détail

| Fichier | Contenu |
|---|---|
| [01-existant.md](01-existant.md) | Inventaire des trois sites : fonctions, architecture, chiffres |
| [02-convergences-et-ecarts.md](02-convergences-et-ecarts.md) | Points communs, doublons, écarts à arbitrer, problème des données |
| [03-architecture-cible.md](03-architecture-cible.md) | Routes, découpage, contrat `Instrument`, passerelles, bibliothèque de sons |
| [04-risques-et-questions.md](04-risques-et-questions.md) | Risques, parades, questions à trancher |
| [05-decisions.md](05-decisions.md) | Décisions prises et leurs conséquences (i18n, timbre complet, bascule) |
