import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import type { Redis } from 'ioredis';
import { env } from '../config/env.js';

export type RateLimitCounter = { key: string; limit: number; windowMs: number };
export type RateLimitResult = { allowed: boolean; retryAfterMs: number };

export interface RateLimitStore {
  consume(counters: RateLimitCounter[]): Promise<RateLimitResult>;
}

export type RateLimitRule = {
  name: string;
  limit: number;
  windowMs: number;
  identity?: (request: Request) => string | null;
};

export type RateLimitOptions = {
  policy: string;
  rules: RateLimitRule[];
  store: RateLimitStore;
  clientIp?: (request: Request) => string | null;
};

const redisScript = `
for i = 1, #KEYS do
  local current = tonumber(redis.call('GET', KEYS[i]) or '0')
  local limit = tonumber(ARGV[(i - 1) * 2 + 1])
  if current >= limit then
    return {0, math.max(redis.call('PTTL', KEYS[i]), 1)}
  end
end
for i = 1, #KEYS do
  local count = redis.call('INCR', KEYS[i])
  local window = tonumber(ARGV[(i - 1) * 2 + 2])
  if count == 1 or redis.call('PTTL', KEYS[i]) < 0 then
    redis.call('PEXPIRE', KEYS[i], window)
  end
end
return {1, 0}
`;

export class RedisRateLimitStore implements RateLimitStore {
  constructor(private readonly redis: Pick<Redis, 'eval'>) {}

  async consume(counters: RateLimitCounter[]): Promise<RateLimitResult> {
    if (counters.length === 0) throw new Error('At least one rate-limit counter is required.');
    const result = await this.redis.eval(
      redisScript,
      counters.length,
      ...counters.map(({ key }) => key),
      ...counters.flatMap(({ limit, windowMs }) => [String(limit), String(windowMs)]),
    );
    if (!Array.isArray(result) || result.length < 2) throw new Error('Invalid shared rate-limit response.');
    const allowed = Number(result[0]) === 1;
    const retryAfterMs = allowed ? 0 : Number(result[1]);
    if (!Number.isFinite(retryAfterMs) || retryAfterMs < 0) throw new Error('Invalid shared rate-limit expiry.');
    return { allowed, retryAfterMs };
  }
}

/** Process-local store used only by local development and isolated tests. */
export class MemoryRateLimitStore implements RateLimitStore {
  private readonly counters = new Map<string, { count: number; resetAt: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  async consume(counters: RateLimitCounter[]): Promise<RateLimitResult> {
    const timestamp = this.now();
    for (const counter of counters) {
      const bucket = this.counters.get(counter.key);
      if (bucket && bucket.resetAt > timestamp && bucket.count >= counter.limit) {
        return { allowed: false, retryAfterMs: Math.max(1, bucket.resetAt - timestamp) };
      }
    }
    for (const counter of counters) {
      let bucket = this.counters.get(counter.key);
      if (!bucket || bucket.resetAt <= timestamp) {
        bucket = { count: 0, resetAt: timestamp + counter.windowMs };
        this.counters.set(counter.key, bucket);
      }
      bucket.count += 1;
    }
    if (this.counters.size > 10_000) {
      for (const [key, bucket] of this.counters) if (bucket.resetAt <= timestamp) this.counters.delete(key);
    }
    return { allowed: true, retryAfterMs: 0 };
  }
}

function normalizeIp(value: string): string | null {
  const candidate = value.trim();
  const version = isIP(candidate);
  if (!version) return null;
  if (version === 4) return candidate.split('.').map((part) => String(Number(part))).join('.');
  try {
    const hostname = new URL(`http://[${candidate}]/`).hostname;
    return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1).toLowerCase() : null;
  } catch { return null; }
}

/**
 * Render public web services sit behind Cloudflare and Render's load balancer.
 * Render documents CF-Connecting-IP as the visitor address and Cloudflare
 * replaces a caller-supplied value at its edge. Never fall back to X-Forwarded-For.
 */
export function resolveClientIp(request: Request, nodeEnv: string = env.NODE_ENV): string | null {
  if (nodeEnv === 'production') {
    const forwarded = request.headers['cf-connecting-ip'];
    if (typeof forwarded !== 'string' || forwarded.includes(',')) return null;
    return normalizeIp(forwarded);
  }
  const directPeer = request.socket.remoteAddress;
  return directPeer ? normalizeIp(directPeer) : null;
}

function digest(value: string): string {
  return createHmac('sha256', env.ACCESS_TOKEN_SECRET).update(value).digest('hex');
}

export function createRateLimiter({ policy, rules, store, clientIp = (request) => resolveClientIp(request) }: RateLimitOptions) {
  if (!policy || !rules.length || rules.some(({ name, limit, windowMs }) => !name || !Number.isInteger(limit) || limit < 1 || !Number.isFinite(windowMs) || windowMs < 1)) {
    throw new Error('Invalid rate-limit configuration.');
  }
  return async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    const ip = clientIp(request);
    if (!ip) {
      response.status(503).json({ error: { code: 'RATE_LIMITER_UNAVAILABLE', message: 'Request protection is temporarily unavailable. Please try again.' } });
      return;
    }
    const counters: RateLimitCounter[] = [];
    for (const rule of rules) {
      const identity = rule.identity ? rule.identity(request) : ip;
      if (identity === null) continue;
      counters.push({
        key: `schoolpadi:rate-limit:v1:${policy}:${rule.name}:${digest(`${rule.name}\0${identity}`)}`,
        limit: rule.limit,
        windowMs: rule.windowMs,
      });
    }
    if (!counters.length) {
      response.status(503).json({ error: { code: 'RATE_LIMITER_UNAVAILABLE', message: 'Request protection is temporarily unavailable. Please try again.' } });
      return;
    }
    try {
      const result = await store.consume(counters);
      if (!result.allowed) {
        response.setHeader('Retry-After', String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
        response.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' } });
        return;
      }
    } catch {
      response.status(503).json({ error: { code: 'RATE_LIMITER_UNAVAILABLE', message: 'Request protection is temporarily unavailable. Please try again.' } });
      return;
    }
    next();
  };
}

export function identifierKey(request: Request): string | null {
  const identifier = request.body?.identifier;
  return typeof identifier === 'string' && identifier.trim() ? identifier.trim().toLowerCase() : null;
}

export function credentialKey(request: Request): string | null {
  const header = request.headers.cookie;
  if (typeof header !== 'string') return null;
  const cookie = header.split(';').map((part) => part.trim()).find((part) => part.startsWith('schoolpadi_refresh='));
  if (!cookie) return null;
  const value = cookie.slice('schoolpadi_refresh='.length);
  return value ? value : null;
}

export function userKey(request: Request): string | null {
  return request.auth?.userId ?? null;
}

export function tokenKey(request: Request): string | null {
  const token = request.body?.token;
  return typeof token === 'string' && token ? token : null;
}
