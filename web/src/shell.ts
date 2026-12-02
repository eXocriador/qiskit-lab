import { isLibraryId, type LibraryId } from './quantum/library';
import { MISSION_IDS, type MissionId } from './quantum/missions';
import { sectionOf, split, type Section } from './route';

export { deviceFromHash, machinesViewFromHash, SECTIONS, sectionFromHash, type MachinesView, type Section } from './route';

/** `#learn/bell` → `bell`; unknown ids open the overview. */
export function missionFromHash(hash: string): MissionId | null {
  const [s, m] = split(hash).parts;
  return sectionOf(s ?? '') === 'learn' && m && (MISSION_IDS as readonly string[]).includes(m) ? (m as MissionId) : null;
}

export function hashOf(s: Section, device?: string | null): string {
  if (s === 'home') return '#';
  return device ? `#${s}/${encodeURIComponent(device)}` : `#${s}`;
}

export const forecastHash = '#machines?view=forecast';

/** A circuit pinned to physical qubits: `#build?device=ibm_kingston&layout=12,13,14`. */
export interface Pin {
  device: string;
  layout: number[];
}

export function pinFromHash(hash: string): Pin | null {
  const { parts, query } = split(hash);
  const device = query.get('device');
  const raw = query.get('layout');
  if (sectionOf(parts[0] ?? '') !== 'build' || !device || !/^[a-z0-9_]{1,40}$/.test(device) || !raw) return null;
  const layout = raw.split(',').map((x) => (/^\d{1,4}$/.test(x) ? Number(x) : NaN));
  if (layout.length === 0 || layout.some(Number.isNaN) || new Set(layout).size !== layout.length) return null;
  return { device, layout };
}

export function buildHash(pin: Pin | null): string {
  return pin ? `#build?device=${pin.device}&layout=${pin.layout.join(',')}` : '#build';
}

/** A shared circuit: `#build?c=<code>`. */
export function codeFromHash(hash: string): string | null {
  const { parts, query } = split(hash);
  return sectionOf(parts[0] ?? '') === 'build' ? query.get('c') || null : null;
}

export function shareHash(code: string): string {
  return `#build?c=${code}`;
}

/** `#build/library` → 'index', `#build/library/bell` → 'bell'; null for the composer itself. */
export function libraryFromHash(hash: string): LibraryId | 'index' | null {
  const { parts } = split(hash);
  if (sectionOf(parts[0] ?? '') !== 'build' || parts[1] !== 'library') return null;
  return isLibraryId(parts[2]) ? parts[2] : 'index';
}

export const libraryHash = (id?: LibraryId | null) => (id ? `#build/library/${id}` : '#build/library');
