#!/usr/bin/env node
/**
 * Télécharge les échantillons du piano du site dans public/assets/samples/piano/.
 *
 *   npm run piano:echantillons            (une note sur trois environ, ~30 échantillons)
 *   npm run piano:echantillons -- --toutes (toutes les notes de la couche, ~58 échantillons)
 *
 * Source : Splendid Grand Piano, Steinway enregistré par Akai et versé au domaine public,
 * tel que le publie la bibliothèque smplr (MIT). On ne prend qu'une couche de vélocité
 * (mezzo forte) : le modèle de partition ne connaît pas encore les nuances.
 *
 * La liste des notes n'est pas recopiée ici : le script la lit dans le code source de smplr au
 * moment où il tourne, pour que les noms de fichiers soient exactement les bons.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = 'https://raw.githubusercontent.com/danigb/smplr/main/src/splendid-grand-piano.ts';
const FORMATS = ['ogg', 'm4a'];      // ogg pour Chrome/Firefox, m4a pour les Safari qui ne lisent pas l'ogg
const VELOCITE = 90;                 // couche « MF »
const ECART_MAX = 3;                 // demi-tons au plus entre deux échantillons gardés

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const dossier = join(racine, 'public', 'assets', 'samples', 'piano');
const toutes = process.argv.includes('--toutes');

/** Extrait un littéral `[...]` qui suit `nom` dans le source, par comptage des crochets. */
function extraireTableau(source, nom) {
  const debut = source.indexOf('[', source.search(new RegExp(`\\b${nom}\\b\\s*(:[^=]*)?=`)));
  if (debut < 0) throw new Error(`${nom} introuvable dans ${SOURCE}`);
  let profondeur = 0;
  for (let i = debut; i < source.length; i++) {
    if (source[i] === '[') profondeur++;
    if (source[i] === ']' && --profondeur === 0) return source.slice(debut, i + 1);
  }
  throw new Error(`${nom} : crochet fermant introuvable`);
}

async function telecharger(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${r.statusText} — ${url}`);
  return Buffer.from(await r.arrayBuffer());
}

const source = await (await fetch(SOURCE)).text();
const base = (/BASE_URL\s*=\s*["']([^"']+)["']/.exec(source)?.[1] ?? '').replace(/\/+$/, '');
if (!base) throw new Error(`BASE_URL introuvable dans ${SOURCE}`);

// LAYERS est un littéral d'objets JavaScript : on l'évalue tel quel (sans « as const »).
const couches = new Function(`return ${extraireTableau(source, 'LAYERS').replace(/\bas const\b/g, '')}`)();
const couche = couches.find(c => c.vel_range[0] <= VELOCITE && c.vel_range[1] >= VELOCITE);
if (!couche) throw new Error('Couche de vélocité MF introuvable');

const tries = [...couche.samples].sort((a, b) => a[0] - b[0]);
// Une note sur trois environ : chaque note jouée sera au plus à deux demi-tons de son échantillon,
// ce que la transposition par vitesse de lecture rend sans défaut audible.
const echantillons = [];
for (const [i, s] of tries.entries()) {
  const dernier = echantillons[echantillons.length - 1];
  if (toutes || !dernier || i === tries.length - 1 || s[0] - dernier[0] >= ECART_MAX) echantillons.push(s);
}

await mkdir(dossier, { recursive: true });
let octets = 0;
for (const [midi, nom] of echantillons) {
  for (const format of FORMATS) {
    const donnees = await telecharger(`${base}/${encodeURIComponent(nom)}.${format}`);
    await writeFile(join(dossier, `${nom}.${format}`), donnees);
    octets += donnees.length;
  }
  process.stdout.write(`  ${String(midi).padStart(3)}  ${nom}\n`);
}

const manifeste = {
  instrument: 'Splendid Grand Piano (Akai, domaine public) — couche mezzo forte',
  source: base,
  formats: FORMATS,
  echantillons: echantillons.map(([midi, nom]) => ({ midi, nom }))
};
await writeFile(join(dossier, 'echantillons.json'), JSON.stringify(manifeste, null, 2) + '\n');
await writeFile(join(dossier, 'LICENCE.txt'),
  'Splendid Grand Piano — échantillons d\'un piano Steinway enregistrés par Akai,\n'
  + 'versés au domaine public au début des années 2000.\n'
  + 'https://github.com/sfzinstruments/SplendidGrandPiano\n'
  + `Fichiers récupérés depuis ${base} (bibliothèque smplr, licence MIT).\n`);

console.log(`\n${echantillons.length} échantillons × ${FORMATS.length} formats — ${(octets / 1e6).toFixed(1)} Mo dans public/assets/samples/piano/`);
