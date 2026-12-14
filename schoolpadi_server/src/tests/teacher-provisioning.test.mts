import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import type { Transaction } from 'sequelize';
import type { StaffActivationEmailPayload } from '../registration/email.js';

process.env.NODE_ENV = 'test';
process.env.ACCESS_TOKEN_SECRET = 'teacher-provisioning-test-secret-at-least-thirty-two-characters';
process.env.FRONTEND_BASE_URL = 'https://school.example.test';
process.env.AUTH_ALLOWED_ORIGINS = 'https://school.example.test';

const { PortalRepository } = await import('../portals/repository.js');
const { TeacherProvisioningService } = await import('../portals/teacher-provisioning-service.js');
const { decryptRegistrationPayload } = await import('../registration/email.js');
const { StaffActivationService } = await import('../auth/staff-activation.js');
const { StudentActivationService } = await import('../auth/student-activation.js');
const { createTeacherSchema } = await import('../portals/schemas.js');

test('teacher activation requires a valid email and rejects administrator-supplied passwords', () => {
  assert.equal(createTeacherSchema.safeParse({ fullName: 'Ada Teacher', email: 'ada@example.test', phone: null }).success, true);
  assert.equal(createTeacherSchema.safeParse({ fullName: 'Ada Teacher', email: '', phone: null }).success, false);
  assert.equal(createTeacherSchema.safeParse({ fullName: 'Ada Teacher', email: 'not-an-email', phone: null }).success, false);
  assert.equal(createTeacherSchema.safeParse({ fullName: 'Ada Teacher', email: 'ada@example.test', phone: null, password: 'AdminPassword123' }).success, false);
});

test('teacher provisioning atomically creates teacher-only invited membership, token hash and encrypted outbox email', async () => {
  const calls: Array<{ sql: string; bind: Record<string, unknown> }> = [];
  let transactionFailed = false;
  const database = {
    async query<T>(sql: string, options: { bind: Record<string, unknown> }) {
      calls.push({ sql, bind: options.bind });
      if (sql.includes('FROM users WHERE lower(email)')) return [] as T[];
      if (sql.includes('SELECT name FROM schools')) return [{ name: 'Example Academy' }] as T[];
      if (sql.includes('SELECT id FROM roles')) return [] as T[];
      if (sql.includes('INSERT INTO roles')) return [{ id: 'teacher-role' }] as T[];
      if (sql.includes('INSERT INTO school_memberships')) return [{ id: options.bind.id }] as T[];
      if (sql.includes('INSERT INTO staff(')) return [{ id: options.bind.id, name: options.bind.name, email: options.bind.email, phone: options.bind.phone, status: 'active' }] as T[];
      return [] as T[];
    },
    async transaction<T>(callback: (transaction: Transaction) => Promise<T>) { try { return await callback({} as Transaction); } catch (error) { transactionFailed = true; throw error; } },
  };
  const repository = new PortalRepository(database);
  const service = new TeacherProvisioningService(repository, async () => true);
  const result = await service.create('school-id', { fullName: 'Ada Teacher', email: 'ada@example.test', phone: null });
  assert.equal(result.activation_email_status, 'queued');
  assert.equal(result.has_portal_account, true);
  assert.ok(calls.some(({ sql, bind }) => sql.includes("VALUES($id,$school,$user,'invited',false)") && bind.user));
  assert.ok(calls.some(({ sql }) => sql.includes('INSERT INTO membership_roles')));
  const roleWrite = calls.find(({ sql }) => sql.includes('INSERT INTO membership_roles'))!;
  assert.equal(roleWrite.bind.role, 'teacher-role');
  assert.ok(!calls.some(({ sql }) => sql.includes("'school_admin'")));
  const tokenWrite = calls.find(({ sql }) => sql.includes('INSERT INTO staff_activation_tokens'))!;
  const outboxWrite = calls.find(({ sql }) => sql.includes('INSERT INTO registration_email_outbox'))!;
  const payload = decryptRegistrationPayload<StaffActivationEmailPayload>(String(outboxWrite.bind.payload));
  const activationUrl = new URL(payload.activationUrl);
  const rawToken = new URLSearchParams(activationUrl.hash.slice(1)).get('token');
  assert.equal(payload.kind, 'staff_activation');
  assert.equal(payload.schoolName, 'Example Academy');
  assert.equal(activationUrl.origin, 'https://school.example.test');
  assert.equal(activationUrl.search, '');
  assert.equal(tokenWrite.bind.tokenHash, createHash('sha256').update(rawToken!).digest('hex'));
  assert.ok(!JSON.stringify(calls).includes(rawToken!));
  assert.ok(!JSON.stringify(calls).includes('AdaTeacherEnteredPassword'));
  assert.equal(transactionFailed, false);
});

test('teacher provisioning rejects duplicate email before creating a second account', async () => {
  let transactionCalls = 0;
  const database = {
    async query<T>(sql: string) {
      if (sql.includes('FROM users WHERE lower(email)')) return [{ id: 'existing-user' }] as T[];
      return [] as T[];
    },
    async transaction<T>(callback: (transaction: Transaction) => Promise<T>) { transactionCalls++; return callback({} as Transaction); },
  };
  const service = new TeacherProvisioningService(new PortalRepository(database), async () => true);
  await assert.rejects(service.create('school-id', { fullName: 'Ada Teacher', email: 'ada@example.test', phone: null }), /TEACHER_EMAIL_ALREADY_REGISTERED/);
  assert.equal(transactionCalls, 0);
});

test('teacher provisioning rolls back when the outbox insert fails', async () => {
  const sqlLog: string[] = [];
  let rolledBack = false;
  const database = {
    async query<T>(sql: string, options: { bind: Record<string, unknown> }) {
      sqlLog.push(sql);
      if (sql.includes('FROM users WHERE lower(email)')) return [] as T[];
      if (sql.includes('SELECT name FROM schools')) return [{ name: 'Example Academy' }] as T[];
      if (sql.includes('SELECT id FROM roles')) return [{ id: 'teacher-role' }] as T[];
      if (sql.includes('INSERT INTO school_memberships')) return [{ id: options.bind.id }] as T[];
      if (sql.includes('INSERT INTO staff(')) return [{ id: options.bind.id }] as T[];
      if (sql.includes('INSERT INTO registration_email_outbox')) throw new Error('outbox insert failed');
      return [] as T[];
    },
    async transaction<T>(callback: (transaction: Transaction) => Promise<T>) { try { return await callback({} as Transaction); } catch (error) { rolledBack = true; throw error; } },
  };
  const service = new TeacherProvisioningService(new PortalRepository(database), async () => true);
  await assert.rejects(service.create('school-id', { fullName: 'Ada Teacher', email: 'ada@example.test', phone: null }), /outbox insert failed/);
  assert.equal(rolledBack, true);
  assert.ok(sqlLog.some((sql) => sql.includes('INSERT INTO staff(')));
});

test('staff activation consumes the token, sets password and activates only the invited teacher membership', async () => {
  const rawToken = 'staff-token-' + 'x'.repeat(40);
  const expectedHash = createHash('sha256').update(rawToken).digest('hex');
  const calls: Array<{ sql: string; bind?: Record<string, unknown> }> = [];
  let used = false;
  let hashCalls = 0;
  const database = {
    async query<T>(sql: string, options: { bind?: Record<string, unknown> }) {
      calls.push({ sql, bind: options.bind });
      if (sql.includes('FROM staff_activation_tokens t')) return (!used && options.bind?.hash === expectedHash ? [{ id: 'token-id', user_id: 'user-id', school_id: 'school-id' }] : []) as T[];
      if (sql.startsWith('UPDATE staff_activation_tokens')) used = true;
      return [] as T[];
    },
    async transaction<T>(callback: (transaction: Transaction) => Promise<T>) { return callback({} as Transaction); },
  };
  const service = new StaffActivationService(database as never, async (password) => { hashCalls++; assert.equal(password, 'ChosenTeacherPassword123'); return 'argon-hash'; });
  assert.equal(await service.activate(rawToken, 'ChosenTeacherPassword123'), true);
  assert.equal(hashCalls, 1);
  assert.equal(used, true);
  assert.ok(calls.some(({ sql, bind }) => sql.startsWith('UPDATE users') && bind?.passwordHash === 'argon-hash'));
  assert.ok(calls.some(({ sql }) => sql.startsWith('UPDATE school_memberships')));
  assert.ok(calls.some(({ sql }) => sql.startsWith('UPDATE auth_sessions')));
  assert.ok(!JSON.stringify(calls).includes(rawToken));
  assert.ok(!JSON.stringify(calls).includes('ChosenTeacherPassword123'));
});

function staffActivationFixture(overrides: Partial<{
  used: boolean; expired: boolean; userStatus: string; membershipStatus: string; staffStatus: string;
  role: string; membershipSchool: string; staffSchool: string; failTokenUpdate: boolean;
}> = {}) {
  const rawToken = 'valid-staff-token-' + 'y'.repeat(40);
  const state = {
    used: false, expired: false, userStatus: 'invited', membershipStatus: 'invited', staffStatus: 'active',
    role: 'teacher', membershipSchool: 'school-id', staffSchool: 'school-id', failTokenUpdate: false,
    passwordHash: null as string | null, sessionRevoked: false, refreshRevoked: false,
    ...overrides,
  };
  const calls: Array<{ sql: string; bind?: Record<string, unknown> }> = [];
  let transactionTail = Promise.resolve();
  const database = {
    async query<T>(sql: string, options: { bind?: Record<string, unknown> } = {}) {
      calls.push({ sql, bind: options.bind });
      if (sql.includes('FROM staff_activation_tokens t')) {
        const eligible = options.bind?.hash === createHash('sha256').update(rawToken).digest('hex')
          && !state.used && !state.expired && state.userStatus === 'invited'
          && state.membershipStatus === 'invited' && state.staffStatus === 'active'
          && state.role === 'teacher' && state.membershipSchool === state.staffSchool;
        return (eligible ? [{ id: 'token-id', user_id: 'user-id', school_id: 'school-id' }] : []) as T[];
      }
      if (sql.startsWith('UPDATE users SET')) {
        state.passwordHash = String(options.bind?.passwordHash);
        state.userStatus = 'active';
      } else if (sql.startsWith('UPDATE school_memberships SET')) {
        state.membershipStatus = 'active';
      } else if (sql.startsWith('UPDATE staff_activation_tokens')) {
        if (state.failTokenUpdate) throw new Error('token consume failed');
        state.used = true;
      } else if (sql.startsWith('UPDATE auth_sessions')) {
        state.sessionRevoked = true;
      } else if (sql.startsWith('UPDATE auth_refresh_tokens')) {
        state.refreshRevoked = true;
      }
      return [] as T[];
    },
    async transaction<T>(callback: (transaction: Transaction) => Promise<T>) {
      const previous = transactionTail;
      let release!: () => void;
      transactionTail = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      const snapshot = { ...state };
      try { return await callback({} as Transaction); }
      catch (error) { Object.assign(state, snapshot); throw error; }
      finally { release(); }
    },
  };
  return { rawToken, state, calls, database };
}

test('staff activation rejects invalid, expired, used, disabled, uninvited, wrong-role and cross-tenant records before password hashing', async (t) => {
  const cases = [
    ['invalid token', { used: false }, 'different-token'],
    ['expired token', { expired: true }, undefined],
    ['used token', { used: true }, undefined],
    ['disabled staff', { staffStatus: 'inactive' }, undefined],
    ['already active user', { userStatus: 'active' }, undefined],
    ['active membership', { membershipStatus: 'active' }, undefined],
    ['wrong role', { role: 'school_admin' }, undefined],
    ['cross-tenant membership', { membershipSchool: 'other-school' }, undefined],
    ['cross-tenant staff profile', { staffSchool: 'other-school' }, undefined],
  ] as const;
  for (const [name, overrides, token] of cases) await t.test(name, async () => {
    const fixture = staffActivationFixture(overrides);
    let hashCalls = 0;
    const service = new StaffActivationService(fixture.database as never, async () => { hashCalls++; return 'unused'; });
    assert.equal(await service.activate(token ?? fixture.rawToken, 'ChosenTeacherPassword123'), false);
    assert.equal(hashCalls, 0);
  });
});

test('staff activation repeats tenant, role and token validity checks under locks', async () => {
  const fixture = staffActivationFixture();
  const service = new StaffActivationService(fixture.database as never, async () => 'argon-hash');
  assert.equal(await service.activate(fixture.rawToken, 'ChosenTeacherPassword123'), true);
  const validityQueries = fixture.calls.filter(({ sql }) => sql.includes('FROM staff_activation_tokens t'));
  assert.equal(validityQueries.length, 2);
  assert.ok(validityQueries[0]!.sql.includes('m.school_id=t.school_id'));
  assert.ok(validityQueries[0]!.sql.includes('sf.school_id=t.school_id'));
  assert.ok(validityQueries[0]!.sql.includes("lower(r.name)='teacher'"));
  assert.ok(validityQueries[1]!.sql.includes('FOR UPDATE OF t,u,m,sf,mr,r'));
});

test('concurrent staff activation requests consume one token only once', async () => {
  const fixture = staffActivationFixture();
  let hashCalls = 0;
  const service = new StaffActivationService(fixture.database as never, async () => { hashCalls++; await Promise.resolve(); return `argon-${hashCalls}`; });
  const results = await Promise.all([
    service.activate(fixture.rawToken, 'ChosenTeacherPassword123'),
    service.activate(fixture.rawToken, 'ChosenTeacherPassword123'),
  ]);
  assert.deepEqual(results.sort(), [false, true]);
  assert.equal(fixture.state.used, true);
  assert.equal(fixture.calls.filter(({ sql }) => sql.startsWith('UPDATE users SET')).length, 1);
});

test('staff activation transaction rolls back password, membership and token changes on failure', async () => {
  const fixture = staffActivationFixture({ failTokenUpdate: true });
  const service = new StaffActivationService(fixture.database as never, async () => 'argon-hash');
  await assert.rejects(service.activate(fixture.rawToken, 'ChosenTeacherPassword123'), /token consume failed/);
  assert.equal(fixture.state.userStatus, 'invited');
  assert.equal(fixture.state.membershipStatus, 'invited');
  assert.equal(fixture.state.passwordHash, null);
  assert.equal(fixture.state.used, false);
  assert.equal(fixture.state.sessionRevoked, false);
});

test('student activation cannot consume a staff activation token', async () => {
  const calls: string[] = [];
  const database = {
    async query<T>(sql: string) { calls.push(sql); return [] as T[]; },
    async transaction<T>(callback: (transaction: Transaction) => Promise<T>) { return callback({} as Transaction); },
  };
  let hashCalls = 0;
  const service = new StudentActivationService(database as never, async () => { hashCalls++; return 'unused'; });
  assert.equal(await service.activate('staff-only-token', 'ChosenStudentPassword123'), false);
  assert.ok(calls[0]?.includes('student_activation_tokens'));
  assert.equal(hashCalls, 0);
});

test('staff activation revokes existing access and refresh sessions after activation', async () => {
  const fixture = staffActivationFixture();
  const service = new StaffActivationService(fixture.database as never, async () => 'argon-hash');
  assert.equal(await service.activate(fixture.rawToken, 'ChosenTeacherPassword123'), true);
  assert.equal(fixture.state.userStatus, 'active');
  assert.equal(fixture.state.membershipStatus, 'active');
  assert.equal(fixture.state.passwordHash, 'argon-hash');
  assert.equal(fixture.state.sessionRevoked, true);
  assert.equal(fixture.state.refreshRevoked, true);
});
