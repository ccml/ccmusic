/**
 * Lecture des fichiers SFZ, partagée par les scripts de téléchargement des banques
 * (`telecharger-guitare.mjs`, `telecharger-accordeon.mjs`…).
 *
 * Un SFZ décrit, pour chaque échantillon, la note enregistrée, la plage de touches et de vélocités
 * qu'il couvre, son accord fin, et — pour les instruments à son tenu — les points de boucle. On n'en
 * lit ici que ce dont le site a besoin ; tout le reste (filtres, enveloppes, effets) est ignoré.
 *
 * Extrait de telecharger-guitare.mjs, qui en était le seul utilisateur jusqu'à l'accordéon.
 */

import { join } from 'node:path';

const NOTES = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** Hauteur MIDI d'une valeur SFZ : nombre (60) ou nom de note (c4 = 60, c#4, db4). */
export function hauteur(v) {
  if (v === undefined) return undefined;
  const s = String(v).trim().toLowerCase();
  if (/^-?\d+$/.test(s)) return Number(s);
  const m = /^([a-g])([#b]?)(-?\d+)$/.exec(s);
  if (!m) throw new Error(`Hauteur SFZ illisible : ${v}`);
  return 12 * (Number(m[3]) + 1) + NOTES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/**
 * Découpe un texte SFZ en régions, chacune avec les opcodes hérités de <control>, <global>,
 * <master> et <group>. `lire` sert aux #include (chemin relatif au fichier SFZ).
 */
export function lireSfz(texte, lire = () => '') {
  const defines = new Map();
  const deplier = (t, profondeur = 0) => t
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/#include\s+"([^"]+)"/g, (_, f) => profondeur > 8 ? '' : deplier(lire(f), profondeur + 1));
  let t = deplier(texte);
  t = t.replace(/#define\s+(\$\w+)\s+(\S+)/g, (_, nom, val) => { defines.set(nom, val); return ' '; });
  // Les plus longs d'abord : $NOTE ne doit pas remplacer le début de $NOTE_HAUTE.
  [...defines.keys()].sort((a, b) => b.length - a.length).forEach(nom => { t = t.split(nom).join(defines.get(nom)); });

  const regions = [];
  let control = {}, global = {}, master = {}, group = {};
  const entetes = [...t.matchAll(/<(\w+)>/g)];
  entetes.forEach((m, i) => {
    const corps = t.slice(m.index + m[0].length, i + 1 < entetes.length ? entetes[i + 1].index : t.length);
    const ops = {};
    const cles = [...corps.matchAll(/(?:^|\s)([A-Za-z_][\w]*)=/g)];
    cles.forEach((c, k) => {
      const debut = c.index + c[0].length;
      const fin = k + 1 < cles.length ? cles[k + 1].index : corps.length;
      ops[c[1]] = corps.slice(debut, fin).trim();
    });
    switch (m[1]) {
      case 'control': control = ops; break;
      case 'global': global = ops; master = {}; group = {}; break;
      case 'master': master = ops; group = {}; break;
      case 'group': group = ops; break;
      case 'region': regions.push({ ...global, ...master, ...group, ...ops, default_path: control.default_path ?? '' }); break;
      default: break; // <curve>, <effect>, <midi>… : sans effet sur les échantillons
    }
  });
  return regions;
}

/**
 * Points de boucle d'une région, **en trames** du fichier d'origine, ou null si elle ne boucle pas.
 *
 * `loop_end` est la dernière trame jouée (incluse) : c'est la convention SFZ, et elle vaut
 * nb_trames − 1 dans les banques FreePats. On ne boucle que si `loop_mode` le demande
 * explicitement — des points de boucle traînent parfois dans un SFZ qui ne s'en sert pas.
 *
 * `loop_sustain` (boucler tant que la touche est tenue, puis jouer la fin) est traité comme
 * `loop_continuous` : le site n'a pas de phase de relâchement échantillonnée, il fond le son.
 */
export function boucleDe(r) {
  const mode = (r.loop_mode ?? '').trim();
  if (mode !== 'loop_continuous' && mode !== 'loop_sustain') return null;
  const debut = Number(r.loop_start ?? NaN);
  const fin = Number(r.loop_end ?? NaN);
  if (!Number.isFinite(debut) || !Number.isFinite(fin) || fin <= debut) return null;
  return { debut, fin };
}

/**
 * Temps d'extinction déclaré par le SFZ (`ampeg_release`, en secondes), ou null s'il n'en dit rien.
 * On prend la plus longue des régions retenues : c'est celle qui laisse le son s'éteindre, et toutes
 * les banques FreePats la déclarent une seule fois, dans <global> ou <group>.
 */
export function relachementSfz(regions) {
  const valeurs = regions.map(r => Number(r.ampeg_release)).filter(v => Number.isFinite(v) && v > 0);
  return valeurs.length ? Math.max(...valeurs) : null;
}

/**
 * Garde une région par note racine : couche de vélocité la plus proche de `velocite`, premier
 * round-robin, pas de relâchement. Renvoie aussi la hauteur réellement enregistrée (`midi`), qui
 * tient compte de `transpose` et `tune` : c'est elle qui fixe la vitesse de lecture.
 */
export function choisirRegions(regions, velocite = 90) {
  const utiles = regions.filter(r =>
    r.sample
    && (!r.trigger || r.trigger === 'attack' || r.trigger === 'first')
    && (!r.seq_position || Number(r.seq_position) === 1)
    && (!r.lorand || Number(r.lorand) === 0));
  const parRacine = new Map();
  for (const r of utiles) {
    const cle = hauteur(r.pitch_keycenter ?? r.key ?? r.lokey ?? 60);
    const lo = Number(r.lovel ?? 1), hi = Number(r.hivel ?? 127);
    const ecart = velocite < lo ? lo - velocite : velocite > hi ? velocite - hi : 0;
    const actuel = parRacine.get(cle);
    if (!actuel || ecart < actuel.ecart) parRacine.set(cle, { r, ecart });
  }
  return [...parRacine.entries()].sort((a, b) => a[0] - b[0]).map(([cle, { r }]) => ({
    racine: cle,
    midi: cle - Number(r.transpose ?? 0) - Number(r.tune ?? 0) / 100,
    fichier: join(r.default_path, r.sample).replace(/\\/g, '/'),
    boucle: boucleDe(r),
    region: r
  }));
}
