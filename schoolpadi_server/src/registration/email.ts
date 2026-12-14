import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

export interface RegistrationEmailPayload {
  schoolName: string;
  schoolCode: string;
  administratorEmail: string;
  temporaryPassword: string;
}

export interface StudentActivationEmailPayload {
  kind: 'student_activation';
  studentName: string;
  admissionNumber: string;
  activationUrl: string;
}

export interface StaffActivationEmailPayload {
  kind: 'staff_activation';
  staffName: string;
  schoolName: string;
  activationUrl: string;
}

export type RegistrationEmailContent = RegistrationEmailPayload | StudentActivationEmailPayload | StaffActivationEmailPayload;

export interface RegistrationMailer {
  send(input: { idempotencyKey: string; to: string; from: string; payload: RegistrationEmailContent }): Promise<void>;
}

export function encryptRegistrationPayload(payload: RegistrationEmailContent, secret = env.ACCESS_TOKEN_SECRET): string {
  const key = createHash('sha256').update(`schoolpadi-registration-outbox:${secret}`).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return `${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptRegistrationPayload<T extends RegistrationEmailContent = RegistrationEmailPayload>(value: string, secret = env.ACCESS_TOKEN_SECRET): T {
  const [ivPart, tagPart, encryptedPart] = value.split('.');
  if (!ivPart || !tagPart || !encryptedPart) throw new Error('Invalid encrypted registration payload.');
  const key = createHash('sha256').update(`schoolpadi-registration-outbox:${secret}`).digest();
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivPart, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
  const decoded = Buffer.concat([decipher.update(Buffer.from(encryptedPart, 'base64url')), decipher.final()]).toString('utf8');
  return JSON.parse(decoded) as T;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

function sanitizeProviderMessage(value: string): string {
  return value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\b(?:re|rk)_[A-Za-z0-9_-]{8,}\b/gi, '[secret redacted]')
    .replace(/https?:\/\/\S+/gi, '[url redacted]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email redacted]')
    .replace(/\b[a-f0-9]{40,}\b/gi, '[token redacted]')
    .slice(0, 500);
}

export class ResendRegistrationMailer implements RegistrationMailer {
  async send({ idempotencyKey, to, from, payload }: { idempotencyKey: string; to: string; from: string; payload: RegistrationEmailContent }): Promise<void> {
    const key = env.RESEND_API_KEY;
    if (!key) throw new Error('Email provider is not configured.');
    const activation = 'kind' in payload && payload.kind === 'student_activation';
    const staffActivation = 'kind' in payload && payload.kind === 'staff_activation';
    const subject = activation ? 'Activate your SchoolPadi Student Portal account' : staffActivation ? 'Activate your SchoolPadi School Admin account' : 'Your SchoolPadi administrator account';
    let html: string;
    if (activation) {
      html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#17211b"><h1>Student Portal account</h1><p>An account for <strong>${escapeHtml(payload.studentName)}</strong> was created with admission number <strong>${escapeHtml(payload.admissionNumber)}</strong>.</p><p>The student and parent/guardian share this account. Use the link below to set its password. The link expires in 24 hours and can only be used once.</p><p><a href="${escapeHtml(payload.activationUrl)}">Activate Student Portal account</a></p><p>If you did not expect this message, contact the school.</p></div>`;
    } else if (staffActivation) {
      html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#17211b"><h1>School Admin Portal account</h1><p>An account for <strong>${escapeHtml(payload.staffName)}</strong> was created by ${escapeHtml(payload.schoolName)}.</p><p>Use the link below to set your password. It expires in 24 hours and can only be used once.</p><p><a href="${escapeHtml(payload.activationUrl)}">Activate School Admin Portal account</a></p><p>Sign in to the School Admin Portal using your email address and chosen password. If you did not expect this message, contact the school.</p></div>`;
    } else {
      const registration = payload as RegistrationEmailPayload;
      html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#17211b"><h1>Welcome to SchoolPadi</h1><p>The administrator account for <strong>${escapeHtml(registration.schoolName)}</strong> is ready.</p><p><strong>Admin portal:</strong> sign in at your SchoolPadi Admin Portal<br><strong>School code:</strong> ${escapeHtml(registration.schoolCode)}<br><strong>Email:</strong> ${escapeHtml(registration.administratorEmail)}<br><strong>Temporary password:</strong> ${escapeHtml(registration.temporaryPassword)}</p><p>You must change this temporary password after signing in. It expires in 72 hours.</p><p>If you did not request this account, contact SchoolPadi support.</p></div>`;
    }
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { name?: string; message?: string } | null;
      const candidateCode = body?.name?.trim() ?? '';
      const error = new Error('Registration email delivery failed.') as Error & { providerStatus: number; providerCode: string; providerMessage: string };
      error.providerStatus = response.status;
      error.providerCode = /^[a-z0-9_.-]{1,80}$/i.test(candidateCode) ? candidateCode : `HTTP_${response.status}`;
      error.providerMessage = sanitizeProviderMessage(body?.message ?? 'No provider error message was returned.');
      throw error;
    }
  }
}

export function createTemporaryPassword(): string {
  return randomBytes(24).toString('base64url');
}
