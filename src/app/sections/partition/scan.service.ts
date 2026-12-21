import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

/**
 * Reconnaissance d'une photo de partition par le service `mypianotool-backend`
 * (Audiveris). Le service est facultatif : s'il ne répond pas, la page Partition
 * fonctionne comme avant, bouton « Scanner » désactivé.
 *
 * Un scan dure de une à plusieurs minutes — et autant de fois plus qu'il y a de
 * pages, un PDF étant analysé page par page puis réuni en une partition. On dépose l'image, on reçoit un
 * identifiant, puis on interroge l'état jusqu'à la fin. Le résultat est du
 * MusicXML, qui repart dans `musicxml.import.ts` comme un fichier ouvert à la
 * main : le backend ne connaît rien du modèle du site.
 */

/** Ce que la reconnaissance a trouvé, et ce dont elle n'est pas sûre. */
export interface RapportScan {
  parties: number;
  mesures: number;
  notes: number;
  accords: number;
  silences: number;
  liaisons: number;
  alterations: number;
  chiffrage: string | null;
  armure: number | null;
  /**
   * Mesures dont les durées ne tombent pas juste (numérotées à partir de 1).
   * Un moteur d'OMR ne donne pas de score de confiance ; une mesure fausse est
   * le meilleur indice disponible d'une mesure mal lue.
   */
  mesuresSuspectes: number[];
  mesuresSuspectesTotal: number;
  avertissements: string[];
}

export type EtatTravail = 'en_attente' | 'en_cours' | 'termine' | 'echoue';

export interface Travail {
  id: string;
  nomFichier: string;
  /**
   * Pages analysées : 1 pour une photo, le nombre de pages pour un PDF. Toutes
   * sont reconnues et réunies en une seule partition par le service.
   */
  pages: number;
  etat: EtatTravail;
  progression: number;
  etape: string;
  erreur: string | null;
  rapport: RapportScan | null;
  remarques: string[];
  musicxml: string | null;
  apercu: string | null;
  positionFile?: number | null;
}

interface Sante {
  etat: string;
  moteur: string;
  moteurPret: boolean;
}

/** Intervalle d'interrogation : assez court pour que la barre bouge, assez long pour ne rien saturer. */
const PERIODE_MS = 1500;
/** Garde-fou : au delà, on cesse d'interroger même si le serveur ne répond plus rien de concluant. */
const LIMITE_MS = 20 * 60 * 1000;

@Injectable({ providedIn: 'root' })
export class ScanService {

  private readonly http = inject(HttpClient);
  private readonly navigateur = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly base = (environment.apiBackend ?? '').replace(/\/$/, '');

  /** Travail en cours ou dernier terminé ; null quand il n'y en a pas. */
  readonly travail = signal<Travail | null>(null);
  /** null tant qu'on n'a pas interrogé le service ; sinon, s'il est utilisable. */
  readonly disponible = signal<boolean | null>(null);

  private annule = false;

  /**
   * Interroge `/api/sante`. Le résultat est mémorisé dans `disponible`, qui pilote
   * l'état du bouton. Réinterrogé à chaque ouverture de la fenêtre : le service
   * peut avoir été démarré entre-temps.
   */
  async verifier(): Promise<boolean> {
    if (!this.navigateur) return false;
    try {
      const sante = await firstValueFrom(
        this.http.get<Sante>(`${this.base}/api/sante`)
      );
      const pret = sante.etat === 'ok' && sante.moteurPret;
      this.disponible.set(pret);
      return pret;
    } catch {
      this.disponible.set(false);
      return false;
    }
  }

  /**
   * Envoie l'image et attend le MusicXML. Lève une erreur dont le message est
   * affichable tel quel : c'est le serveur qui explique pourquoi il a refusé.
   */
  async scanner(fichier: File): Promise<string> {
    if (!this.navigateur) throw new Error('indisponible');
    this.annule = false;

    const corps = new FormData();
    corps.append('image', fichier, fichier.name);

    let travail: Travail;
    try {
      travail = await firstValueFrom(
        this.http.post<Travail>(`${this.base}/api/scans`, corps)
      );
    } catch (erreur) {
      this.disponible.set(this.estReponse(erreur) ? true : false);
      throw new Error(this.message(erreur));
    }
    this.travail.set(travail);

    const limite = Date.now() + LIMITE_MS;
    while (travail.etat === 'en_attente' || travail.etat === 'en_cours') {
      if (this.annule) {
        this.oublier();
        throw new Error('annule');
      }
      if (Date.now() > limite) {
        throw new Error('partition.scan.tropLong');
      }
      await new Promise(r => setTimeout(r, PERIODE_MS));
      if (this.annule) continue;
      try {
        travail = await firstValueFrom(
          this.http.get<Travail>(`${this.base}/api/scans/${travail.id}`)
        );
        this.travail.set(travail);
      } catch (erreur) {
        throw new Error(this.message(erreur));
      }
    }

    if (travail.etat === 'echoue' || !travail.musicxml) {
      throw new Error(travail.erreur ?? 'partition.scan.echec');
    }

    return firstValueFrom(
      this.http.get(`${this.base}${travail.musicxml}`, { responseType: 'text' })
    );
  }

  /** Demande l'arrêt : la boucle s'arrête au prochain tour et le travail est effacé côté serveur. */
  annuler(): void {
    this.annule = true;
  }

  /** Adresse complète de l'image d'analyse (ce que le moteur a cru voir), ou null. */
  apercu(): string | null {
    const t = this.travail();
    return t?.apercu ? `${this.base}${t.apercu}` : null;
  }

  /** Oublie le scan courant et libère la place sur le serveur. */
  oublier(): void {
    const courant = this.travail();
    this.travail.set(null);
    if (courant && this.navigateur) {
      firstValueFrom(this.http.delete(`${this.base}/api/scans/${courant.id}`))
        .catch(() => { /* le serveur fait le ménage tout seul au bout d'une heure */ });
    }
  }

  /** Une réponse HTTP reçue signifie que le service est joignable, même si elle refuse. */
  private estReponse(erreur: unknown): boolean {
    return erreur instanceof HttpErrorResponse && erreur.status > 0;
  }

  /** Le message du serveur si on l'a, sinon de quoi comprendre ce qui s'est passé. */
  private message(erreur: unknown): string {
    if (erreur instanceof HttpErrorResponse) {
      const corps = erreur.error as { erreur?: string } | string | null;
      if (corps && typeof corps === 'object' && corps.erreur) return corps.erreur;
      if (erreur.status === 0) return 'injoignable';
      return `Le service a répondu ${erreur.status}.`;
    }
    return 'injoignable';
  }
}
