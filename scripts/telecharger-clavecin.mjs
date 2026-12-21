#!/usr/bin/env node
/**
 * Télécharge les échantillons du clavecin du site dans public/assets/samples/clavecin/.
 *
 *   npm run clavecin:echantillons                      (un demi-ton sur trois, ~21 échantillons)
 *   npm run clavecin:echantillons -- --toutes          (les 61 notes)
 *   npm run clavecin:echantillons -- --ecart 2         (un demi-ton sur deux)
 *   npm run clavecin:echantillons -- --source ~/VCSL/Chordophones/Zithers/Harpsichord,\ Unk/Sustains
 *
 * Source : Versilian Community Sample Library (VCSL), Versilian Studios, Creative Commons CC0 1.0
 * (domaine public). Clavecin « Unk » (Harpsi4) : le seul des cinq clavecins de la bibliothèque qui
 * soit chromatique d'un bout à l'autre, 61 notes d'un seul tenant, un round-robin par note.
 * https://github.com/sgossner/VCSL — https://versilian-studios.com/vcsl/
 *
 * Le dépôt VCSL pèse 5 Go : on ne le clone pas. Chaque échantillon est pris un par un sur
 * raw.githubusercontent.com, à un commit figé (COMMIT), pour que deux exécutions donnent le même
 * résultat même si la bibliothèque bouge.
 *
 * Contrairement au piano et à la guitare, les échantillons d'origine ne sont pas prêts à servir :
 * WAV stéréo 24 bits, et jusqu'à 19 secondes de queue dans le grave (5 Mo le fichier). On les
 * ramène donc au format des autres banques — FLAC mono 16 bits, 44,1 kHz — en coupant la
 * décroissance là où elle n'est plus audible. C'est le seul script du dépôt qui demande **ffmpeg**.
 *
 * Il n'y a pas de SFZ à lire ici (VCSL n'en fournit pas dans le dépôt) : la liste des notes est
 * celle des noms de fichiers, qui suivent un motif régulier.
 */

import { spawnSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Commit figé du dépôt VCSL (14 janvier 2026). */
const COMMIT = 'c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e';
const DOSSIER_VCSL = 'Chordophones/Zithers/Harpsichord, Unk/Sustains';
const BASE = `https://raw.githubusercontent.com/sgossner/VCSL/${COMMIT}/${DOSSIER_VCSL}`;
const PAGE = 'https://versilian-studios.com/vcsl/';

/** Nom de fichier VCSL pour une note (« C3 » → Harpsi4_Sus_Main_C3_rr1.wav). */
const nomVcsl = note => `Harpsi4_Sus_Main_${note}_rr1.wav`;

/** Écart maximal, en demi-tons, entre deux échantillons gardés. */
const ECART_DEFAUT = 3;

/**
 * Seuil de rognage, en dB sous la crête : au-delà, la décroissance ne s'entend plus par-dessus
 * le reste de la musique. Mesuré sur la banque : le fa grave l'atteint vers 10 s, le fa aigu
 * vers 1,5 s.
 */
const SEUIL_DB = -60;
/** Durée maximale gardée (s), garde-fou pour le grave, qui décroît très lentement. */
const DUREE_MAX = 10;
/** Fondu de sortie (s) : sans lui, la coupure fait un clic. */
const FONDU = 0.25;
/**
 * Crête visée (dBFS). Les échantillons FreePats de la guitare sont normalisés note par note à
 * −0,1 dBFS, ceux de VCSL sont une quinzaine de dB plus bas : on les remonte, pour que la banque
 * se comporte comme les deux autres au même `niveau` dans piano-audio.service.ts.
 *
 * Normaliser note par note écrase les écarts de puissance d'un bout du clavier à l'autre. Au
 * clavecin ce n'est pas une perte : l'instrument ne répond pratiquement pas à la force de frappe,
 * c'est même ce qui le caractérise.
 */
const CRETE_VISEE = -0.1;

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const dossier = join(racine, 'public', 'assets', 'samples', 'clavecin');

function option(nom) {
  const i = process.argv.indexOf(nom);
  return i > 0 ? process.argv[i + 1] : undefined;
}

// ---------- Hauteurs ----------

const DEGRES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/**
 * Hauteur MIDI d'un nom de note VCSL.
 *
 * VCSL numérote les octaves une plus bas que la notation scientifique : son do central s'écrit
 * « C3 » et non « C4 ». Recoupé sur deux instruments du même dépôt — le Grand Piano Kawai va de
 * « A-1 » à « C7 », soit les 88 touches La 0 – Do 8 (MIDI 21 à 108), et ce clavecin de « F0 » à
 * « F5 », soit MIDI 29 à 89 : le compas classique de cinq octaves FF – fa³.
 */
export function hauteur(note) {
  const m = /^([A-G])(#?)(-?\d+)$/.exec(String(note).trim());
  if (!m) throw new Error(`Nom de note VCSL illisible : ${note}`);
  return 12 * (Number(m[3]) + 2) + DEGRES[m[1]] + (m[2] === '#' ? 1 : 0);
}

/** Les 61 noms de fichiers de la banque, du grave à l'aigu. */
export function notesVcsl() {
  const NOMS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const notes = [];
  for (let midi = 29; midi <= 89; midi++) {
    notes.push(`${NOMS[midi % 12]}${Math.floor(midi / 12) - 2}`);
  }
  return notes;
}

/**
 * Garde une note tous `ecart` demi-tons, en partant du grave et en gardant toujours l'aigu
 * extrême : sans cela, les dernières notes seraient étirées vers le haut, là où l'oreille
 * entend le mieux la transposition.
 */
export function choisirNotes(notes, ecart) {
  if (ecart <= 1) return notes;
  const gardees = notes.filter((_, i) => i % ecart === 0);
  const derniere = notes[notes.length - 1];
  if (gardees[gardees.length - 1] !== derniere) gardees.push(derniere);
  return gardees;
}

// ---------- ffmpeg ----------

function ffmpeg(args) {
  const r = spawnSync('ffmpeg', args, { stdio: 'pipe' });
  if (r.error?.code === 'ENOENT') {
    throw new Error('ffmpeg est introuvable. Les échantillons VCSL sont en WAV stéréo 24 bits et '
      + 'doivent être convertis.\n  macOS : brew install ffmpeg\n  Debian/Ubuntu : sudo apt install ffmpeg');
  }
  if (r.status !== 0) throw new Error(`ffmpeg a échoué :\n${r.stderr?.toString().trim().split('\n').slice(-5).join('\n')}`);
  return r.stdout;
}

/** Crête du fichier, en dB (0 = saturation). */
function crete(fichier) {
  const r = spawnSync('ffmpeg', ['-v', 'info', '-i', fichier, '-af', 'volumedetect', '-f', 'null', '-'],
    { stdio: 'pipe' });
  const m = /max_volume:\s*(-?[\d.]+) dB/.exec(r.stderr?.toString() ?? '');
  if (!m) throw new Error(`Crête illisible pour ${fichier}`);
  return Number(m[1]);
}

/**
 * Durée utile : l'instant où la décroissance passe sous `SEUIL_DB` par rapport à la crête.
 * On mesure fenêtre par fenêtre (0,5 s) plutôt qu'avec `silencedetect`, qui ne sait pas
 * raisonner par rapport à la crête du fichier.
 */
function dureeUtile(fichier, creteDb) {
  const plancher = creteDb + SEUIL_DB;
  const PAS = 0.5;
  for (let t = 0; t < DUREE_MAX; t += PAS) {
    const r = spawnSync('ffmpeg', ['-v', 'info', '-ss', String(t), '-t', String(PAS),
      '-i', fichier, '-af', 'volumedetect', '-f', 'null', '-'], { stdio: 'pipe' });
    const m = /max_volume:\s*(-?[\d.]+) dB/.exec(r.stderr?.toString() ?? '');
    if (!m || Number(m[1]) < plancher) return Math.min(Math.max(t, 1), DUREE_MAX);
  }
  return DUREE_MAX;
}

// ---------- Programme ----------

async function principal() {
  const toutes = process.argv.includes('--toutes');
  const ecart = toutes ? 1 : Number(option('--ecart') ?? ECART_DEFAUT);
  if (!Number.isInteger(ecart) || ecart < 1) throw new Error(`--ecart doit être un entier ≥ 1 (reçu : ${option('--ecart')})`);
  const source = option('--source')?.replace(/^~(?=\/)/, process.env.HOME ?? '~');

  const notes = choisirNotes(notesVcsl(), ecart);
  const temp = join(racine, '.clavecin-temp');
  await rm(temp, { recursive: true, force: true });
  await mkdir(temp, { recursive: true });

  try {
    await rm(dossier, { recursive: true, force: true });
    await mkdir(dossier, { recursive: true });

    const echantillons = [];
    let octets = 0;
    for (const note of notes) {
      const midi = hauteur(note);
      let wav;
      if (source) {
        wav = resolve(source, nomVcsl(note));
        if (!existsSync(wav)) throw new Error(`Échantillon absent de --source : ${nomVcsl(note)}`);
      } else {
        const url = `${BASE}/${encodeURIComponent(nomVcsl(note))}`;
        const r = await fetch(url);
        if (!r.ok) throw new Error(`${r.status} ${r.statusText} — ${url}`);
        wav = join(temp, nomVcsl(note));
        await writeFile(wav, Buffer.from(await r.arrayBuffer()));
      }

      // Deux temps. D'abord le mono 44,1 kHz, sans toucher au niveau : c'est le mélange des deux
      // canaux qui fixe la crête, et lui seul — la prédire depuis le stéréo se trompe de plusieurs
      // dB. Ensuite on mesure ce mono, et c'est là qu'on normalise et qu'on rogne.
      const mono = join(temp, `mono-${midi}.wav`);
      ffmpeg(['-y', '-v', 'error', '-i', wav, '-ac', '1', '-ar', '44100', mono]);
      const duree = dureeUtile(mono, crete(mono));
      const gain = (CRETE_VISEE - crete(mono)).toFixed(2);
      const nom = `clavecin-${String(midi).padStart(3, '0')}`;
      const sortie = join(dossier, `${nom}.flac`);
      ffmpeg(['-y', '-v', 'error', '-i', mono, '-t', String(duree),
        '-af', `volume=${gain}dB,afade=t=out:st=${Math.max(0, duree - FONDU).toFixed(3)}:d=${FONDU}`,
        '-sample_fmt', 's16', sortie]);
      await rm(mono, { force: true });
      octets += statSync(sortie).size;
      echantillons.push({ midi, nom });
      process.stdout.write(`  ${String(midi).padStart(3)}  ${note.padEnd(3)}  ${duree.toFixed(1)} s\n`);
      if (!source) await rm(wav, { force: true });
    }

    const manifeste = {
      instrument: 'Harpsichord « Unk » — Versilian Community Sample Library (CC0), clavecin, 5 octaves',
      source: `${BASE}/`,
      commit: COMMIT,
      formats: ['flac'],
      echantillons
    };
    await writeFile(join(dossier, 'echantillons.json'), JSON.stringify(manifeste, null, 2) + '\n');
    await writeFile(join(dossier, 'LICENCE.txt'),
      'Clavecin — échantillons « Harpsichord, Unk » de la Versilian Community Sample Library (VCSL),\n'
      + 'publiée par Versilian Studios LLC sous Creative Commons CC0 1.0 (domaine public).\n'
      + 'Aucune attribution n\'est exigée ; elle est donnée ici par courtoisie.\n'
      + `${PAGE}\n`
      + `Dépôt : https://github.com/sgossner/VCSL (commit ${COMMIT})\n`
      + `Dossier : ${DOSSIER_VCSL}\n`
      + 'Convertis pour le site en FLAC mono 16 bits 44,1 kHz, décroissance rognée (voir\n'
      + 'scripts/telecharger-clavecin.mjs).\n'
      + 'https://creativecommons.org/publicdomain/zero/1.0/\n');

    const midis = echantillons.map(e => e.midi);
    console.log(`\n${echantillons.length} échantillons (flac mono), de ${Math.min(...midis)} à `
      + `${Math.max(...midis)} en MIDI, ${(octets / 1024 / 1024).toFixed(1)} Mo, dans public/assets/samples/clavecin/`);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch(e => { console.error(`\n${e.message}`); process.exit(1); });
}
