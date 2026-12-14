import assert from 'node:assert/strict';
import test from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import type { Redis } from 'ioredis';

process.env.NODE_ENV = 'test';
process.env.ACCESS_TOKEN_SECRET = 'rate-limit-test-secret-at-least-thirty-two-characters';

const { createRateLimiter, MemoryRateLimitStore, RedisRateLimitStore, resolveClientIp } = await import('../auth/rate-limit.js');

function makeRequest(remoteAddress = '198.51.100.1', headers: Record<string, string | string[] | undefined> = {}): Request {
  return { socket: { remoteAddress }, headers } as unknown as Request;
}

async function call(middleware: ReturnType<typeof createRateLimiter>, request: Request) {
  let statusCode = 200;
  let passed = false;
  let payload: unknown;
  const response = {
    setHeader() { return this; },
    status(value: number) { statusCode = value; return this; },
    json(value: unknown) { payload = value; return this; },
  } as unknown as Response;
  await middleware(request, response, (() => { passed = true; }) as NextFunction);
  return { statusCode, passed, payload };
}

function fakeRedis() {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  let now = 1_000;
  const client = {
    async eval(script: string, numberOfKeys: number, ...args: Array<string | number>) {
      assert.match(script, /INCR/);
      const keys = args.slice(0, numberOfKeys).map(String);
      const config = args.slice(numberOfKeys).map(Number);
      for (let index = 0; index < keys.length; index += 1) {
        const key = keys[index]!;
        const entry = buckets.get(key);
        if (entry && entry.resetAt <= now) buckets.delete(key);
        const current = buckets.get(key);
        if (current && current.count >= config[index * 2]!) return [0, Math.max(1, current.resetAt - now)];
      }
      for (let index = 0; index < keys.length; index += 1) {
        const key = keys[index]!;
        let entry = buckets.get(key);
        if (!entry) {
          entry = { count: 0, resetAt: now + config[index * 2 + 1]! };
          buckets.set(key, entry);
        }
        entry.count += 1;
      }
      return [1, 0];
    },
  } as unknown as Pick<Redis, 'eval'>;
  return { client, setNow(value: number) { now = value; }, buckets };
}

test('Redis-backed counters are shared across middleware instances and simulated application restarts', async () => {
  const sharedStore = fakeRedis();
  const firstInstance = new RedisRateLimitStore(sharedStore.client);
  const firstMiddleware = createRateLimiter({ policy: 'activation', store: firstInstance, rules: [{ name: 'ip', limit: 2, windowMs: 60_000 }] });
  assert.equal((await call(firstMiddleware, makeRequest())).statusCode, 200);
  assert.equal((await call(firstMiddleware, makeRequest())).statusCode, 200);

  const secondInstance = new RedisRateLimitStore(sharedStore.client);
  const restartedApplication = createRateLimiter({ policy: 'activation', store: secondInstance, rules: [{ name: 'ip', limit: 2, windowMs: 60_000 }] });
  assert.equal((await call(restartedApplication, makeRequest())).statusCode, 429);
});

test('shared counters distinguish clients and keep endpoint policies separate', async () => {
  const store = new RedisRateLimitStore(fakeRedis().client);
  const activation = createRateLimiter({ policy: 'activation', store, rules: [{ name: 'ip', limit: 1, windowMs: 60_000 }] });
  const login = createRateLimiter({ policy: 'login', store, rules: [{ name: 'ip', limit: 1, windowMs: 60_000 }] });
  assert.equal((await call(activation, makeRequest('198.51.100.10'))).statusCode, 200);
  assert.equal((await call(activation, makeRequest('198.51.100.11'))).statusCode, 200);
  assert.equal((await call(activation, makeRequest('198.51.100.10'))).statusCode, 429);
  assert.equal((await call(login, makeRequest('198.51.100.10'))).statusCode, 200);
});

test('production IP resolution trusts the Render client-IP header and ignores spoofed X-Forwarded-For', async () => {
  const store = new MemoryRateLimitStore();
  const limiter = createRateLimiter({
    policy: 'render-ip', store, clientIp: (request) => resolveClientIp(request, 'production'),
    rules: [{ name: 'ip', limit: 1, windowMs: 60_000 }],
  });
  const first = makeRequest('10.0.0.1', { 'cf-connecting-ip': '203.0.113.5', 'x-forwarded-for': '198.51.100.1' });
  const spoofed = makeRequest('10.0.0.1', { 'cf-connecting-ip': '203.0.113.5', 'x-forwarded-for': '198.51.100.2' });
  assert.equal(resolveClientIp(first, 'production'), '203.0.113.5');
  assert.equal((await call(limiter, first)).statusCode, 200);
  assert.equal((await call(limiter, spoofed)).statusCode, 429);
});

test('missing, malformed, or multi-valued production client IP fails closed', async (t) => {
  const store = new MemoryRateLimitStore();
  const limiter = createRateLimiter({ policy: 'missing-ip', store, clientIp: (request) => resolveClientIp(request, 'production'), rules: [{ name: 'ip', limit: 3, windowMs: 60_000 }] });
  for (const [name, headers] of [
    ['missing', {}],
    ['malformed', { 'cf-connecting-ip': 'not-an-ip' }],
    ['multi-valued', { 'cf-connecting-ip': ['203.0.113.1', '203.0.113.2'] }],
    ['comma-separated', { 'cf-connecting-ip': '203.0.113.1, 203.0.113.2' }],
  ] as const) await t.test(name, async () => {
    const response = await call(limiter, makeRequest('10.0.0.1', headers as Record<string, string | string[] | undefined>));
    assert.equal(response.statusCode, 503);
    assert.equal(response.passed, false);
  });
});

test('shared-store failure returns 503 and does not execute the protected handler', async () => {
  const store = { async consume() { throw new Error('private connection detail'); } };
  const limiter = createRateLimiter({ policy: 'redis-down', store, rules: [{ name: 'ip', limit: 2, windowMs: 60_000 }] });
  const response = await call(limiter, makeRequest());
  assert.equal(response.statusCode, 503);
  assert.equal(response.passed, false);
  assert.doesNotMatch(JSON.stringify(response.payload), /private connection detail/);
});

test('memory store is limited to deterministic local development/test use', async () => {
  let now = 10_000;
  const store = new MemoryRateLimitStore(() => now);
  const limiter = createRateLimiter({ policy: 'local', store, rules: [{ name: 'ip', limit: 1, windowMs: 1_000 }] });
  assert.equal((await call(limiter, makeRequest())).statusCode, 200);
  assert.equal((await call(limiter, makeRequest())).statusCode, 429);
  now += 1_001;
  assert.equal((await call(limiter, makeRequest())).statusCode, 200);
});
