import { describe, expect, it } from 'vitest';
import { codeFromHash, libraryFromHash, libraryHash, pinFromHash, sectionFromHash } from '../../shell';
import { order, slavic } from './i18n-helpers';
import { LIBRARY_UI as LIBRARY_UI_LOADER } from './i18n';

const LIBRARY_UI = await LIBRARY_UI_LOADER.every();

describe('library routes', () => {
  it('lives under Build', () => {
    expect(sectionFromHash(libraryHash())).toBe('build');
    expect(libraryFromHash('#build/library')).toBe('index');
    expect(libraryFromHash(libraryHash('bell'))).toBe('bell');
    expect(libraryFromHash('#build/library/nope')).toBe('index');
  });

  it('leaves the old Build links to the composer', () => {
    for (const h of ['#build', '#build?c=AQI', '#build?device=ibm_kingston&layout=1,2', '#machines/library']) expect(libraryFromHash(h)).toBeNull();
    expect(codeFromHash('#build?c=AQI')).toBe('AQI');
    expect(pinFromHash('#build?device=ibm_kingston&layout=1,2')).toEqual({ device: 'ibm_kingston', layout: [1, 2] });
  });
});

describe('library strings', () => {
  it('has every key in every language', () => {
    const keys = Object.keys(LIBRARY_UI.en).sort();
    for (const d of Object.values(LIBRARY_UI)) expect(Object.keys(d).sort()).toEqual(keys);
  });

  it('counts qubits in each language', () => {
    expect(LIBRARY_UI.en.qubits(1)).toBe('1 qubit');
    const form = (n: number) => slavic(n, 'one', 'few', 'many');
    expect([1, 2, 4, 5, 11, 21, 22, 25, 111].map(form)).toEqual(['one', 'few', 'few', 'many', 'many', 'one', 'few', 'many', 'many']);
    for (const lang of ['uk', 'ru'] as const) {
      const word = (n: number) => LIBRARY_UI[lang].qubits(n).replace(/^\d+ /, '');
      expect(new Set([word(1), word(2), word(5)]).size).toBe(3);
      expect([word(21), word(22), word(11)]).toEqual([word(1), word(2), word(5)]);
    }
    expect(order([2, 1, 0], 'then')).toBe('q2, q1, then q0');
    expect(LIBRARY_UI.ru.odds([2, 1, 0])).toMatch(/: q2, q1, \S+ q0$/);
    expect(LIBRARY_UI.en.odds([1, 0])).toBe('What you would measure, q1 then q0');
  });
});
