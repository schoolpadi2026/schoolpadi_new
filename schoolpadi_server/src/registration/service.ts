import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { QueryTypes } from 'sequelize';
import { env } from '../config/env.js';
import { sequelize } from '../config/database.js';
import { hashPassword } from '../auth/passwords.js';
import { decryptRegistrationPayload, encryptRegistrationPayload, ResendRegistrationMailer, type RegistrationMailer, type StudentActivationEmailPayload, type StaffActivationEmailPayload } from './email.js';

export interface SchoolRegistrationInput {
  schoolName: string;
  contactName: string;
  email: string;
  phone: string;
  level: 'nursery' | 'primary' | 'jss' | 'sss' | 'mixed' | null;
  approximateStudents: string | null;
  source: 'whatsapp' | 'referral' | 'social' | 'search' | 'other' | null;
  message: string | null;
}

export type RegistrationOutcome = { schoolCode: string; emailStatus: 'sent' | 'pending' };
type PendingOutbox = { id: string; email_type: 'school_registration' | 'student_activation' | 'staff_activation'; recipient: string; encrypted_payload: string; user_id: string; must_change_password: boolean; temporary_password_expires_at: Date | null };

function activationTokenFromUrl(activationUrl: string): string | null {
  try {
    const url = new URL(activationUrl);
    return new URLSearchParams(url.hash.slice(1)).get('token');
  } catch { return null; }
}

export class SchoolRegistrationService {
  constructor(private readonly mailer: RegistrationMailer = new ResendRegistrationMailer()) {}

  async register(input: SchoolRegistrationInput): Promise<RegistrationOutcome> {
    if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) throw new Error('REGISTRATION_EMAIL_NOT_CONFIGURED');
    const schoolId = randomUUID();
    const userId = randomUUID();
    const membershipId = randomUUID();
    const roleId = randomUUID();
    const studentRoleId = randomUUID();
    const outboxId = randomUUID();
    const schoolCode = `SP-${randomBytes(7).toString('hex').toUpperCase()}`;
    const temporaryPassword = randomBytes(24).toString('base64url');
    const passwordHash = await hashPassword(temporaryPassword);
    const payload = {
      schoolName: input.schoolName,
      schoolCode,
      administratorEmail: input.email,
      temporaryPassword,
    };

    await sequelize.transaction(async (transaction) => {
      await sequelize.query(`INSERT INTO schools(id,name,code,email,phone,address,status)
        VALUES($id,$name,$code,$email,$phone,'','active')`, {
        bind: { id: schoolId, name: input.schoolName, code: schoolCode, email: input.email, phone: input.phone }, transaction,
      });
      await sequelize.query(`INSERT INTO users(id,email,full_name,password_hash,status,must_change_password,temporary_password_expires_at)
        VALUES($id,$email,$name,$hash,'active',true,now()+interval '72 hours')`, {
        bind: { id: userId, email: input.email, name: input.contactName, hash: passwordHash }, transaction,
      });
      await sequelize.query(`INSERT INTO school_memberships(id,school_id,user_id,status,school_code_login)
        VALUES($id,$school,$user,'active',true)`, { bind: { id: membershipId, school: schoolId, user: userId }, transaction });
      await sequelize.query(`INSERT INTO roles(id,school_id,name) VALUES($id,$school,'school_admin')`, { bind: { id: roleId, school: schoolId }, transaction });
      await sequelize.query(`INSERT INTO roles(id,school_id,name) VALUES($id,$school,'student')`, { bind: { id: studentRoleId, school: schoolId }, transaction });
      await sequelize.query(`INSERT INTO membership_roles(id,school_id,school_membership_id,role_id)
        VALUES($id,$school,$membership,$role)`, { bind: { id: randomUUID(), school: schoolId, membership: membershipId, role: roleId }, transaction });
      await sequelize.query(`INSERT INTO school_registration_details(id,school_id,contact_name,school_level,approximate_students,referral_source,message)
        VALUES($id,$school,$contact,$level,$students,$source,$message)`, {
        bind: { id: randomUUID(), school: schoolId, contact: input.contactName, level: input.level, students: input.approximateStudents, source: input.source, message: input.message }, transaction,
      });
      await sequelize.query(`INSERT INTO registration_email_outbox(id,school_id,user_id,recipient,encrypted_payload)
        VALUES($id,$school,$user,$recipient,$payload)`, {
        bind: { id: outboxId, school: schoolId, user: userId, recipient: input.email, payload: encryptRegistrationPayload(payload) }, transaction,
      });
    });

    let emailStatus: 'sent' | 'pending' = 'pending';
    try {
      if (await this.deliverOne(outboxId)) emailStatus = 'sent';
    } catch {
      // Provisioning committed; the durable outbox will retry delivery.
    }
    return { schoolCode, emailStatus };
  }

  async deliverDue(limit = 20): Promise<void> {
    const rows = await sequelize.query<{ id: string }>(`SELECT id FROM registration_email_outbox
      WHERE status IN ('pending','sending') AND next_attempt_at<=now() ORDER BY next_attempt_at LIMIT $limit`,
    { bind: { limit }, type: QueryTypes.SELECT });
    for (const row of rows) await this.deliverOne(row.id);
  }

  async deliverOne(id: string): Promise<boolean> {
    const claimed = await sequelize.transaction(async (transaction) => sequelize.query<{ id: string }>(`UPDATE registration_email_outbox
      SET status='sending',next_attempt_at=now()+interval '10 minutes',updated_at=now()
      WHERE id=$id AND status IN ('pending','sending') AND next_attempt_at<=now()
      RETURNING id`, { bind: { id }, type: QueryTypes.SELECT, transaction }));
    if (!claimed[0]) return false;
    const rows = await sequelize.query<PendingOutbox>(`SELECT o.id,o.email_type,o.recipient,o.encrypted_payload,o.user_id,u.must_change_password,u.temporary_password_expires_at
      FROM registration_email_outbox o JOIN users u ON u.id=o.user_id WHERE o.id=$id AND o.status='sending'`, { bind: { id }, type: QueryTypes.SELECT });
    const item = rows[0];
    if (!item) return false;
    try {
      if (item.email_type === 'student_activation' || item.email_type === 'staff_activation') {
        const payload = decryptRegistrationPayload<StudentActivationEmailPayload | StaffActivationEmailPayload>(item.encrypted_payload);
        const staffActivation = item.email_type === 'staff_activation';
        if (!('kind' in payload)
          || (staffActivation && payload.kind !== 'staff_activation')
          || (!staffActivation && payload.kind !== 'student_activation')) throw new Error('INVALID_ACTIVATION_EMAIL');
        const activationPayload = payload;
        const token = activationTokenFromUrl(activationPayload.activationUrl);
        if (!token) throw new Error('INVALID_ACTIVATION_EMAIL');
        const tokenHash = createHash('sha256').update(token).digest('hex');
        const tokenTable = staffActivation ? 'staff_activation_tokens' : 'student_activation_tokens';
        const profileTable = staffActivation ? 'staff' : 'students';
        const roleJoin = staffActivation ? "JOIN membership_roles mr ON mr.school_id=m.school_id AND mr.school_membership_id=m.id JOIN roles r ON r.school_id=mr.school_id AND r.id=mr.role_id AND lower(r.name)='teacher'" : '';
        const usable = await sequelize.query<{ id: string }>(`SELECT t.id FROM ${tokenTable} t
          JOIN users u ON u.id=t.user_id AND u.status='invited'
          JOIN school_memberships m ON m.school_id=t.school_id AND m.user_id=t.user_id AND m.status='invited'
          ${roleJoin}
          JOIN ${profileTable} profile ON profile.school_id=t.school_id AND profile.id=t.${staffActivation ? 'staff_id' : 'student_id'} AND profile.user_id=t.user_id AND profile.status='active'
          WHERE t.user_id=$user AND t.token_hash=$hash AND t.used_at IS NULL AND t.expires_at>now() LIMIT 1`,
        { bind: { user: item.user_id, hash: tokenHash }, type: QueryTypes.SELECT });
        if (!usable[0]) {
          // Keep the existing idempotency key from ever being reused for a replacement token.
          await sequelize.query(`UPDATE registration_email_outbox SET status='failed',encrypted_payload=NULL,
            last_error_code='ACTIVATION_LINK_NO_LONGER_USABLE',updated_at=now() WHERE id=$id AND status='sending'`, { bind: { id } });
          return false;
        }
        await this.mailer.send({ idempotencyKey: `${staffActivation ? 'staff' : 'student'}-activation/${item.id}`, to: item.recipient, from: env.RESEND_FROM_EMAIL!, payload: activationPayload });
        await sequelize.query(`UPDATE registration_email_outbox SET status='sent',encrypted_payload=NULL,sent_at=now(),last_error_code=NULL,updated_at=now() WHERE id=$id AND status='sending'`, { bind: { id } });
        return true;
      }
      if (!item.must_change_password) {
        await sequelize.query(`UPDATE registration_email_outbox SET status='sent',encrypted_payload=NULL,sent_at=now(),updated_at=now() WHERE id=$id AND status='sending'`, { bind: { id } });
        return true;
      }
      let payload = decryptRegistrationPayload(item.encrypted_payload);
      if ('kind' in payload) throw new Error('INVALID_REGISTRATION_EMAIL_PAYLOAD');
      if (item.temporary_password_expires_at && new Date(item.temporary_password_expires_at) <= new Date()) {
        const freshPassword = randomBytes(24).toString('base64url');
        const freshHash = await hashPassword(freshPassword);
        payload = { ...payload, temporaryPassword: freshPassword };
        let credentialsRotated = false;
        await sequelize.transaction(async (transaction) => {
          const accounts = await sequelize.query<{ must_change_password: boolean }>(
            'SELECT must_change_password FROM users WHERE id=$user FOR UPDATE',
            { bind: { user: item.user_id }, type: QueryTypes.SELECT, transaction },
          );
          if (!accounts[0]?.must_change_password) {
            await sequelize.query(`UPDATE registration_email_outbox SET status='sent',encrypted_payload=NULL,sent_at=now(),updated_at=now() WHERE id=$id AND status='sending'`, { bind: { id }, transaction });
            return;
          }
          await sequelize.query(`UPDATE users SET password_hash=$hash,temporary_password_expires_at=now()+interval '72 hours',updated_at=now()
            WHERE id=$user AND must_change_password=true`, { bind: { user: item.user_id, hash: freshHash }, transaction });
          await sequelize.query(`UPDATE registration_email_outbox SET encrypted_payload=$payload,updated_at=now() WHERE id=$id AND status='sending'`, {
            bind: { id, payload: encryptRegistrationPayload(payload) }, transaction,
          });
          credentialsRotated = true;
        });
        if (!credentialsRotated) return true;
      }
      await this.mailer.send({ idempotencyKey: `school-registration/${item.id}`, to: item.recipient, from: env.RESEND_FROM_EMAIL!, payload });
      await sequelize.query(`UPDATE registration_email_outbox SET status='sent',encrypted_payload=NULL,sent_at=now(),last_error_code=NULL,updated_at=now() WHERE id=$id AND status='sending'`, { bind: { id } });
      return true;
    } catch (error) {
      const attempts = await sequelize.query<{ attempts: number }>('SELECT attempts FROM registration_email_outbox WHERE id=$id', { bind: { id }, type: QueryTypes.SELECT });
      const nextAttempts = (attempts[0]?.attempts ?? 0) + 1;
      const delayMinutes = Math.min(360, 2 ** Math.min(nextAttempts, 8));
      const providerCode = error && typeof error === 'object' && 'providerCode' in error ? String(error.providerCode).slice(0, 80) : 'DELIVERY_FAILED';
      if (error && typeof error === 'object' && 'providerStatus' in error) {
        const providerError = error as Error & { providerStatus: number; providerCode: string; providerMessage: string };
        console.error('Resend rejected an email delivery request.', {
          emailType: item.email_type,
          httpStatus: providerError.providerStatus,
          code: providerError.providerCode,
          message: providerError.providerMessage,
        });
      }
      await sequelize.query(`UPDATE registration_email_outbox SET status='pending',attempts=$attempts,
        next_attempt_at=now()+($delay * interval '1 minute'),last_error_code=$error,updated_at=now() WHERE id=$id AND status='sending'`, {
        bind: { id, attempts: nextAttempts, delay: delayMinutes, error: providerCode },
      });
      return false;
    }
  }
}

export const schoolRegistrationService = new SchoolRegistrationService();
