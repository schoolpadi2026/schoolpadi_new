import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AddressInfo } from 'node:net';
import test from 'node:test';
import type { Express } from 'express';
import { createAccessToken, verifyAccessToken, type AccessClaims, type PortalType } from '../auth/tokens.js';
import type { AuthCandidate, AuthPrincipal, AuthRepository, RotationResult } from '../auth/repository.js';

process.env.NODE_ENV = 'test';
const secret = 'test-only-secret-value-at-least-thirty-two-characters';
process.env.ACCESS_TOKEN_SECRET = secret;

const { AuthService } = await import('../auth/service.js');
const { hashPassword } = await import('../auth/passwords.js');
const { requireAuth, requireRole, requireStudentOwner, requirePasswordChangeCompleted } = await import('../auth/middleware.js');
const express = (await import('express')).default;

const uid = '11111111-1111-4111-8111-111111111111';
const schoolId = '22222222-2222-4222-8222-222222222222';
const membershipId = '33333333-3333-4333-8333-333333333333';
const studentId = '44444444-4444-4444-8444-444444444444';

function candidate(overrides: Partial<AuthCandidate> = {}): AuthCandidate {
  return {
    user_id: uid, email: 'admin@school.test', password_hash: '', must_change_password: false, temporary_password_expires_at: null, user_status: 'active',
    membership_id: membershipId, membership_status: 'active', school_id: schoolId, school_code: 'SCH-01',
    school_code_login: false, school_name: 'Test School', school_status: 'active', roles: ['school_admin'], student_id: null,
    student_status: null, student_name: null, ...overrides,
  };
}

function principal(portal: PortalType, overrides: Partial<AuthPrincipal> = {}): AuthPrincipal {
  return {
    userId: uid, email: 'admin@school.test', membershipId, schoolId, schoolCode: 'SCH-01', schoolName: 'Test School',
    portal, roles: [portal === 'admin' ? 'school_admin' : 'student'], studentId: portal === 'student' ? studentId : null,
    studentName: portal === 'student' ? 'Test Student' : null, mustChangePassword: false, ...overrides,
  };
}

class MemoryRepository implements AuthRepository {
  candidates = new Map<string, AuthCandidate[]>();
  sessions = new Map<string, { principal: AuthPrincipal; revoked: boolean; expiresAt: Date }>();
  refreshes = new Map<string, { sessionId: string; consumed: boolean; revoked: boolean; expiresAt: Date }>();

  async findCandidates(portal: PortalType, identifier: string): Promise<AuthCandidate[]> {
    return this.candidates.get(`${portal}:${identifier.toLowerCase()}`) ?? [];
  }
  async createSession(user: AuthCandidate, portal: PortalType, hash: string, expiresAt: Date): Promise<string> {
    const sessionId = randomUUID();
    this.sessions.set(sessionId, { principal: principal(portal, {
      userId: user.user_id, email: user.email, membershipId: user.membership_id,
      schoolId: user.school_id, schoolCode: user.school_code, schoolName: user.school_name,
      roles: user.roles, studentId: user.student_id, studentName: user.student_name, mustChangePassword: user.must_change_password,
    }), revoked: false, expiresAt });
    this.refreshes.set(hash, { sessionId, consumed: false, revoked: false, expiresAt });
    return sessionId;
  }
  async resolveAccess(claims: AccessClaims): Promise<AuthPrincipal | null> {
    const session = this.sessions.get(claims.sid);
    if (!session || session.revoked || session.expiresAt <= new Date()) return null;
    if (session.principal.userId !== claims.sub || session.principal.schoolId !== claims.school
      || session.principal.membershipId !== claims.mid || session.principal.portal !== claims.portal) return null;
    return session.principal;
  }
  async rotateRefresh(currentHash: string, nextHash: string, now: Date, nextExpiresAt: Date): Promise<RotationResult> {
    const current = this.refreshes.get(currentHash);
    if (!current) return { status: 'invalid' };
    const session = this.sessions.get(current.sessionId);
    if (current.consumed || current.revoked) {
      if (session) session.revoked = true;
      for (const token of this.refreshes.values()) if (token.sessionId === current.sessionId) token.revoked = true;
      return { status: 'reused', sessionId: current.sessionId };
    }
    if (!session || session.revoked || current.expiresAt <= now) return { status: 'invalid' };
    current.consumed = true;
    this.refreshes.set(nextHash, { sessionId: current.sessionId, consumed: false, revoked: false, expiresAt: nextExpiresAt });
    return { status: 'rotated', principal: session.principal, sessionId: current.sessionId };
  }
  async revokeByRefresh(hash: string): Promise<void> {
    const item = this.refreshes.get(hash);
    if (!item) return;
    const session = this.sessions.get(item.sessionId);
    if (session) session.revoked = true;
    for (const token of this.refreshes.values()) if (token.sessionId === item.sessionId) token.revoked = true;
  }
  async revokeSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (session) session.revoked = true;
    for (const token of this.refreshes.values()) if (token.sessionId === sessionId) token.revoked = true;
  }
  async revokeMembershipSessions(membership: string): Promise<void> {
    for (const [sessionId, session] of this.sessions) if (session.principal.membershipId === membership) await this.revokeSession(sessionId);
  }
}

const config = { accessSecret: secret, accessTtlSeconds: 600, refreshTtlDays: 1 };
const hash = await hashPassword('correct horse battery');

test('admin login by email creates scoped session and access token', async () => {
  const repository = new MemoryRepository();
  repository.candidates.set('admin:admin@school.test', [candidate({ password_hash: hash })]);
  const service = new AuthService(repository, config);
  const result = await service.login('admin', 'admin@school.test', 'correct horse battery');
  assert.ok(result);
  assert.equal(result.principal.schoolId, schoolId);
  assert.ok(result.refreshToken.length >= 40);
});

test('teacher signs in through Admin Portal by email with teacher-only role and no school-code login', async () => {
  const teacher = candidate({ email: 'teacher@school.test', password_hash: hash, roles: ['teacher'], staff_id: '77777777-7777-4777-8777-777777777777', staff_status: 'active', staff_name: 'Test Teacher', school_code_login: false });
  const repository = new MemoryRepository();
  repository.candidates.set('admin:teacher@school.test', [teacher]);
  const service = new AuthService(repository, config);
  const result = await service.login('admin', 'teacher@school.test', 'correct horse battery');
  assert.ok(result);
  assert.deepEqual(result.principal.roles, ['teacher']);
  assert.equal(result.principal.staffId, teacher.staff_id);
  assert.equal(result.principal.staffName, 'Test Teacher');
  repository.candidates.set('admin:teacher@school.test', [candidate({ ...teacher, school_code_login: true })]);
  assert.ok(await service.login('admin', 'teacher@school.test', 'correct horse battery'));
  repository.candidates.set('admin:sch-01', [candidate({ ...teacher, school_code_login: true })]);
  assert.equal(await service.login('admin', 'SCH-01', 'correct horse battery'), null);
});

test('first-login administrator sessions are flagged, reject expired temporary passwords, and are gated from the Admin Portal', async () => {
  const repository = new MemoryRepository();
  repository.candidates.set('admin:admin@school.test', [candidate({ password_hash: hash, must_change_password: true, temporary_password_expires_at: new Date(Date.now() + 60_000) })]);
  const result = await new AuthService(repository, config).login('admin', 'admin@school.test', 'correct horse battery');
  assert.equal(result?.principal.mustChangePassword, true);

  repository.candidates.set('admin:expired@school.test', [candidate({ email: 'expired@school.test', password_hash: hash, must_change_password: true, temporary_password_expires_at: new Date(Date.now() - 1) })]);
  assert.equal(await new AuthService(repository, config).login('admin', 'expired@school.test', 'correct horse battery'), null);

  assert.ok(result);
  const app = express();
  app.get('/admin', requireAuth(repository, 'admin'), requireRole('school_admin'), requirePasswordChangeCompleted, (_request, response) => response.sendStatus(200));
  const server = await startServer(app);
  try {
    const response = await fetch(`${server.url}/admin`, { headers: { Authorization: `Bearer ${result.accessToken}` } });
    assert.equal(response.status, 403);
    assert.equal((await response.json() as { error: { code: string } }).error.code, 'PASSWORD_CHANGE_REQUIRED');
  } finally { await server.close(); }
});

test('admin school-code login selects only the designated membership and denies ambiguity', async () => {
  const repository = new MemoryRepository();
  repository.candidates.set('admin:sch-01', [candidate({ password_hash: hash, school_code_login: true })]);
  const service = new AuthService(repository, config);
  assert.ok(await service.login('admin', 'SCH-01', 'correct horse battery'));
  repository.candidates.set('admin:sch-01', [candidate({ password_hash: hash, school_code_login: false })]);
  assert.equal(await service.login('admin', 'SCH-01', 'correct horse battery'), null);
  repository.candidates.set('admin:sch-01', [candidate({ password_hash: hash, school_code_login: true }), candidate({ user_id: '55555555-5555-4555-8555-555555555555', membership_id: '66666666-6666-4666-8666-666666666666', school_code_login: true, password_hash: hash })]);
  assert.equal(await service.login('admin', 'SCH-01', 'correct horse battery'), null);
});

test('student admission login succeeds and cross-school admission collisions fail closed', async () => {
  const repository = new MemoryRepository();
  repository.candidates.set('student:bfa/2024/0421', [candidate({ password_hash: hash, roles: ['student'], student_id: studentId, student_status: 'active', student_name: 'Test Student' })]);
  const service = new AuthService(repository, config);
  assert.equal((await service.login('student', 'BFA/2024/0421', 'correct horse battery'))?.principal.studentId, studentId);
  repository.candidates.set('student:bfa/2024/0421', [
    candidate({ password_hash: hash, roles: ['student'], student_id: studentId, student_status: 'active' }),
    candidate({ user_id: '55555555-5555-4555-8555-555555555555', membership_id: '66666666-6666-4666-8666-666666666666', school_id: '77777777-7777-4777-8777-777777777777', password_hash: hash, roles: ['student'], student_id: '88888888-8888-4888-8888-888888888888', student_status: 'active' }),
  ]);
  assert.equal(await service.login('student', 'BFA/2024/0421', 'correct horse battery'), null);
});

test('student login accepts admission numbers allowed by student creation and keeps the 64-character bound', async () => {
  const { studentLoginSchema } = await import('../routes/auth.routes.js');
  const { createStudentSchema } = await import('../portals/schemas.js');
  const admission = 'HTT Academy/2025/0001';
  const createInput = {
    admissionNumber: admission, firstName: 'Test', lastName: 'Student', gender: null, dateOfBirth: '2015-04-03',
    guardian: { fullName: 'Parent', relationship: 'Parent', email: 'parent@example.test', phone: null },
    enrollment: { classId: '11111111-1111-4111-8111-111111111111', academicYearId: '22222222-2222-4222-8222-222222222222', enrolledOn: '2026-08-15' },
  };
  assert.equal(createStudentSchema.safeParse(createInput).success, true);
  assert.equal(studentLoginSchema.safeParse({ identifier: admission, password: 'student-password' }).success, true);
  assert.equal(studentLoginSchema.safeParse({ identifier: ` ${admission} `, password: 'student-password' }).data?.identifier, admission);
  const maximumLengthAdmission = 'A'.repeat(64);
  assert.equal(createStudentSchema.safeParse({ ...createInput, admissionNumber: maximumLengthAdmission }).success, true);
  assert.equal(studentLoginSchema.safeParse({ identifier: maximumLengthAdmission, password: 'student-password' }).success, true);
  assert.equal(createStudentSchema.safeParse({ ...createInput, admissionNumber: `${maximumLengthAdmission}A` }).success, false);
  assert.equal(studentLoginSchema.safeParse({ identifier: `${maximumLengthAdmission}A`, password: 'student-password' }).success, false);
  assert.equal(createStudentSchema.safeParse({ ...createInput, admissionNumber: `${admission}\nX` }).success, false);
  assert.equal(studentLoginSchema.safeParse({ identifier: `${admission}\nX`, password: 'student-password' }).success, false);
});

test('incorrect and unknown credentials have the same generic outcome', async () => {
  const repository = new MemoryRepository();
  repository.candidates.set('admin:admin@school.test', [candidate({ password_hash: hash })]);
  const service = new AuthService(repository, config);
  assert.equal(await service.login('admin', 'admin@school.test', 'incorrect password'), null);
  assert.equal(await service.login('admin', 'missing@school.test', 'incorrect password'), null);
});

test('inactive account, inactive membership, and missing portal role are rejected', async () => {
  for (const overrides of [{ user_status: 'locked' }, { membership_status: 'disabled' }, { roles: ['teacher'] }]) {
    const repository = new MemoryRepository();
    repository.candidates.set('admin:admin@school.test', [candidate({ ...overrides, password_hash: hash })]);
    assert.equal(await new AuthService(repository, config).login('admin', 'admin@school.test', 'correct horse battery'), null);
  }
  const repository = new MemoryRepository();
  repository.candidates.set('student:code-1', [candidate({ password_hash: hash, roles: ['student'], student_id: studentId, student_status: 'inactive' })]);
  assert.equal(await new AuthService(repository, config).login('student', 'code-1', 'correct horse battery'), null);
});

test('expired access tokens are rejected', () => {
  const token = createAccessToken({ sub: uid, sid: membershipId, mid: membershipId, school: schoolId, portal: 'admin' }, secret, 1, 1_000);
  assert.equal(verifyAccessToken(token, secret, 3_000), null);
});

test('refresh rotation works once; reuse revokes the session', async () => {
  const repository = new MemoryRepository();
  repository.candidates.set('admin:admin@school.test', [candidate({ password_hash: hash })]);
  const service = new AuthService(repository, config);
  const initial = await service.login('admin', 'admin@school.test', 'correct horse battery');
  assert.ok(initial);
  const rotated = await service.refresh(initial.refreshToken);
  assert.ok(rotated);
  assert.equal(await service.refresh(initial.refreshToken), null);
  const claims = verifyAccessToken(rotated.accessToken, secret);
  assert.ok(claims);
  assert.equal(await service.authenticateAccess(claims), null);
  assert.equal(await service.refresh(rotated.refreshToken), null);
});

test('logout revokes current session and its refresh token', async () => {
  const repository = new MemoryRepository();
  repository.candidates.set('student:code-1', [candidate({ password_hash: hash, roles: ['student'], student_id: studentId, student_status: 'active', student_name: 'Test Student' })]);
  const service = new AuthService(repository, config);
  const result = await service.login('student', 'code-1', 'correct horse battery');
  assert.ok(result);
  await service.revokeRefresh(result.refreshToken);
  assert.equal(await service.refresh(result.refreshToken), null);
  const claims = verifyAccessToken(result.accessToken, secret);
  assert.ok(claims);
  assert.equal(await service.authenticateAccess(claims), null);
});

async function startServer(app: Express): Promise<{ url: string; close: () => Promise<void> }> {
  const server = await new Promise<ReturnType<Express['listen']>>((resolve) => {
    const instance = app.listen(0, () => resolve(instance));
  });
  const address = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${address.port}`, close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())) };
}

test('student ownership middleware blocks another student profile and tenant mismatch', async () => {
  const repository = new MemoryRepository();
  repository.candidates.set('student:code-1', [candidate({ password_hash: hash, roles: ['student'], student_id: studentId, student_status: 'active', student_name: 'Test Student' })]);
  const service = new AuthService(repository, config);
  const result = await service.login('student', 'code-1', 'correct horse battery');
  assert.ok(result);
  const app = express();
  app.get('/students/:studentId', requireAuth(repository, 'student'), requireStudentOwner(), (request, response) => response.json({ id: request.params.studentId }));
  const server = await startServer(app);
  try {
    const own = await fetch(`${server.url}/students/${studentId}`, { headers: { authorization: `Bearer ${result.accessToken}` } });
    assert.equal(own.status, 200);
    const other = await fetch(`${server.url}/students/99999999-9999-4999-8999-999999999999`, { headers: { authorization: `Bearer ${result.accessToken}` } });
    assert.equal(other.status, 403);
    const wrongSchoolToken = createAccessToken({ sub: uid, sid: verifyAccessToken(result.accessToken, secret)!.sid, mid: membershipId, school: '77777777-7777-4777-8777-777777777777', portal: 'student' }, secret, 600);
    const crossTenant = await fetch(`${server.url}/students/${studentId}`, { headers: { authorization: `Bearer ${wrongSchoolToken}` } });
    assert.equal(crossTenant.status, 401);
  } finally { await server.close(); }
});

test('role middleware denies a valid session without the required role', async () => {
  const repository = new MemoryRepository();
  repository.candidates.set('admin:admin@school.test', [candidate({ password_hash: hash })]);
  const service = new AuthService(repository, config);
  const result = await service.login('admin', 'admin@school.test', 'correct horse battery');
  assert.ok(result);
  const claims = verifyAccessToken(result.accessToken, secret)!;
  repository.sessions.get(claims.sid)!.principal.roles = ['teacher'];
  const app = express();
  app.get('/admin', requireAuth(repository, 'admin'), requireRole('school_admin'), (_request, response) => response.sendStatus(200));
  const server = await startServer(app);
  try {
    const response = await fetch(`${server.url}/admin`, { headers: { authorization: `Bearer ${result.accessToken}` } });
    assert.equal(response.status, 403);
  } finally { await server.close(); }
});

test('auth endpoint rejects unapproved origins and malformed credentials without echoing secrets', async () => {
  const { authRouter } = await import('../routes/auth.routes.js');
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', authRouter);
  const server = await startServer(app);
  try {
    const blocked = await fetch(`${server.url}/api/v1/auth/admin/login`, {
      method: 'POST', headers: { origin: 'https://attacker.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({ identifier: 'admin@school.test', password: 'do-not-echo-this' }),
    });
    assert.equal(blocked.status, 403);
    const invalid = await fetch(`${server.url}/api/v1/auth/admin/login`, {
      method: 'POST', headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
      body: JSON.stringify({ identifier: 'invalid email', password: 'do-not-echo-this' }),
    });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.text()).includes('do-not-echo-this'), false);

    const adminLoginBody = JSON.stringify({ identifier: 'admin@school.test', password: 'not-used-without-origin' });
    for (let attempt = 0; attempt < 9; attempt += 1) {
      const limitedLater = await fetch(`${server.url}/api/v1/auth/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: adminLoginBody });
      assert.equal(limitedLater.status, 403);
    }
    const adminLoginLimited = await fetch(`${server.url}/api/v1/auth/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: adminLoginBody });
    assert.equal(adminLoginLimited.status, 429);

    const activationBody = JSON.stringify({ token: 'A'.repeat(43), newPassword: 'ChosenActivationPassword123' });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const blocked = await fetch(`${server.url}/api/v1/auth/student/activate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: activationBody });
      assert.equal(blocked.status, 403);
    }
    const activationLimited = await fetch(`${server.url}/api/v1/auth/student/activate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: activationBody });
    assert.equal(activationLimited.status, 429);
    const separateStaffPolicy = await fetch(`${server.url}/api/v1/auth/staff/activate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: activationBody });
    assert.equal(separateStaffPolicy.status, 403);
  } finally { await server.close(); }
});

test('all models register and protected credential fields are omitted from serialization', async () => {
  const { Sequelize } = await import('sequelize');
  const { initializeModels } = await import('../models/index.js');
  const database = new Sequelize('postgres://unused:unused@127.0.0.1:5432/schoolpadi_server_test', { logging: false });
  try {
    const models = initializeModels(database);
  assert.equal(Object.keys(models).length, 37);
    const userJson = models.User!.build({ password_hash: 'argon-hash' }).toJSON();
    const optionJson = models.QuestionOption!.build({ is_correct: true }).toJSON();
    const refreshJson = models.AuthRefreshToken!.build({ token_hash: 'hashed-token' }).toJSON();
    const activationTokenJson = models.StudentActivationToken!.build({ token_hash: 'hashed-activation-token' }).toJSON();
    assert.equal('password_hash' in userJson, false);
    assert.equal('is_correct' in optionJson, false);
    assert.equal('token_hash' in refreshJson, false);
    assert.equal('token_hash' in activationTokenJson, false);
  } finally { await database.close(); }
});
