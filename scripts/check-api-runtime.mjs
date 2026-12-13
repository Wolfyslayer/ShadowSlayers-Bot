import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';

if (typeof process.getuid === 'function') {
  assert.notEqual(process.getuid(), 0);
}
const url = 'http://127.0.0.1:8080';
let live;
for (let attempt = 0; attempt < 15; attempt++) {
  live = await fetch(`${url}/api/live`, { signal: AbortSignal.timeout(1000) }).catch(() => undefined);
  if (live?.ok) break;
  await setTimeout(1000);
}
assert.equal(live?.status, 200);
assert.deepEqual(await live.json(), { ok: true });

const ready = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(3000) });
assert.equal(ready.status, 200);
const health = await ready.json();
assert.equal(health.ok, true);
assert.equal(health.databaseAdapter, 'local');
assert.equal(Object.hasOwn(health, 'bot'), false);

const auth = await fetch(`${url}/api/auth/status`, { signal: AbortSignal.timeout(3000) });
assert.equal(auth.status, 200);
assert.deepEqual(await auth.json(), { discordOAuthConfigured: false });
