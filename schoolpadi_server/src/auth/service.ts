import { randomUUID } from 'node:crypto';
import { createAccessToken, createRefreshToken, hashRefreshToken, type AccessClaims, type PortalType } from './tokens.js';
import { hashPassword, verifyPassword } from './passwords.js';
import type { AuthCandidate, AuthPrincipal, AuthRepository } from './repository.js';

export interface AuthConfig {
  accessSecret: string;
  accessTtlSeconds: number;
  refreshTtlDays: number;
}

export interface AuthResult {
  accessToken: string;
  accessExpiresIn: number;
  refreshToken: string;
  principal: AuthPrincipal;
}

type PasswordVerifier = (password: string, hash: string) => Promise<boolean>;

const AUTH_FAILED = 'Authentication failed.';
const roleFor: Record<PortalType, string> = { admin: 'school_admin', student: 'student' };

function eligible(candidate: AuthCandidate, portal: PortalType): boolean {
  return candidate.user_status === 'active' && candidate.membership_status === 'active' && candidate.school_status === 'active'
    && (portal === 'admin'
      ? candidate.roles.includes('school_admin') || (candidate.roles.includes('teacher') && !!candidate.staff_id && candidate.staff_status === 'active')
      : candidate.roles.includes(roleFor[portal]))
    && (!candidate.must_change_password || (!!candidate.temporary_password_expires_at && new Date(candidate.temporary_password_expires_at) > new Date()))
    && (portal !== 'student' || (candidate.student_status === 'active' && !!candidate.student_id));
}

function toPrincipal(candidate: AuthCandidate, portal: PortalType): AuthPrincipal {
  return {
    userId: candidate.user_id, email: candidate.email, membershipId: candidate.membership_id,
    schoolId: candidate.school_id, schoolCode: candidate.school_code, schoolName: candidate.school_name,
    portal, roles: candidate.roles, studentId: portal === 'student' ? candidate.student_id : null,
    studentName: portal === 'student' ? candidate.student_name : null,
    staffId: portal === 'admin' && candidate.roles.includes('teacher') ? candidate.staff_id ?? null : null,
    staffName: portal === 'admin' && candidate.roles.includes('teacher') ? candidate.staff_name ?? null : null,
    mustChangePassword: candidate.must_change_password,
  };
}

export class AuthService {
  private dummyHash?: Promise<string>;

  constructor(
    private readonly repository: AuthRepository,
    private readonly config: AuthConfig,
    private readonly verify: PasswordVerifier = verifyPassword,
    private readonly hash: (password: string) => Promise<string> = hashPassword,
  ) {}

  async login(portal: PortalType, identifier: string, password: string): Promise<AuthResult | null> {
    const normalizedIdentifier = identifier.trim();
    const schoolCodeLogin = portal === 'admin' && !normalizedIdentifier.includes('@');
    const candidates = await this.repository.findCandidates(portal, normalizedIdentifier);
    const matches: AuthCandidate[] = [];
    for (const candidate of candidates) {
      const correct = await this.verify(password, candidate.password_hash);
      if (correct && eligible(candidate, portal) && (!schoolCodeLogin || (candidate.school_code_login && candidate.roles.includes('school_admin')))) matches.push(candidate);
    }
    if (!candidates.length) {
      this.dummyHash ??= this.hash(`unknown-identifier-${randomUUID()}`);
      await this.verify(password, await this.dummyHash);
    }
    // Email/admission collisions and school-code accounts with non-unique matching credentials fail closed.
    if (matches.length !== 1) return null;
    const candidate = matches[0]!;
    const principal = toPrincipal(candidate, portal);
    const refreshToken = createRefreshToken();
    const expiresAt = new Date(Date.now() + this.config.refreshTtlDays * 86_400_000);
    const sessionId = await this.repository.createSession(candidate, portal, hashRefreshToken(refreshToken), expiresAt);
    return {
      accessToken: createAccessToken({ sub: candidate.user_id, sid: sessionId, mid: candidate.membership_id, school: candidate.school_id, portal }, this.config.accessSecret, this.config.accessTtlSeconds),
      accessExpiresIn: this.config.accessTtlSeconds,
      refreshToken,
      principal,
    };
  }

  async authenticateAccess(claims: AccessClaims): Promise<AuthPrincipal | null> {
    return this.repository.resolveAccess(claims);
  }

  async refresh(token: string | null): Promise<AuthResult | null> {
    if (!token || token.length < 40 || token.length > 200) return null;
    const nextRefreshToken = createRefreshToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.config.refreshTtlDays * 86_400_000);
    const rotated = await this.repository.rotateRefresh(hashRefreshToken(token), hashRefreshToken(nextRefreshToken), now, expiresAt);
    if (rotated.status !== 'rotated' || !rotated.principal || !rotated.sessionId) return null;
    return {
      accessToken: createAccessToken({
        sub: rotated.principal.userId, sid: rotated.sessionId, mid: rotated.principal.membershipId,
        school: rotated.principal.schoolId, portal: rotated.principal.portal,
      }, this.config.accessSecret, this.config.accessTtlSeconds),
      accessExpiresIn: this.config.accessTtlSeconds,
      refreshToken: nextRefreshToken,
      principal: rotated.principal,
    };
  }

  async revokeRefresh(token: string | null, now = new Date()): Promise<void> {
    if (token && token.length >= 40 && token.length <= 200) await this.repository.revokeByRefresh(hashRefreshToken(token), 'logout', now);
  }

  revokeSession(principal: AuthPrincipal, sessionId: string, now = new Date()): Promise<void> {
    return this.repository.revokeSession(sessionId, principal.schoolId, 'logout', now);
  }

  revokeMembershipSessions(principal: AuthPrincipal, now = new Date()): Promise<void> {
    return this.repository.revokeMembershipSessions(principal.membershipId, principal.schoolId, 'logout_all', now);
  }
}

export const authenticationFailureMessage = AUTH_FAILED;
