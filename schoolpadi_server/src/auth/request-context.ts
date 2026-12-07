import type { AuthPrincipal } from './repository.js';

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthPrincipal & { sessionId: string };
    schoolContextId?: string;
  }
}

export {};
