import { Injectable, inject, signal } from '@angular/core';
import { LanguageService } from '../../../../core/i18n/language.service';
import { Message, message } from '../../../../core/i18n/message';
import { injectTranslate } from '../../../../core/i18n/translate';
import { NoteAnalysis } from '../dsp/analyze-note';
import { noteName } from '../dsp/waveform';
import { TimbreStore } from '../storage/timbre-store.service';
import { AnalysisRequest } from './analysis.worker';
import {
  SoundSource,
  failureMessage,
  nameFromFile,
  noReleaseMessage,
  toMono,
  toTimbre,
} from './imported-timbre';

const SAMPLE_RATE = 48000;
/** Une note tient largement dedans ; au-delà, le décodage sature la mémoire. */
const MAX_BYTES = 30 * 1024 * 1024;

export interface ImportStatus {
  readonly kind: 'working' | 'done' | 'error';
  /** Clé de traduction ou message. */
  readonly text: string | Message;
}

/** Fichier audio ou enregistrement -> timbre. Tout se passe dans le navigateur. */
@Injectable({ providedIn: 'root' })
export class ImportService {
  private readonly store = inject(TimbreStore);
  private readonly language = inject(LanguageService);
  private readonly t = injectTranslate();
  private readonly _status = signal<ImportStatus | undefined>(undefined);
  readonly status = this._status.asReadonly();

  readonly busy = () => this._status()?.kind === 'working';

  dismiss(): void {
    this._status.set(undefined);
  }

  /** Affiche un échec survenu avant l'analyse (micro refusé…) : clé ou message. */
  fail(text: string | Message): void {
    this._status.set({ kind: 'error', text });
  }

  async importFile(file: File): Promise<void> {
    if (this.busy()) {
      return;
    }
    if (file.size > MAX_BYTES) {
      this.fail('timbre.import.tropGros');
      return;
    }
    const name = nameFromFile(file.name, this.t('timbre.import.sonImporte'));
    this._status.set({ kind: 'working', text: message('timbre.import.analyseFichier', { name }) });

    let samples: Float32Array;
    try {
      // Contexte hors ligne : décode sans démarrer le son.
      const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
      const buffer = await context.decodeAudioData(await file.arrayBuffer());
      samples = toMono(
        Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)),
      );
    } catch (error) {
      console.warn('Décodage audio impossible', error);
      this.fail('timbre.import.illisible');
      return;
    }
    await this.analyze(name, 'file', samples, SAMPLE_RATE);
  }

  /** Analyse une note enregistrée au micro. */
  async importRecording(name: string, samples: Float32Array, sampleRate: number): Promise<void> {
    if (this.busy()) {
      return;
    }
    this._status.set({ kind: 'working', text: 'timbre.import.analyseEnregistrement' });
    await this.analyze(name, 'microphone', samples, sampleRate);
  }

  private async analyze(
    name: string,
    source: SoundSource,
    samples: Float32Array,
    sampleRate: number,
  ): Promise<void> {
    let analysis: NoteAnalysis;
    try {
      analysis = await analyzeInWorker({ samples, sampleRate });
    } catch (error) {
      console.error('Analyse impossible', error);
      this.fail('timbre.import.analyseEchec');
      return;
    }
    if (!analysis.ok) {
      this.fail(failureMessage(source, analysis.reason));
      return;
    }
    this.store.loadImported(toTimbre(name, analysis), {
      samples: samples.slice(analysis.start, analysis.end),
      sampleRate,
      frequency: analysis.frequency,
      held: analysis.held,
    });
    this._status.set({
      kind: 'done',
      text: message('timbre.import.reussi', {
        name,
        note: noteName(analysis.frequency, this.language.current()),
        frequency: Math.round(analysis.frequency),
        count: analysis.partials.length,
        release: analysis.releaseMeasured ? '' : message(noReleaseMessage(source)),
      }),
    });
  }
}

function analyzeInWorker(request: AnalysisRequest): Promise<NoteAnalysis> {
  const worker = new Worker(new URL('./analysis.worker', import.meta.url), { type: 'module' });
  return new Promise<NoteAnalysis>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<NoteAnalysis>) => resolve(data);
    worker.onerror = (event) => reject(new Error(event.message || 'Worker indisponible'));
    // Copié et non transféré : le son sert encore à la comparaison.
    worker.postMessage(request);
  }).finally(() => worker.terminate());
}
