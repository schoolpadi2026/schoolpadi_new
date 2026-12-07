import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import type { AuthRepository } from './repository.js';
import { verifyAccessToken, type PortalType } from './tokens.js';
import './request-context.js';

function unauthorized(response: Parameters<RequestHandler>[1]): void {
  response.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication is required.' } });
}

export function requireAuth(repository: AuthRepository, portal?: PortalType): RequestHandler {
  return async (request, response, next) => {
    const header = request.get('authorization');
    const match = header?.match(/^Bearer ([A-Za-z0-9_.-]+)$/);
    if (!match?.[1]) { unauthorized(response); return; }
    const claims = verifyAccessToken(match[1], env.ACCESS_TOKEN_SECRET);
    if (!claims || (portal && claims.portal !== portal)) { unauthorized(response); return; }
    try {
      const principal = await repository.resolveAccess(claims);
      if (!principal) { unauthorized(response); return; }
      request.auth = { ...principal, sessionId: claims.sid };
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireRole(...allowedRoles: string[]): RequestHandler {
  return (request, response, next) => {
    if (!request.auth || !allowedRoles.some((role) => request.auth!.roles.includes(role))) {
      response.status(request.auth ? 403 : 401).json({
        error: { code: request.auth ? 'FORBIDDEN' : 'UNAUTHENTICATED', message: request.auth ? 'You do not have permission to perform this action.' : 'Authentication is required.' },
      });
      return;
    }
    next();
  };
}

export const requirePasswordChangeCompleted: RequestHandler = (request, response, next) => {
  if (request.auth?.mustChangePassword) {
    response.status(403).json({ error: { code: 'PASSWORD_CHANGE_REQUIRED', message: 'Change your temporary password before using the Admin Portal.' } });
    return;
  }
  next();
};

export const requireSchoolContext: RequestHandler = (request, response, next) => {
  if (!request.auth) { unauthorized(response); return; }
  request.schoolContextId = request.auth.schoolId;
  next();
};

export function requireStudentOwner(paramName = 'studentId'): RequestHandler {
  return (request, response, next) => {
    if (!request.auth) { unauthorized(response); return; }
    if (request.auth.portal !== 'student' || !request.auth.studentId || request.params[paramName] !== request.auth.studentId) {
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'You do not have permission to access this record.' } });
      return;
    }
    next();
  };
}
