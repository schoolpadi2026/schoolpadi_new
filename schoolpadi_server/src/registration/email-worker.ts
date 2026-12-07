import { env } from '../config/env.js';
import { schoolRegistrationService } from './service.js';

export function startRegistrationEmailWorker(): void {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) return;
  const timer = setInterval(() => {
    void schoolRegistrationService.deliverDue().catch(() => {
      // Do not log message contents, credentials, or provider responses.
      console.error('Registration email retry cycle failed.');
    });
  }, 30_000);
  timer.unref();
}
