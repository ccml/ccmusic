import { Partition, migrer, normaliser, partitionValide, sansSource } from '../partition.modele';

/**
 * Mise en forme d'une partition pour la transmettre, et relecture de ce qui arrive.
 *
 * Deux chemins s'en servent, et c'est tout l'intérêt de ce module :
 *
 * - le **canal direct** (`RTCDataChannel`, appairé au QR code) : `envoyer` / `recevoir` ;
 * - le **relais** (`relais.service.ts`, qui passe par le backend) : `encadrer` / `decadrer`.
 *
 * Le second est arrivé après le premier, et la tentation était d'écrire son propre format. Ce
 * serait une deuxième chaîne de validation à tenir à jour — or c'est *exactement* la pièce qu'il ne
 * faut pas dupliquer : elle décide si l'on ouvre dans la page un objet venu d'ailleurs. Les deux
 * chemins partagent donc `preparerCharge` et `relireCharge`, et ne diffèrent que par la façon dont
 * les octets voyagent.
 *
 * Ce que le module apporte :
 *
 * - la **compression** (`deflate-raw`), qui fait l'essentiel du gain : le JSON d'une partition est
 *   très répétitif ;
 * - la **vérification** : condensat SHA-256 annoncé dans l'entête et recalculé à l'arrivée, puis
 *   la validation du modèle. Ce qui arrive vient d'ailleurs, donc n'est pas pris pour acquis :
 *   `migrer` → `partitionValide` → `normaliser`, exactement comme une relecture d'IndexedDB ;
 * - pour le canal seul, le **découpage** en tronçons de 16 Kio — la limite d'interopérabilité sûre
 *   pour SCTP — et la **contre-pression** : pousser quelques centaines de kilo-octets d'un coup
 *   fait fermer le canal par Chrome.
 *
 * Le canal est **ordonné et fiable** par défaut : il n'y a donc ni numéro de séquence ni
 * retransmission à écrire.
 */

/** Taille d'un tronçon. 16 Kio : la valeur sûre tous navigateurs confondus. */
export const TRONCON = 16 * 1024;

/** Au-delà, on refuse : une partition du modèle (400 mesures au plus) est très loin de là. */
export const MAX_OCTETS = 8 * 1024 * 1024;

/** Seuil de reprise d'envoi. */
const SEUIL_TAMPON = 256 * 1024;

export const VERSION_PROTOCOLE = 1;

/** Ce que l'entête annonce avant les tronçons. */
export interface Entete {
  v: number;
  type: 'partition';
  nom: string;
  /** Version du modèle de partition de l'émetteur. */
  modele: number;
  /** Taille, après compression s'il y en a. */
  octets: number;
  /** SHA-256 du JSON **non compressé**, en hexadécimal. */
  sha256: string;
  comprime: boolean;
}

export interface Accuse {
  v: number;
  type: 'recu';
  ok: boolean;
  raison?: string;
}

/**
 * Le peu qu'on demande au canal. `RTCDataChannel` le satisfait telle quelle ; les tests fournissent
 * deux faux canaux branchés l'un sur l'autre, ce qui permet d'éprouver le protocole sans réseau.
 */
export interface Canal {
  readyState: string;
  bufferedAmount: number;
  bufferedAmountLowThreshold: number;
  send(donnee: string | ArrayBuffer): void;
  addEventListener(type: string, ecouteur: (ev: any) => void, options?: any): void;
  removeEventListener(type: string, ecouteur: (ev: any) => void): void;
}

export interface Avancement {
  /** Octets traités et total annoncé. */
  fait: number;
  total: number;
}

// ------------------------------------------------------------------ Outils

const sha256 = async (octets: Uint8Array): Promise<string> =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', octets as BufferSource))]
    .map(o => o.toString(16).padStart(2, '0')).join('');

/** `deflate-raw` existe partout depuis 2023, mais on ne le suppose pas : l'entête dit ce qui a servi. */
const compressionDisponible = () => typeof CompressionStream !== 'undefined';

async function parFlux(octets: Uint8Array, flux: ReadableWritablePair<Uint8Array, Uint8Array>): Promise<Uint8Array> {
  const lu = new Blob([octets as BlobPart]).stream().pipeThrough(flux);
  return new Uint8Array(await new Response(lu).arrayBuffer());
}

const comprimer = (o: Uint8Array) => parFlux(o, new CompressionStream('deflate-raw') as any);
const decomprimer = (o: Uint8Array) => parFlux(o, new DecompressionStream('deflate-raw') as any);

// ------------------------------------------------- Charge : préparer, relire

/** Une partition prête à partir : l'entête qui l'annonce, et les octets. */
export interface Charge {
  entete: Entete;
  charge: Uint8Array;
}

/** Comprime, condense et annonce. Commun au canal direct et au relais. */
export async function preparerCharge(partition: Partition): Promise<Charge> {
  // Sans son fichier d'origine : il ne sert qu'à l'appareil qui l'a importé, et il
  // pèse souvent plus que la partition elle-même (`sansSource`).
  const brut = new TextEncoder().encode(JSON.stringify(sansSource(partition)));
  const condensat = await sha256(brut);
  const comprime = compressionDisponible();
  const charge = comprime ? await comprimer(brut) : brut;
  if (charge.length > MAX_OCTETS) throw new Error('partition.partage.erreurs.tropVolumineuse');

  return {
    entete: {
      v: VERSION_PROTOCOLE,
      type: 'partition',
      nom: partition.titre.slice(0, 120),
      modele: partition.version,
      octets: charge.length,
      sha256: condensat,
      comprime,
    },
    charge,
  };
}

/**
 * Contrôle une entête annoncée par un autre appareil, **avant** d'allouer quoi que ce soit d'après
 * ce qu'elle dit. Lève avec un message affichable tel quel.
 */
export function verifierEntete(entete: Entete | null | undefined): Entete {
  if (entete?.v !== VERSION_PROTOCOLE) {
    throw new Error('partition.partage.erreurs.versionPartage');
  }
  if (entete.type !== 'partition') throw new Error('partition.partage.erreurs.typeInattendu');
  if (!Number.isInteger(entete.octets) || entete.octets <= 0 || entete.octets > MAX_OCTETS) {
    throw new Error('partition.partage.erreurs.tailleImpossible');
  }
  if (typeof entete.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(entete.sha256)) {
    throw new Error('partition.partage.erreurs.condensatInvalide');
  }
  if (entete.comprime && typeof DecompressionStream === 'undefined') {
    throw new Error('partition.partage.erreurs.decompressionNavigateur');
  }
  return entete;
}

/**
 * Décomprime, vérifie le condensat, puis fait passer l'objet par la chaîne du modèle. **C'est la
 * seule porte d'entrée d'une partition venue d'ailleurs**, et les deux chemins l'empruntent.
 */
export async function relireCharge(entete: Entete, charge: Uint8Array): Promise<Partition> {
  if (charge.length !== entete.octets) throw new Error('partition.partage.erreurs.tailleDifferente');

  let brut: Uint8Array;
  try {
    brut = entete.comprime ? await decomprimer(charge) : charge;
  } catch {
    throw new Error('partition.partage.erreurs.decompressionEchouee');
  }

  if (await sha256(brut) !== entete.sha256) {
    throw new Error('partition.partage.erreurs.nonConforme');
  }

  let objet: unknown;
  try { objet = JSON.parse(new TextDecoder().decode(brut)); } catch { throw new Error('partition.partage.erreurs.partitionIllisible'); }

  const migre = migrer(objet);
  if (!partitionValide(migre)) {
    throw new Error(entete.modele > 2
      ? 'partition.partage.erreurs.versionRecente'
      : 'partition.partage.erreurs.partitionInvalide');
  }
  return normaliser(migre);
}

// -------------------------------------------- Cadre, pour le relais HTTP

/**
 * Le relais transporte **un seul corps d'octets**, là où le canal envoie l'entête puis les
 * tronçons. On encadre donc les deux dans un même tampon :
 *
 * ```
 * [4 octets, gros-boutien : longueur de l'entête][entête JSON en UTF-8][charge]
 * ```
 *
 * Pas de multipart, pas de base64 : le corps reste binaire et de la taille exacte de la charge,
 * plus l'entête. Le backend n'y comprend rien et n'a pas à y comprendre quelque chose — il relaie
 * des octets opaques.
 */
const CADRE_ENTETE_MAX = 64 * 1024;

export function encadrer({ entete, charge }: Charge): Uint8Array {
  const tete = new TextEncoder().encode(JSON.stringify(entete));
  if (tete.length > CADRE_ENTETE_MAX) throw new Error('partition.partage.erreurs.enteteLongue');
  const sortie = new Uint8Array(4 + tete.length + charge.length);
  new DataView(sortie.buffer).setUint32(0, tete.length, false);
  sortie.set(tete, 4);
  sortie.set(charge, 4 + tete.length);
  return sortie;
}

/**
 * L'inverse, sur des octets **non fiables** : tout est contrôlé avant d'être cru, et notamment la
 * longueur annoncée de l'entête, qui sert à découper le tampon.
 */
export function decadrer(octets: Uint8Array): Charge {
  if (octets.length < 5) throw new Error('partition.partage.erreurs.incompletes');
  const longueur = new DataView(octets.buffer, octets.byteOffset, octets.byteLength).getUint32(0, false);
  if (longueur === 0 || longueur > CADRE_ENTETE_MAX || 4 + longueur > octets.length) {
    throw new Error('partition.partage.erreurs.illisibles');
  }

  let entete: Entete;
  try {
    entete = JSON.parse(new TextDecoder().decode(octets.subarray(4, 4 + longueur))) as Entete;
  } catch {
    throw new Error('partition.partage.erreurs.enteteIllisible');
  }

  return { entete: verifierEntete(entete), charge: octets.subarray(4 + longueur) };
}

// ------------------------------------------------------------------ Canal

/** Attend que le tampon d'envoi se vide avant de pousser le tronçon suivant. */
function attendreTampon(canal: Canal): Promise<void> {
  if (canal.bufferedAmount <= SEUIL_TAMPON) return Promise.resolve();
  return new Promise((ok, non) => {
    canal.bufferedAmountLowThreshold = SEUIL_TAMPON;
    const bas = () => { canal.removeEventListener('bufferedamountlow', bas); ok(); };
    const ferme = () => { canal.removeEventListener('close', ferme); non(new Error('partition.partage.erreurs.canalFermeEnvoi')); };
    canal.addEventListener('bufferedamountlow', bas);
    canal.addEventListener('close', ferme, { once: true });
  });
}

/** Attend un message du canal, avec un délai. */
function attendreMessage(canal: Canal, delaiMs: number): Promise<string | ArrayBuffer> {
  return new Promise((ok, non) => {
    const limite = setTimeout(() => { nettoyer(); non(new Error('partition.partage.erreurs.plusDeReponse')); }, delaiMs);
    const surMessage = (ev: MessageEvent) => { nettoyer(); ok(ev.data); };
    const surFermeture = () => { nettoyer(); non(new Error('partition.partage.erreurs.canalFerme')); };
    const nettoyer = () => {
      clearTimeout(limite);
      canal.removeEventListener('message', surMessage as any);
      canal.removeEventListener('close', surFermeture);
    };
    canal.addEventListener('message', surMessage as any);
    canal.addEventListener('close', surFermeture);
  });
}

// ------------------------------------------------------------------ Envoi

/**
 * Envoie une partition et attend l'accusé. Lève si l'autre appareil refuse — son motif est le
 * message de l'erreur, donc affichable tel quel.
 */
export async function envoyer(
  canal: Canal,
  partition: Partition,
  options: { troncon?: number; surAvancement?: (a: Avancement) => void; delaiAccuseMs?: number } = {},
): Promise<void> {
  if (canal.readyState !== 'open') throw new Error('canal non ouvert');
  const taille = options.troncon ?? TRONCON;

  const { entete, charge } = await preparerCharge(partition);
  canal.send(JSON.stringify(entete));

  for (let i = 0; i < charge.length; i += taille) {
    await attendreTampon(canal);
    if (canal.readyState !== 'open') throw new Error('partition.partage.erreurs.canalFermeEnvoi');
    // `slice` et non `subarray` : le tampon envoyé doit être détaché de la source.
    canal.send(charge.slice(i, Math.min(i + taille, charge.length)).buffer as ArrayBuffer);
    options.surAvancement?.({ fait: Math.min(i + taille, charge.length), total: charge.length });
  }

  const accuse = JSON.parse(await attendreMessage(canal, options.delaiAccuseMs ?? 30_000) as string) as Accuse;
  if (!accuse?.ok) throw new Error(accuse?.raison ?? 'partition.partage.erreurs.refusee');
}

// ------------------------------------------------------------------ Réception

/**
 * Attend une partition, la réassemble, la vérifie et la rend. Envoie l'accusé dans tous les cas —
 * y compris en cas de refus, pour que l'émetteur sache pourquoi au lieu d'attendre.
 */
export async function recevoir(
  canal: Canal,
  options: { surAvancement?: (a: Avancement) => void; delaiMs?: number } = {},
): Promise<Partition> {
  const delai = options.delaiMs ?? 60_000;
  try {
    const partition = await lire(canal, delai, options.surAvancement);
    canal.send(JSON.stringify({ v: VERSION_PROTOCOLE, type: 'recu', ok: true } satisfies Accuse));
    return partition;
  } catch (e) {
    const raison = (e as Error).message;
    try {
      canal.send(JSON.stringify({ v: VERSION_PROTOCOLE, type: 'recu', ok: false, raison } satisfies Accuse));
    } catch { /* canal déjà fermé : rien à dire à personne */ }
    throw e;
  }
}

async function lire(
  canal: Canal, delai: number, surAvancement?: (a: Avancement) => void,
): Promise<Partition> {
  const premier = await attendreMessage(canal, delai);
  if (typeof premier !== 'string') throw new Error('partition.partage.erreurs.enteteAttendue');

  let annonce: Entete;
  try { annonce = JSON.parse(premier) as Entete; } catch { throw new Error('partition.partage.erreurs.enteteIllisible'); }
  const entete = verifierEntete(annonce);

  const charge = new Uint8Array(entete.octets);
  let recu = 0;
  while (recu < entete.octets) {
    const bloc = await attendreMessage(canal, delai);
    if (typeof bloc === 'string') throw new Error('partition.partage.erreurs.tronconAttendu');
    const morceau = new Uint8Array(bloc);
    // Un émetteur abîmé pourrait envoyer plus que la taille annoncée : on refuse plutôt que d'écrire hors bornes.
    if (recu + morceau.length > entete.octets) throw new Error('partition.partage.erreurs.tropDeDonnees');
    charge.set(morceau, recu);
    recu += morceau.length;
    surAvancement?.({ fait: recu, total: entete.octets });
  }

  return relireCharge(entete, charge);
}
