import { Sequelize } from 'sequelize';
import { env } from './env.js';
import { assertDatabaseTargetAllowed } from './database-safety.js';
import { createPostgresSslOptions, readPostgresCaCertificate } from './postgres-ssl.js';
// Configuration only: no connection or migration is run at startup.
const caCertificate = env.DB_SSL_CA_CERT_PATH
  ? readPostgresCaCertificate(env.DB_SSL_CA_CERT_PATH)
  : undefined;
export const sequelize = new Sequelize(env.DB_NAME, env.DB_USER, env.DB_PASSWORD, {
 dialect:'postgres', host:env.DB_HOST, port:env.DB_PORT, logging:false,
 dialectOptions: { ssl: createPostgresSslOptions(env.DB_SSL, caCertificate) },
 hooks: { beforeConnect: () => assertDedicatedDatabase() },
 pool:{max:5,min:0,acquire:30000,idle:10000},
});

export function assertDedicatedDatabase(): void {
  assertDatabaseTargetAllowed({
    databaseName: env.DB_NAME,
    host: env.DB_HOST,
    allowSupabasePostgres: env.DB_ALLOW_SUPABASE_POSTGRES,
  });
}
