import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export type PortalType = 'admin' | 'student';
export interface AccessClaims {
  sub: string;
  sid: string;
  mid: string;
  school: string;
  portal: PortalType;
  iat: number;
  exp: number;
  iss: 'schoolpadi-api';
  typ: 'access';
}

const encode = (value: string): string => Buffer.from(value).toString('base64url');
const signature = (input: string, secret: string): Buffer => createHmac('sha256', secret).update(input).digest();

export function createAccessToken(input: Omit<AccessClaims, 'iat' | 'exp' | 'iss' | 'typ'>, secret: string, ttlSeconds: number, now = Date.now()): string {
  const issuedAt = Math.floor(now / 1000);
  const header = encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: AccessClaims = { ...input, iat: issuedAt, exp: issuedAt + ttlSeconds, iss: 'schoolpadi-api', typ: 'access' };
  const body = `${header}.${encode(JSON.stringify(payload))}`;
  return `${body}.${signature(body, secret).toString('base64url')}`;
}

export function verifyAccessToken(token: string, secret: string, now = Date.now()): AccessClaims | null {
  const pieces = token.split('.');
  if (pieces.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = pieces;
  if (!headerPart || !payloadPart || !signaturePart) return null;
  try {
    const header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8')) as { alg?: string; typ?: string };
    if (header.alg !== 'HS256' || header.typ !== 'JWT') return null;
    const expected = signature(`${headerPart}.${payloadPart}`, secret);
    const actual = Buffer.from(signaturePart, 'base64url');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    const claims = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8')) as Partial<AccessClaims>;
    const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!claims.sub || !idPattern.test(claims.sub) || !claims.sid || !idPattern.test(claims.sid) || !claims.mid || !idPattern.test(claims.mid) || !claims.school || !idPattern.test(claims.school)) return null;
    if (claims.portal !== 'admin' && claims.portal !== 'student') return null;
    if (claims.iss !== 'schoolpadi-api' || claims.typ !== 'access' || !Number.isInteger(claims.exp) || !Number.isInteger(claims.iat)) return null;
    if ((claims.exp as number) <= Math.floor(now / 1000) || (claims.iat as number) > Math.floor(now / 1000) + 30) return null;
    return claims as AccessClaims;
  } catch {
    return null;
  }
}

export function createRefreshToken(): string {
  return randomBytes(48).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
