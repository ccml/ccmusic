#!/usr/bin/env node
/**
 * Télécharge les échantillons du piano électrique FM du site dans public/assets/samples/piano-fm/.
 *
 *   npm run piano-fm:echantillons
 *   npm run piano-fm:echantillons -- --source ~/fm-piano2
 *
 * Source : FreePats, « FM Synthesized Piano #2 » — une imitation du piano électrique du Yamaha DX7,
 * enregistrée du synthétiseur libre Hexter par Roberto en 2016, **CC0 1.0** (domaine public).
 *
 * C'est un son de synthèse, pas un instrument acoustique : le choisir, c'est entendre la partition
 * au piano électrique des années 1980. Il ne remplace pas le « Synthé » du site, qui reste le repli
 * calculé dans le navigateur quand aucun échantillon n'est disponible.
 *
 * La banque ne contient que **12 échantillons, un tous les six demi-tons** (MIDI 30 à 96) : une note
 * peut donc être étirée de trois demi-tons, trois fois plus que le clavecin. C'est tout ce que la
 * banque offre, et un timbre de synthèse supporte l'étirement bien mieux qu'un instrument joué.
 *
 * En revanche ses échantillons sont **longs** — de 8 à 30 secondes, le DX7 a une queue interminable
 * — et aucun n'est bouclé. Le rognage à 60 dB sous la crête est donc ici le gros du travail : il
 * ramène les 8,8 Mo d'origine à l'ordre de grandeur des autres banques.
 */

import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construireBanque } from './banque-freepats.mjs';

construireBanque({
  nom: 'piano-fm',
  depot: 'freepats/fm-piano2',
  commit: '2e1241f5db3ff6b938b1645a2f2f82f7e510c708',   // 12 novembre 2016
  sfz: 'FM-Piano2 20161112.sfz',
  instrument: 'FM Synthesized Piano #2 — FreePats (CC0), piano électrique DX7 (synthèse FM)',
  page: 'https://freepats.zenvoid.org/ElectricPiano/synthesized-piano.html',
  licence: [
    'Piano électrique FM — échantillons « FM Synthesized Piano #2 » du projet FreePats :',
    'imitation du piano électrique du Yamaha DX7, enregistrée du synthétiseur Hexter',
    'par Roberto en novembre 2016, publiée sous Creative Commons CC0 1.0 (domaine public).'
  ],
  // Seulement 12 notes : on garde tout, il n'y a rien à éclaircir.
  ecartMin: 0,
  rogner: true,
  racineScripts: dirname(fileURLToPath(import.meta.url))
}).catch(e => { console.error(`\n${e.message}`); process.exit(1); });
