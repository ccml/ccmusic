import { Message, message } from '../../core/i18n/message';

/**
 * Messages du service OMR et du relais de partage. Le backend n'a pas changé : il
 * répond en français. On reconnaît ici ses messages pour les afficher dans la
 * langue du site ; un message inconnu reste tel quel (TypeScript pur).
 */
type Motif = readonly [RegExp, string, ...string[]];

const MOTIFS: readonly Motif[] = [
  // Envoi d'un scan
  [/^Fichier trop lourd : maximum ([\d.,]+) Mo\.$/, 'fichierTropLourd', 'max'],
  [/^Corps de requête invalide/, 'requeteInvalide'],
  [/^Champ « image » manquant\.$/, 'imageManquante'],
  [/^Fichier vide\.$/, 'fichierVide'],
  [/^Scan inconnu ou expiré\.$/, 'scanInconnu'],
  [/^Aucun MusicXML pour ce scan\.$/, 'aucunMusicXml'],
  [/^Aucun aperçu pour ce scan\.$/, 'aucunApercu'],
  [/^(\d+) scans déjà en file/, 'fileSaturee', 'n'],
  [/^Limite de (\d+) scans par heure atteinte\.$/, 'limiteScans', 'n'],
  // Image ou PDF
  [/^PDF illisible, protégé ou tronqué\.$/, 'pdfIllisible'],
  [/^PDF illisible ou protégé\.$/, 'pdfIllisible'],
  [/^PDF vide\.$/, 'pdfVide'],
  [/^Ce fichier est un PDF et le serveur n'a pas pypdfium2/, 'pdfNonSupporte'],
  [/^Ce PDF a (\d+) pages et le service en accepte (\d+) au plus/, 'pdfTropDePages', 'pages', 'max'],
  [/^Fichier illisible comme image\. Le serveur ne sait pas lire le HEIC/, 'imageHeic'],
  [/^Fichier illisible comme image\.$/, 'imageIllisible'],
  [/^Image trop petite \((\d+)×(\d+)\)/, 'imageTropPetite', 'largeur', 'hauteur'],
  [/^Page de PDF trop petite \((\d+)×(\d+) px/, 'imageTropPetite', 'largeur', 'hauteur'],
  // Moteur de reconnaissance
  [/^Aucune portée n'a été trouvée sur l'image\./, 'aucunePortee'],
  [/^Audiveris n'a pas réussi à mesurer les portées/, 'porteesFloues'],
  [/^Audiveris a manqué de mémoire\./, 'memoire'],
  [/^Audiveris n'a pas trouvé les données de l'OCR/, 'moteurConfiguration'],
  [/^(Audiveris|oemer) n'est pas installé/, 'moteurConfiguration'],
  [/^Les modèles d'oemer sont absents\./, 'moteurConfiguration'],
  [/^oemer ne lit pas les PDF\./, 'pdfMoteur'],
  [/^(Audiveris|Le moteur) ne s'est pas terminé\.$/, 'moteurInacheve'],
  [/^Reconnaissance interrompue après (\d+) s\.$/, 'interrompue', 's'],
  [/^Audiveris n'a produit aucun MusicXML \(code ([^)]*)\) : (.*)$/s, 'moteurEchec', 'code', 'detail'],
  [/^oemer a échoué \(code ([^)]*)\) : (.*)$/s, 'moteurEchec', 'code', 'detail'],
  [/^Le moteur s'est terminé sans écrire de MusicXML\.(.*)$/s, 'sansMusicXml', 'detail'],
  [/^Archive \.mxl sans MusicXML\.$/, 'mxlSansMusicXml'],
  [/^Erreur interne : (.*)$/s, 'erreurInterne', 'detail'],
  // Relais de partage
  [/^Partition trop volumineuse : maximum ([\d.,]+) Mo\.$/, 'partitionTropVolumineuse', 'max'],
  [/^Aucune partition sous ce code\./, 'aucunePartitionCode'],
  [/^Dépôt inconnu ou oublié\.$/, 'depotInconnu'],
  [/^Dépôt vide\.$/, 'depotVide'],
  [/^Le code doit être composé de quatre chiffres\.$/, 'codeQuatreChiffres'],
  [/^Ce code est déjà pris/, 'codePris'],
  [/^Le relais est désactivé sur ce service\.$/, 'relaisInactif'],
  [/^Trop de partages en cours/, 'relaisSature'],
  [/^Limite de (\d+) partages par heure atteinte\.$/, 'limitePartages', 'n'],
  [/^Trop de codes erronés/, 'tropDeCodes'],
  // Composé côté client quand la réponse n'a pas de message
  [/^Le service a répondu (\d+)\.$/, 'statut', 'status'],
];

/** Message du serveur -> message traduisible ; inconnu, il est rendu tel quel. */
export function messageServeur(texte: string): Message | string {
  for (const [motif, cle, ...noms] of MOTIFS) {
    const trouve = texte.trim().match(motif);
    if (trouve) {
      const params = Object.fromEntries(noms.map((nom, i) => [nom, trouve[i + 1]?.trim() ?? '']));
      return message(`partition.serveur.${cle}`, params);
    }
  }
  return texte;
}
