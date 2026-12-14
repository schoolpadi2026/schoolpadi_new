import assert from 'node:assert/strict';
import test from 'node:test';
import type { Transaction } from 'sequelize';
import type { StaffActivationEmailPayload, StudentActivationEmailPayload } from '../registration/email.js';

process.env.NODE_ENV = 'test';
process.env.ACCESS_TOKEN_SECRET = 'activation-management-test-secret-at-least-thirty-two-characters';
process.env.FRONTEND_BASE_URL = 'https://school.example.test';
process.env.AUTH_ALLOWED_ORIGINS = 'https://school.example.test';

const { PortalRepository } = await import('../portals/repository.js');
const { ActivationManagementService } = await import('../portals/activation-management-service.js');
const { decryptRegistrationPayload } = await import('../registration/email.js');

function fixture(kind: 'student' | 'teacher', state: { profileStatus?: string; userStatus?: string; membershipStatus?: string; missingEmail?: boolean; exists?: boolean } = {}) {
  const sqlCalls: Array<{ sql: string; bind: Record<string, unknown> }> = [];
  const activeTokens = new Set<string>();
  const expiredAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const database = {
    async transaction<T>(callback: (transaction: Transaction) => Promise<T>) { return callback({} as Transaction); },
    async query<T>(sql: string, options: { bind: Record<string, unknown> }) {
      sqlCalls.push({ sql, bind: options.bind });
      if (sql.includes(kind === 'student' ? 'FROM students st' : 'FROM staff sf')) {
        if (state.exists === false) return [] as T[];
        return (kind === 'student'
          ? [{ student_id: 'student-id', user_id: 'user-id', student_status: state.profileStatus ?? 'active', user_status: state.userStatus ?? 'invited', membership_status: state.membershipStatus ?? 'invited', guardian_email: state.missingEmail ? null : 'guardian@example.test', student_name: 'Ada Student', admission_number: 'ADM-1' }]
          : [{ staff_id: 'staff-id', user_id: 'user-id', staff_status: state.profileStatus ?? 'active', user_status: state.userStatus ?? 'invited', membership_status: state.membershipStatus ?? 'invited', email: state.missingEmail ? null : 'teacher@example.test', staff_name: 'Ada Teacher', school_name: 'Example Academy' }]) as T[];
      }
      if (sql.includes('FOR UPDATE OF u,m')) return [{ user_status: state.userStatus ?? 'invited', membership_status: state.membershipStatus ?? 'invited' }] as T[];
      if (sql.includes("lower(r.name)='student'") || sql.includes("lower(r.name)='teacher'")) return [{ id: 'role-id' }] as T[];
      if (sql.startsWith('UPDATE student_activation_tokens') || sql.startsWith('UPDATE staff_activation_tokens')) {
        activeTokens.clear();
        return [] as T[];
      }
      if (sql.startsWith('INSERT INTO student_activation_tokens') || sql.startsWith('INSERT INTO staff_activation_tokens')) {
        activeTokens.add(String(options.bind.hash));
        assert.match(sql, /now\(\)\+interval '24 hours'/);
        return [{ expires_at: expiredAt }] as T[];
      }
      if (sql.startsWith('INSERT INTO registration_email_outbox')) return [] as T[];
      if (sql.includes('FROM registration_email_outbox WHERE school_id=$school AND id=$id')) return [{ status: 'sent', sent_at: new Date('2026-12-10T12:00:00Z') }] as T[];
      return [] as T[];
    },
  };
  return { repository: new PortalRepository(database), sqlCalls, activeTokens, expiredAt };
}

test('student and teacher resend create one hashed 24-hour token and an encrypted outbox item without creating profiles', async (t) => {
  for (const kind of ['student', 'teacher'] as const) await t.test(kind, async () => {
    const f = fixture(kind);
    const service = new ActivationManagementService(f.repository, async () => true);
    const result = kind === 'student' ? await service.resendStudent('school-id', 'student-id') : await service.resendTeacher('school-id', 'staff-id');
    assert.equal(result.activationStatus, 'pending');
    assert.equal(result.emailStatus, 'provider_accepted');
    assert.equal(result.emailAcceptedAt?.toISOString(), '2026-12-10T12:00:00.000Z');
    assert.equal(result.expiresAt, f.expiredAt);
    const tokenWrite = f.sqlCalls.find(({ sql }) => sql.startsWith(`INSERT INTO ${kind === 'student' ? 'student' : 'staff'}_activation_tokens`))!;
    assert.match(String(tokenWrite.bind.hash), /^[a-f0-9]{64}$/);
    const outboxWrite = f.sqlCalls.find(({ sql }) => sql.startsWith('INSERT INTO registration_email_outbox'))!;
    assert.equal(outboxWrite.bind.recipient, kind === 'student' ? 'guardian@example.test' : 'teacher@example.test');
    const email = decryptRegistrationPayload<StudentActivationEmailPayload | StaffActivationEmailPayload>(String(outboxWrite.bind.payload));
    assert.match(email.activationUrl, kind === 'student' ? /\/student\/activate#token=/ : /\/admin\/activate#token=/);
    assert.ok(!JSON.stringify(f.sqlCalls).includes(new URLSearchParams(new URL(email.activationUrl).hash.slice(1)).get('token')!));
    assert.equal(f.sqlCalls.filter(({ sql }) => /INSERT INTO (users\s*\(|students\s*\(|staff\s*\(|school_memberships\s*\(|enrollments\s*\()/i.test(sql)).length, 0);
    assert.ok(f.sqlCalls.some(({ sql }) => sql.includes('used_at=COALESCE(used_at,now())')));
    assert.ok(f.sqlCalls.some(({ sql }) => sql.startsWith('INSERT INTO registration_email_outbox')));
  });
});

test('expired pending invitations can be renewed and repeated resends invalidate the preceding token', async () => {
  const f = fixture('student');
  const service = new ActivationManagementService(f.repository, async () => false);
  await service.resendStudent('school-id', 'student-id');
  const firstHash = String(f.sqlCalls.find(({ sql }) => sql.startsWith('INSERT INTO student_activation_tokens'))?.bind.hash);
  await service.resendStudent('school-id', 'student-id');
  const tokenWrites = f.sqlCalls.filter(({ sql }) => sql.startsWith('INSERT INTO student_activation_tokens'));
  assert.equal(tokenWrites.length, 2);
  assert.notEqual(tokenWrites[1]?.bind.hash, firstHash);
  assert.equal(f.activeTokens.size, 1);
  assert.equal((await service.resendStudent('school-id', 'student-id')).emailStatus, 'provider_accepted');
});

test('resend rejects active, disabled, missing-email, and cross-school profiles before token or outbox writes', async (t) => {
  const cases = [
    ['activated', { userStatus: 'active', membershipStatus: 'active' }, 'ACTIVATION_ALREADY_ACTIVE'],
    ['disabled', { profileStatus: 'inactive' }, 'ACTIVATION_UNAVAILABLE'],
    ['missing guardian email', { missingEmail: true }, 'ACTIVATION_EMAIL_REQUIRED'],
    ['cross-school or absent profile', { exists: false }, 'NOT_FOUND'],
  ] as const;
  for (const [name, state, expected] of cases) await t.test(name, async () => {
    const f = fixture('student', state);
    const service = new ActivationManagementService(f.repository, async () => true);
    await assert.rejects(service.resendStudent('school-id', 'student-id'), new RegExp(expected));
    assert.equal(f.sqlCalls.some(({ sql }) => sql.startsWith('INSERT INTO student_activation_tokens')), false);
    assert.equal(f.sqlCalls.some(({ sql }) => sql.startsWith('INSERT INTO registration_email_outbox')), false);
  });
});

test('teacher resend rejects a missing staff email without creating a token', async () => {
  const f = fixture('teacher', { missingEmail: true });
  await assert.rejects(new ActivationManagementService(f.repository, async () => true).resendTeacher('school-id', 'staff-id'), /ACTIVATION_EMAIL_REQUIRED/);
  assert.equal(f.sqlCalls.some(({ sql }) => sql.startsWith('INSERT INTO staff_activation_tokens')), false);
});
