import { renderToString } from 'react-dom/server';
import { beforeAll, expect, it, vi } from 'vitest';
import { MACHINES } from '../machines/i18n';
import { paths } from './api';
import { OBS_DICTS } from './i18n';
import { Observatory } from './Observatory';
import { load } from './useData';

const row = (name: string, score: number) => ({
  provider: 'ibm',
  name,
  num_qubits: 5,
  processor: 'Test',
  two_q_gate: 'cz',
  source: 'fake',
  calibrated_at: '2026-04-15T07:15:00Z',
  fetched_at: '2026-04-15T07:15:00Z',
  snapshots: 1,
  health: { score, grade: 'B' },
  summary: { t1_us: 100, t2_us: 90, readout_error: 0.01, sx_error: 0.001, qubits_ok: 5, two_q_error: 0.01, edges_broken: 0 },
});

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => ({
    ok: true,
    json: async () =>
      url.endsWith('/devices')
        ? { devices: [row('ibm_a', 80), row('ibm_b', 60)], last_collect: null }
        : { name: 'ibm_a', provider: 'ibm', num_qubits: 5, processor: 'Test', qubits: [], edges: [] },
  }));
  // What the entry does before the first frame: the screen's messages and its data.
  await Promise.all([OBS_DICTS.every(), MACHINES.every(), load(paths.devices()), load(paths.device('ibm_a'))]);
});

// renderToString is the first render alone, before any effect runs.
it('draws its list in the first render when the data is already in: no skeleton, no fade', () => {
  const html = renderToString(<Observatory device={null} onDeviceChange={() => {}} />);
  expect(html).toContain('id="obs-numbers"');
  expect(html).not.toContain('animate-skeleton');
  expect(html).not.toContain('fade-in');
});

it('shows the skeleton while a view has no data yet', () => {
  const html = renderToString(<Observatory device="ibm_missing" onDeviceChange={() => {}} />);
  expect(html).toContain('animate-skeleton');
  expect(html).not.toContain('obs-numbers');
});
