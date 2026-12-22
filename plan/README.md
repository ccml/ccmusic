# Plan d'exécution — CCMusic

Principe : **fusionner d'abord à l'identique, relier ensuite.** Chaque phase se
termine par quelque chose d'utilisable (tests verts, build, démonstration).

Décisions du 21 décembre 2026 intégrées (voir `../analyse/05-decisions.md`) :
domaine `ccmusic.ccmlits.net` ; données des anciens sites **non reprises** ;
**fr / en / it** sur tout le site ; coque Bootstrap ; dépôt neuf ; **pas de
coexistence** avec les anciens sites ; **moteur additif complet** dans le synthé ;
**playground abandonné** ; anglais par défaut (depuis le 23 décembre 2026, français auparavant), langue choisie retenue dans
`localStorage`, **pas dans l'URL** ; **pas de site de test** ; **mise en ligne
quand tout est fini**.

| Phase | Objet | Livrable | Dépend de |
|---|---|---|---|
| [0](phase-0-decisions.md) | Décisions restantes et préparation | Toutes les décisions prises, dépôt créé | — |
| [1](phase-1-socle.md) | Socle de l'application | Coque Bootstrap, router, i18n, `core/` audio + MIDI + PWA, Docker | 0 |
| [2](phase-2-integration.md) | Intégration à l'identique (textes passés en clés `fr`) | Les 4 sections fonctionnent comme aujourd'hui, playground en moins | 1 |
| [3](phase-3-mutualisation.md) | Mutualisation | Un contexte audio, un MIDI, un clavier ; doublons supprimés | 2 |
| [4](phase-4-traduction.md) | Traduction anglais et italien | Site complet dans les trois langues | 2 (peut avancer en parallèle de 3) |
| [5](phase-5-instruments.md) | Contrat `Instrument` et bibliothèque de sons | Partition jouable avec un timbre additif | 3 |
| [6](phase-6-timbre-synthe.md) | Passerelle timbre → synthé (additif complet) | Module « ADDITIF » et source « TIMBRE » | 5 |
| [7](phase-7-synthe-partition.md) | Passerelle synthé → partition | Partition jouable avec un patch analogique (puis modulaire) | 5 |
| [8](phase-8-bascule.md) | Mise en ligne et retrait des anciens sites | ccmusic.ccmlits.net en ligne, anciens domaines redirigés | 0 à 7 (tout) |

Les phases 6 et 7 sont indépendantes l'une de l'autre et peuvent avancer en
parallèle une fois la phase 5 terminée. La traduction (4) avance dès que les
textes d'une section sont passés en clés (2).

## Quand mettre en ligne ?

**Décidé : quand tout est fini**, après la phase 7, sans mise en ligne
intermédiaire (pas d'urgence). D'ici là, les trois anciens sites restent en ligne
et inchangés (correctifs seulement), et CCMusic n'existe qu'en local : il n'y a
pas de site de test. La phase 8 retire les anciens sites le jour même.

## Exécution

Décision D15 : Claude exécute les phases 1 à 7 en autonomie et prend les
décisions courantes, notées sous « Écarts » dans chaque phase. Point commun avec
l'utilisateur à la fin de la phase 7, avant la mise en ligne. Le backend OMR
reste tel quel (D14).

## État (21 décembre 2026)

Phases 1 à 7 faites (7b et 7c comprises). Point commun préparé : [`point-commun.md`](point-commun.md).
Phase 8 (mise en ligne) : faite par l'utilisateur lui-même, le moment venu.

## Points de contrôle

- **Fin de phase 2** : démonstration à l'utilisateur, comparaison côte à côte
  avec les trois sites en ligne. Aucune régression tolérée.
- **Fin de phase 5** : valider le contrat `Instrument` (deux implémentations
  réelles) avant d'en écrire d'autres.
- **Avant phase 8** : recette complète en local (build de production et image
  Docker lancée sur le poste) et feu
  vert explicite de l'utilisateur pour la publication.

## Suivi

Cocher les cases dans chaque fichier de phase au fil de l'avancement ; noter
sous « Écarts » ce qui a été fait autrement que prévu, et pourquoi.
