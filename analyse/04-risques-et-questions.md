# 4. Risques et questions ouvertes

## Risques

| Risque | Gravité | Parade |
|---|---|---|
| ~~Perte des données utilisateur~~ | — | **Acceptée (D2)** : les données des anciens sites ne sont pas reprises. À annoncer aux utilisateurs connus. |
| **Régression de MyPianoTool**, site le plus riche et le plus utilisé | haute | Le déplacer en premier, **sans le modifier**, tests verts avant/après. Pas de coexistence (D6) : pas de retour possible vers l'ancien site, donc recette complète en local (pas de site de test, D11) avant la bascule et images des anciens sites gardées pour un retour arrière d'urgence. |
| **Traduction** (en, it) de ≈ 1 100 lignes de `fr.json` + textes de ccsynth + textes pédagogiques de TimbreExplorer | moyenne | Extraction des textes pendant l'intégration ; traduction par lots, relue par un locuteur ; test d'égalité des clés entre les trois fichiers. |
| **Noms de notes codés en dur** (solfège) dans la théorie et la partition | moyenne | `music/note-names.ts`, puis remplacement progressif ; tests d'affichage dans les trois langues. |
| **Anciens service workers** : les visiteurs réguliers resteraient sur l'ancienne app en cache malgré la redirection | moyenne | Servir un service worker de désinscription (`safety-worker.js` d'Angular) sur les anciens domaines, avec la redirection. |
| **Planification dans le worklet additif** (timing de la partition) | moyenne | Prototype isolé + test du processeur réel : une note planifiée à t doit démarrer à la trame près. |
| **CPU** : partition dense × additif 32 partiels × 12 voix | moyenne | Borne de polyphonie par instrument, vol de voix, réduction du nombre de partiels actifs ; mesure sur le Canon de Pachelbel (1 600 notes, déjà le cas test de la pompe). |
| **Taille et temps de chargement** (23 Mo d'échantillons + 4 sections) | moyenne | Routes paresseuses, échantillons `lazy` dans le service worker, budgets de build. |
| **SEO** : perte du référencement de mypianotool.ccmlits.net | moyenne | Redirections 301 page à page, sitemap, `<title>`/meta conservés par page. Seul le français est indexé (D9, accepté). |
| **Contrat `Instrument` mal taillé** | moyenne | Le valider sur 2 implémentations (échantillons + additif) avant d'attaquer le synthé. |
| **Effet tunnel** (gros chantier, mise en ligne seulement à la fin, D12) | moyenne | Accepté : pas d'urgence. Chaque phase est démontrée en local à l'utilisateur ; les anciens sites restent en ligne et inchangés d'ici là. |
| **Écart entre les anciens sites et CCMusic** pendant un long développement | faible | Geler les fonctionnalités des anciens sites ; reporter dans CCMusic les éventuels correctifs. |
| `ModularInstrument` (patch modulaire jouable hors du rack) | élevée en coût | Le garder en dernière phase, optionnel. |

## Questions pour l'utilisateur

> Toutes les questions ont été **tranchées le 21 décembre 2026** : voir [05-decisions.md](05-decisions.md).

1. **Nom et domaine** de l'application unifiée ? (`ccmusic.ccmlits.net` ?
   ou garder `mypianotool.ccmlits.net`, ce qui règle la migration de ses données.)
2. **Données existantes** : y a-t-il des utilisateurs réguliers dont il faut
   préserver morceaux, partitions, patchs et timbres ? (Décide entre l'export
   manuel et le transfert assisté.)
3. **Textes de l'interface** : garder `ngx-translate` (d'autres langues sont-elles
   envisagées ?) ou tout en français en dur ?
4. **Identité visuelle** : une coque Bootstrap commune convient-elle, les
   instruments gardant leur look de matériel ?
5. **Dépôt** : nouveau dépôt `ccmusic` (recommandé, historique des trois anciens
   conservé dans leurs dépôts) ou fusion d'historiques git ?
6. **Ancien sites** : durée de coexistence avant redirection ?
7. **Périmètre des passerelles** : la forme d'onde « TIMBRE » (simple) suffit-elle
   au départ, ou le module additif complet est-il attendu dès la première version ?
8. **Langue et URL** : préfixer les routes par la langue (`/fr/…`, `/en/…`, `/it/…`,
   indexables séparément) ou langue choisie sans changer l'URL (une seule langue
   indexée) ?
9. **Langue par défaut** quand celle du navigateur n'est ni le français, ni
   l'anglais, ni l'italien : anglais ?
10. **Traductions** : qui relit l'anglais et l'italien ?
11. **Hôte de recette** non public (ex. `ccmusic-test.ccmlits.net`, accès protégé)
    pour valider avant la bascule, puisqu'il n'y a pas de coexistence ?
