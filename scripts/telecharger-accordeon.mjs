#!/usr/bin/env node
/**
 * Télécharge les échantillons de l'accordéon du site dans public/assets/samples/accordeon/.
 *
 *   npm run accordeon:echantillons
 *   npm run accordeon:echantillons -- --source ~/button-accordion-HN
 *
 * Source : FreePats, « Button Accordion HN » — un Hohner enregistré par Jeff Stauffer en novembre
 * 2023, banque montée par michael02022, **CC0 1.0** (domaine public).
 *
 * C'est la **première banque à son tenu** du site : le soufflet ne s'arrête pas, donc le SFZ déclare
 * des points de boucle et c'est le moteur audio qui fait sonner la note aussi longtemps qu'elle est
 * écrite. D'où `exigerBoucles` : si une prochaine version du SFZ perdait ses boucles, mieux vaut un
 * script qui s'arrête qu'un accordéon dont les notes se coupent.
 *
 * Ni rognage ni normalisation : la boucle de ces échantillons occupe leur toute fin (couper la queue
 * la détruirait) et FreePats les a déjà mis à 0 dBFS. Vérifié à la mesure : les coutures de boucle
 * sont propres, y compris après le passage en mono (voir section-partition-boucles.md).
 */

import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construireBanque } from './banque-freepats.mjs';

construireBanque({
  nom: 'accordeon',
  depot: 'freepats/button-accordion-HN',
  commit: 'd70d16456fd99305d1c24c612b205ab38846eb0f',   // 29 mars 2024
  sfz: 'PRESET Button Accordion HN tuned.sfz',
  instrument: 'Button Accordion HN — FreePats (CC0), accordéon diatonique Hohner, son tenu (boucles)',
  page: 'https://freepats.zenvoid.org/Organ/accordion.html',
  licence: [
    'Accordéon — échantillons « Button Accordion HN » du projet FreePats : un accordéon Hohner',
    'enregistré par Jeff Stauffer en novembre 2023, banque montée par michael02022,',
    'publiée sous Creative Commons CC0 1.0 (domaine public).'
  ],
  exigerBoucles: true,
  racineScripts: dirname(fileURLToPath(import.meta.url))
}).catch(e => { console.error(`\n${e.message}`); process.exit(1); });
