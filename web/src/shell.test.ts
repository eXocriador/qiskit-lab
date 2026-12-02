import { expect, it } from 'vitest';
import {
  buildHash,
  codeFromHash,
  deviceFromHash,
  forecastHash,
  hashOf,
  machinesViewFromHash,
  missionFromHash,
  pinFromHash,
  sectionFromHash,
  shareHash,
} from './shell';

it('section from hash', () => {
  expect(sectionFromHash('')).toBe('home');
  expect(sectionFromHash('#')).toBe('home');
  expect(sectionFromHash('#nope')).toBe('home');
  expect(sectionFromHash('#/machines')).toBe('machines');
  for (const s of ['learn', 'build', 'machines', 'research'] as const) expect(sectionFromHash(hashOf(s))).toBe(s);
});

it('device from hash', () => {
  expect(deviceFromHash('#machines/ibm_fez')).toBe('ibm_fez');
  expect(deviceFromHash('#machines')).toBeNull();
  expect(deviceFromHash('#build/ibm_fez')).toBeNull();
  expect(deviceFromHash('#probes/ibm_fez')).toBeNull();
  expect(deviceFromHash(hashOf('machines', 'ibm_kingston'))).toBe('ibm_kingston');
  expect(deviceFromHash('#machines/%E0%A4%A')).toBeNull(); // a bad escape must not throw in the entry
});

it('machines view from hash', () => {
  expect(machinesViewFromHash('#machines')).toBe('chips');
  expect(machinesViewFromHash(forecastHash)).toBe('forecast');
  expect(sectionFromHash(forecastHash)).toBe('machines');
  expect(machinesViewFromHash('#build?view=forecast')).toBe('chips');
});

it('pinned layout from hash', () => {
  const pin = { device: 'ibm_kingston', layout: [12, 13, 14] };
  expect(sectionFromHash(buildHash(pin))).toBe('build');
  expect(pinFromHash(buildHash(pin))).toEqual(pin);
  expect(pinFromHash('#build')).toBeNull();
  expect(pinFromHash('#build?device=ibm_fez')).toBeNull();
  expect(pinFromHash('#build?device=ibm_fez&layout=1,1')).toBeNull();
  expect(pinFromHash('#build?device=ibm_fez&layout=1,x')).toBeNull();
  expect(pinFromHash('#build?device=../x&layout=1,2')).toBeNull();
  expect(pinFromHash('#machines?device=ibm_fez&layout=1,2')).toBeNull();
});

it('shared circuit from hash', () => {
  expect(codeFromHash(shareHash('abc-_1'))).toBe('abc-_1');
  expect(codeFromHash('#build')).toBeNull();
  expect(codeFromHash('#machines?c=xy')).toBeNull();
});

it('mission from hash', () => {
  expect(missionFromHash('#learn/bell')).toBe('bell');
  expect(missionFromHash('#learn')).toBeNull();
  expect(missionFromHash('#learn/nope')).toBeNull();
  expect(missionFromHash('#build/bell')).toBeNull();
});
