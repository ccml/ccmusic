/**
 * Compactage du SDP pour le faire tenir dans un QR code, et reconstruction à l'arrivée.
 *
 * Un SDP de canal de données fait 600 à 1 000 octets, et les ~3 000 que supporte un QR ne se
 * scannent plus commodément. Or pour une **seule** `m=application` en SCTP, presque tout le SDP est
 * du passe-partout : les deux pairs savent déjà qu'ils négocient un canal de données, et le reste
 * se déduit du rôle (offre ou réponse). Il ne subsiste que quatre choses propres à la session :
 * l'empreinte DTLS, l'`ice-ufrag`, l'`ice-pwd` et les candidats.
 *
 * On transmet donc ~71 octets, et le pair **réécrit** un SDP complet depuis `GABARIT`.
 * Ce que Chromium ajoute et que l'on omet volontairement :
 *
 * - `a=extmap-allow-mixed`, `a=msid-semantic` — pour les pistes média, dont il n'y a aucune ;
 * - `a=ice-options:trickle` — justement **pas** souhaité : un QR est un instantané, la liste des
 *   candidats est complète au moment où il s'affiche. Son absence dit au pair de ne pas en attendre
 *   d'autres ;
 * - `network-cost` sur les candidats — indication de coût propre à Chrome, facultative.
 *
 * `a=max-message-size` est remis à 65 536 plutôt qu'aux 262 144 annoncés par Chromium : c'est la
 * taille qu'on accepte de recevoir, et l'on découpe de toute façon en tronçons de 16 Kio.
 */

/** Version du format d'échange. Un pair qui en lit une autre doit refuser, pas deviner. */
export const VERSION_FORMAT = 1;

export type Role = 'offre' | 'reponse';

/** Un candidat ICE host, réduit à ce qui le désigne. */
export interface Candidat {
  /** IPv4 pointée, IPv6, ou nom d'hôte mDNS (`<uuid>.local`). */
  adresse: string;
  port: number;
}

/** Ce qu'un QR transporte. */
export interface Appairage {
  role: Role;
  /** Empreinte DTLS SHA-256, 32 octets. */
  empreinte: Uint8Array;
  ufrag: string;
  pwd: string;
  candidats: Candidat[];
}

const TYPE_IPV4 = 0, TYPE_IPV6 = 1, TYPE_NOM = 2, TYPE_UUID_LOCAL = 3;
const MAX_CANDIDATS = 8;
const MAX_NOM = 64;

// ------------------------------------------------------------------ Lecture d'un SDP

/** Première valeur de l'attribut `a=<clef>:<valeur>`, ou `null`. */
function attribut(sdp: string, clef: string): string | null {
  const m = sdp.match(new RegExp(`^a=${clef}:(.*)$`, 'm'));
  return m ? m[1].trim() : null;
}

/**
 * Extrait d'un SDP réel ce qui doit voyager. Ne retient que les candidats **host** en **UDP** :
 * sans STUN il n'y en a pas d'autres, et un candidat relayé ou réflexif n'aurait aucun sens dans un
 * appairage de proximité.
 */
export function lireSdp(sdp: string, role: Role): Appairage {
  const emp = attribut(sdp, 'fingerprint');
  if (!emp) throw new Error('SDP : pas d’empreinte');
  const [algo, hexa] = emp.split(/\s+/);
  if (algo?.toLowerCase() !== 'sha-256') throw new Error(`SDP : empreinte en ${algo}, sha-256 attendu`);
  const octets = hexa.split(':');
  if (octets.length !== 32) throw new Error('SDP : empreinte de longueur inattendue');

  const ufrag = attribut(sdp, 'ice-ufrag');
  const pwd = attribut(sdp, 'ice-pwd');
  if (!ufrag || !pwd) throw new Error('SDP : identifiants ICE absents');

  const candidats: Candidat[] = [];
  for (const ligne of sdp.split(/\r?\n/)) {
    // a=candidate:<fondation> <composant> <transport> <priorité> <adresse> <port> typ <type> …
    const m = ligne.match(/^a=candidate:\S+ \d+ (udp|UDP) \d+ (\S+) (\d+) typ host/);
    if (m && candidats.length < MAX_CANDIDATS) candidats.push({ adresse: m[2], port: +m[3] });
  }

  return { role, empreinte: new Uint8Array(octets.map(o => parseInt(o, 16))), ufrag, pwd, candidats };
}

// ------------------------------------------------------------------ Octets

const UUID_LOCAL = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\.local$/i;

function ipv4(a: string): number[] | null {
  const p = a.split('.');
  if (p.length !== 4) return null;
  const n = p.map(Number);
  return n.every(x => Number.isInteger(x) && x >= 0 && x <= 255) ? n : null;
}

/** IPv6 → 16 octets. Gère la forme abrégée `::`. */
function ipv6(a: string): number[] | null {
  if (!a.includes(':')) return null;
  const [avant, apres] = a.split('::');
  const lire = (s: string) => s ? s.split(':').map(g => parseInt(g, 16)) : [];
  let groupes: number[];
  if (apres === undefined) {
    groupes = lire(avant);
    if (groupes.length !== 8) return null;
  } else {
    const g1 = lire(avant), g2 = lire(apres);
    if (g1.length + g2.length > 8) return null;
    groupes = [...g1, ...new Array(8 - g1.length - g2.length).fill(0), ...g2];
  }
  if (groupes.some(g => !Number.isInteger(g) || g < 0 || g > 0xffff)) return null;
  return groupes.flatMap(g => [g >> 8, g & 0xff]);
}

/** Appairage → octets. ~71 pour une adresse IPv4 et un candidat. */
export function compacter(a: Appairage): Uint8Array {
  if (a.empreinte.length !== 32) throw new Error('empreinte : 32 octets attendus');
  if (!a.ufrag.length || a.ufrag.length > 255 || !a.pwd.length || a.pwd.length > 255) {
    throw new Error('identifiants ICE de longueur impossible');
  }
  if (a.candidats.length > MAX_CANDIDATS) throw new Error(`plus de ${MAX_CANDIDATS} candidats`);

  const out: number[] = [];
  out.push((VERSION_FORMAT << 4) | (a.role === 'offre' ? 0 : 1));
  out.push(...a.empreinte);
  const ascii = (s: string) => [...s].map(c => {
    const n = c.charCodeAt(0);
    if (n > 127) throw new Error('identifiant ICE non ASCII');
    return n;
  });
  const u = ascii(a.ufrag), p = ascii(a.pwd);
  out.push(u.length, ...u, p.length, ...p, a.candidats.length);

  for (const c of a.candidats) {
    if (!Number.isInteger(c.port) || c.port < 1 || c.port > 65535) throw new Error(`port ${c.port}`);
    const uuid = c.adresse.match(UUID_LOCAL);
    const v4 = uuid ? null : ipv4(c.adresse);
    const v6 = uuid || v4 ? null : ipv6(c.adresse);
    if (uuid) {
      // Un nom mDNS de Chrome est un UUID : 16 octets au lieu des 42 du texte.
      out.push(TYPE_UUID_LOCAL);
      const hexa = uuid.slice(1).join('');
      for (let i = 0; i < 32; i += 2) out.push(parseInt(hexa.slice(i, i + 2), 16));
    } else if (v4) {
      out.push(TYPE_IPV4, ...v4);
    } else if (v6) {
      out.push(TYPE_IPV6, ...v6);
    } else {
      const nom = ascii(c.adresse);
      if (nom.length > MAX_NOM) throw new Error(`nom d’hôte trop long : ${c.adresse}`);
      out.push(TYPE_NOM, nom.length, ...nom);
    }
    out.push(c.port >> 8, c.port & 0xff);
  }
  return new Uint8Array(out);
}

/**
 * Octets → appairage. Tout est vérifié : ces octets viennent d'une caméra ou d'un collage, donc
 * d'un parfait inconnu. Un tampon tronqué, une version inconnue ou une longueur absurde lève.
 */
export function decompacter(octets: Uint8Array): Appairage {
  let i = 0;
  const prendre = (n: number, quoi: string) => {
    if (i + n > octets.length) throw new Error(`appairage tronqué (${quoi})`);
    const t = octets.subarray(i, i + n);
    i += n;
    return t;
  };

  const tete = prendre(1, 'entête')[0];
  const version = tete >> 4;
  if (version !== VERSION_FORMAT) {
    throw new Error(`appairage de version ${version}, ${VERSION_FORMAT} attendue — mettez les deux appareils à jour`);
  }
  const bits = tete & 0x0f;
  if (bits > 1) throw new Error('rôle inconnu');
  const role: Role = bits === 0 ? 'offre' : 'reponse';

  const empreinte = new Uint8Array(prendre(32, 'empreinte'));
  const texte = (quoi: string) => {
    const n = prendre(1, `longueur ${quoi}`)[0];
    if (!n) throw new Error(`${quoi} vide`);
    return String.fromCharCode(...prendre(n, quoi));
  };
  const ufrag = texte('ufrag');
  const pwd = texte('pwd');

  const nb = prendre(1, 'nombre de candidats')[0];
  if (nb > MAX_CANDIDATS) throw new Error(`${nb} candidats, ${MAX_CANDIDATS} au plus`);
  const candidats: Candidat[] = [];
  for (let k = 0; k < nb; k++) {
    const type = prendre(1, 'type de candidat')[0];
    let adresse: string;
    if (type === TYPE_IPV4) {
      adresse = [...prendre(4, 'IPv4')].join('.');
    } else if (type === TYPE_IPV6) {
      const o = prendre(16, 'IPv6');
      const g: string[] = [];
      for (let j = 0; j < 16; j += 2) g.push(((o[j] << 8) | o[j + 1]).toString(16));
      adresse = g.join(':');
    } else if (type === TYPE_UUID_LOCAL) {
      const h = [...prendre(16, 'UUID mDNS')].map(o => o.toString(16).padStart(2, '0')).join('');
      adresse = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}.local`;
    } else if (type === TYPE_NOM) {
      const n = prendre(1, 'longueur du nom')[0];
      if (!n || n > MAX_NOM) throw new Error('nom d’hôte de longueur impossible');
      adresse = String.fromCharCode(...prendre(n, 'nom d’hôte'));
      if (!/^[A-Za-z0-9.\-]+$/.test(adresse)) throw new Error('nom d’hôte interdit');
    } else {
      throw new Error(`type de candidat inconnu : ${type}`);
    }
    const o = prendre(2, 'port');
    const port = (o[0] << 8) | o[1];
    if (!port) throw new Error('port nul');
    candidats.push({ adresse, port });
  }
  if (i !== octets.length) throw new Error(`${octets.length - i} octets en trop`);
  return { role, empreinte, ufrag, pwd, candidats };
}

// ------------------------------------------------------------------ Reconstruction du SDP

const GABARIT = [
  'v=0',
  'o=- 0 2 IN IP4 127.0.0.1',
  's=-',
  't=0 0',
  'a=group:BUNDLE 0',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
  'c=IN IP4 0.0.0.0',
  'a=mid:0',
  'a=sctp-port:5000',
  'a=max-message-size:65536',
];

/**
 * Appairage → SDP complet, prêt pour `setRemoteDescription`.
 *
 * `a=setup` se déduit du rôle (`actpass` pour une offre, `active` pour une réponse) et la priorité
 * des candidats est recalculée en les classant dans l'ordre reçu : ces valeurs n'ont pas à voyager.
 */
export function versSdp(a: Appairage): string {
  const hexa = [...a.empreinte].map(o => o.toString(16).toUpperCase().padStart(2, '0')).join(':');
  const lignes = [...GABARIT];
  a.candidats.forEach((c, k) => {
    // 126 << 24 (type host) + préférence locale décroissante + (256 - composant).
    const priorite = 2113929216 + Math.max(0, 30 - k) * 256 + 255;
    lignes.push(`a=candidate:${k + 1} 1 udp ${priorite} ${c.adresse} ${c.port} typ host generation 0`);
  });
  lignes.push(
    `a=ice-ufrag:${a.ufrag}`,
    `a=ice-pwd:${a.pwd}`,
    `a=fingerprint:sha-256 ${hexa}`,
    `a=setup:${a.role === 'offre' ? 'actpass' : 'active'}`,
  );
  return lignes.join('\r\n') + '\r\n';
}

/** Raccourcis : SDP → octets, et octets → SDP. */
export const compacterSdp = (sdp: string, role: Role) => compacter(lireSdp(sdp, role));
export const etendreSdp = (octets: Uint8Array) => {
  const a = decompacter(octets);
  return { description: { type: a.role === 'offre' ? 'offer' as const : 'answer' as const, sdp: versSdp(a) }, appairage: a };
};
