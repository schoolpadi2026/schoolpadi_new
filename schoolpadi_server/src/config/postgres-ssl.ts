import { readFileSync } from 'node:fs';

export interface PostgresSslOptions {
  require: true;
  rejectUnauthorized: true;
  ca?: string;
}

export function createPostgresSslOptions(enabled: boolean, caCertificate?: string): PostgresSslOptions | undefined {
  if (!enabled) return undefined;
  return {
    require: true,
    rejectUnauthorized: true,
    ...(caCertificate ? { ca: caCertificate } : {}),
  };
}

export function readPostgresCaCertificate(path: string): string {
  let certificate: string;
  try {
    certificate = readFileSync(path, 'utf8');
  } catch {
    throw new Error('DB_SSL_CA_CERT_PATH must point to a readable Supabase CA certificate file.');
  }
  if (!certificate.includes('-----BEGIN CERTIFICATE-----') || !certificate.includes('-----END CERTIFICATE-----')) {
    throw new Error('DB_SSL_CA_CERT_PATH must point to a PEM-encoded CA certificate.');
  }
  return certificate;
}
