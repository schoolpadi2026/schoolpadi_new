import 'dotenv/config';
import { z } from 'zod';
const envSchema = z.object({
 NODE_ENV: z.enum(['development','test','production']).default('development'),
 PORT: z.coerce.number().int().min(1).max(65535).default(4000),
 DB_HOST: z.string().default('127.0.0.1'),
 DB_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
 DB_NAME: z.string().default('schoolpadi_server_dev'),
 DB_USER: z.string().default('replace_with_local_db_user'),
 DB_PASSWORD: z.string().default('replace_with_local_db_password'),
 DB_SSL: z.enum(['true','false']).default('false').transform((value) => value === 'true'),
 DB_SSL_CA_CERT_PATH: z.string().trim().min(1).optional(),
 DB_ALLOW_SUPABASE_POSTGRES: z.enum(['true','false']).default('false').transform((value) => value === 'true'),
 ACCESS_TOKEN_SECRET: z.string().min(32).refine((value) => !value.startsWith('replace_with'), 'Set a private random secret.'),
 ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(1800).default(600),
 REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
 REDIS_URL: z.string().trim().url('REDIS_URL must be a valid Redis-compatible URL.').optional()
  .refine((value) => !value || ['redis:','rediss:'].includes(new URL(value).protocol), 'REDIS_URL must use redis:// or rediss://.'),
 AUTH_ALLOWED_ORIGINS: z.string().default('http://localhost:3000').refine((value) => value.split(',').every((origin) => {
  try { return new URL(origin.trim()).origin === origin.trim(); } catch { return false; }
 }), 'Set a comma-separated list of valid origins.'),
 FRONTEND_BASE_URL: z.string().trim().min(1, 'FRONTEND_BASE_URL cannot be empty.').url('FRONTEND_BASE_URL must be a valid URL.')
  .transform((value) => value.replace(/\/+$/, '')).optional()
  .refine((value) => { if (!value) return true; const url = new URL(value); return ['http:','https:'].includes(url.protocol) && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash; }, 'FRONTEND_BASE_URL must be an HTTP(S) origin without credentials, path, query, or fragment.'),
 RESEND_API_KEY: z.string().trim().optional(),
 RESEND_FROM_EMAIL: z.string().trim().optional(),
 PAYSTACK_SECRET_KEY: z.string().trim().optional(),
 PAYSTACK_PUBLIC_KEY: z.string().trim().optional(),
 PAYSTACK_WEBHOOK_SECRET: z.string().trim().optional(),
 PAYSTACK_CALLBACK_URL: z.string().url().optional(),
 PAYMENT_PAGE_URL: z.string().url().optional(),
});
export const env = envSchema.parse(process.env);
if (!!env.RESEND_API_KEY !== !!env.RESEND_FROM_EMAIL) {
 throw new Error('RESEND_API_KEY and RESEND_FROM_EMAIL must be configured together.');
}
if (env.DB_SSL_CA_CERT_PATH && !env.DB_SSL) {
 throw new Error('DB_SSL must be true when DB_SSL_CA_CERT_PATH is configured.');
}
if (env.NODE_ENV === 'production' && env.AUTH_ALLOWED_ORIGINS.split(',').some((origin) => ['localhost','127.0.0.1'].includes(new URL(origin.trim()).hostname))) {
 throw new Error('Production AUTH_ALLOWED_ORIGINS cannot contain localhost.');
}
if (env.NODE_ENV === 'production' && !env.FRONTEND_BASE_URL) {
 throw new Error('FRONTEND_BASE_URL is required in production to generate student activation links.');
}
if (env.NODE_ENV === 'production' && !env.REDIS_URL) {
 throw new Error('REDIS_URL is required in production for shared authentication rate limits.');
}
if (env.NODE_ENV === 'production' && env.FRONTEND_BASE_URL && ['localhost','127.0.0.1'].includes(new URL(env.FRONTEND_BASE_URL).hostname)) {
 throw new Error('Production FRONTEND_BASE_URL cannot contain localhost.');
}
if (env.NODE_ENV === 'production' && env.FRONTEND_BASE_URL && new URL(env.FRONTEND_BASE_URL).protocol !== 'https:') {
 throw new Error('Production FRONTEND_BASE_URL must use HTTPS.');
}
if (!!env.PAYSTACK_SECRET_KEY !== !!env.PAYSTACK_PUBLIC_KEY) {
 throw new Error('PAYSTACK_SECRET_KEY and PAYSTACK_PUBLIC_KEY must be configured together.');
}
if (env.PAYSTACK_SECRET_KEY && (!env.PAYSTACK_CALLBACK_URL || !env.PAYMENT_PAGE_URL)) {
 throw new Error('PAYSTACK_CALLBACK_URL and PAYMENT_PAGE_URL are required when Paystack credentials are configured.');
}
if (env.NODE_ENV === 'production' && [env.PAYSTACK_CALLBACK_URL, env.PAYMENT_PAGE_URL].some((value) => value && ['localhost','127.0.0.1'].includes(new URL(value).hostname))) {
 throw new Error('Production Paystack URLs cannot contain localhost.');
}
