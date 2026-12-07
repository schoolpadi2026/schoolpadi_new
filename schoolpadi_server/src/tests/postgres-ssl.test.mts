import assert from 'node:assert/strict';
import test from 'node:test';
import { createPostgresSslOptions, readPostgresCaCertificate } from '../config/postgres-ssl.js';

const sampleCa = '-----BEGIN CERTIFICATE-----\nVEVTVA==\n-----END CERTIFICATE-----\n';

test('PostgreSQL SSL stays disabled only when explicitly not enabled', () => {
  assert.equal(createPostgresSslOptions(false), undefined);
});

test('enabled SSL verifies the certificate chain and accepts the configured CA', () => {
  assert.deepEqual(createPostgresSslOptions(true), { require: true, rejectUnauthorized: true });
  assert.deepEqual(createPostgresSslOptions(true, sampleCa), {
    require: true,
    rejectUnauthorized: true,
    ca: sampleCa,
  });
});

test('a configured CA path must resolve to a readable PEM certificate', () => {
  assert.throws(() => readPostgresCaCertificate('missing-supabase-ca.crt'), /readable Supabase CA certificate/);
});
