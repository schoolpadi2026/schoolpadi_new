import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { encryptRegistrationPayload } from '../registration/email.js';
import { schoolRegistrationService } from '../registration/service.js';
import type { PortalRepository } from './repository.js';

export class ActivationManagementService {
  constructor(private readonly repository:PortalRepository, private readonly deliverEmail=(id:string)=>schoolRegistrationService.deliverOne(id)) {}

  async resendStudent(schoolId:string,studentId:string) {
    if(!env.FRONTEND_BASE_URL)throw new Error('FRONTEND_BASE_URL_NOT_CONFIGURED');
    const token=randomBytes(32).toString('base64url');
    const url=new URL('/student/activate',env.FRONTEND_BASE_URL); url.hash=new URLSearchParams({token}).toString();
    const outboxId=randomUUID();
    const created=await this.repository.resendStudentActivation(schoolId,studentId,{
      tokenHash:createHash('sha256').update(token).digest('hex'),outboxId,
      makePayload:(details)=>encryptRegistrationPayload({kind:'student_activation',...details,activationUrl:url.toString()}),
    });
    try { await this.deliverEmail(outboxId); } catch { /* The durable outbox worker retries delivery. */ }
    const delivery=await this.repository.activationOutboxStatus(schoolId,outboxId);
    return {activationStatus:'pending',emailStatus:delivery.emailStatus,expiresAt:created.expiresAt,emailAcceptedAt:delivery.emailAcceptedAt};
  }

  async resendTeacher(schoolId:string,staffId:string) {
    if(!env.FRONTEND_BASE_URL)throw new Error('FRONTEND_BASE_URL_NOT_CONFIGURED');
    const token=randomBytes(32).toString('base64url');
    const url=new URL('/admin/activate',env.FRONTEND_BASE_URL); url.hash=new URLSearchParams({token}).toString();
    const outboxId=randomUUID();
    const created=await this.repository.resendTeacherActivation(schoolId,staffId,{
      tokenHash:createHash('sha256').update(token).digest('hex'),outboxId,
      makePayload:(details)=>encryptRegistrationPayload({kind:'staff_activation',...details,activationUrl:url.toString()}),
    });
    try { await this.deliverEmail(outboxId); } catch { /* The durable outbox worker retries delivery. */ }
    const delivery=await this.repository.activationOutboxStatus(schoolId,outboxId);
    return {activationStatus:'pending',emailStatus:delivery.emailStatus,expiresAt:created.expiresAt,emailAcceptedAt:delivery.emailAcceptedAt};
  }
}
