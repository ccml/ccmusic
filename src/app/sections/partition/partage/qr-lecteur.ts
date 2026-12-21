/**
 * Lecture d'un QR code par la caméra, sans dépendance : `BarcodeDetector` du navigateur.
 *
 * Chrome le fournit sur macOS et sur Android (il s'appuie sur le détecteur du système).
 * **Il n'est pas universel** — Chrome sous Linux et Windows ne l'a pas, Safari l'a derrière un
 * drapeau et cassé depuis iOS 18 — d'où `disponible()` : quand il manque, l'interface ne propose
 * pas le scan et bascule sur le collage du code, qui marche partout.
 *
 * Le scan tourne image par image : une caméra donne une trentaine d'images par seconde, et une
 * seule lecture réussie suffit. Inutile donc de s'acharner sur une image ratée.
 */

/** Ce que le navigateur expose, typé à la main : `BarcodeDetector` n'est pas dans les types du DOM. */
interface DetecteurCode {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
interface FabriqueDetecteur {
  new(options?: { formats?: string[] }): DetecteurCode;
  getSupportedFormats(): Promise<string[]>;
}

const fabrique = (): FabriqueDetecteur | null =>
  (globalThis as { BarcodeDetector?: FabriqueDetecteur }).BarcodeDetector ?? null;

/**
 * Pourquoi le scan est possible — ou non. Le motif compte : « contexte non sûr » se corrige en
 * servant la page en HTTPS, « non pris en charge » non. Les deux mènent au collage du code, mais
 * l'utilisateur doit savoir lequel des deux il a sous les yeux, sinon il cherche une caméra cassée.
 */
/** Message (clé de traduction) d'un scan arrêté par l'utilisateur : ce n'est pas un échec. */
export const SCAN_INTERROMPU = 'partition.partage.erreurs.scanInterrompu';

export type EtatScan = 'ok' | 'contexte-non-sur' | 'non-pris-en-charge';

export async function etatScan(): Promise<EtatScan> {
  // Caméra et détecteur de codes exigent tous deux un contexte sûr : HTTPS, ou localhost.
  // `ng serve` ouvert sur http://192.168.x.x depuis un téléphone n'en est pas un.
  if (typeof window !== 'undefined' && !window.isSecureContext) return 'contexte-non-sur';
  if (!navigator.mediaDevices?.getUserMedia) return 'contexte-non-sur';

  const f = fabrique();
  if (!f) return 'non-pris-en-charge';
  try {
    return (await f.getSupportedFormats()).includes('qr_code') ? 'ok' : 'non-pris-en-charge';
  } catch {
    return 'non-pris-en-charge';
  }
}

export interface Scanner {
  /** Le flux à brancher sur un `<video>` pour que l'utilisateur vise. */
  readonly flux: MediaStream;
  /** Tenu dès qu'un QR est lu ; rejeté si le scan est arrêté ou si la caméra tombe. */
  readonly lu: Promise<string>;
  /** Arrête le scan et relâche la caméra. Appelable deux fois sans dommage. */
  arreter(): void;
}

/**
 * Ouvre la caméra arrière et cherche un QR dans chaque image jusqu'à en trouver un.
 *
 * `accepter` filtre ce qui est lu : la caméra peut tomber sur un code qui n'est pas le nôtre
 * (une étiquette, un autre écran), et il vaut mieux l'ignorer et continuer que de le passer à
 * l'appairage pour qu'il échoue.
 */
export async function scanner(accepter: (texte: string) => boolean = () => true): Promise<Scanner> {
  const f = fabrique();
  if (!f) throw new Error('partition.partage.erreurs.qrNonSupporte');

  const flux = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
  });

  const video = document.createElement('video');
  video.srcObject = flux;
  video.playsInline = true;
  video.muted = true;

  let arrete = false;
  let tenir: (t: string) => void;
  let rejeter: (e: Error) => void;
  const lu = new Promise<string>((ok, non) => { tenir = ok; rejeter = non; });

  const arreter = () => {
    if (arrete) return;
    arrete = true;
    flux.getTracks().forEach(p => p.stop());
    video.srcObject = null;
    rejeter(new Error(SCAN_INTERROMPU));
  };

  // Si l'utilisateur coupe la caméra depuis le navigateur, le scan s'arrête au lieu de tourner à vide.
  flux.getVideoTracks().forEach(p => p.addEventListener('ended', arreter));

  try {
    await video.play();
  } catch {
    arreter();
    throw new Error('partition.partage.erreurs.camera');
  }

  const detecteur = new f({ formats: ['qr_code'] });
  const boucle = async () => {
    while (!arrete) {
      try {
        if (video.readyState >= 2) {
          for (const code of await detecteur.detect(video)) {
            if (accepter(code.rawValue)) {
              const texte = code.rawValue;
              flux.getTracks().forEach(p => p.stop());
              video.srcObject = null;
              arrete = true;
              tenir(texte);
              return;
            }
          }
        }
      } catch {
        // Une image illisible n'est pas une panne : la suivante arrive dans 33 ms.
      }
      await new Promise(ok => requestAnimationFrame(() => ok(null)));
    }
  };
  void boucle();

  return { flux, lu, arreter };
}
