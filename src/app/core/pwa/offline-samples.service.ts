import { DestroyRef, Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { SwUpdate } from '@angular/service-worker';
import { NgswManifest, sampleUrls, samplesKey } from './offline-samples';

const KEY = 'ccmusic.pwa.echantillons';
/** Téléchargements en parallèle : assez pour aller vite, sans saturer une connexion modeste. */
const PARALLEL = 4;
/** Durée d'affichage du message de fin (ms). */
const DONE_DELAY = 4000;

export type SamplesStatus =
  | { readonly state: 'loading'; readonly done: number; readonly total: number }
  | { readonly state: 'done' }
  | { readonly state: 'failed' };

/**
 * Site installé en application : tous les échantillons d'instruments (~23 Mo) sont téléchargés
 * une fois, pour que piano, guitare, clavecin… jouent hors ligne. Dans un simple onglet, ils
 * restent chargés à la demande (groupe `samples`, installMode lazy, de ngsw-config.json).
 *
 * Le service worker met en cache ce que la page télécharge : il suffit donc de demander chaque
 * fichier. Lancé à l'installation (`appinstalled`, navigateurs Chromium) et à chaque ouverture
 * de l'application installée (seul repère sur iOS) ; ne refait rien tant que les échantillons
 * n'ont pas changé (empreinte du manifeste gardée dans localStorage).
 */
@Injectable({ providedIn: 'root' })
export class OfflineSamplesService {
  private readonly _status = signal<SamplesStatus | null>(null);
  /** Où en est le préchargement (null : rien à montrer). */
  readonly status = this._status.asReadonly();
  private running = false;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID)) || !inject(SwUpdate).isEnabled) return;
    const onInstalled = () => void this.start();
    window.addEventListener('appinstalled', onInstalled);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('appinstalled', onInstalled);
      if (this.hideTimer) clearTimeout(this.hideTimer);
    });
    if (installed()) void this.start();
  }

  /** Télécharge les échantillons qui manquent au cache du service worker. */
  async start(): Promise<void> {
    if (this.running || !navigator.onLine) return;
    this.running = true;
    try {
      await controlled();
      const response = await fetch('ngsw.json', { cache: 'no-store' });
      if (!response.ok) return;
      const manifest = (await response.json()) as NgswManifest;
      const key = samplesKey(manifest);
      if (read() === key) return;
      const urls = sampleUrls(manifest);
      if (!urls.length) return;
      // Données gardées même si l'appareil manque de place (accordé d'office à une appli installée).
      void navigator.storage?.persist?.().catch(() => false);

      let done = 0;
      let failed = 0;
      this._status.set({ state: 'loading', done, total: urls.length });
      const queue = [...urls];
      const worker = async () => {
        for (let url = queue.shift(); url; url = queue.shift()) {
          try {
            const r = await fetch(url.replace(/^\//, ''));
            // Lire le corps : le service worker ne garde la réponse qu'une fois reçue en entier.
            if (r.ok) await r.arrayBuffer();
            else failed++;
          } catch {
            failed++;
          }
          this._status.set({ state: 'loading', done: ++done, total: urls.length });
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, worker));

      if (failed) {
        // Nouvel essai à la prochaine ouverture : l'empreinte n'est pas retenue.
        this.show({ state: 'failed' });
      } else {
        write(key);
        this.show({ state: 'done' });
      }
    } catch (e) {
      console.warn('[PWA] préchargement des échantillons impossible', e);
      this.show({ state: 'failed' });
    } finally {
      this.running = false;
    }
  }

  private show(status: SamplesStatus): void {
    this._status.set(status);
    if (this.hideTimer) clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => this._status.set(null), DONE_DELAY);
  }
}

/** Lancé comme application installée (fenêtre à part, ou écran d'accueil iOS). */
function installed(): boolean {
  return (
    matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: window-controls-overlay)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Attend que le service worker contrôle la page : sans lui, rien ne serait mis en cache. */
async function controlled(): Promise<void> {
  await navigator.serviceWorker.ready;
  if (navigator.serviceWorker.controller) return;
  await new Promise<void>((resolve) =>
    navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }),
  );
}

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function write(key: string): void {
  try {
    localStorage.setItem(KEY, key);
  } catch {
    /* stockage refusé : on recommencera à la prochaine ouverture (rapide, tout est en cache) */
  }
}
