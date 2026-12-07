import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

export interface RegistrationEmailPayload {
  schoolName: string;
  schoolCode: string;
  administratorEmail: string;
  temporaryPassword: string;
}

export interface RegistrationMailer {
  send(input: { idempotencyKey: string; to: string; from: string; payload: RegistrationEmailPayload }): Promise<void>;
}

export function encryptRegistrationPayload(payload: RegistrationEmailPayload, secret = env.ACCESS_TOKEN_SECRET): string {
  const key = createHash('sha256').update(`schoolpadi-registration-outbox:${secret}`).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return `${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptRegistrationPayload(value: string, secret = env.ACCESS_TOKEN_SECRET): RegistrationEmailPayload {
  const [ivPart, tagPart, encryptedPart] = value.split('.');
  if (!ivPart || !tagPart || !encryptedPart) throw new Error('Invalid encrypted registration payload.');
  const key = createHash('sha256').update(`schoolpadi-registration-outbox:${secret}`).digest();
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivPart, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
  const decoded = Buffer.concat([decipher.update(Buffer.from(encryptedPart, 'base64url')), decipher.final()]).toString('utf8');
  return JSON.parse(decoded) as RegistrationEmailPayload;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

export class ResendRegistrationMailer implements RegistrationMailer {
  async send({ idempotencyKey, to, from, payload }: { idempotencyKey: string; to: string; from: string; payload: RegistrationEmailPayload }): Promise<void> {
    const key = env.RESEND_API_KEY;
    if (!key) throw new Error('Email provider is not configured.');
    const school = escapeHtml(payload.schoolName);
    const code = escapeHtml(payload.schoolCode);
    const email = escapeHtml(payload.administratorEmail);
    const password = escapeHtml(payload.temporaryPassword);
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({
        from,
        to: [to],
        subject: 'Your SchoolPadi administrator account',
        html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#17211b"><h1>Welcome to SchoolPadi</h1><p>The administrator account for <strong>${school}</strong> is ready.</p><p><strong>Admin portal:</strong> sign in at your SchoolPadi Admin Portal<br><strong>School code:</strong> ${code}<br><strong>Email:</strong> ${email}<br><strong>Temporary password:</strong> ${password}</p><p>You must change this temporary password after signing in. It expires in 72 hours.</p><p>If you did not request this account, contact SchoolPadi support.</p></div>`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { name?: string; message?: string } | null;
      const error = new Error('Registration email delivery failed.') as Error & { providerCode?: string };
      error.providerCode = (body?.name ?? `HTTP_${response.status}`).slice(0, 80);
      throw error;
    }
  }
}

export function createTemporaryPassword(): string {
  return randomBytes(24).toString('base64url');
}
