// @vitest-environment node
import { describe, expect, it } from 'vitest';
// Through Vite, as the app reads it: typed by vite/client, no node types in a browser package.
import palette from '../styles.css?raw';
import css from './tokens.css?raw';

// Every pair of the contrast decision meets its floor in both themes. The palette lives in styles.css and the
// status colours in tokens.css, each in a `:root, .screen { … }` block: the test reads both, as the page does.

type Theme = 'light' | 'dark';
type Rgba = { r: number; g: number; b: number; a: number };

/** Splits at `sep` outside parentheses. */
function splitTop(text: string, sep: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === sep && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/** Declarations of the `:root, .screen { … }` blocks, later sheets over earlier ones. */
function themeBlock(...sources: string[]): Map<string, string> {
  const want = ['.screen', ':root'].join('|');
  const decls = new Map<string, string>();
  for (const source of sources) {
    const clean = source.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of clean.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
      const selector = splitTop(match[1] ?? '', ',')
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .sort()
        .join('|');
      if (selector !== want) continue;
      for (const decl of splitTop(match[2] ?? '', ';')) {
        const colon = decl.indexOf(':');
        if (colon < 0) continue;
        const name = decl.slice(0, colon).trim();
        if (name.startsWith('--')) decls.set(name, decl.slice(colon + 1).replace(/\s+/g, ' ').trim());
      }
    }
  }
  if (decls.size === 0) throw new Error('styles.css, tokens.css: no `:root, .screen { … }` block');
  return decls;
}

const decls = themeBlock(palette, css);

/** The token's value in a theme, `light-dark()` picked and `var()` followed. */
function resolve(token: string, theme: Theme, seen: string[] = []): string {
  if (seen.includes(token)) throw new Error(`tokens.css: var() cycle ${[...seen, token].join(' → ')}`);
  const raw = decls.get(token);
  if (raw === undefined) throw new Error(`tokens.css: ${token} is not declared in the theme block`);
  return resolveValue(raw, theme, [...seen, token]);
}

function resolveValue(value: string, theme: Theme, seen: string[]): string {
  const v = value.trim();
  const ld = /^light-dark\(([\s\S]*)\)$/.exec(v);
  if (ld) {
    const branches = splitTop(ld[1] ?? '', ',');
    if (branches.length !== 2) throw new Error(`tokens.css: light-dark() needs two values: ${v}`);
    return resolveValue(branches[theme === 'light' ? 0 : 1] ?? '', theme, seen);
  }
  const ref = /^var\(\s*(--[\w-]+)\s*(?:,([\s\S]*))?\)$/.exec(v);
  if (ref) {
    const name = ref[1] ?? '';
    if (!decls.has(name) && ref[2] !== undefined) return resolveValue(ref[2], theme, seen);
    return resolve(name, theme, seen);
  }
  return v;
}

function parseColor(value: string): Rgba {
  const v = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,8})$/.exec(v);
  if (hex) {
    let h = hex[1] ?? '';
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) throw new Error(`not a colour: ${value}`);
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  const rgb = /^rgba?\(([^)]*)\)$/.exec(v);
  if (rgb) {
    const [channels = '', alpha] = (rgb[1] ?? '').split('/');
    const parts = channels.split(/[\s,]+/).filter(Boolean);
    const extra = alpha ?? (parts.length === 4 ? parts[3] : undefined);
    const num = (s: string, max: number) => (s.endsWith('%') ? (parseFloat(s) / 100) * max : parseFloat(s));
    const [r = '', g = '', b = ''] = parts;
    return { r: num(r, 255), g: num(g, 255), b: num(b, 255), a: extra === undefined ? 1 : num(extra.trim(), 1) };
  }
  throw new Error(`not a colour this test reads: ${value}`);
}

const color = (token: string, theme: Theme) => parseColor(resolve(token, theme));

function over(top: Rgba, under: Rgba): Rgba {
  const mix = (t: number, u: number) => t * top.a + u * (1 - top.a);
  return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a: 1 };
}

function luminance({ r, g, b }: Rgba): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(fg: Rgba, bg: Rgba): number {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const SURFACES = ['--surface-page', '--surface-sunken', '--surface-raised', '--surface-lift'];
const TONES = ['--accent', '--ok', '--caution', '--critical'];
const TINT = 0.15;

type Pair = { text: string; on: string; floor: number; tint?: boolean };

const pairs: Pair[] = [
  ...[...SURFACES, '--surface-chip'].map((on) => ({ text: '--text-primary', on, floor: 7 })),
  ...['--text-secondary', '--text-tertiary', '--accent', '--accent-bright', '--ok', '--caution', '--critical'].flatMap(
    (text) => SURFACES.map((on) => ({ text, on, floor: 4.5 })),
  ),
  ...['--text-secondary', ...TONES].map((text) => ({ text, on: '--surface-chip', floor: 4.5 })),
  { text: '--on-accent', on: '--accent', floor: 4.5 },
  { text: '--on-accent', on: '--accent-bright', floor: 4.5 },
  { text: '--on-critical', on: '--critical', floor: 4.5 },
  ...TONES.flatMap((text) => SURFACES.map((on) => ({ text, on, floor: 4.5, tint: true }))),
  // Product roles: the amber signal as words on every surface, ink on the amber fill.
  ...SURFACES.map((on) => ({ text: '--signal-text', on, floor: 4.5 })),
  { text: '--on-signal', on: '--signal', floor: 4.5 },
];

describe('tokens.css contrast', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`${theme}: the theme block parses and every token in it resolves`, () => {
      expect(decls.size).toBeGreaterThan(0);
      for (const token of [...SURFACES, '--surface-chip', '--text-primary', '--text-secondary', '--text-tertiary', '--accent', '--accent-bright', '--on-accent', '--on-critical', ...TONES]) {
        const c = color(token, theme);
        expect(c.a, `${theme} ${token} must be opaque`).toBe(1);
      }
    });

    for (const { text, on, floor, tint } of pairs) {
      const label = tint ? `${text} on its ${TINT * 100} % tint over ${on}` : `${text} on ${on}`;
      it(`${theme}: ${label} ≥ ${floor}:1`, () => {
        const fg = color(text, theme);
        const surface = color(on, theme);
        const bg = tint ? over({ ...fg, a: TINT }, surface) : surface;
        const ratio = contrast(fg, bg);
        expect(ratio, `${theme}: ${label} is ${ratio.toFixed(2)}:1, floor ${floor}:1`).toBeGreaterThanOrEqual(floor);
      });
    }

    it(`${theme}: a field's edge ≥ 3:1 on the page and on a panel`, () => {
      for (const on of ['--surface-page', '--surface-raised']) {
        const surface = color(on, theme);
        expect(contrast(over(color('--line-field', theme), surface), surface)).toBeGreaterThanOrEqual(3);
      }
    });
  }
});
