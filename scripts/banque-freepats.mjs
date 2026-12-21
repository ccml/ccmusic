/**
 * Construction d'une banque du site à partir d'un dépôt FreePats (ou de tout dépôt livrant un SFZ
 * et ses échantillons). Partagé par `telecharger-accordeon.mjs`, `telecharger-piano-droit.mjs` et
 * `telecharger-piano-fm.mjs` : ces scripts ne sont plus que de la configuration.
 *
 * Ce que fait ce module, dans l'ordre :
 *
 *   1. récupère le SFZ, puis les échantillons un par un depuis raw.githubusercontent.com, **à un
 *      commit figé** (deux exécutions donnent le même résultat même si la banque bouge) ;
 *   2. choisit une région par note — couche de vélocité la plus proche de `velocite`, pas de
 *      round-robin, pas de relâchement échantillonné (voir `choisirRegions` dans sfz.mjs) ;
 *   3. éclaircit éventuellement la liste, en gardant au moins `ecartMin` demi-tons entre deux
 *      échantillons ;
 *   4. ramène chaque fichier en **FLAC mono 16 bits**, avec rognage et normalisation facultatifs ;
 *   5. écrit `public/assets/samples/<nom>/` : les FLAC, `echantillons.json` et `LICENCE.txt`.
 *
 * Le clavecin ne passe pas par ici : VCSL ne fournit pas de SFZ, son script déduit les notes des
 * noms de fichiers (voir `telecharger-clavecin.mjs`).
 *
 * Options en ligne de commande, communes à tous les scripts qui l'utilisent :
 *
 *   --source <dossier>   lit une copie locale du dépôt au lieu de télécharger
 *   --ecart <n>          impose un autre écart minimal, en demi-tons
 *   --toutes             garde toutes les notes de la couche (équivaut à --ecart 0)
 */

import { spawnSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { choisirRegions, lireSfz, relachementSfz } from './sfz.mjs';

/** Crête visée par la normalisation, en dBFS. FreePats met déjà ses échantillons à 0 : c'est pour les autres. */
const CRETE_VISEE = -0.1;
/** Seuil de rognage, en dB sous la crête : au-delà, la décroissance ne s'entend plus. */
const SEUIL_DB = -60;
/** Fondu de sortie (s) appliqué au rognage : sans lui, la coupure fait un clic. */
const FONDU = 0.25;

function option(nom) {
  const i = process.argv.indexOf(nom);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function ffmpeg(args) {
  const r = spawnSync('ffmpeg', args, { stdio: 'pipe' });
  if (r.error?.code === 'ENOENT') {
    throw new Error('ffmpeg est introuvable. Les échantillons sont convertis en FLAC mono.'
      + '\n  macOS : brew install ffmpeg\n  Debian/Ubuntu : sudo apt install ffmpeg');
  }
  if (r.status !== 0) throw new Error(`ffmpeg a échoué :\n${r.stderr?.toString().trim().split('\n').slice(-5).join('\n')}`);
}

/** Crête d'un fichier, en dB (0 = saturation). */
function crete(fichier) {
  const r = spawnSync('ffmpeg', ['-v', 'info', '-i', fichier, '-af', 'volumedetect', '-f', 'null', '-'],
    { stdio: 'pipe' });
  const m = /max_volume:\s*(-?[\d.]+) dB/.exec(r.stderr?.toString() ?? '');
  if (!m) throw new Error(`Crête illisible pour ${basename(fichier)}`);
  return Number(m[1]);
}

/** Fréquence d'échantillonnage, et nombre de trames compté sur le flux décodé (les en-têtes mentent). */
function mesurer(fichier) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0',
    '-show_entries', 'stream=sample_rate', '-of', 'default=nw=1:nk=1', fichier], { stdio: 'pipe' });
  if (r.error?.code === 'ENOENT') throw new Error('ffprobe est introuvable (il vient avec ffmpeg).');
  const taux = Number(r.stdout?.toString().trim());
  if (!Number.isFinite(taux) || taux <= 0) throw new Error(`Fréquence illisible pour ${basename(fichier)}`);
  const d = spawnSync('bash', ['-c',
    `ffmpeg -v error -i ${JSON.stringify(fichier)} -f s16le -ac 1 - | wc -c`], { stdio: 'pipe' });
  const trames = Number(d.stdout?.toString().trim()) / 2;
  if (!Number.isFinite(trames) || trames <= 0) throw new Error(`Trames illisibles pour ${basename(fichier)}`);
  return { taux, trames };
}

/**
 * Durée utile : l'instant où la décroissance passe sous `SEUIL_DB` par rapport à la crête. Mesurée
 * fenêtre par fenêtre plutôt qu'avec `silencedetect`, qui ne sait pas raisonner par rapport à la
 * crête du fichier.
 */
function dureeUtile(fichier, creteDb, dureeMax) {
  const plancher = creteDb + SEUIL_DB;
  const PAS = 0.5;
  for (let t = 0; t < dureeMax; t += PAS) {
    const r = spawnSync('ffmpeg', ['-v', 'info', '-ss', String(t), '-t', String(PAS),
      '-i', fichier, '-af', 'volumedetect', '-f', 'null', '-'], { stdio: 'pipe' });
    const m = /max_volume:\s*(-?[\d.]+) dB/.exec(r.stderr?.toString() ?? '');
    if (!m || Number(m[1]) < plancher) return Math.min(Math.max(t, 1), dureeMax);
  }
  return dureeMax;
}

/**
 * Garde au moins `ecartMin` demi-tons entre deux échantillons, en avançant du grave à l'aigu, et
 * garde toujours les deux extrêmes : sans cela l'aigu extrême serait étiré vers le haut, là où
 * l'oreille entend le mieux la transposition.
 */
export function eclaircir(retenues, ecartMin) {
  if (ecartMin <= 0 || retenues.length < 3) return retenues;
  const gardees = [retenues[0]];
  for (const r of retenues.slice(1, -1)) {
    if (r.racine - gardees[gardees.length - 1].racine >= ecartMin) gardees.push(r);
  }
  gardees.push(retenues[retenues.length - 1]);
  return gardees;
}

export async function construireBanque(cfg) {
  const {
    nom, depot, commit, sfz, instrument, page, licence,
    velocite = 90, ecartMin = 0, rogner = false, normaliser = false, exigerBoucles = false,
    racineScripts
  } = cfg;

  const base = `https://raw.githubusercontent.com/${depot}/${commit}`;
  const racine = join(racineScripts, '..');
  const dossier = join(racine, 'public', 'assets', 'samples', nom);
  const source = option('--source')?.replace(/^~(?=\/)/, process.env.HOME ?? '~');
  const ecart = process.argv.includes('--toutes') ? 0 : Number(option('--ecart') ?? ecartMin);
  if (!Number.isInteger(ecart) || ecart < 0) throw new Error(`--ecart doit être un entier ≥ 0 (reçu : ${option('--ecart')})`);

  async function recuperer(chemin, vers) {
    if (source) {
      const local = resolve(source, chemin);
      if (!existsSync(local)) throw new Error(`Absent de --source : ${chemin}`);
      return local;
    }
    const url = `${base}/${chemin.split('/').map(encodeURIComponent).join('/')}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status} ${r.statusText} — ${url}`);
    await writeFile(vers, Buffer.from(await r.arrayBuffer()));
    return vers;
  }

  const temp = join(racine, `.${nom}-temp`);
  await rm(temp, { recursive: true, force: true });
  await mkdir(temp, { recursive: true });

  try {
    const cheminSfz = await recuperer(sfz, join(temp, basename(sfz)));
    const regions = lireSfz(await readFile(cheminSfz, 'utf8'),
      inc => { try { return readFileSync(join(dirname(cheminSfz), inc), 'utf8'); } catch { return ''; } });
    const toutes = choisirRegions(regions, velocite);
    if (!toutes.length) throw new Error(`Aucune région exploitable dans ${sfz}`);
    const retenues = eclaircir(toutes, ecart);

    if (exigerBoucles) {
      const sans = retenues.filter(r => !r.boucle).map(r => r.racine);
      if (sans.length) {
        throw new Error(`Ces notes n'ont pas de boucle : ${sans.join(', ')}. C'est un instrument à `
          + `son tenu — sans boucle, la note se couperait. Le SFZ a dû changer.`);
      }
    }

    const relachement = relachementSfz(regions);
    await rm(dossier, { recursive: true, force: true });
    await mkdir(dossier, { recursive: true });

    const echantillons = [];
    let octets = 0, rognes = 0, bouclees = 0;
    for (const r of retenues) {
      const brut = await recuperer(r.fichier, join(temp, basename(r.fichier)));
      const { taux, trames } = mesurer(brut);
      if (r.boucle && r.boucle.fin >= trames) {
        throw new Error(`${basename(r.fichier)} : loop_end=${r.boucle.fin} dépasse les ${trames} trames du fichier.`);
      }

      // Le mono d'abord, sans toucher au niveau : c'est le mélange des deux canaux qui fixe la
      // crête, et la prédire depuis le stéréo se trompe de plusieurs dB.
      const mono = join(temp, `mono-${r.racine}.wav`);
      ffmpeg(['-y', '-v', 'error', '-i', brut, '-ac', '1', '-ar', String(taux), mono]);

      // On ne rogne jamais un échantillon bouclé : sa boucle vit dans sa queue, la couper la
      // détruirait. Les filtres sont montés en une seule passe pour ne pas réencoder deux fois.
      const c = crete(mono);
      const filtres = [];
      if (normaliser) filtres.push(`volume=${(CRETE_VISEE - c).toFixed(2)}dB`);
      let duree = null;
      if (rogner && !r.boucle) {
        duree = dureeUtile(mono, c, trames / taux);
        filtres.push(`afade=t=out:st=${Math.max(0, duree - FONDU).toFixed(3)}:d=${FONDU}`);
        rognes++;
      }
      if (r.boucle) bouclees++;

      const nomFichier = `${nom}-${String(r.racine).padStart(3, '0')}`;
      const sortie = join(dossier, `${nomFichier}.flac`);
      ffmpeg(['-y', '-v', 'error', '-i', mono,
        ...(duree !== null ? ['-t', String(duree)] : []),
        ...(filtres.length ? ['-af', filtres.join(',')] : []),
        '-sample_fmt', 's16', sortie]);

      if (r.boucle) {
        const apres = mesurer(sortie);
        if (apres.trames !== trames) {
          throw new Error(`${nomFichier} : la conversion a changé le nombre de trames `
            + `(${trames} → ${apres.trames}), les points de boucle ne seraient plus justes.`);
        }
      }
      await rm(mono, { force: true });
      octets += statSync(sortie).size;

      echantillons.push({
        midi: Math.round(r.midi * 100) / 100,
        nom: nomFichier,
        // `loop_end` est la dernière trame jouée : la boucle s'arrête juste après elle. En secondes
        // et non en trames — `decodeAudioData` ramène le tampon à la fréquence du contexte audio.
        ...(r.boucle ? {
          boucle: {
            debut: Math.round(r.boucle.debut / taux * 1e6) / 1e6,
            fin: Math.round((r.boucle.fin + 1) / taux * 1e6) / 1e6
          }
        } : {})
      });
      process.stdout.write(`  ${String(r.racine).padStart(3)}  ${basename(r.fichier).padEnd(26)}`
        + `${r.boucle ? ' bouclé' : duree !== null ? ` rogné à ${duree.toFixed(1)} s` : ''}\n`);
      if (!source) await rm(brut, { force: true });
    }

    const manifeste = {
      instrument, source: `${base}/`, commit, sfz,
      formats: ['flac'],
      ...(relachement ? { relachement } : {}),
      echantillons
    };
    await writeFile(join(dossier, 'echantillons.json'), JSON.stringify(manifeste, null, 2) + '\n');
    await writeFile(join(dossier, 'LICENCE.txt'), [
      ...licence,
      'Aucune attribution n\'est exigée ; elle est donnée ici par courtoisie.',
      page,
      `Dépôt : https://github.com/${depot} (commit ${commit})`,
      `Converti pour le site en FLAC mono 16 bits${normaliser ? ', normalisé' : ''}`
      + `${rogner ? ', décroissance rognée (jamais sur un échantillon bouclé)' : ''}`
      + ' (voir scripts/banque-freepats.mjs).',
      'https://creativecommons.org/publicdomain/zero/1.0/'
    ].join('\n') + '\n');

    const midis = echantillons.map(e => e.midi);
    console.log(`\n${echantillons.length} échantillons sur ${toutes.length} (flac mono), de `
      + `${Math.min(...midis)} à ${Math.max(...midis)} en MIDI, ${(octets / 1048576).toFixed(1)} Mo, `
      + `dans public/assets/samples/${nom}/`
      + `${bouclees ? `\n${bouclees} bouclés` : ''}${rognes ? `, ${rognes} rognés` : ''}`
      + `${relachement ? `\nRelâchement lu dans le SFZ : ${relachement} s` : ''}`);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
