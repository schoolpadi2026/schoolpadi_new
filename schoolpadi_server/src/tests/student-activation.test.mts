import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import type { Transaction } from 'sequelize';
import type { StudentActivationEmailPayload } from '../registration/email.js';

process.env.NODE_ENV = 'test';
process.env.ACCESS_TOKEN_SECRET = 'student-activation-test-secret-at-least-thirty-two-characters';
process.env.AUTH_ALLOWED_ORIGINS = 'http://localhost:3000';
process.env.FRONTEND_BASE_URL = 'http://localhost:3000';
process.env.RESEND_API_KEY = 're_test_student_activation_only';
process.env.RESEND_FROM_EMAIL = 'onboarding@resend.dev';

const { PortalRepository } = await import('../portals/repository.js');
const { StudentAdmissionService } = await import('../portals/student-admission-service.js');
const { decryptRegistrationPayload, ResendRegistrationMailer } = await import('../registration/email.js');
const { StudentActivationService } = await import('../auth/student-activation.js');
const { createRateLimiter, MemoryRateLimitStore } = await import('../auth/rate-limit.js');
const { hashPassword } = await import('../auth/passwords.js');
const { AuthService } = await import('../auth/service.js');
const { createStudentSchema } = await import('../portals/schemas.js');

const studentInput = {
  admissionNumber: 'ADM-A1', firstName: 'Ada', lastName: 'Student', gender: null, dateOfBirth: '2015-04-03',
  guardian: { fullName: 'Parent Student', relationship: 'Parent', email: 'parent@example.test', phone: null },
  enrollment: { classId: '11111111-1111-4111-8111-111111111111', academicYearId: '22222222-2222-4222-8222-222222222222', enrolledOn: '2026-08-15' },
};

test('student creation enqueues encrypted activation email and allows siblings to share guardian email', async () => {
  const writes: Array<{ sql: string; bind: Record<string, unknown> }> = [];
  const database = {
    async query<T>(sql: string, options: { bind: Record<string, unknown> }) {
      writes.push({ sql, bind: options.bind });
      if (sql.includes('SELECT c.id FROM classes')) return [{ id: studentInput.enrollment.classId }] as T[];
      if (sql.includes("lower(name)='student'")) return [{ id: 'role-id' }] as T[];
      return [] as T[];
    },
    async transaction<T>(callback: (transaction: Transaction) => Promise<T>) { return callback({} as Transaction); },
  };
  const service = new StudentAdmissionService(new PortalRepository(database), async () => false);
  const first = await service.admit('school-id', studentInput);
  const second = await service.admit('school-id', { ...studentInput, admissionNumber: 'ADM-A2', firstName: 'Ben' });
  const outboxRows = writes.filter(({ sql }) => sql.includes('INSERT INTO registration_email_outbox'));
  const activationRows = writes.filter(({ sql }) => sql.includes('INSERT INTO student_activation_tokens'));
  assert.equal(first.activation_email_status, 'queued');
  assert.equal(second.activation_email_status, 'queued');
  assert.equal(outboxRows.length, 2);
  assert.equal(activationRows.length, 2);
  assert.ok(outboxRows.every(({ bind }) => bind.recipient === 'parent@example.test'));
  for (const { bind } of outboxRows) {
    const encrypted = String(bind.payload);
    assert.ok(!encrypted.includes('http://localhost:3000/student/activate?token='));
    const payload = decryptRegistrationPayload<StudentActivationEmailPayload>(encrypted);
    assert.ok('kind' in payload && payload.kind === 'student_activation');
    const activationUrl = new URL(payload.activationUrl);
    assert.equal(activationUrl.search, '');
    assert.equal(activationUrl.origin, process.env.FRONTEND_BASE_URL);
    const activationToken = new URLSearchParams(activationUrl.hash.slice(1)).get('token');
    assert.ok(activationToken);
    assert.equal(activationRows.some(({ bind: tokenBind }) => tokenBind.tokenHash === createHash('sha256').update(activationToken!).digest('hex')), true);
    assert.ok(!JSON.stringify(bind).includes(activationToken!));
    assert.ok(!JSON.stringify(bind).includes('AdminEnteredPassword'));
  }
});

test('student admission rejects absent or invalid guardian activation email', () => {
  assert.equal(createStudentSchema.safeParse(studentInput).success, true);
  assert.equal(createStudentSchema.safeParse({ ...studentInput, guardian: { ...studentInput.guardian, email: null } }).success, false);
  assert.equal(createStudentSchema.safeParse({ ...studentInput, guardian: { ...studentInput.guardian, email: 'not-an-email' } }).success, false);
  assert.equal(createStudentSchema.safeParse({ ...studentInput, initialPassword: 'AdminEnteredPassword123' }).success, false);
});

test('Resend activation email contains the one-time link and no password', async () => {
  const originalFetch = globalThis.fetch;
  let outgoing: Request | undefined;
  globalThis.fetch = async (input, init) => {
    outgoing = new Request(input, init);
    return new Response('{"id":"email_test"}', { status: 200 });
  };
  try {
    await new ResendRegistrationMailer().send({
      idempotencyKey: 'student-activation/outbox-id', to: 'parent@example.test', from: 'onboarding@resend.dev',
      payload: { kind: 'student_activation', studentName: '<Ada>', admissionNumber: 'ADM-A1', activationUrl: 'https://school.test/student/activate#token=private-link-token' },
    });
    assert.ok(outgoing);
    assert.equal(outgoing.headers.get('idempotency-key'), 'student-activation/outbox-id');
    const body = await outgoing.json() as { subject: string; html: string; to: string[] };
    assert.deepEqual(body.to, ['parent@example.test']);
    assert.match(body.subject, /Activate your SchoolPadi Student Portal account/);
    assert.ok(body.html.includes('#token=private-link-token'));
    assert.ok(body.html.includes('&lt;Ada&gt;'));
    assert.ok(!body.html.toLowerCase().includes('password:'));
  } finally { globalThis.fetch = originalFetch; }
});

test('valid activation is single-use, sets the chosen password, and enables admission-number login', async () => {
  const rawToken = 'a'.repeat(43);
  const expectedHash = createHash('sha256').update(rawToken).digest('hex');
  const writes: Array<{ sql: string; bind: Record<string, unknown> }> = [];
  let used = false;
  let userStatus = 'invited';
  let membershipStatus = 'invited';
  const database = {
    async query<T>(sql: string, options: { bind: Record<string, unknown> }) {
      writes.push({ sql, bind: options.bind });
      if (sql.includes('FROM student_activation_tokens t')) {
        return (!used && userStatus === 'invited' && membershipStatus === 'invited' && options.bind.hash === expectedHash
          ? [{ id: 'token-id', user_id: 'user-id', school_id: 'school-id' }] : []) as T[];
      }
      if (sql.startsWith('UPDATE users')) userStatus = 'active';
      if (sql.startsWith('UPDATE school_memberships')) membershipStatus = 'active';
      if (sql.startsWith('UPDATE student_activation_tokens')) used = true;
      return [] as T[];
    },
    async transaction<T>(callback: (transaction: Transaction) => Promise<T>) { return callback({} as Transaction); },
  };
  const password = 'ChosenStudentPassword123';
  const activation = new StudentActivationService(database as never, hashPassword);
  assert.equal(await activation.activate(rawToken, password), true);
  const storedHash = writes.find(({ sql }) => sql.startsWith('UPDATE users'))?.bind.passwordHash as string;
  assert.ok(storedHash);
  assert.notEqual(storedHash, password);
  assert.ok(!JSON.stringify(writes).includes(rawToken));
  assert.ok(!JSON.stringify(writes).includes(password));
  assert.equal(userStatus, 'active');
  assert.equal(membershipStatus, 'active');
  assert.equal(await activation.activate(rawToken, password), false);

  const candidate = {
    user_id: 'user-id', email: null, password_hash: storedHash, must_change_password: false, temporary_password_expires_at: null,
    user_status: userStatus, membership_id: 'membership-id', membership_status: membershipStatus, school_code_login: false,
    school_id: 'school-id', school_code: 'SCH', school_name: 'School', school_status: 'active', roles: ['student'],
    student_id: 'student-id', student_status: 'active', student_name: 'Ada Student',
  };
  const auth = new AuthService({
    async findCandidates(portal, identifier) { return portal === 'student' && identifier.toLowerCase() === 'adm-a1' ? [candidate] : []; },
    async createSession() { return 'session-id'; }, async resolveAccess() { return null; }, async rotateRefresh() { return { status: 'invalid' }; },
    async revokeByRefresh() {}, async revokeSession() {}, async revokeMembershipSessions() {},
  }, { accessSecret: process.env.ACCESS_TOKEN_SECRET!, accessTtlSeconds: 600, refreshTtlDays: 1 });
  assert.ok(await auth.login('student', 'ADM-A1', password));
});

test('invalid, expired, and used activation tokens are rejected without changing account status', async () => {
  for (const scenario of ['invalid', 'expired', 'used']) {
    let status = 'invited';
    const database = {
      async query<T>(sql: string) {
        if (sql.includes('FROM student_activation_tokens t')) return [] as T[];
        if (sql.startsWith('UPDATE users')) status = 'active';
        return [] as T[];
      },
      async transaction<T>(callback: (transaction: Transaction) => Promise<T>) { return callback({} as Transaction); },
    };
    let hashCalls = 0;
    const service = new StudentActivationService(database as never, async () => { hashCalls++; return 'hash'; });
    assert.equal(await service.activate(`${scenario}-${'x'.repeat(40)}`, 'ChosenPassword123'), false);
    assert.equal(status, 'invited');
    assert.equal(hashCalls, 0);
  }
});

test('activation rate limit blocks excess requests from one client', async () => {
  const middleware = createRateLimiter({ policy: 'student-activation-test', rules: [{ name: 'ip', limit: 2, windowMs: 60_000 }], store: new MemoryRateLimitStore() });
  const invoke = async () => {
    let status = 200;
    let continued = false;
    const response = {
      setHeader() { return this; },
      status(value: number) { status = value; return this; },
      json() { return this; },
    };
    await middleware({ headers: {}, socket: { remoteAddress: '192.0.2.9' } } as never, response as never, (() => { continued = true; }) as never);
    return { status, continued };
  };
  assert.deepEqual(await invoke(), { status: 200, continued: true });
  assert.deepEqual(await invoke(), { status: 200, continued: true });
  assert.deepEqual(await invoke(), { status: 429, continued: false });
});

test('concurrent activation requests cannot consume one token twice', async () => {
  const rawToken = 'c'.repeat(43);
  const expectedHash = createHash('sha256').update(rawToken).digest('hex');
  let used = false;
  let transactionQueue = Promise.resolve();
  const database = {
    async query<T>(sql: string, options: { bind: Record<string, unknown> }) {
      if (sql.includes('FROM student_activation_tokens t')) {
        return (!used && options.bind.hash === expectedHash
          ? [{ id: 'token-id', user_id: 'user-id', school_id: 'school-id' }] : []) as T[];
      }
      if (sql.startsWith('UPDATE student_activation_tokens')) used = true;
      return [] as T[];
    },
    async transaction<T>(callback: (transaction: Transaction) => Promise<T>) {
      let release!: () => void;
      const previous = transactionQueue;
      transactionQueue = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      try { return await callback({} as Transaction); } finally { release(); }
    },
  };
  const service = new StudentActivationService(database as never, async () => 'argon-hash');
  const results = await Promise.all([service.activate(rawToken, 'ChosenPassword123'), service.activate(rawToken, 'ChosenPassword123')]);
  assert.equal(results.filter(Boolean).length, 1);
});
