/** The section a hash names: light enough for the entry, which preloads that section before the first frame. */
export const SECTIONS = ['home', 'learn', 'build', 'machines', 'research'] as const;
export type Section = (typeof SECTIONS)[number];

export const split = (hash: string) => {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?');
  return { parts: path.split('/'), query: new URLSearchParams(query) };
};

export const sectionOf = (name: string): Section | null =>
  (SECTIONS as readonly string[]).includes(name) ? (name as Section) : null;

export function sectionFromHash(hash: string): Section {
  return sectionOf(split(hash).parts[0] ?? '') ?? 'home';
}

/** `#machines/ibm_kingston` → `ibm_kingston`. */
export function deviceFromHash(hash: string): string | null {
  const [s, d] = split(hash).parts;
  if (sectionOf(s ?? '') !== 'machines' || !d) return null;
  try {
    return decodeURIComponent(d);
  } catch {
    return null; // a malformed escape must not stop the entry
  }
}

export type MachinesView = 'chips' | 'forecast';

export function machinesViewFromHash(hash: string): MachinesView {
  const { parts, query } = split(hash);
  return sectionOf(parts[0] ?? '') === 'machines' && query.get('view') === 'forecast' ? 'forecast' : 'chips';
}
