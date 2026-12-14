import assert from 'node:assert/strict';
import test from 'node:test';

process.env.NODE_ENV = 'test';
process.env.ACCESS_TOKEN_SECRET = 'registration-test-secret-at-least-thirty-two-characters';
process.env.FRONTEND_BASE_URL = 'http://localhost:3000';
process.env.RESEND_API_KEY = 're_test_mock_only';
process.env.RESEND_FROM_EMAIL = 'onboarding@resend.dev';

const { schoolRegistrationSchema } = await import('../routes/registration.routes.js');
const { encryptRegistrationPayload, decryptRegistrationPayload, ResendRegistrationMailer } = await import('../registration/email.js');
const { SchoolRegistrationService } = await import('../registration/service.js');
const { sequelize } = await import('../config/database.js');
const { initializeModels } = await import('../models/index.js');

const valid = {
  school: ' Bright Futures Academy ', contact: ' Ada Owner ', email: 'ada@example.test', phone: '08012345678',
  level: 'primary', students: '250', source: 'referral', message: 'Please call after 2pm',
};

test('school registration validates and normalizes existing enquiry fields', () => {
  const parsed = schoolRegistrationSchema.parse(valid);
  assert.equal(parsed.school, 'Bright Futures Academy');
  assert.equal(parsed.contact, 'Ada Owner');
  assert.equal(parsed.phone, '+2348012345678');
  assert.equal(parsed.students, '250');
  assert.equal(schoolRegistrationSchema.safeParse({ ...valid, email: 'not-an-email' }).success, false);
  assert.equal(schoolRegistrationSchema.safeParse({ ...valid, phone: '123' }).success, false);
  assert.equal(schoolRegistrationSchema.safeParse({ ...valid, password: 'forbidden' }).success, false);
  assert.equal(schoolRegistrationSchema.safeParse({ ...valid, school: '' }).success, false);
});

test('registration email credentials are encrypted and tampering is rejected', () => {
  const payload = { schoolName: 'School', schoolCode: 'SP-ABC', administratorEmail: 'admin@example.test', temporaryPassword: 'LongRandomPass9' };
  const encrypted = encryptRegistrationPayload(payload, process.env.ACCESS_TOKEN_SECRET);
  assert.ok(!encrypted.includes(payload.temporaryPassword));
  assert.deepEqual(decryptRegistrationPayload(encrypted, process.env.ACCESS_TOKEN_SECRET), payload);
  const parts = encrypted.split('.');
  parts[2] = `${parts[2]}x`;
  assert.throws(() => decryptRegistrationPayload(parts.join('.'), process.env.ACCESS_TOKEN_SECRET));
});

test('new school provisioning passes one transaction to every provisioning query', async () => {
  const database = sequelize as unknown as {
    query: (sql: string, options?: { transaction?: unknown }) => Promise<unknown>;
    transaction: (work: (transaction: unknown) => Promise<unknown>) => Promise<unknown>;
  };
  const originalQuery = database.query;
  const originalTransaction = database.transaction;
  const statements: Array<{ sql: string; transaction?: unknown }> = [];
  const transaction = {};
  database.query = async (sql, options) => { statements.push({ sql, transaction: options?.transaction }); return []; };
  database.transaction = async (work) => work(transaction);
  try {
    const service = new SchoolRegistrationService({ send: async () => {} });
    service.deliverOne = async () => true;
    await service.register({
      schoolName: 'Provisioned School', contactName: 'School Admin', email: 'provision@example.test',
      phone: '+2348012345678', level: null, approximateStudents: null, source: null, message: null,
    });
    const inserts = statements.filter(({ sql }) => /INSERT INTO (schools|users|school_memberships|roles|membership_roles|school_registration_details|registration_email_outbox)/i.test(sql));
    for (const table of ['schools', 'users', 'school_memberships', 'roles', 'membership_roles', 'school_registration_details', 'registration_email_outbox']) {
      assert.ok(inserts.some(({ sql }) => sql.toLowerCase().includes(`insert into ${table}`)), `missing ${table} insert`);
    }
    assert.equal(inserts.filter(({ sql }) => sql.toLowerCase().includes('insert into roles')).length, 2);
    assert.ok(inserts.every((query) => query.transaction === transaction));
  } finally {
    database.query = originalQuery;
    database.transaction = originalTransaction;
  }
});

test('provisioning failure propagates out of the transaction callback', async () => {
  const database = sequelize as unknown as {
    query: (sql: string, options?: { transaction?: unknown }) => Promise<unknown>;
    transaction: (work: (transaction: unknown) => Promise<unknown>) => Promise<unknown>;
  };
  const originalQuery = database.query;
  const originalTransaction = database.transaction;
  const transaction = {};
  let rolledBack = false;
  let priorWrites = 0;
  database.query = async (sql, options) => {
    assert.equal(options?.transaction, transaction);
    if (/INSERT INTO school_registration_details/i.test(sql)) throw new Error('injected provisioning failure');
    priorWrites++;
    return [];
  };
  database.transaction = async (work) => {
    try { return await work(transaction); }
    catch (error) { rolledBack = true; throw error; }
  };
  try {
    const service = new SchoolRegistrationService({ send: async () => {} });
    await assert.rejects(() => service.register({
      schoolName: 'Rollback School', contactName: 'School Admin', email: 'rollback@example.test',
      phone: '+2348012345678', level: null, approximateStudents: null, source: null, message: null,
    }), /injected provisioning failure/);
    assert.ok(priorWrites >= 6, 'failure is injected after the main records were attempted');
    assert.equal(rolledBack, true);
  } finally {
    database.query = originalQuery;
    database.transaction = originalTransaction;
  }
});

test('registration Sequelize models match the migration table and column types', () => {
  const model = initializeModels(sequelize).RegistrationEmailOutbox!;
  const attributes = model.getAttributes();
  assert.equal(model.getTableName(), 'registration_email_outbox');
  assert.equal(String(attributes.recipient!.type), 'VARCHAR(320)');
  assert.equal(String(attributes.status!.type), 'VARCHAR(20)');
  assert.equal(String(attributes.attempts!.type), 'INTEGER');
  assert.equal(String(attributes.last_error_code!.type), 'VARCHAR(80)');
  assert.equal(String(attributes.encrypted_payload!.type), 'TEXT');
  assert.equal(attributes.encrypted_payload!.allowNull, true);
});

test('outbox provider rejection logs safe diagnostics, retains encrypted credentials, and schedules a retry', async () => {
  const database = sequelize as unknown as {
    query: (sql: string, options?: { bind?: Record<string, unknown>; transaction?: unknown }) => Promise<unknown>;
    transaction: (work: (transaction: unknown) => Promise<unknown>) => Promise<unknown>;
  };
  const originalQuery = database.query;
  const originalTransaction = database.transaction;
  const encrypted = encryptRegistrationPayload({ schoolName: 'School', schoolCode: 'SP-TEST', administratorEmail: 'admin@example.test', temporaryPassword: 'SecretTemporaryPass123' });
  const writes: Array<{ sql: string; bind?: Record<string, unknown> }> = [];
  database.transaction = async (work) => work({});
  database.query = async (sql, options) => {
    writes.push({ sql, bind: options?.bind });
    if (/UPDATE registration_email_outbox\s+SET status='sending'/i.test(sql)) return [{ id: 'outbox-test' }];
    if (/SELECT o\.id,o\.email_type,o\.recipient/i.test(sql)) return [{ id: 'outbox-test', email_type: 'school_registration', recipient: 'admin@example.test', encrypted_payload: encrypted, user_id: 'user-test', must_change_password: true, temporary_password_expires_at: new Date(Date.now() + 60_000) }];
    if (/SELECT attempts FROM registration_email_outbox/i.test(sql)) return [{ attempts: 0 }];
    return [];
  };
  const originalError = console.error;
  const logged: unknown[][] = [];
  console.error = (...values: unknown[]) => { logged.push(values); };
  try {
    const service = new SchoolRegistrationService({ send: async () => { throw Object.assign(new Error('Registration email delivery failed.'), {
      providerStatus: 403, providerCode: 'validation_error', providerMessage: 'Testing sender denied for [email redacted]',
    }); } });
    assert.equal(await service.deliverOne('outbox-test'), false);
    const retry = writes.find(({ sql }) => /SET status='pending',attempts=/i.test(sql));
    assert.ok(retry);
    assert.equal(retry.bind?.attempts, 1);
    assert.equal(retry.bind?.error, 'validation_error');
    assert.ok(!JSON.stringify(writes).includes('SecretTemporaryPass123'));
    const loggedText = JSON.stringify(logged);
    assert.match(loggedText, /Resend rejected an email delivery request/);
    assert.match(loggedText, /403/);
    assert.match(loggedText, /validation_error/);
    assert.match(loggedText, /\[email redacted\]/);
    assert.doesNotMatch(loggedText, /admin@example\.test|SecretTemporaryPass123|outbox-test/);
  } finally {
    console.error = originalError;
    database.query = originalQuery;
    database.transaction = originalTransaction;
  }
});

test('successful outbox delivery clears encrypted temporary credentials', async () => {
  const database = sequelize as unknown as {
    query: (sql: string, options?: { bind?: Record<string, unknown> }) => Promise<unknown>;
    transaction: (work: (transaction: unknown) => Promise<unknown>) => Promise<unknown>;
  };
  const originalQuery = database.query;
  const originalTransaction = database.transaction;
  const encrypted = encryptRegistrationPayload({ schoolName: 'School', schoolCode: 'SP-TEST', administratorEmail: 'admin@example.test', temporaryPassword: 'SecretTemporaryPass123' });
  const updates: Array<{ sql: string; bind?: Record<string, unknown> }> = [];
  database.transaction = async (work) => work({});
  database.query = async (sql, options) => {
    updates.push({ sql, bind: options?.bind });
    if (/UPDATE registration_email_outbox\s+SET status='sending'/i.test(sql)) return [{ id: 'outbox-test' }];
    if (/SELECT o\.id,o\.email_type,o\.recipient/i.test(sql)) return [{ id: 'outbox-test', email_type: 'school_registration', recipient: 'admin@example.test', encrypted_payload: encrypted, user_id: 'user-test', must_change_password: true, temporary_password_expires_at: new Date(Date.now() + 60_000) }];
    return [];
  };
  try {
    let deliveredPassword = '';
    const service = new SchoolRegistrationService({ send: async ({ payload }) => { if (!('kind' in payload)) deliveredPassword = payload.temporaryPassword; } });
    assert.equal(await service.deliverOne('outbox-test'), true);
    assert.equal(deliveredPassword, 'SecretTemporaryPass123');
    const sent = updates.find(({ sql }) => /SET status='sent',encrypted_payload=NULL/i.test(sql));
    assert.ok(sent, 'sent transition clears encrypted_payload');
    assert.ok(!JSON.stringify(sent.bind).includes('SecretTemporaryPass123'));
  } finally {
    database.query = originalQuery;
    database.transaction = originalTransaction;
  }
});

test('expired activation outbox entries are failed without calling Resend or retrying an unusable link', async () => {
  const database = sequelize as unknown as {
    query: (sql: string, options?: { bind?: Record<string, unknown>; transaction?: unknown }) => Promise<unknown>;
    transaction: (work: (transaction: unknown) => Promise<unknown>) => Promise<unknown>;
  };
  const originalQuery = database.query;
  const originalTransaction = database.transaction;
  const encrypted = encryptRegistrationPayload({
    kind: 'student_activation' as const,
    studentName: 'Ada Student', admissionNumber: 'ADM-A1',
    activationUrl: 'https://school.test/student/activate#token=expired-raw-token',
  });
  const writes: Array<{ sql: string; bind?: Record<string, unknown> }> = [];
  database.transaction = async (work) => work({});
  database.query = async (sql, options) => {
    writes.push({ sql, bind: options?.bind });
    if (/UPDATE registration_email_outbox\s+SET status='sending'/i.test(sql)) return [{ id: 'expired-outbox' }];
    if (/SELECT o\.id,o\.email_type,o\.recipient/i.test(sql)) return [{ id: 'expired-outbox', email_type: 'student_activation', recipient: 'parent@example.test', encrypted_payload: encrypted, user_id: 'user-test', must_change_password: false, temporary_password_expires_at: null }];
    if (/FROM student_activation_tokens t/i.test(sql)) return [];
    return [];
  };
  try {
    let sends = 0;
    const service = new SchoolRegistrationService({ send: async () => { sends++; } });
    assert.equal(await service.deliverOne('expired-outbox'), false);
    assert.equal(sends, 0);
    const failed = writes.find(({ sql }) => /SET status='failed',encrypted_payload=NULL/i.test(sql));
    assert.ok(failed);
    assert.equal(failed.bind?.id, 'expired-outbox');
    assert.ok(writes.some(({ sql }) => /ACTIVATION_LINK_NO_LONGER_USABLE/.test(sql)));
    assert.ok(!JSON.stringify(writes).includes('expired-raw-token'));
  } finally {
    database.query = originalQuery;
    database.transaction = originalTransaction;
  }
});

test('Resend registration mailer sends one idempotent request and escapes untrusted content', async () => {
  const originalFetch = globalThis.fetch;
  let observed: Request | undefined;
  globalThis.fetch = async (input, init) => {
    observed = new Request(input, init);
    return new Response('{"id":"email_test"}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const mailer = new ResendRegistrationMailer();
    await mailer.send({
      idempotencyKey: 'school-registration/outbox-id', to: 'admin@example.test', from: 'onboarding@resend.dev',
      payload: { schoolName: '<img src=x>', schoolCode: 'SP-ABC', administratorEmail: 'admin@example.test', temporaryPassword: 'LongRandomPass9' },
    });
    assert.ok(observed);
    assert.equal(observed.headers.get('idempotency-key'), 'school-registration/outbox-id');
    const body = await observed.json() as { html: string; to: string[] };
    assert.deepEqual(body.to, ['admin@example.test']);
    assert.ok(body.html.includes('&lt;img src=x&gt;'));
    assert.ok(!body.html.includes('<img src=x>'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Resend provider failures retain sanitized diagnostic fields without exposing response data in the error message', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    name: 'rate_limit',
    message: 'Recipient parent@example.test cannot use https://school.test/activate#token=private-link-token with key re_secret_1234567890',
  }), { status: 429 });
  try {
    const mailer = new ResendRegistrationMailer();
    await assert.rejects(() => mailer.send({
      idempotencyKey: 'school-registration/outbox-id', to: 'admin@example.test', from: 'onboarding@resend.dev',
      payload: { schoolName: 'School', schoolCode: 'SP-ABC', administratorEmail: 'admin@example.test', temporaryPassword: 'LongRandomPass9' },
    }), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, 'Registration email delivery failed.');
      const details = error as Error & { providerStatus: number; providerCode: string; providerMessage: string };
      assert.equal(details.providerStatus, 429);
      assert.equal(details.providerCode, 'rate_limit');
      assert.match(details.providerMessage, /\[email redacted\]/);
      assert.match(details.providerMessage, /\[url redacted\]/);
      assert.match(details.providerMessage, /\[secret redacted\]/);
      assert.doesNotMatch(details.providerMessage, /parent@example\.test|private-link-token|re_secret/);
      return true;
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
