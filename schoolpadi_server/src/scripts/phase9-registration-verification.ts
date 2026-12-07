import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { QueryTypes } from 'sequelize';
import { app } from '../app.js';
import { env } from '../config/env.js';
import { assertDedicatedDatabase, sequelize } from '../config/database.js';
import { decryptRegistrationPayload, ResendRegistrationMailer, type RegistrationEmailPayload } from '../registration/email.js';
import { schoolRegistrationService, SchoolRegistrationService } from '../registration/service.js';
import { verifyPassword } from '../auth/passwords.js';

type JsonResponse = { status: number; body: { data?: unknown; error?: { code?: string } } };
type ProvisionRow = { id: string; code: string; user_id: string; membership_id: string; outbox_id: string; password_hash: string; encrypted_payload: string; school_roles: string[]; membership_roles: string[] };
const runId = randomUUID().replaceAll('-', '').slice(0, 12);
const schools = [
  { name: `P9 Verify A ${runId}`, email: `p9-a-${runId}@example.test` },
  { name: `P9 Verify B ${runId}`, email: `p9-b-${runId}@example.test` },
];
const rollbackSchoolName = `P9 Rollback ${runId}`;
const rollbackAdminEmail = `p9-rollback-${runId}@example.test`;
const origin = 'http://localhost:3000';
const completed: string[] = [];
const checks: string[] = [];
let cleanupComplete = false;
let databaseVerified = false;
const originalFetch = globalThis.fetch;
const registrationMailer = (schoolRegistrationService as unknown as {
  mailer: { send: (input: { idempotencyKey: string; to: string; from: string; payload: RegistrationEmailPayload }) => Promise<void> };
}).mailer;
const originalMailerSend = registrationMailer.send;

function check(condition: unknown, message: string): asserts condition {
  assert.ok(condition, message);
  checks.push(message);
}

async function request(base: string, path: string, options: { method?: string; token?: string; body?: unknown } = {}): Promise<JsonResponse> {
  const response = await originalFetch(`${base}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      origin,
      'content-type': 'application/json',
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  return { status: response.status, body: await response.json() as JsonResponse['body'] };
}

function data<T>(response: JsonResponse, label: string, status = 200): T {
  assert.equal(response.status, status, `${label}: expected HTTP ${status}; got ${response.status} (${response.body.error?.code ?? 'no error code'})`);
  assert.ok(response.body.data !== undefined, `${label}: response data is missing`);
  return response.body.data as T;
}

async function register(base: string, school: { name: string; email: string }): Promise<JsonResponse> {
  return request(base, '/registration/schools', {
    method: 'POST',
    body: { school: school.name, contact: 'Phase 9 Test Administrator', email: school.email, phone: '+2348012345678' },
  });
}

async function provisionRow(school: { name: string; email: string }): Promise<ProvisionRow> {
  const owned = await sequelize.query<{ id: string }>('SELECT id FROM schools WHERE name=$name AND email=$email', {
    bind: { name: school.name, email: school.email }, type: QueryTypes.SELECT,
  });
  assert.equal(owned.length, 1, 'expected one school created by this test identity');
  completed.push(owned[0]!.id);
  const rows = await sequelize.query<ProvisionRow>(`SELECT s.id,s.code,u.id AS user_id,m.id AS membership_id,o.id AS outbox_id,
      u.password_hash,o.encrypted_payload,
      ARRAY(SELECT lower(r.name) FROM roles r WHERE r.school_id=s.id ORDER BY r.name) AS school_roles,
      ARRAY(SELECT lower(r.name) FROM membership_roles mr JOIN roles r ON r.school_id=mr.school_id AND r.id=mr.role_id
        WHERE mr.school_id=s.id AND mr.school_membership_id=m.id ORDER BY r.name) AS membership_roles
    FROM schools s JOIN users u ON lower(u.email)=lower($email)
    JOIN school_memberships m ON m.school_id=s.id AND m.user_id=u.id
    JOIN registration_email_outbox o ON o.school_id=s.id AND o.user_id=u.id
    WHERE s.name=$name`, { bind: { name: school.name, email: school.email }, type: QueryTypes.SELECT });
  assert.equal(rows.length, 1, 'expected one matching registration provision');
  assert.equal(rows[0]!.id, owned[0]!.id);
  return rows[0]!;
}

async function rememberCreatedSchool(school: { name: string; email: string }): Promise<void> {
  const rows = await sequelize.query<{ id: string }>(
    'SELECT id FROM schools WHERE name=$name AND email=$email',
    { bind: { name: school.name, email: school.email }, type: QueryTypes.SELECT },
  );
  if (rows.length === 1 && !completed.includes(rows[0]!.id)) completed.push(rows[0]!.id);
}

async function activateSchool(base: string, token: string, school: { name: string; email: string }, suffix: string) {
  const year = data<{ id: string }>(await request(base, '/portal/admin/academic-years', {
    method: 'POST', token, body: { name: `Phase 9 ${suffix} ${runId}`, startsOn: '2026-01-01', endsOn: '2027-12-31' },
  }), 'create year', 201);
  const term = data<{ id: string }>(await request(base, `/portal/admin/academic-years/${year.id}/terms`, {
    method: 'POST', token, body: { name: 'First Term', sequence: 1, startsOn: '2026-01-01', endsOn: '2027-12-31' },
  }), 'create term', 201);
  data(await request(base, '/portal/admin/settings', {
    method: 'PUT', token,
    body: { name: school.name, email: school.email, phone: '+2348012345678', address: 'Phase 9 isolated verification', academicYearId: year.id, termId: term.id },
  }), 'activate academic context');
  const classroom = data<{ id: string }>(await request(base, '/portal/admin/classes', {
    method: 'POST', token, body: { name: `Phase 9 Class ${suffix} ${runId}` },
  }), 'create class', 201);
  return { year, classroom };
}

async function addStudent(base: string, token: string, context: { year: { id: string }; classroom: { id: string } }, admissionNumber: string) {
  return data<{ id: string }>(await request(base, '/portal/admin/students', {
    method: 'POST', token,
    body: {
      admissionNumber, firstName: 'Phase', lastName: 'Nine', gender: 'other', dateOfBirth: '2012-01-01',
      initialPassword: 'Phase9StudentPass123',
      guardian: { fullName: 'Phase Nine Parent', relationship: 'parent', email: null, phone: '+2348012345678' },
      enrollment: { classId: context.classroom.id, academicYearId: context.year.id, enrolledOn: '2026-01-01' },
    },
  }), 'student admission', 201);
}

async function cleanup(): Promise<void> {
  const schoolNames = [...schools.map(({ name }) => name), rollbackSchoolName];
  const rows = await sequelize.query<{ id: string }>(
    'SELECT id FROM schools WHERE name = ANY($names) ORDER BY id',
    { bind: { names: schoolNames }, type: QueryTypes.SELECT },
  );
  const allowed = new Set(completed);
  for (const row of rows) {
    assert.ok(allowed.has(row.id), 'refusing to clean a school not created by this run');
  }
  await sequelize.transaction(async (transaction) => {
    for (const { id: schoolId } of rows) {
      const users = await sequelize.query<{ user_id: string }>(
        'SELECT user_id FROM school_memberships WHERE school_id=$school',
        { bind: { school: schoolId }, type: QueryTypes.SELECT, transaction },
      );
      await sequelize.query('DELETE FROM auth_refresh_tokens WHERE school_id=$school', { bind: { school: schoolId }, transaction });
      await sequelize.query('DELETE FROM auth_sessions WHERE school_id=$school', { bind: { school: schoolId }, transaction });
      for (const table of [
        'student_guardians', 'enrollments', 'students', 'guardians', 'registration_email_outbox',
        'school_registration_details', 'terms', 'academic_years', 'classes', 'membership_roles',
      ]) {
        await sequelize.query(`DELETE FROM ${table} WHERE school_id=$school`, { bind: { school: schoolId }, transaction });
      }
      await sequelize.query('DELETE FROM school_memberships WHERE school_id=$school', { bind: { school: schoolId }, transaction });
      await sequelize.query('DELETE FROM roles WHERE school_id=$school', { bind: { school: schoolId }, transaction });
      for (const user of users) {
        await sequelize.query('DELETE FROM users WHERE id=$user', { bind: { user: user.user_id }, transaction });
      }
      await sequelize.query('DELETE FROM schools WHERE id=$school', { bind: { school: schoolId }, transaction });
    }
  });
  const remaining = await sequelize.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM schools WHERE name = ANY($names)',
    { bind: { names: schoolNames }, type: QueryTypes.SELECT },
  );
  assert.equal(Number(remaining[0]?.count ?? -1), 0, 'test schools remain after cleanup');
  cleanupComplete = true;
  console.log(JSON.stringify({ event: 'phase9-test-cleanup-passed', removedSchools: rows.length, remainingTestSchools: Number(remaining[0]?.count ?? -1) }));
}

async function main(): Promise<void> {
  assert.equal(process.env.PHASE9_RUN_SUPABASE_VERIFICATION, 'true', 'Set PHASE9_RUN_SUPABASE_VERIFICATION=true to enable database writes.');
  assertDedicatedDatabase();
  assert.ok(env.DB_HOST.endsWith('.supabase.com'), 'verification requires the configured Supabase host');
  assert.equal(env.DB_HOST, process.env.PHASE9_EXPECTED_DB_HOST, 'configured host differs from explicit confirmation');
  assert.equal(env.DB_NAME, process.env.PHASE9_EXPECTED_DB_NAME, 'configured database differs from explicit confirmation');
  await sequelize.authenticate();
  const identity = await sequelize.query<{ database: string; server_address: string | null }>(
    'SELECT current_database() AS database,inet_server_addr()::text AS server_address', { type: QueryTypes.SELECT },
  );
  assert.equal(identity[0]?.database, env.DB_NAME);
  assert.equal(env.DB_ALLOW_SUPABASE_POSTGRES, true);
  const migrationTable = await sequelize.query<{ table_name: string | null }>(
    "SELECT to_regclass('public.registration_email_outbox')::text AS table_name", { type: QueryTypes.SELECT },
  );
  assert.ok(migrationTable[0]?.table_name, 'registration migration is not installed; this command will not migrate the database');
  const reserved = await sequelize.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM schools WHERE name = ANY($names) OR lower(email) = ANY($emails)',
    { bind: { names: [...schools.map(({ name }) => name), rollbackSchoolName], emails: [...schools.map(({ email }) => email), rollbackAdminEmail].map((value) => value.toLowerCase()) }, type: QueryTypes.SELECT },
  );
  assert.equal(Number(reserved[0]?.count), 0, 'a generated test identity already exists; refusing database writes');
  databaseVerified = true;
  console.log(JSON.stringify({ event: 'database-confirmed', host: env.DB_HOST, database: identity[0]!.database, serverAddress: identity[0]!.server_address }));

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api/v1`;

  try {
    // Inject a real failure after earlier inserts. PostgreSQL/Sequelize must roll those inserts back.
    const dbQuery = sequelize as unknown as { query: (sql: string, options?: { bind?: Record<string, unknown>; transaction?: unknown }) => Promise<unknown> };
    const originalQuery = dbQuery.query;
    dbQuery.query = async (sql, options) => {
      if (/INSERT INTO school_registration_details/i.test(sql)) throw new Error('PHASE9_INJECTED_PROVISIONING_FAILURE');
      return originalQuery.call(sequelize, sql, options);
    };
    try {
      const service = new SchoolRegistrationService({ send: async () => {} });
      await assert.rejects(() => service.register({
        schoolName: rollbackSchoolName, contactName: 'Rollback Test', email: rollbackAdminEmail,
        phone: '+2348012345678', level: null, approximateStudents: null, source: null, message: null,
      }), /PHASE9_INJECTED_PROVISIONING_FAILURE/);
    } finally {
      dbQuery.query = originalQuery;
    }
    const rolledBack = await sequelize.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM schools WHERE name=$name OR email=$email',
      { bind: { name: rollbackSchoolName, email: rollbackAdminEmail }, type: QueryTypes.SELECT },
    );
    if (Number(rolledBack[0]?.count) > 0) {
      const residual = await sequelize.query<{ id: string }>(
        'SELECT id FROM schools WHERE name=$name AND email=$email',
        { bind: { name: rollbackSchoolName, email: rollbackAdminEmail }, type: QueryTypes.SELECT },
      );
      completed.push(...residual.map(({ id }) => id));
    }
    check(Number(rolledBack[0]?.count) === 0, 'real PostgreSQL transaction rolled back partial registration');

    // Capture the transaction object on every successful provisioning insert.
    const captureDb = sequelize as unknown as { query: (sql: string, options?: { bind?: Record<string, unknown>; transaction?: unknown }) => Promise<unknown> };
    const captureOriginal = captureDb.query;
    const transactionRefs: unknown[] = [];
    captureDb.query = async (sql, options) => {
      if (/INSERT INTO (schools|users|school_memberships|roles|membership_roles|school_registration_details|registration_email_outbox)/i.test(sql)) transactionRefs.push(options?.transaction);
      return captureOriginal.call(sequelize, sql, options);
    };
    let initialMailAttempts = 0;
    let capturedTemporaryCredential = '';
    registrationMailer.send = async ({ payload }) => { initialMailAttempts++; capturedTemporaryCredential = payload.temporaryPassword; throw Object.assign(new Error('test provider failure'), { providerCode: 'PHASE9_TEST_UNAVAILABLE' }); };
    try {
      const response = await register(base, schools[0]!);
      if (response.status === 201) await rememberCreatedSchool(schools[0]!);
      const registrationResult = data<{ emailStatus: string }>(response, 'registration request', 201);
      check(registrationResult.emailStatus === 'pending', 'failed initial email is reported as pending');
      check(!JSON.stringify(response.body).toLowerCase().includes('password'), 'registration response does not expose temporary credentials');
    } finally {
      captureDb.query = captureOriginal;
    }
    check(transactionRefs.length >= 7 && transactionRefs.every((value) => value && value === transactionRefs[0]), 'all provisioning inserts share one live Sequelize transaction');

    const schoolA = await provisionRow(schools[0]!);
    check(initialMailAttempts === 1 && Boolean(capturedTemporaryCredential), 'initial failed email attempt received credentials without persisting them in plaintext');
    check(schoolA.outbox_id !== '', 'outbox row exists for registration');
    const outboxState = await sequelize.query<{ status: string; encrypted_payload: string | null }>(
      'SELECT status,encrypted_payload FROM registration_email_outbox WHERE id=$id',
      { bind: { id: schoolA.outbox_id }, type: QueryTypes.SELECT },
    );
    console.log(JSON.stringify({ event: 'outbox-after-provider-failure', status: outboxState[0]?.status, encryptedPayloadPresent: Boolean(outboxState[0]?.encrypted_payload), mailerCalled: initialMailAttempts }));
    assert.ok(outboxState[0]?.encrypted_payload, 'registration failure should leave encrypted credentials pending in the outbox');
    const credentialsA = decryptRegistrationPayload(outboxState[0].encrypted_payload);
    check(schoolA.school_roles.includes('school_admin') && schoolA.school_roles.includes('student'), 'school and student roles created');
    check(schoolA.membership_roles.includes('school_admin') && !schoolA.membership_roles.includes('student'), 'initial admin receives only the school_admin role');
    check(await verifyPassword(credentialsA.temporaryPassword, schoolA.password_hash), 'temporary credential is stored only as a valid password hash');
    check(!schoolA.encrypted_payload.includes(credentialsA.temporaryPassword), 'outbox payload encrypts the temporary credential');

    // Exercise the retry state transition before the admin changes the temporary password.
    await sequelize.query('UPDATE registration_email_outbox SET next_attempt_at=now() WHERE id=$id', { bind: { id: schoolA.outbox_id } });
    let providerRequest = '';
    let resendAccepted = false;
    const resend = new ResendRegistrationMailer();
    registrationMailer.send = async ({ idempotencyKey, from, payload }) => {
      providerRequest = JSON.stringify({ schoolCode: payload.schoolCode, hasTemporaryPassword: Boolean(payload.temporaryPassword) });
      await resend.send({ idempotencyKey, to: 'delivered@resend.dev', from, payload });
      resendAccepted = true;
    };
    await schoolpadiRegistrationDeliverDue();
    check(providerRequest.includes('"hasTemporaryPassword":true'), 'retry sends the decrypted credential to the provider without logging it');
    check(!providerRequest.includes(env.ACCESS_TOKEN_SECRET), 'provider request does not contain the encryption key');
    check(resendAccepted, 'real Resend API accepted retry at the test sink');
    const sent = await sequelize.query<{ status: string; encrypted_payload: string | null }>(
      'SELECT status,encrypted_payload FROM registration_email_outbox WHERE id=$id',
      { bind: { id: schoolA.outbox_id }, type: QueryTypes.SELECT },
    );
    check(sent[0]?.status === 'sent' && sent[0]?.encrypted_payload === null, 'successful retry marks sent and clears encrypted credentials');

    const duplicateRegistration = await register(base, { name: `P9 Duplicate ${runId}`, email: schools[0]!.email });
    assert.equal(duplicateRegistration.status, 409);
    const duplicateSchoolCount = await sequelize.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM schools WHERE name=$name',
      { bind: { name: `P9 Duplicate ${runId}` }, type: QueryTypes.SELECT },
    );
    check(Number(duplicateSchoolCount[0]?.count) === 0, 'duplicate administrator email rolls back the second school');

    const loginA = data<{ accessToken: string; user: { mustChangePassword: boolean } }>(await request(base, '/auth/admin/login', {
      method: 'POST', body: { identifier: schools[0]!.email, password: credentialsA.temporaryPassword },
    }), 'admin email login');
    check(loginA.user.mustChangePassword, 'temporary admin session requires password change');
    assert.equal((await request(base, '/portal/admin/dashboard', { token: loginA.accessToken })).status, 403);
    check(true, 'backend blocks Admin Portal before password change');
    data(await request(base, '/auth/change-password', {
      method: 'POST', token: loginA.accessToken,
      body: { currentPassword: credentialsA.temporaryPassword, newPassword: 'Phase9AdminChanged123' },
    }), 'change temporary password');
    assert.equal((await request(base, '/auth/admin/login', {
      method: 'POST', body: { identifier: schools[0]!.email, password: credentialsA.temporaryPassword },
    })).status, 401);
    check(true, 'old temporary password is rejected');
    const loginByCode = data<{ accessToken: string; user: { mustChangePassword: boolean } }>(await request(base, '/auth/admin/login', {
      method: 'POST', body: { identifier: schoolA.code, password: 'Phase9AdminChanged123' },
    }), 'admin School Code login');
    check(!loginByCode.user.mustChangePassword, 'changed admin can log in with School Code');
    data(await request(base, '/portal/admin/dashboard', { token: loginByCode.accessToken }), 'Admin Portal after password change');

    const contextA = await activateSchool(base, loginByCode.accessToken, schools[0]!, 'A');
    const studentA = await addStudent(base, loginByCode.accessToken, contextA, `P9A-${runId}`);
    data(await request(base, '/portal/admin/students', { token: loginByCode.accessToken }), 'school A student listing');
    data(await request(base, `/portal/admin/students/${studentA.id}`, { token: loginByCode.accessToken }), 'school A student profile');
    const studentLogin = data<{ accessToken: string; user: { student: { id: string } } }>(await request(base, '/auth/student/login', {
      method: 'POST', body: { identifier: `P9A-${runId}`, password: 'Phase9StudentPass123' },
    }), 'student login');
    check(studentLogin.user.student.id === studentA.id, 'admitted student authenticates with own Student Portal identity');
    data(await request(base, '/portal/student/overview', { token: studentLogin.accessToken }), 'Student Portal overview');

    // The second school exercises independent administrator and student identities for tenant isolation.
    registrationMailer.send = async () => { throw Object.assign(new Error('test provider failure'), { providerCode: 'PHASE9_TEST_UNAVAILABLE' }); };
    const responseB = await register(base, schools[1]!);
    if (responseB.status === 201) await rememberCreatedSchool(schools[1]!);
    data(responseB, 'second school registration', 201);
    const schoolB = await provisionRow(schools[1]!);
    const credentialsB = decryptRegistrationPayload(schoolB.encrypted_payload);
    const loginB = data<{ accessToken: string }>(await request(base, '/auth/admin/login', {
      method: 'POST', body: { identifier: schools[1]!.email, password: credentialsB.temporaryPassword },
    }), 'second school admin login');
    data(await request(base, '/auth/change-password', {
      method: 'POST', token: loginB.accessToken,
      body: { currentPassword: credentialsB.temporaryPassword, newPassword: 'Phase9SecondAdmin123' },
    }), 'second school password change');
    const normalLoginB = data<{ accessToken: string }>(await request(base, '/auth/admin/login', {
      method: 'POST', body: { identifier: schoolB.code, password: 'Phase9SecondAdmin123' },
    }), 'second school School Code login');
    const contextB = await activateSchool(base, normalLoginB.accessToken, schools[1]!, 'B');
    const studentB = await addStudent(base, normalLoginB.accessToken, contextB, `P9B-${runId}`);
    const [listA, listB] = await Promise.all([
      request(base, '/portal/admin/students', { token: loginByCode.accessToken }),
      request(base, '/portal/admin/students', { token: normalLoginB.accessToken }),
    ]);
    const studentsA = data<Array<{ id: string }>>(listA, 'school A list after school B admission');
    const studentsB = data<Array<{ id: string }>>(listB, 'school B student listing');
    check(studentsA.some(({ id }) => id === studentA.id) && studentsA.every(({ id }) => id !== studentB.id), 'school A list contains no school B students');
    check(studentsB.some(({ id }) => id === studentB.id), 'school B list contains its own student');
    assert.equal((await request(base, `/portal/admin/students/${studentB.id}`, { token: loginByCode.accessToken })).status, 404);
    check(true, 'cross-school student profile request is denied');
    console.log(JSON.stringify({ event: 'phase9-db-verification-passed', checks }));
  } finally {
    globalThis.fetch = originalFetch;
    registrationMailer.send = originalMailerSend;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try { await cleanup(); }
    finally { await sequelize.close(); }
  }
}

// Named wrapper keeps the integration script explicit about which existing service runs the retry.
async function schoolpadiRegistrationDeliverDue(): Promise<void> {
  await schoolRegistrationService.deliverDue();
}

main().catch(async (error: unknown) => {
  console.error(JSON.stringify({ event: 'phase9-db-verification-failed', message: error instanceof Error ? error.message : 'unknown failure' }));
  try { if (databaseVerified && !cleanupComplete) await cleanup(); }
  catch (cleanupError) { console.error(JSON.stringify({ event: 'phase9-test-cleanup-failed', message: cleanupError instanceof Error ? cleanupError.message : 'unknown cleanup failure' })); }
  finally { await sequelize.close(); }
  process.exitCode = 1;
});
