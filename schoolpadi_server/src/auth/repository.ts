import { randomUUID } from 'node:crypto';
import { QueryTypes, Transaction } from 'sequelize';
import type { AccessClaims, PortalType } from './tokens.js';
import { sequelize } from '../config/database.js';

export interface AuthCandidate {
  user_id: string;
  email: string | null;
  password_hash: string;
  must_change_password: boolean;
  temporary_password_expires_at: Date | null;
  user_status: string;
  membership_id: string;
  membership_status: string;
  school_code_login: boolean;
  school_id: string;
  school_code: string;
  school_name: string;
  school_status: string;
  roles: string[];
  student_id: string | null;
  student_status: string | null;
  student_name: string | null;
  staff_id?: string | null;
  staff_status?: string | null;
  staff_name?: string | null;
}

export interface AuthPrincipal {
  userId: string;
  email: string | null;
  membershipId: string;
  schoolId: string;
  schoolCode: string;
  schoolName: string;
  portal: PortalType;
  roles: string[];
  studentId: string | null;
  studentName: string | null;
  staffId?: string | null;
  staffName?: string | null;
  mustChangePassword: boolean;
}

export interface RotationResult {
  status: 'rotated' | 'reused' | 'invalid';
  principal?: AuthPrincipal;
  sessionId?: string;
}

export interface AuthRepository {
  findCandidates(portal: PortalType, identifier: string): Promise<AuthCandidate[]>;
  createSession(candidate: AuthCandidate, portal: PortalType, refreshHash: string, expiresAt: Date): Promise<string>;
  resolveAccess(claims: AccessClaims): Promise<AuthPrincipal | null>;
  rotateRefresh(currentHash: string, nextHash: string, now: Date, nextExpiresAt: Date): Promise<RotationResult>;
  revokeByRefresh(refreshHash: string, reason: string, now: Date): Promise<void>;
  revokeSession(sessionId: string, schoolId: string, reason: string, now: Date): Promise<void>;
  revokeMembershipSessions(membershipId: string, schoolId: string, reason: string, now: Date): Promise<void>;
}

type PrincipalRow = {
  user_id: string; email: string | null; membership_id: string; school_id: string; school_code: string;
  school_name: string; portal_type: PortalType; roles: string[]; student_id: string | null; student_name: string | null; staff_id?: string | null; staff_status?: string | null; staff_name?: string | null; must_change_password: boolean;
};

const adminRoleClause = "lower(r.name) IN ('school_admin','teacher')";
const studentRoleClause = "lower(r.name) = 'student'";
const rolesSql = `ARRAY(SELECT lower(r2.name) FROM membership_roles mr2 JOIN roles r2 ON r2.id=mr2.role_id AND r2.school_id=mr2.school_id WHERE mr2.school_id=m.school_id AND mr2.school_membership_id=m.id)`;

function candidateSql(portal: PortalType): string {
  const profileColumns = portal === 'student'
    ? 'st.id AS student_id,st.status AS student_status,concat_ws(\' \',st.first_name,st.last_name) AS student_name,NULL::uuid AS staff_id,NULL::text AS staff_status,NULL::text AS staff_name'
    : 'NULL::uuid AS student_id,NULL::text AS student_status,NULL::text AS student_name,sf.id AS staff_id,sf.status AS staff_status,sf.full_name AS staff_name';
  const profileJoin = portal === 'student' ? 'JOIN students st ON st.school_id=m.school_id AND st.user_id=u.id' : 'LEFT JOIN staff sf ON sf.school_id=m.school_id AND sf.user_id=u.id';
  const role = portal === 'admin' ? adminRoleClause : studentRoleClause;
  const identifierPredicate = portal === 'student'
    ? 'lower(st.admission_number)=lower($identifier)'
    : '((position(\'@\' in $identifier) > 0 AND lower(u.email)=lower($identifier)) OR (position(\'@\' in $identifier)=0 AND lower(s.code)=lower($identifier) AND m.school_code_login=true))';
  return `SELECT u.id AS user_id,u.email,u.password_hash,u.must_change_password,u.temporary_password_expires_at,u.status AS user_status,m.id AS membership_id,m.status AS membership_status,m.school_code_login,
    s.id AS school_id,s.code AS school_code,s.name AS school_name,s.status AS school_status,${rolesSql} AS roles,${profileColumns}
    FROM users u JOIN school_memberships m ON m.user_id=u.id JOIN schools s ON s.id=m.school_id ${profileJoin}
    WHERE u.status='active' AND m.status='active' AND s.status='active' AND ${identifierPredicate}
      AND EXISTS(SELECT 1 FROM membership_roles mr JOIN roles r ON r.id=mr.role_id AND r.school_id=mr.school_id
        WHERE mr.school_id=m.school_id AND mr.school_membership_id=m.id AND ${role})`;
}

function principalFromRow(row: PrincipalRow): AuthPrincipal {
  return {
    userId: row.user_id, email: row.email, membershipId: row.membership_id, schoolId: row.school_id,
    schoolCode: row.school_code, schoolName: row.school_name, portal: row.portal_type,
    roles: row.roles ?? [], studentId: row.student_id, studentName: row.student_name, staffId: row.staff_id ?? null, staffName: row.staff_name ?? null, mustChangePassword: row.must_change_password,
  };
}

async function getPrincipal(transaction: Transaction, sessionId: string, now: Date): Promise<AuthPrincipal | null> {
  const rows = await sequelize.query<PrincipalRow>(`
    SELECT u.id AS user_id,u.email,m.id AS membership_id,s.id AS school_id,s.code AS school_code,s.name AS school_name,
      a.portal_type,${rolesSql} AS roles,u.must_change_password,
      CASE WHEN a.portal_type='student' THEN st.id ELSE NULL::uuid END AS student_id,
      CASE WHEN a.portal_type='student' THEN concat_ws(' ',st.first_name,st.last_name) ELSE NULL::text END AS student_name,
      sf.id AS staff_id,sf.status AS staff_status,sf.full_name AS staff_name
    FROM auth_sessions a JOIN users u ON u.id=a.user_id
    JOIN school_memberships m ON m.id=a.membership_id AND m.school_id=a.school_id AND m.user_id=u.id
    JOIN schools s ON s.id=a.school_id
    LEFT JOIN students st ON st.school_id=m.school_id AND st.user_id=u.id AND st.status='active'
    LEFT JOIN staff sf ON sf.school_id=m.school_id AND sf.user_id=u.id
    WHERE a.id=$sessionId AND a.revoked_at IS NULL AND a.expires_at>$now AND u.status='active' AND m.status='active' AND s.status='active'
    FOR UPDATE OF a`, { bind: { sessionId, now }, type: QueryTypes.SELECT, transaction });
  const row = rows[0];
  if (!row) return null;
  if (row.portal_type === 'admin' && !row.roles.includes('school_admin') && !(row.roles.includes('teacher') && row.staff_id && row.staff_status === 'active')) return null;
  if (row.portal_type === 'student' && (!row.roles.includes('student') || !row.student_id)) return null;
  return principalFromRow(row);
}

export class SequelizeAuthRepository implements AuthRepository {
  async findCandidates(portal: PortalType, identifier: string): Promise<AuthCandidate[]> {
    return sequelize.query<AuthCandidate>(candidateSql(portal), { bind: { identifier }, type: QueryTypes.SELECT });
  }

  async createSession(candidate: AuthCandidate, portal: PortalType, refreshHash: string, expiresAt: Date): Promise<string> {
    const sessionId = randomUUID();
    const refreshId = randomUUID();
    await sequelize.transaction(async (transaction) => {
      await sequelize.query(`INSERT INTO auth_sessions(id,school_id,user_id,membership_id,portal_type,expires_at)
        VALUES($id,$school,$user,$membership,$portal,$expires)`, {
        bind: { id: sessionId, school: candidate.school_id, user: candidate.user_id, membership: candidate.membership_id, portal, expires: expiresAt }, transaction,
      });
      await sequelize.query(`INSERT INTO auth_refresh_tokens(id,school_id,auth_session_id,token_hash,expires_at)
        VALUES($id,$school,$session,$hash,$expires)`, {
        bind: { id: refreshId, school: candidate.school_id, session: sessionId, hash: refreshHash, expires: expiresAt }, transaction,
      });
      await sequelize.query('UPDATE users SET last_login_at=now(),updated_at=now() WHERE id=$user', { bind: { user: candidate.user_id }, transaction });
    });
    return sessionId;
  }

  async resolveAccess(claims: AccessClaims): Promise<AuthPrincipal | null> {
    return sequelize.transaction((transaction) => this.resolveInTransaction(claims, transaction));
  }

  private async resolveInTransaction(claims: AccessClaims, transaction: Transaction): Promise<AuthPrincipal | null> {
    const principal = await getPrincipal(transaction, claims.sid, new Date());
    if (!principal || principal.userId !== claims.sub || principal.membershipId !== claims.mid || principal.schoolId !== claims.school || principal.portal !== claims.portal) return null;
    return principal;
  }

  async rotateRefresh(currentHash: string, nextHash: string, now: Date, nextExpiresAt: Date): Promise<RotationResult> {
    return sequelize.transaction(async (transaction) => {
      const tokens = await sequelize.query<{ id: string; school_id: string; auth_session_id: string; consumed_at: Date | null; revoked_at: Date | null; expires_at: Date; session_expires_at: Date }>(
        `SELECT r.*,a.expires_at AS session_expires_at FROM auth_refresh_tokens r
          JOIN auth_sessions a ON a.id=r.auth_session_id AND a.school_id=r.school_id
          WHERE r.token_hash=$hash FOR UPDATE OF r`, { bind: { hash: currentHash }, type: QueryTypes.SELECT, transaction },
      );
      const token = tokens[0];
      if (!token) return { status: 'invalid' };
      if (token.consumed_at || token.revoked_at) {
        await sequelize.query('UPDATE auth_sessions SET revoked_at=COALESCE(revoked_at,$now),revoke_reason=$reason,updated_at=$now WHERE id=$id AND school_id=$school', {
          bind: { now, reason: 'refresh_reuse', id: token.auth_session_id, school: token.school_id }, transaction,
        });
        await sequelize.query('UPDATE auth_refresh_tokens SET revoked_at=COALESCE(revoked_at,$now),updated_at=$now WHERE auth_session_id=$id AND school_id=$school', {
          bind: { now, id: token.auth_session_id, school: token.school_id }, transaction,
        });
        return { status: 'reused', sessionId: token.auth_session_id };
      }
      if (new Date(token.expires_at) <= now) return { status: 'invalid' };
      const principal = await getPrincipal(transaction, token.auth_session_id, now);
      if (!principal || principal.schoolId !== token.school_id) {
        await sequelize.query('UPDATE auth_sessions SET revoked_at=$now,revoke_reason=$reason,updated_at=$now WHERE id=$id AND school_id=$school', {
          bind: { now, reason: 'access_revoked', id: token.auth_session_id, school: token.school_id }, transaction,
        });
        return { status: 'invalid' };
      }
      const nextId = randomUUID();
      const refreshExpiresAt = new Date(Math.min(nextExpiresAt.getTime(), new Date(token.session_expires_at).getTime()));
      await sequelize.query(`INSERT INTO auth_refresh_tokens(id,school_id,auth_session_id,token_hash,expires_at)
        VALUES($id,$school,$session,$hash,$expires)`, {
        bind: { id: nextId, school: token.school_id, session: token.auth_session_id, hash: nextHash, expires: refreshExpiresAt }, transaction,
      });
      await sequelize.query('UPDATE auth_refresh_tokens SET consumed_at=$now,replaced_by_id=$next,updated_at=$now WHERE id=$id AND school_id=$school', {
        bind: { now, next: nextId, id: token.id, school: token.school_id }, transaction,
      });
      return { status: 'rotated', principal, sessionId: token.auth_session_id };
    });
  }

  async revokeByRefresh(refreshHash: string, reason: string, now: Date): Promise<void> {
    await sequelize.transaction(async (transaction) => {
      await sequelize.query(`UPDATE auth_sessions a SET revoked_at=COALESCE(a.revoked_at,$now),revoke_reason=$reason,updated_at=$now
        FROM auth_refresh_tokens r WHERE r.token_hash=$hash AND a.id=r.auth_session_id AND a.school_id=r.school_id`, {
        bind: { hash: refreshHash, reason, now }, transaction,
      });
      await sequelize.query(`UPDATE auth_refresh_tokens SET revoked_at=COALESCE(revoked_at,$now),updated_at=$now
        WHERE auth_session_id=(SELECT auth_session_id FROM auth_refresh_tokens WHERE token_hash=$hash)`, { bind: { hash: refreshHash, now }, transaction });
    });
  }

  async revokeSession(sessionId: string, schoolId: string, reason: string, now: Date): Promise<void> {
    await sequelize.transaction(async (transaction) => {
      await sequelize.query('UPDATE auth_sessions SET revoked_at=COALESCE(revoked_at,$now),revoke_reason=$reason,updated_at=$now WHERE id=$id AND school_id=$school', {
        bind: { id: sessionId, school: schoolId, reason, now }, transaction,
      });
      await sequelize.query('UPDATE auth_refresh_tokens SET revoked_at=COALESCE(revoked_at,$now),updated_at=$now WHERE auth_session_id=$id AND school_id=$school', {
        bind: { id: sessionId, school: schoolId, now }, transaction,
      });
    });
  }

  async revokeMembershipSessions(membershipId: string, schoolId: string, reason: string, now: Date): Promise<void> {
    await sequelize.transaction(async (transaction) => {
      await sequelize.query('UPDATE auth_sessions SET revoked_at=COALESCE(revoked_at,$now),revoke_reason=$reason,updated_at=$now WHERE membership_id=$membership AND school_id=$school', {
        bind: { membership: membershipId, school: schoolId, reason, now }, transaction,
      });
      await sequelize.query(`UPDATE auth_refresh_tokens SET revoked_at=COALESCE(revoked_at,$now),updated_at=$now
        WHERE school_id=$school AND auth_session_id IN (SELECT id FROM auth_sessions WHERE membership_id=$membership AND school_id=$school)`, {
        bind: { membership: membershipId, school: schoolId, now }, transaction,
      });
    });
  }
}
