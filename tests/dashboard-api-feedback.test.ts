import assert from 'node:assert/strict';
import test from 'node:test';
import { apiRequest } from '../src/lib/api.ts';

test('dashboard mutations reject offline, partial Discord, and invalid success responses', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async (): Promise<Response> =>
    Response.json({ error: 'The bot is offline.' }, { status: 503 }));
  const request = () => apiRequest('/api/guild/test/members/test', {
    method: 'PATCH', token: 'test-token', body: { clanRank: 'test' },
  });
  await assert.rejects(request, /bot is offline/);
  fetchMock.mock.mockImplementation(async () =>
    Response.json({ error: 'Discord role update partially completed (1/2).', appliedCount: 1 }, { status: 502 }));
  await assert.rejects(request, /partially completed \(1\/2\)/);
  fetchMock.mock.mockImplementation(async () => Response.json(null, { status: 502 }));
  await assert.rejects(request, /Request failed \(502\)/);
  fetchMock.mock.mockImplementation(async () => new Response('<html>proxy fallback</html>'));
  await assert.rejects(request, /no usable result/);
  fetchMock.mock.mockImplementation(async () => Response.json({ member: { userId: 'test' } }));
  assert.deepEqual(await request(), { member: { userId: 'test' } });
});
