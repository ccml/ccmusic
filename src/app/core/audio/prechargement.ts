import {
  EnvironmentProviders,
  PLATFORM_ID,
  inject,
  provideEnvironmentInitializer,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { PianoAudioService } from './piano-audio.service';

/**
 * À l'entrée d'une section qui joue au piano (théorie, partition), télécharge les échantillons
 * du piano quand le navigateur a du temps : la première note jouée doit déjà être au piano,
 * pas au synthétiseur de repli. Les autres sections ne paient pas ce téléchargement.
 */
export function providePrechargementPiano(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const audio = inject(PianoAudioService);
    if (audio.sonorite() !== 'piano') return;
    const lancer = () => audio.precharger();
    const w = window as Window & {
      requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number;
    };
    if (w.requestIdleCallback) w.requestIdleCallback(lancer, { timeout: 2000 });
    else setTimeout(lancer, 500);
  });
}
