import { Mock, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ClavierMidiService, EvenementClavier, lireMessage } from './clavier-midi.service';
import { PianoAudioService } from '../audio/piano-audio.service';

describe('Clavier MIDI : lecture des messages', () => {

  it('lit les note-on, les note-off et le note-on à vélocité nulle', () => {
    expect(lireMessage([0x90, 60, 127])).toEqual({ type: 'note', midi: 60, velocite: 1 });
    expect(lireMessage([0x93, 64, 0])).toEqual({ type: 'relache', midi: 64 });
    expect(lireMessage([0x80, 60, 40])).toEqual({ type: 'relache', midi: 60 });
  });

  it('lit la pédale et le « tout éteindre », ignore le reste', () => {
    expect(lireMessage([0xb0, 64, 127])).toEqual({ type: 'pedale', baissee: true });
    expect(lireMessage([0xb0, 64, 10])).toEqual({ type: 'pedale', baissee: false });
    expect(lireMessage([0xb0, 123, 0])).toEqual({ type: 'silence' });
    expect(lireMessage([0xb0, 1, 64])).toBeNull();   // molette de modulation
    expect(lireMessage([0xf8])).toBeNull();          // horloge
    expect(lireMessage([0xe0, 0, 64])).toBeNull();   // pitch bend
  });
});

describe('Clavier MIDI : service', () => {
  let service: ClavierMidiService;
  let audio: Record<'attaquer' | 'relacher' | 'pedale' | 'relacherTout' | 'maintenant' | 'precharger', Mock>;

  beforeEach(() => {
    audio = {
      attaquer: vi.fn(),
      relacher: vi.fn(),
      pedale: vi.fn(),
      relacherTout: vi.fn(),
      maintenant: vi.fn(),
      precharger: vi.fn(),
    };
    TestBed.configureTestingModule({ providers: [{ provide: PianoAudioService, useValue: audio }] });
    service = TestBed.inject(ClavierMidiService);
  });

  it('fait sonner et allume ce qu\'on joue, et prévient les pages abonnées', () => {
    const recus: EvenementClavier[] = [];
    const fin = service.ecouter(e => recus.push(e));
    service.recevoir([0x90, 60, 100], 'k', 10);
    service.recevoir([0x90, 64, 100], 'k', 20);
    expect([...service.enfoncees()]).toEqual([60, 64]);
    expect(audio.attaquer).toHaveBeenCalledWith(60, 100 / 127);
    service.recevoir([0x80, 60, 0], 'k', 30);
    expect([...service.enfoncees()]).toEqual([64]);
    expect(audio.relacher).toHaveBeenCalledWith(60);
    expect(recus.map(e => `${e.type}:${e.midi}`)).toEqual(['note:60', 'note:64', 'relache:60']);
    fin();
    service.recevoir([0x90, 67, 100], 'k', 40);
    expect(recus.length).toBe(3);
  });

  it('transmet la pédale et relâche tout sur « tout éteindre »', () => {
    service.recevoir([0x90, 60, 100]);
    service.recevoir([0xb0, 64, 127]);
    expect(audio.pedale).toHaveBeenCalledWith(true);
    expect(service.pedaleBaissee()).toBe(true);
    service.recevoir([0xb0, 123, 0]);
    expect(service.enfoncees().size).toBe(0);
    expect(service.pedaleBaissee()).toBe(false);
    expect(audio.relacherTout).toHaveBeenCalled();
  });

  it('ne fait pas sonner quand la page l\'a demandé, mais allume toujours', () => {
    service.sonore.set(false);
    service.recevoir([0x90, 60, 100]);
    expect(audio.attaquer).not.toHaveBeenCalled();
    expect(service.enfoncees().has(60)).toBe(true);
  });
});
