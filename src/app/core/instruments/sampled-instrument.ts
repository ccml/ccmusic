import { signal } from '@angular/core';
import { Instrument, InstrumentState, NoteRequest, Voice } from './instrument';

/**
 * Instrument échantillonné : un dossier `echantillons.json` + fichiers audio (piano, guitare,
 * clavecin…), repris de `PianoAudioService` de MyPianoTool.
 */
export interface SampledBank {
  readonly id: string;
  /** Dossier servi, terminé par `/`. */
  readonly folder: string;
  /** Gain appliqué aux échantillons pour sonner aussi fort que le synthétiseur. */
  readonly level: number;
  /**
   * Temps d'étouffement quand la note se termine (secondes). Valeur de repli : si le manifeste
   * en déclare une (lue dans l'`ampeg_release` du SFZ), c'est elle qui s'applique.
   */
  readonly release: number;
  /** Écart entre les attaques d'un accord (guitare), 0 sinon. */
  readonly strum?: number;
}

interface Sample {
  /** Hauteur réellement enregistrée ; peut être fractionnaire si le SFZ corrige l'accord. */
  midi: number;
  buffer: AudioBuffer;
  /**
   * Boucle de l'échantillon, en **secondes** dans le tampon, pour les instruments à son tenu
   * (accordéon, orgue…) : la note sonne alors aussi longtemps qu'elle est écrite au lieu de
   * s'éteindre avec l'échantillon. Absente pour un instrument pincé ou frappé.
   *
   * En secondes et non en trames : `decodeAudioData` ramène le tampon à la fréquence du contexte
   * audio, et un décompte de trames fait à 44,1 kHz ne vaudrait plus rien à 48.
   */
  loop?: { debut: number; fin: number };
}

type Downloaded = { midi: number; donnees: ArrayBuffer; boucle?: { debut: number; fin: number } };

/**
 * Une note trop loin de l'échantillon le plus proche (au-delà de cet écart, en demi-tons) est
 * rapprochée d'octave en octave : ralenti trois fois, un échantillon n'a plus rien d'une guitare.
 * Ce qui reste hors de la tessiture, jusqu'à cet écart, est simplement transposé.
 */
const ECART_TRANSPOSITION = 7;
/**
 * Durée maximale d'une note tenue : l'échantillon de piano s'éteint de lui-même bien avant.
 * Une banque bouclée (accordéon, orgue) tiendrait indéfiniment : c'est cette borne qui l'arrête.
 */
const TENUE_ECHANTILLON = 20;
const MIME: Record<string, string> = {
  ogg: 'audio/ogg; codecs="vorbis"', m4a: 'audio/mp4; codecs="mp4a.40.2"', flac: 'audio/flac'
};

/**
 * Hauteur à demander aux échantillons pour `midi` : elle-même, sauf si elle tombe à plus
 * d'ECART_TRANSPOSITION demi-tons des échantillons [bas, haut] — elle est alors rapprochée
 * d'octave en octave (un Do 1 de piano sonne en Do 2 à la guitare).
 */
export function rapprocher(midi: number, bas: number, haut: number): number {
  let m = midi;
  while (m < bas - ECART_TRANSPOSITION) m += 12;
  while (m > haut + ECART_TRANSPOSITION) m -= 12;
  return m;
}

export class SampledInstrument implements Instrument {
  private readonly _state = signal<InstrumentState>('absent');
  readonly state = this._state.asReadonly();
  readonly holdLimit = TENUE_ECHANTILLON;
  private release: number;
  private octets: Promise<Downloaded[] | null> | null = null;
  private decoding: Promise<void> | null = null;
  /** Échantillons décodés, du plus grave au plus aigu. */
  private samples: Sample[] = [];

  /**
   * @param decodingContext contexte de repli pour décoder quand `OfflineAudioContext` manque.
   */
  constructor(
    private readonly bank: SampledBank,
    private readonly decodingContext: () => BaseAudioContext | null = () => null,
  ) {
    this.release = bank.release;
  }

  get id(): string {
    return this.bank.id;
  }

  get strum(): number {
    return this.bank.strum ?? 0;
  }

  /**
   * Télécharge et décode les échantillons, sans attendre le premier son : le décodage passe par
   * un OfflineAudioContext, qui ne joue rien et ne demande aucune autorisation.
   */
  load(): void {
    if (this.octets || typeof fetch === 'undefined') return;
    this._state.set('loading');
    this.octets = this.download();
    void this.decode();
  }

  ready(): Promise<void> {
    this.load();
    return this.decoding ?? Promise.resolve();
  }

  private async download(): Promise<Downloaded[] | null> {
    const b = this.bank;
    try {
      const r = await fetch(b.folder + 'echantillons.json');
      if (!r.ok) throw new Error(`manifeste ${r.status}`);
      const m = await r.json() as {
        formats: string[];
        relachement?: number;
        echantillons: { midi: number; nom: string; boucle?: { debut: number; fin: number } }[];
      };
      // L'`ampeg_release` du SFZ, quand la banque en déclare un : 0,13 s pour l'accordéon,
      // là où le piano met 0,35 s. Sinon la constante du code reste.
      if (Number.isFinite(m.relachement) && m.relachement! > 0) this.release = m.relachement!;
      const essai = typeof Audio === 'undefined' ? null : new Audio();
      const format = m.formats.find(f => !!essai?.canPlayType(MIME[f] ?? `audio/${f}`)) ?? m.formats[0];
      return await Promise.all(m.echantillons.map(async e => {
        const f = await fetch(`${b.folder}${encodeURIComponent(e.nom)}.${format}`);
        if (!f.ok) throw new Error(`${e.nom} ${f.status}`);
        return { midi: e.midi, donnees: await f.arrayBuffer(), boucle: e.boucle };
      }));
    } catch (e) {
      // Échantillons absents ou hors ligne : le lecteur prend un autre son.
      console.warn(`[Audio] ${b.id} échantillonné indisponible`, e);
      this._state.set('unavailable');
      return null;
    }
  }

  private decode(): Promise<void> {
    this.decoding ??= (async () => {
      const octets = await this.octets;
      if (!octets) return;
      // Un AudioBuffer n'appartient à aucun contexte : décodé hors ligne, il se joue ensuite partout.
      const Hors = typeof OfflineAudioContext === 'undefined' ? undefined : OfflineAudioContext;
      const ctx: BaseAudioContext | null = Hors ? new Hors(1, 1, 44100) : this.decodingContext();
      if (!ctx) {
        // Ni hors ligne ni contexte : on réessaiera au prochain `load`.
        this.decoding = null;
        return;
      }
      try {
        const decodes = await Promise.all(octets.map(async o => ({
          midi: o.midi, buffer: await ctx.decodeAudioData(o.donnees.slice(0)), loop: o.boucle
        })));
        this.samples = decodes.sort((x, y) => x.midi - y.midi);
        this._state.set('ready');
      } catch (e) {
        console.warn(`[Audio] décodage des échantillons (${this.bank.id}) impossible`, e);
        this._state.set('unavailable');
      }
    })();
    return this.decoding;
  }

  /**
   * Voix échantillonnée : l'échantillon le plus proche, transposé par sa vitesse de lecture
   * (au plus deux demi-tons au piano), tenu jusqu'à la fin de la note puis étouffé.
   *
   * Si l'échantillon déclare une boucle (instrument à son tenu), la source la rejoue sans fin : la
   * note dure alors ce qui est écrit, et non ce que dure l'échantillon. C'est `src.stop()`, toujours
   * programmé, qui l'arrête — sans lui la boucle tournerait indéfiniment.
   */
  play(ctx: AudioContext, out: AudioNode, note: NoteRequest, ended: () => void): Voice {
    const echs = this.samples;
    const relachement = this.release;
    const { start: debut, duration: duree, volume } = note;
    const cible = rapprocher(note.midi, echs[0].midi, echs[echs.length - 1].midi);
    const e = echs.reduce((x, y) => Math.abs(y.midi - cible) < Math.abs(x.midi - cible) ? y : x);
    const src = ctx.createBufferSource();
    src.buffer = e.buffer;
    src.playbackRate.value = Math.pow(2, (cible - e.midi) / 12);
    // Les bornes sont des positions dans le tampon : la vitesse de lecture ne les déplace pas, elle
    // ne change que la fréquence à laquelle on les parcourt.
    if (e.loop && e.loop.fin > e.loop.debut && e.loop.debut >= 0) {
      src.loop = true;
      src.loopStart = e.loop.debut;
      src.loopEnd = Math.min(e.loop.fin, e.buffer.duration);
    }

    const env = ctx.createGain();
    const fin = debut + duree;
    const niveau = volume * this.bank.level;
    env.gain.setValueAtTime(niveau, debut);
    env.gain.setValueAtTime(niveau, fin);
    env.gain.setTargetAtTime(0, fin, relachement / 4);
    src.connect(env).connect(out);
    src.start(debut);
    src.stop(fin + relachement);

    src.onended = () => {
      env.disconnect();
      ended();
    };
    return {
      cut: (t: number) => {
        env.gain.cancelScheduledValues(t);
        env.gain.setValueAtTime(Math.max(env.gain.value, 0.0001), t);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
        try { src.stop(t + 0.1); } catch { /* déjà arrêtée */ }
      },
      release: (t: number) => {
        env.gain.cancelScheduledValues(t);
        env.gain.setValueAtTime(Math.max(env.gain.value, 0.0001), t);
        env.gain.setTargetAtTime(0, t, relachement / 4);
        try { src.stop(t + relachement + 0.05); } catch { /* déjà arrêtée */ }
      }
    };
  }

  dispose(): void {
    /* les tampons restent en mémoire : la banque peut resservir */
  }
}
