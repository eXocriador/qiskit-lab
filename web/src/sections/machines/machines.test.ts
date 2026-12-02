import { isValidElement } from 'react';
import { describe, expect, it } from 'vitest';
import { MACHINES as MACHINES_LOADER, rich } from './i18n';

const MACHINES = await MACHINES_LOADER.every();

describe('machines strings', () => {
  it('has every key and every slot in every language', () => {
    const slots = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const d of Object.values(MACHINES)) {
      expect(Object.keys(d).sort()).toEqual(Object.keys(MACHINES.en).sort());
      for (const [k, v] of Object.entries(d)) expect(slots(v), k).toEqual(slots(MACHINES.en[k as keyof typeof MACHINES.en]));
    }
  });

  it('puts values into their slots', () => {
    const parts = rich('fails 1 time in {n}', { n: 'X' });
    expect(parts.every(isValidElement)).toBe(true);
    expect(parts.map((p) => (isValidElement<{ children: unknown }>(p) ? p.props.children : null)).join('')).toBe('fails 1 time in X');
  });
});
