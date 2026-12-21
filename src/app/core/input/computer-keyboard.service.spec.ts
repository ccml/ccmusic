import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ComputerKeyboardService, KeyboardTarget } from './computer-keyboard.service';

describe('ComputerKeyboardService', () => {
  let service: ComputerKeyboardService;
  let log: string[];
  let destroys: (() => void)[];
  const ref = {
    onDestroy: (f: () => void) => (destroys.push(f), () => {}),
  } as unknown as DestroyRef;
  const target = (name: string, extra: Partial<KeyboardTarget> = {}): KeyboardTarget => ({
    ...extra,
    press: (note) => {
      log.push(`${name} joue ${note}`);
      return () => log.push(`${name} relâche ${note}`);
    },
  });
  const key = (type: 'keydown' | 'keyup', code: string, init: KeyboardEventInit = {}) =>
    window.dispatchEvent(new KeyboardEvent(type, { code, cancelable: true, ...init }));

  beforeEach(() => {
    log = [];
    destroys = [];
    service = TestBed.inject(ComputerKeyboardService);
  });

  afterEach(() => TestBed.resetTestingModule());

  it('ne joue rien tant qu’aucune section ne le réclame', () => {
    key('keydown', 'KeyZ');
    expect(log).toEqual([]);
  });

  it('joue par position physique (Z = C3) et relâche la même note', () => {
    service.claim(target('synthé'), ref);
    key('keydown', 'KeyZ');
    key('keydown', 'KeyZ', { repeat: true });
    key('keydown', 'Digit2');
    key('keyup', 'KeyZ');
    expect(log).toEqual(['synthé joue 48', 'synthé joue 61', 'synthé relâche 48']);
  });

  it('change d’octave aux flèches, dans les limites de la section', () => {
    service.claim(target('timbre', { minOctave: 1, maxOctave: 6 }), ref);
    for (let i = 0; i < 5; i++) key('keydown', 'ArrowRight');
    expect(service.octave()).toBe(6);
    for (let i = 0; i < 9; i++) key('keydown', 'ArrowLeft');
    expect(service.octave()).toBe(1);
  });

  it('relâche ce qui est tenu quand la section part, et ne joue plus', () => {
    service.claim(target('timbre'), ref);
    key('keydown', 'KeyZ');
    destroys[0]();
    key('keydown', 'KeyX');
    expect(log).toEqual(['timbre joue 48', 'timbre relâche 48']);
  });

  it('laisse les champs de saisie tranquilles', () => {
    service.claim(target('synthé'), ref);
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', bubbles: true }));
    input.remove();
    expect(log).toEqual([]);
  });
});
