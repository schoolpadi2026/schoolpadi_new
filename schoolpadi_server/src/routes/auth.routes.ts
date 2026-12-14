import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { requireAuth, requireRole } from '../auth/middleware.js';
import { SequelizeAuthRepository } from '../auth/repository.js';
import { AuthService, authenticationFailureMessage } from '../auth/service.js';
import type { PortalType } from '../auth/tokens.js';
import { validateBody } from '../middleware/validate-request.js';
import { sequelize } from '../config/database.js';
import { QueryTypes } from 'sequelize';
import { hashPassword, verifyPassword } from '../auth/passwords.js';
import { studentActivationService } from '../auth/student-activation.js';
import { createRateLimiter, credentialKey, identifierKey, resolveClientIp, tokenKey, userKey } from '../auth/rate-limit.js';
import { rateLimitStore } from '../auth/rate-limit-store.js';
import { staffActivationService } from '../auth/staff-activation.js';
import { studentAdmissionNumberSchema } from '../portals/schemas.js';

const repository = new SequelizeAuthRepository();
const auth = new AuthService(repository, {
  accessSecret: env.ACCESS_TOKEN_SECRET,
  accessTtlSeconds: env.ACCESS_TOKEN_TTL_SECONDS,
  refreshTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
});

const identifierSchema = (max: number) => z.string().trim().min(1).max(max).refine((value) => !/[\u0000-\u001f\u007f]/.test(value));
const adminLoginSchema = z.object({
  identifier: identifierSchema(320).refine((value) => value.includes('@')
    ? z.email().safeParse(value).success
    : /^[a-z0-9][a-z0-9_-]{0,39}$/i.test(value)),
  password: z.string().min(1).max(1024),
}).strict();
export const studentLoginSchema = z.object({
  identifier: studentAdmissionNumberSchema,
  password: z.string().min(1).max(1024),
}).strict();
const emptySchema = z.preprocess((value) => value ?? {}, z.object({}).strict());
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(1024),
  newPassword: z.string().min(12).max(128).regex(/[a-z]/).regex(/[A-Z]/).regex(/[0-9]/),
}).strict().refine((value) => value.currentPassword !== value.newPassword, { path: ['newPassword'], message: 'Choose a new password.' });
const studentActivationSchema = z.object({
  token: z.string().min(40).max(100).regex(/^[A-Za-z0-9_-]+$/),
  newPassword: z.string().min(12).max(128).regex(/[a-z]/).regex(/[A-Z]/).regex(/[0-9]/),
}).strict();

const REFRESH_COOKIE = 'schoolpadi_refresh';
const cookiePath = '/api/v1/auth';

const adminLoginLimiter = createRateLimiter({ policy: 'admin-login', store: rateLimitStore, rules: [
  { name: 'ip', limit: 120, windowMs: 60_000 },
  { name: 'account-and-ip', limit: 10, windowMs: 15 * 60_000, identity: (request) => { const id = identifierKey(request), ip = resolveClientIp(request); return id && ip ? `${ip}\0${id}` : null; } },
] });
const studentLoginLimiter = createRateLimiter({ policy: 'student-login', store: rateLimitStore, rules: [
  { name: 'ip', limit: 300, windowMs: 60_000 },
  { name: 'account-and-ip', limit: 10, windowMs: 15 * 60_000, identity: (request) => { const id = identifierKey(request), ip = resolveClientIp(request); return id && ip ? `${ip}\0${id}` : null; } },
] });
const studentActivationLimiter = createRateLimiter({ policy: 'student-activation', store: rateLimitStore, rules: [
  { name: 'ip', limit: 120, windowMs: 60_000 },
  { name: 'token', limit: 5, windowMs: 60_000, identity: tokenKey },
] });
const staffActivationLimiter = createRateLimiter({ policy: 'staff-activation', store: rateLimitStore, rules: [
  { name: 'ip', limit: 120, windowMs: 60_000 },
  { name: 'token', limit: 5, windowMs: 60_000, identity: tokenKey },
] });
const refreshLimiter = createRateLimiter({ policy: 'refresh', store: rateLimitStore, rules: [
  { name: 'ip', limit: 300, windowMs: 60_000 },
  { name: 'credential', limit: 60, windowMs: 60_000, identity: credentialKey },
] });
const logoutLimiter = createRateLimiter({ policy: 'logout', store: rateLimitStore, rules: [
  { name: 'ip', limit: 120, windowMs: 60_000 },
  { name: 'credential', limit: 30, windowMs: 60_000, identity: credentialKey },
] });
const changePasswordLimiter = createRateLimiter({ policy: 'change-password', store: rateLimitStore, rules: [
  { name: 'ip', limit: 60, windowMs: 60_000 },
  { name: 'account', limit: 10, windowMs: 15 * 60_000, identity: userKey },
] });
const logoutAllLimiter = createRateLimiter({ policy: 'logout-all', store: rateLimitStore, rules: [
  { name: 'ip', limit: 60, windowMs: 60_000 },
  { name: 'account', limit: 10, windowMs: 60_000, identity: userKey },
] });

function readRefreshCookie(request: Request): string | null {
  const header = request.headers.cookie;
  if (!header) return null;
  for (const item of header.split(';')) {
    const [name, ...pieces] = item.trim().split('=');
    if (name !== REFRESH_COOKIE) continue;
    const value = pieces.join('=');
    try { return decodeURIComponent(value); } catch { return null; }
  }
  return null;
}

function writeRefreshCookie(response: Response, token: string): void {
  const maxAge = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60;
  const secure = env.NODE_ENV === 'production' ? '; Secure' : '';
  response.append('Set-Cookie', `${REFRESH_COOKIE}=${encodeURIComponent(token)}; Path=${cookiePath}; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`);
}

function clearRefreshCookie(response: Response): void {
  const secure = env.NODE_ENV === 'production' ? '; Secure' : '';
  response.append('Set-Cookie', `${REFRESH_COOKIE}=; Path=${cookiePath}; HttpOnly; SameSite=Strict; Max-Age=0${secure}`);
}

function requireAllowedOrigin(request: Request, response: Response, next: () => void): void {
  const origin = request.get('origin');
  const allowed = env.AUTH_ALLOWED_ORIGINS.split(',').map((value) => value.trim());
  if (!origin || !allowed.includes(origin)) {
    response.status(403).json({ error: { code: 'ORIGIN_NOT_ALLOWED', message: 'Request origin is not allowed.' } });
    return;
  }
  next();
}

function publicUser(result: Awaited<ReturnType<AuthService['login']>>) {
  if (!result) return null;
  const { principal } = result;
  return {
    id: principal.userId,
    email: principal.email,
    portal: principal.portal,
    roles: principal.roles,
    school: { id: principal.schoolId, code: principal.schoolCode, name: principal.schoolName },
    student: principal.studentId ? { id: principal.studentId, name: principal.studentName } : null,
    staff: principal.staffId ? { id: principal.staffId, name: principal.staffName } : null,
    mustChangePassword: principal.mustChangePassword,
  };
}

function sendAuthResult(response: Response, result: NonNullable<Awaited<ReturnType<AuthService['login']>>>): void {
  writeRefreshCookie(response, result.refreshToken);
  response.status(200).json({
    data: {
      accessToken: result.accessToken,
      tokenType: 'Bearer',
      expiresIn: result.accessExpiresIn,
      user: publicUser(result),
    },
  });
}

function loginHandler(portal: PortalType) {
  return async (request: Request, response: Response): Promise<void> => {
    const { identifier, password } = request.body as z.infer<typeof adminLoginSchema>;
    const result = await auth.login(portal, identifier, password);
    if (!result) {
      response.status(401).json({ error: { code: 'AUTHENTICATION_FAILED', message: authenticationFailureMessage } });
      return;
    }
    sendAuthResult(response, result);
  };
}

export const authRouter = Router();
authRouter.use((_request, response, next) => { response.setHeader('Cache-Control', 'no-store'); response.setHeader('Pragma', 'no-cache'); next(); });

authRouter.post('/admin/login', adminLoginLimiter, requireAllowedOrigin, validateBody(adminLoginSchema), loginHandler('admin'));
authRouter.post('/student/login', studentLoginLimiter, requireAllowedOrigin, validateBody(studentLoginSchema), loginHandler('student'));

authRouter.post('/student/activate', studentActivationLimiter, requireAllowedOrigin, validateBody(studentActivationSchema), async (request, response) => {
  const { token, newPassword } = request.body as z.infer<typeof studentActivationSchema>;
  const activated = await studentActivationService.activate(token, newPassword);
  if (!activated) {
    response.status(400).json({ error: { code: 'ACTIVATION_LINK_INVALID', message: 'This activation link is invalid, expired, or already used. Contact your school for a new link.' } });
    return;
  }
  response.status(200).json({ data: { activated: true } });
});

authRouter.post('/staff/activate', staffActivationLimiter, requireAllowedOrigin, validateBody(studentActivationSchema), async (request, response) => {
  const { token, newPassword } = request.body as z.infer<typeof studentActivationSchema>;
  const activated = await staffActivationService.activate(token, newPassword);
  if (!activated) {
    response.status(400).json({ error: { code: 'ACTIVATION_LINK_INVALID', message: 'This activation link is invalid, expired, or already used. Contact your school administrator for help.' } });
    return;
  }
  response.status(200).json({ data: { activated: true } });
});

authRouter.post('/refresh', refreshLimiter, requireAllowedOrigin, validateBody(emptySchema), async (request, response) => {
  const result = await auth.refresh(readRefreshCookie(request));
  if (!result) {
    clearRefreshCookie(response);
    response.status(401).json({ error: { code: 'SESSION_INVALID', message: 'Session is invalid or expired. Please sign in again.' } });
    return;
  }
  sendAuthResult(response, result);
});

authRouter.get('/me', requireAuth(repository), (request, response) => {
  const principal = request.auth!;
  response.status(200).json({ data: { user: {
    id: principal.userId, email: principal.email, portal: principal.portal, roles: principal.roles,
    school: { id: principal.schoolId, code: principal.schoolCode },
    student: principal.studentId ? { id: principal.studentId, name: principal.studentName } : null,
    staff: principal.staffId ? { id: principal.staffId, name: principal.staffName } : null,
    mustChangePassword: principal.mustChangePassword,
  } } });
});

authRouter.post('/change-password', requireAllowedOrigin, validateBody(changePasswordSchema), requireAuth(repository, 'admin'), requireRole('school_admin'), changePasswordLimiter, async (request, response) => {
  const principal = request.auth!;
  const { currentPassword, newPassword } = request.body as z.infer<typeof changePasswordSchema>;
  const users = await sequelize.query<{ password_hash: string; must_change_password: boolean; temporary_password_expires_at: Date | null }>(
    "SELECT password_hash,must_change_password,temporary_password_expires_at FROM users WHERE id=$id AND status='active'",
    { bind: { id: principal.userId }, type: QueryTypes.SELECT },
  );
  const user = users[0];
  if (!user || !await verifyPassword(currentPassword, user.password_hash)) {
    response.status(400).json({ error: { code: 'CURRENT_PASSWORD_INVALID', message: 'The current password is incorrect.' } });
    return;
  }
  if (user.must_change_password && user.temporary_password_expires_at && new Date(user.temporary_password_expires_at) <= new Date()) {
    response.status(403).json({ error: { code: 'TEMPORARY_PASSWORD_EXPIRED', message: 'This temporary password has expired. Contact SchoolPadi support.' } });
    return;
  }
  const passwordHash = await hashPassword(newPassword);
  await sequelize.transaction(async (transaction) => {
    await sequelize.query(`UPDATE users SET password_hash=$hash,must_change_password=false,temporary_password_expires_at=NULL,updated_at=now()
      WHERE id=$id`, { bind: { id: principal.userId, hash: passwordHash }, transaction });
    await sequelize.query(`UPDATE auth_sessions SET revoked_at=now(),revoke_reason='password_changed',updated_at=now()
      WHERE user_id=$user AND id<>$session AND revoked_at IS NULL`, {
      bind: { user: principal.userId, session: principal.sessionId }, transaction,
    });
    await sequelize.query(`UPDATE auth_refresh_tokens SET revoked_at=now(),updated_at=now()
      WHERE auth_session_id IN (SELECT id FROM auth_sessions WHERE user_id=$user AND id<>$session) AND revoked_at IS NULL`, {
      bind: { user: principal.userId, session: principal.sessionId }, transaction,
    });
  });
  response.status(200).json({ data: { changed: true } });
});

authRouter.post('/logout', logoutLimiter, requireAllowedOrigin, validateBody(emptySchema), async (request, response) => {
  await auth.revokeRefresh(readRefreshCookie(request));
  clearRefreshCookie(response);
  response.status(200).json({ data: { loggedOut: true } });
});

authRouter.post('/logout-all', requireAllowedOrigin, validateBody(emptySchema), requireAuth(repository), requireRole('school_admin', 'teacher', 'student'), logoutAllLimiter, async (request, response) => {
  await auth.revokeMembershipSessions(request.auth!);
  clearRefreshCookie(response);
  response.status(200).json({ data: { loggedOut: true } });
});
