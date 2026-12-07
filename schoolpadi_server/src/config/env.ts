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
 AUTH_ALLOWED_ORIGINS: z.string().default('http://localhost:3000').refine((value) => value.split(',').every((origin) => {
  try { return new URL(origin.trim()).origin === origin.trim(); } catch { return false; }
 }), 'Set a comma-separated list of valid origins.'),
 RESEND_API_KEY: z.string().trim().optional(),
 RESEND_FROM_EMAIL: z.string().trim().optional(),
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
