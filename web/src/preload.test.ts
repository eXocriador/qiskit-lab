import { afterEach, expect, it, vi } from 'vitest';
// Each test gets a fresh module graph: the request cache lives for the page, here for one test.
const fresh = async () => (await import('./screens')).preloadData;

const row = (name: string, score: number) => ({ name, health: { score, grade: 'B' }, summary: { two_q_error: 0.01 } });

function serve(devices: unknown[]) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    return { ok: true, json: async () => (url.endsWith('/devices') ? { devices, last_collect: null } : { name: url }) };
  });
  return asked;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('machines: the list, then the best chip', async () => {
  const asked = serve([row('ibm_a', 60), row('ibm_b', 84)]);
  await (await fresh())('machines');
  expect(asked).toEqual(['/api/observatory/devices', '/api/observatory/devices/ibm_b']);
});

it('machines deep link: the chip, its summary and the list', async () => {
  const asked = serve([row('ibm_a', 60)]);
  await (await fresh())('machines', 'ibm_a');
  expect(asked.sort()).toEqual([
    '/api/observatory/devices',
    '/api/observatory/devices/ibm_a',
    '/api/observatory/devices/ibm_a/summary?days=90',
  ]);
});

it('other sections start nothing; a failed request never rejects', async () => {
  const asked = serve([]);
  await (await fresh())('learn');
  expect(asked).toEqual([]);
  vi.stubGlobal('fetch', async () => {
    throw new Error('offline');
  });
  await expect((await fresh())('machines')).resolves.toBeUndefined();
});
