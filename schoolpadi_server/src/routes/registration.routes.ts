import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { validateBody } from '../middleware/validate-request.js';
import { schoolRegistrationService } from '../registration/service.js';

const phone = z.string().trim().min(7).max(32).transform((value) => {
  const compact = value.replace(/[\s()-]/g, '');
  if (/^0\d{10}$/.test(compact)) return `+234${compact.slice(1)}`;
  return compact;
}).refine((value) => /^\+[1-9]\d{7,14}$/.test(value), 'Enter a valid international phone number.');

export const schoolRegistrationSchema = z.object({
  school: z.string().trim().min(2).max(200),
  contact: z.string().trim().min(2).max(200),
  email: z.email().trim().max(320),
  phone,
  level: z.enum(['nursery','primary','jss','sss','mixed']).optional().nullable(),
  students: z.string().trim().max(80).optional().nullable(),
  source: z.enum(['whatsapp','referral','social','search','other']).optional().nullable(),
  message: z.string().trim().max(1000).optional().nullable(),
}).strict();

const submissions = new Map<string, number[]>();
function registrationRateLimit(request: Request, response: Response, next: NextFunction): void {
  const now = Date.now();
  const key = request.ip ?? 'unknown';
  const recent = (submissions.get(key) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= 5) {
    response.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many registration attempts. Please wait and try again.' } });
    return;
  }
  recent.push(now);
  submissions.set(key, recent);
  next();
}

export const registrationRouter = Router();
registrationRouter.post('/schools', registrationRateLimit, validateBody(schoolRegistrationSchema), async (request, response) => {
  const origin = request.get('origin');
  if (!origin || !env.AUTH_ALLOWED_ORIGINS.split(',').map((value) => value.trim()).includes(origin)) {
    response.status(403).json({ error: { code: 'ORIGIN_NOT_ALLOWED', message: 'This website is not allowed to register a school.' } });
    return;
  }
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) {
    response.status(503).json({ error: { code: 'REGISTRATION_EMAIL_NOT_CONFIGURED', message: 'School registration is temporarily unavailable. Please try again later.' } });
    return;
  }
  const value = schoolRegistrationSchema.parse(request.body);
  try {
    const result = await schoolRegistrationService.register({
      schoolName: value.school,
      contactName: value.contact,
      email: value.email.toLowerCase(),
      phone: value.phone,
      level: value.level ?? null,
      approximateStudents: value.students || null,
      source: value.source ?? null,
      message: value.message || null,
    });
    response.status(201).json({ data: { emailStatus: result.emailStatus } });
  } catch (error) {
    if (error && typeof error === 'object' && 'original' in error && (error as { original?: { code?: string } }).original?.code === '23505') {
      response.status(409).json({ error: { code: 'REGISTRATION_ALREADY_EXISTS', message: 'We could not complete this registration. Check the details or contact SchoolPadi support.' } });
      return;
    }
    throw error;
  }
});
