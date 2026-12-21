#!/usr/bin/env node
/**
 * Télécharge les échantillons de la guitare du site dans public/assets/samples/guitare/.
 *
 *   npm run guitare:echantillons
 *   npm run guitare:echantillons -- --archive ~/Downloads/SpanishClassicalGuitar-SFZ+FLAC-20190618.7z
 *   npm run guitare:echantillons -- --sfz NomDuFichier.sfz   (si l'archive en contient plusieurs)
 *
 * Source : FreePats, « Spanish Classical Guitar » (version du 18 juin 2019), guitare classique
 * enregistrée en 2008 et versée au domaine public (CC0 1.0).
 * https://freepats.zenvoid.org/Guitar/acoustic-guitar.html
 *
 * L'archive est en 7z. On l'ouvre avec `tar` — sur macOS c'est bsdtar, qui lit le 7z — ou, à
 * défaut, avec `7z` / `7za` s'ils sont installés. Les échantillons restent en FLAC : tous les
 * navigateurs actuels le décodent, il n'y a donc rien à convertir ni ffmpeg à installer.
 *
 * Comme pour le piano, la liste des notes n'est pas recopiée ici : le script lit le fichier SFZ de
 * l'archive au moment où il tourne. Pour chaque note racine, il garde la région de la couche de
 * vélocité la plus proche du mezzo forte (90), au premier tour des round-robins, et laisse de côté
 * les échantillons de relâchement.
 */

import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ARCHIVE = 'https://freepats.zenvoid.org/Guitar/SpanishClassicalGuitar/SpanishClassicalGuitar-SFZ+FLAC-20190618.7z';
const PAGE = 'https://freepats.zenvoid.org/Guitar/acoustic-guitar.html';
// La couche de vélocité retenue (90, mezzo forte) est le défaut de choisirRegions, dans sfz.mjs.

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const dossier = join(racine, 'public', 'assets', 'samples', 'guitare');

function option(nom) {
  const i = process.argv.indexOf(nom);
  return i > 0 ? process.argv[i + 1] : undefined;
}

// ---------- Lecture du SFZ ----------

// Le lecteur SFZ vit dans scripts/sfz.mjs depuis que l'accordéon s'en sert aussi. Réexporté ici
// pour ne pas casser ce qui importait ces fonctions depuis ce script.
export { choisirRegions, hauteur, lireSfz } from './sfz.mjs';

// ---------- Téléchargement ----------

async function trouver(d, ext) {
  const res = [];
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) res.push(...await trouver(p, ext));
    else if (extname(e.name).toLowerCase() === ext) res.push(p);
  }
  return res;
}

function extraire(archive, cible) {
  const essais = [
    ['tar', ['-xf', archive, '-C', cible]],
    ['7z', ['x', '-y', `-o${cible}`, archive]],
    ['7za', ['x', '-y', `-o${cible}`, archive]]
  ];
  for (const [cmd, args] of essais) {
    const r = spawnSync(cmd, args, { stdio: 'pipe' });
    if (r.status === 0) return cmd;
  }
  throw new Error('Impossible d\'ouvrir l\'archive 7z : ni `tar` (bsdtar) ni `7z` n\'y arrivent. '
    + 'Sous Linux, installez p7zip (7z) puis relancez.');
}

async function principal() {
  const temp = await mkdtemp(join(tmpdir(), 'guitare-'));
  try {
    let archive = option('--archive');
    if (archive) {
      archive = resolve(archive.replace(/^~(?=\/)/, process.env.HOME ?? '~'));
    } else {
      process.stdout.write(`Téléchargement de ${ARCHIVE}\n`);
      const r = await fetch(ARCHIVE);
      if (!r.ok) throw new Error(`${r.status} ${r.statusText} — ${ARCHIVE}`);
      archive = join(temp, basename(new URL(ARCHIVE).pathname));
      await writeFile(archive, Buffer.from(await r.arrayBuffer()));
    }
    const extrait = join(temp, 'x');
    await mkdir(extrait);
    const outil = extraire(archive, extrait);

    const sfzs = await trouver(extrait, '.sfz');
    if (!sfzs.length) throw new Error('Aucun fichier .sfz dans l\'archive');
    const lus = await Promise.all(sfzs.map(async f => {
      const regions = lireSfz(await readFile(f, 'utf8'),
        inc => { try { return readFileSync(join(dirname(f), inc), 'utf8'); } catch { return ''; } });
      return { f, regions };
    }));
    const voulu = option('--sfz');
    const choisi = voulu
      ? lus.find(l => basename(l.f) === voulu)
      : lus.sort((a, b) => choisirRegions(b.regions).length - choisirRegions(a.regions).length)[0];
    if (!choisi) throw new Error(`${voulu} introuvable. Fichiers SFZ : ${sfzs.map(f => basename(f)).join(', ')}`);
    if (sfzs.length > 1) {
      process.stdout.write(`SFZ disponibles : ${sfzs.map(f => basename(f)).join(', ')} — retenu : ${basename(choisi.f)}\n`);
    }

    const retenues = choisirRegions(choisi.regions);
    if (!retenues.length) throw new Error(`Aucune région exploitable dans ${basename(choisi.f)}`);

    await rm(dossier, { recursive: true, force: true });
    await mkdir(dossier, { recursive: true });
    const formats = new Set();
    const echantillons = [];
    for (const r of retenues) {
      const source = join(dirname(choisi.f), r.fichier);
      if (!existsSync(source)) throw new Error(`Échantillon manquant : ${r.fichier}`);
      const format = extname(source).slice(1).toLowerCase();
      formats.add(format);
      const nom = `guitare-${String(r.racine).padStart(3, '0')}`;
      await copyFile(source, join(dossier, `${nom}.${format}`));
      echantillons.push({ midi: Math.round(r.midi * 100) / 100, nom });
      process.stdout.write(`  ${String(r.racine).padStart(3)}  ${r.fichier}\n`);
    }
    if (formats.size !== 1) throw new Error(`Formats mélangés dans l'archive : ${[...formats].join(', ')}`);

    const manifeste = {
      instrument: 'Spanish Classical Guitar (FreePats, CC0) — guitare classique, cordes nylon',
      source: ARCHIVE,
      sfz: basename(choisi.f),
      formats: [...formats],
      echantillons
    };
    await writeFile(join(dossier, 'echantillons.json'), JSON.stringify(manifeste, null, 2) + '\n');
    await writeFile(join(dossier, 'LICENCE.txt'),
      'Spanish Classical Guitar — guitare classique espagnole enregistrée en 2008 (micro AKG Perception 120),\n'
      + 'publiée par le projet FreePats sous Creative Commons CC0 1.0 (domaine public).\n'
      + `${PAGE}\n`
      + `Archive : ${ARCHIVE}\n`
      + 'https://creativecommons.org/publicdomain/zero/1.0/\n');

    const midis = echantillons.map(e => e.midi);
    console.log(`\n${echantillons.length} échantillons (${[...formats][0]}, archive ouverte avec ${outil}), `
      + `de ${Math.min(...midis)} à ${Math.max(...midis)} en MIDI, dans public/assets/samples/guitare/`);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch(e => { console.error(`\n${e.message}`); process.exit(1); });
}
