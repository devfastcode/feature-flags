import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { bucket, evaluate, FlagStore } from './index.js';
import { createFlagServer } from './server.js';

test('rollout decisions are stable and overrides have priority', () => {
  const flag = { key: 'new-checkout', enabled: true, rollout: 30, allowUsers: ['vip'], denyUsers: ['blocked'] };
  assert.equal(bucket('new-checkout', 'u1'), bucket('new-checkout', 'u1'));
  assert.deepEqual(evaluate(flag, { userId: 'vip' }), { enabled: true, reason: 'allowed' });
  assert.equal(evaluate(flag, { userId: 'blocked' }).enabled, false);
  assert.equal(evaluate({ ...flag, enabled: false }, { userId: 'vip' }).enabled, false);
});

test('persists flags and serves evaluations', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'feature-flags-'));
  const file = join(dir, 'flags.json');
  const store = await new FlagStore(file).load();
  const server = createFlagServer(store, 'admin');
  server.listen(0);
  await once(server, 'listening');
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(`${base}/flags/new-checkout`, { method: 'PUT', headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'new-checkout', enabled: true, rollout: 100 }) });
    assert.equal(response.status, 200);
    assert.equal((await (await fetch(`${base}/evaluate?key=new-checkout&user=u1`)).json()).enabled, true);
    assert.equal((await new FlagStore(file).load()).list().length, 1);
  } finally { server.close(); await rm(dir, { recursive: true, force: true }); }
});

test('assigns stable variants and respects tenant rules', () => {
  const flag = { key: 'pricing-page', enabled: true, rollout: 100, allowTenants: ['internal'], denyTenants: ['blocked'], variants: [{ name: 'control', weight: 50 }, { name: 'new', weight: 50 }] };
  const first = evaluate(flag, { userId: 'u1', tenantId: 'internal' });
  assert.equal(first.enabled, true);
  assert.equal(first.variant, evaluate(flag, { userId: 'u1', tenantId: 'internal' }).variant);
  assert.equal(evaluate(flag, { userId: 'u1', tenantId: 'blocked' }).enabled, false);
  assert.throws(() => evaluate({ ...flag, variants: [{ name: 'bad', weight: 40 }] }, { userId: 'u1' }), /total 100/);
});
