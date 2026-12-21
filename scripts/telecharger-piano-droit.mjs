#!/usr/bin/env node
/**
 * Télécharge les échantillons du piano droit du site dans public/assets/samples/piano-droit/.
 *
 *   npm run piano-droit:echantillons
 *   npm run piano-droit:echantillons -- --toutes            (les 38 notes de la couche)
 *   npm run piano-droit:echantillons -- --source ~/upright-piano-KW
 *
 * Source : FreePats, « Upright Piano KW » — un Kawai droit enregistré dans un salon en janvier 2017
 * par Gonzalo et Roberto (Zoom H1 à hauteur de tête du pianiste), **CC0 1.0** (domaine public).
 *
 * Deux choses à savoir sur cette banque :
 *
 * 1. Elle couvre les **88 touches** (MIDI 21 à 108), seule banque du site dans ce cas avec le
 *    Steinway. Rien n'est donc transposé d'octave, contrairement à la guitare ou à l'accordéon.
 * 2. Ses **20 notes graves sont bouclées** : FreePats prolonge ainsi leur tenue au-delà des sept ou
 *    huit secondes enregistrées. C'est ce qui rend cette banque impossible avant le travail sur les
 *    boucles — et ce qui explique qu'on ne la rogne pas dans le grave : la boucle y occupe la toute
 *    fin du fichier. Le constructeur s'en charge note par note.
 *
 * Deux couches de vélocité (1–80 et 81–127) ; on garde la seconde, comme le Steinway garde sa
 * couche *mezzo forte*. Les deux pèsent le même poids, elles ont été comparées.
 */

import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construireBanque } from './banque-freepats.mjs';

construireBanque({
  nom: 'piano-droit',
  depot: 'freepats/upright-piano-KW',
  commit: '570f6c60ed2eff67accad3b85d5b452e57a3ad28',   // 21 février 2022
  sfz: 'UprightPianoKW-20220221.sfz',
  instrument: 'Upright Piano KW — FreePats (CC0), Kawai droit, 88 touches, graves bouclés',
  page: 'https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html',
  licence: [
    'Piano droit — échantillons « Upright Piano KW » du projet FreePats : un piano droit Kawai',
    'enregistré dans un salon en janvier 2017 par Gonzalo et Roberto,',
    'publié sous Creative Commons CC0 1.0 (domaine public).'
  ],
  // Un échantillon tous les trois demi-tons au moins : l'étirement ne dépasse alors pas un demi-ton
  // et demi, ce que le Steinway du site accepte déjà (ECART_MAX dans telecharger-piano.mjs).
  ecartMin: 3,
  rogner: true,
  racineScripts: dirname(fileURLToPath(import.meta.url))
}).catch(e => { console.error(`\n${e.message}`); process.exit(1); });
