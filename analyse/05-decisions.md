# 5. Décisions prises (21 décembre 2026)

Réponses de l'utilisateur aux questions de [04-risques-et-questions.md](04-risques-et-questions.md),
et leurs conséquences sur l'architecture et le plan.

| # | Décision | Conséquences |
|---|---|---|
| D1 | **Domaine : `https://ccmusic.ccmlits.net`** | Nouvelle origine, nouvelle image `ccmlits/ccmusic`, nouvel hôte dans nginx-proxy-manager. |
| D2 | **Les données des anciens sites ne sont pas reprises** | Aucun export/import ni transfert à écrire ; les anciens dépôts ne sont pas modifiés pour cela. Le risque « perte des données » devient une **perte acceptée**. Aucune obligation de compatibilité avec les clés `mypianotool.*`, `ccsynth.*`, `timbreexplorer.*` ni la base IndexedDB `mypianotool` : un préfixe commun `ccmusic.` dès le départ. |
| D3 | **Site en français, anglais et italien** ; l'internationalisation s'applique à **tout** le site | `@ngx-translate` généralisé aux quatre sections (voir plus bas). Les textes en dur de ccsynth et TimbreExplorer sont à extraire. |
| D4 | **Coque Bootstrap commune**, à ajuster ensuite | Confirme la recommandation : Bootstrap pour la coque et les pages de contenu, SCSS propre pour les instruments. |
| D5 | **Dépôt `ccmusic` propre, sans l'historique des autres dépôts** | Le code est copié, pas importé avec `git subtree` / `filter-repo`. |
| D6 | **Pas de coexistence avec les anciens sites** | Une seule bascule : la mise en ligne de CCMusic retire les trois anciens sites le même jour. Pas de bandeau, pas de période de transition. Tout le développement se fait hors ligne ; la mise en ligne n'a lieu qu'une fois tout terminé (D12). |
| D7 | **Le module additif complet de TimbreExplorer est repris** comme passerelle timbre → synthé | Pas d'étape intermédiaire « forme d'onde `PeriodicWave` » : le synthé joue le timbre complet (enveloppes par partiel, inharmonicité, bruit) via `additive-processor.js`, dans le modulaire **et** dans l'analogique. |
| D8 | **Le playground de MyPianoTool n'est pas repris** | Retirer `pages/playground/` (autonome : rien d'autre ne l'importe), sa route, ses liens (menu, accueil) et ses clés `playground.*` de `fr.json`. |
| D9 | **La langue n'apparaît pas dans l'adresse** | Mêmes URL pour les trois langues ; pas de `/fr/…`, ni de `hreflang`. Seule la version française sera indexée par les moteurs de recherche (perte acceptée). |
| D10 | **Anglais par défaut** (décision du 23 décembre 2026 ; français auparavant) ; l'utilisateur change de langue dans l'application, son choix est retenu dans le `localStorage` | Pas de détection de la langue du navigateur. Clé `ccmusic.lang`. |
| D11 | **Pas de site de test** | La recette se fait en local, sur le build de production servi en statique (et l'image Docker lancée en local). |
| D12 | **Mise en ligne quand tout est fini** (pas d'urgence) | La bascule (phase 8) n'a lieu qu'après la phase 7. Pas de mise en ligne intermédiaire. |
| D13 | **L'utilisateur relit lui-même** les traductions anglaise et italienne | Traductions livrées par lots, avec la liste des clés à relire ; une clé n'est marquée « relue » qu'après son retour. |
| D14 | **Le backend OMR (scan, relais de partage) reste tel quel** | Aucune modification de `mypianotool-backend`. Ses messages en français sont traduits côté client quand ils sont reconnus (statut HTTP, champs structurés) ; un texte libre inconnu s'affiche tel quel. |
| D15 | **Exécution autonome des phases 1 à 7**, décisions courantes prises par Claude et notées dans les « Écarts » de chaque phase ; point commun avec l'utilisateur à la fin de la phase 7 | Pas de démonstration intermédiaire obligatoire ; la phase 8 (mise en ligne) attend le point commun. |

## D3 en détail : trois langues

**Mécanisme.** `@ngx-translate` (déjà utilisé par MyPianoTool, ≈ 1 100 lignes de
`fr.json`) est étendu à tout le site : `fr.json`, `en.json`, `it.json` dans
`public/i18n/`. Langue : **anglais par défaut** ; l'utilisateur la change avec
le sélecteur de la coque, et son choix est retenu dans le `localStorage`
(`ccmusic.lang`) pour ses visites suivantes (D10). Pas de détection de la langue
du navigateur.

**À traduire.**
- MyPianoTool (théorie, partition, pratique) : clés existantes à traduire
  (en et it), moins celles du playground.
- CCSynth : ≈ 50 lignes de gabarits et ≈ 75 libellés dans le code
  (`synth-params.ts`, `modular-defs.ts`, presets…) à passer en clés.
- TimbreExplorer : ≈ 30 lignes de gabarits, ≈ 75 libellés, et surtout les
  **textes pédagogiques** (`core/lessons/` : parcours « Découvrir », lexique, défi,
  « Rendre plus… », ≈ 1 100 lignes) : c'est le plus gros morceau de traduction.
- Le **backend OMR** renvoie ses comptes rendus en français et **ne change pas**
  (D14) : le client traduit ce qu'il reconnaît, affiche le reste tel quel.

**Musique.** Les noms de notes dépendent de la langue :
français *Do Ré Mi Fa Sol La Si*, italien *Do Re Mi Fa Sol La Si*,
anglais *C D E F G A B* ; idem pour les altérations (*dièse / diesis / sharp*)
et les noms d'accords et de modes. Une fonction pure `noteName(note, lang)` dans
`music/` remplace l'affichage en solfège codé en dur de `solfege.ts`.
La notation interne reste en lettres anglaises.

**Textes qui ne passent pas par les gabarits.** `<title>` et meta par page,
`manifest.webmanifest` (nom de l'application : neutre, « CCMusic »), messages
d'erreur des services, noms d'instruments General MIDI, contenu des exemples de
partitions (titres d'œuvres : non traduits).

**SEO.** La langue n'est pas dans l'adresse (D9) : les robots, qui n'ont pas de
préférence enregistrée, voient le français. Seule la version française est
indexée ; `<title>` et meta restent traduits pour l'utilisateur (onglet, favoris).
*Mise à jour du 23 décembre 2026* : l'anglais étant devenu la langue par défaut, c'est la version
**anglaise** qui est indexée.

## D7 en détail : le timbre complet dans le synthé

- **Modulaire** : module « ADDITIF » (entrées V/OCT, GATE, VEL ; sortie audio),
  un `AudioWorkletNode` additif par instance, polyphonie interne du worklet.
- **Analogique** : nouvelle source « TIMBRE » à côté des 3 VCO : le timbre
  additif complet sort du worklet et passe ensuite par le VCF, le VCA et les ADSR
  du synthé. Le choix de l'enveloppe qui pilote (celle du timbre, celle du synthé,
  ou le produit des deux) est un réglage à concevoir.
- Coût CPU plus élevé qu'une `PeriodicWave` : polyphonie bornée et mesurée.
- Le patch embarque une **copie** du timbre : il reste jouable si le timbre est
  supprimé de la bibliothèque.
