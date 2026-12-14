import Redis from 'ioredis';
import { env } from '../config/env.js';
import { MemoryRateLimitStore, RedisRateLimitStore } from './rate-limit.js';

function createRateLimitStore() {
  if (!env.REDIS_URL) return new MemoryRateLimitStore();
  const client = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    connectTimeout: 1_000,
    commandTimeout: 1_000,
    retryStrategy: (attempt) => Math.min(attempt * 100, 1_000),
  });
  // Do not log connection errors or connection details. Request middleware fails closed.
  client.on('error', () => undefined);
  return new RedisRateLimitStore(client);
}

export const rateLimitStore = createRateLimitStore();
