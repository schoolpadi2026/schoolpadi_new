import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "../auth/passwords.js";
import { env } from "../config/env.js";
import { encryptRegistrationPayload } from "../registration/email.js";
import { schoolRegistrationService } from "../registration/service.js";
import type { createStudentSchema, updateStudentSchema } from "./schemas.js";
import type { z } from "zod";
import { PortalRepository } from "./repository.js";

export class StudentAdmissionService {
  constructor(private readonly repository: PortalRepository, private readonly deliverEmail = (id: string) => schoolRegistrationService.deliverOne(id)) {}

  async admit(schoolId: string, input: z.infer<typeof createStudentSchema>) {
    if (!env.FRONTEND_BASE_URL) throw new Error('FRONTEND_BASE_URL_NOT_CONFIGURED');
    // The password is random and discarded; an invited account cannot log in until activation.
    const passwordHash = await hashPassword(randomBytes(48).toString('base64url'));
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const outboxId = randomUUID();
    const activationUrl = new URL('/student/activate', env.FRONTEND_BASE_URL);
    activationUrl.hash = new URLSearchParams({ token: rawToken }).toString();
    const payload = encryptRegistrationPayload({
      kind: 'student_activation',
      studentName: `${input.firstName} ${input.lastName}`,
      admissionNumber: input.admissionNumber,
      activationUrl: activationUrl.toString(),
    });
    const created = await this.repository.createStudent(schoolId, input, passwordHash, {
      tokenHash, outboxId, recipient: input.guardian.email!, encryptedPayload: payload,
    });
    try { await this.deliverEmail(outboxId); } catch { /* Durable outbox retries delivery. */ }
    const delivery=await this.repository.activationOutboxStatus(schoolId,outboxId);
    const profile=await this.repository.studentProfile(schoolId,created.id);
    return { ...created, activation:profile?.activation, activation_email_status: delivery.emailStatus };
  }

  update(
    schoolId: string,
    studentId: string,
    input: z.infer<typeof updateStudentSchema>,
  ) {
    return this.repository.updateStudent(schoolId, studentId, input);
  }
}
