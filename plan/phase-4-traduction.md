# Phase 4 — Traduction anglais et italien

Objectif : tout le site utilisable en anglais et en italien, avec la même
qualité qu'en français. Peut démarrer section par section dès que ses textes
sont en clés (phase 2).

## Tâches

- [x] Inventaire : nombre de clés par section, clés encore « à traduire ».
- [x] Glossaire fr / en / it des termes musicaux et techniques (partiel,
      harmonique, enveloppe, maintien/sustain, relâchement/release, portée,
      mesure, chiffrage, dièse/sharp/diesis…) pour des traductions cohérentes.
- [x] Traduire par lots : théorie, partition, pratique, synthé, timbre (interface),
      timbre (parcours « Découvrir », lexique, défi), coque et accueil.
- [x] Pluriels et paramètres (`{{count}}`, `{{note}}`) : vérifier qu'aucune phrase
      n'est construite par concaténation de morceaux traduits.
- [x] Nombres et unités via `Intl.NumberFormat` (virgule décimale fr / it).
- [x] `<title>` et meta description traduits (le `sitemap.xml` et l'indexation
      restent en français : la langue n'est pas dans l'URL).
- [x] **Backend OMR** (inchangé, D14) : traduire côté client les réponses
      reconnues (statuts, champs structurés) ; afficher tel quel un texte libre.
- [ ] Relecture par l'utilisateur (D13), par lots ; noter les clés relues.
- [x] Contrôle visuel des trois langues : débordements de libellés (l'italien et
      le français sont plus longs que l'anglais), surtout sur le panneau du synthé
      et le rack, où la place est comptée.

## Critère de fin

Plus aucune clé « à traduire » ; le test d'égalité des clés passe ; chaque page
vérifiée dans les trois langues.

## Bilan (21 décembre 2026)

- 1 528 clés, présentes dans les trois fichiers (test d'égalité vert). Restent
  identiques dans les trois langues, volontairement : noms de modules et de presets
  du synthé, suffixes d'accords, quelques termes (« Tempo », « PDF », « MIDI »).
- Glossaire : [`glossaire.md`](glossaire.md).
- Relecture : [`relecture-traductions.csv`](relecture-traductions.csv) — toutes les
  clés, avec fr / en / it et une colonne « relu » par langue. Les clés **nouvelles**
  (en anglais et en italien, tout est nouveau) sont toutes à relire.
- Contrôle visuel fait sur Timbre, Théorie, Partition et Synthé en anglais et en
  italien ; pas de débordement constaté. Le rack modulaire et les fenêtres de la
  partition (impression, partage) n'ont été vus qu'en partie.

## Écarts

- **Briques i18n ajoutées** dans `core/i18n` : `Message` (clé + paramètres,
  imbricables) et le pipe `message`, pour les textes produits par des services
  (statuts d'import, erreurs) ; `numberFormat(locale)` (Intl en cache).
- **Backend OMR et relais** : `sections/partition/messages-serveur.ts` reconnaît
  les messages français du backend (motifs relevés dans son code) et les rend en
  clés `partition.serveur.*` ; un message inconnu s'affiche tel quel (D14).
  Les erreurs techniques de décodage d'un code de partage (`sdp-compact`) sont
  résumées en « code incomplet ou mal copié ».
- **Format texte des partitions** : ses mots-clés (`Mesure`, `MD:`, `tonalite:`…)
  restent en français dans toutes les langues — changer la syntaxe casserait les
  textes existants ; l'aide l'indique en anglais et en italien.
- **Noms de notes de la partition** : la clé `partition.notes.*` est supprimée au
  profit de `music/note-names.ts` ; les ordinaux des cordes de guitare suivent la
  langue (1ʳᵉ / 1st / 1ª).
- **Catalogue de la partition** : titres et auteurs traduits (`partition.catalogue.*`) ;
  la partition d'exemple ouverte d'office suit la langue tant qu'elle n'est ni
  modifiée ni enregistrée.
- **Données du timbre** : les noms internes des timbres (presets, « Série
  complète »…) restent en français dans les données ; seul leur affichage est traduit.
- **Théorie** : coquilles corrigées dans le texte français des leçons ; la mention
  de MyPianoTool et son numéro de version retirés de la page d'accueil de la section.
- **Échantillons de piano** : les 14 fichiers dont le nom contenait `#` sont
  renommés (`A#4` → `As4`, manifeste mis à jour) ; le serveur de développement
  ne les servait pas (404).
- **Pratique** : `hour-tracker` est un outil de suivi d'heures de travail, traduit
  tel quel (à rediscuter au point commun : a-t-il sa place dans CCMusic ?).
- Export MIDI : les noms de pistes (« Main droite / gauche ») suivent la langue du site
  (23 décembre 2026, `partition.cleMain.*`) ; seul le nom de fichier d'une partition sans
  titre reste `partition`.
