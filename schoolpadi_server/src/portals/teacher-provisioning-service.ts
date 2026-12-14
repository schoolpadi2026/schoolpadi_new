import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { hashPassword } from '../auth/passwords.js';
import { encryptRegistrationPayload } from '../registration/email.js';
import { schoolRegistrationService } from '../registration/service.js';
import type { PortalRepository } from './repository.js';

export class TeacherProvisioningService {
  constructor(private readonly repository: PortalRepository, private readonly deliverEmail = (id: string) => schoolRegistrationService.deliverOne(id)) {}

  async create(schoolId: string, input: { fullName: string; email: string; phone: string | null }) {
    if (!env.FRONTEND_BASE_URL) throw new Error('FRONTEND_BASE_URL_NOT_CONFIGURED');
    if (await this.repository.teacherAccountEmailExists(input.email)) throw new Error('TEACHER_EMAIL_ALREADY_REGISTERED');
    const schoolName = await this.repository.schoolDisplayName(schoolId);
    if (!schoolName) throw new Error('NOT_FOUND');

    const userId = randomUUID();
    const membershipId = randomUUID();
    const staffId = randomUUID();
    const outboxId = randomUUID();
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const passwordHash = await hashPassword(randomBytes(48).toString('base64url'));
    const activationUrl = new URL('/admin/activate', env.FRONTEND_BASE_URL);
    activationUrl.hash = new URLSearchParams({ token: rawToken }).toString();
    const encryptedPayload = encryptRegistrationPayload({
      kind: 'staff_activation',
      staffName: input.fullName,
      schoolName,
      activationUrl: activationUrl.toString(),
    });
    const created = await this.repository.createTeacherAccount(schoolId, input, {
      userId, membershipId, staffId, tokenHash, outboxId, passwordHash, encryptedPayload,
    });

    try { await this.deliverEmail(outboxId); } catch { /* Durable outbox retries delivery. */ }
    const delivery=await this.repository.activationOutboxStatus(schoolId,outboxId);
    const profile=await this.repository.teacher(schoolId,String(created.id));
    return { id:String(created.id),name:String(created.name),email:String(created.email),phone:created.phone===null?null:String(created.phone),status:String(created.status),has_portal_account:true,activation:profile?.activation,activation_email_status: delivery.emailStatus };
  }
}
