import { createHash } from 'node:crypto';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { hashPassword } from './passwords.js';

export class StudentActivationService {
  constructor(
    private readonly database: typeof sequelize = sequelize,
    private readonly hash: (password: string) => Promise<string> = hashPassword,
  ) {}

  async activate(token: string, newPassword: string): Promise<boolean> {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    // Reject random/expired tokens before running the expensive Argon2 hash.
    // This is only an optimization; the full check is repeated under row locks below.
    const candidates = await this.database.query<{ id: string }>(`SELECT t.id
      FROM student_activation_tokens t
      JOIN users u ON u.id=t.user_id AND u.status='invited'
      JOIN school_memberships m ON m.school_id=t.school_id AND m.user_id=t.user_id AND m.status='invited'
      JOIN students st ON st.school_id=t.school_id AND st.id=t.student_id AND st.user_id=t.user_id AND st.status='active'
      WHERE t.token_hash=$hash AND t.used_at IS NULL AND t.expires_at>now()
      LIMIT 1`, { bind: { hash: tokenHash }, type: QueryTypes.SELECT });
    if (!candidates[0]) return false;
    const passwordHash = await this.hash(newPassword);
    return this.database.transaction(async (transaction) => {
      const tokens = await this.database.query<{ id: string; user_id: string; school_id: string }>(`SELECT t.id,t.user_id,t.school_id
        FROM student_activation_tokens t
        JOIN users u ON u.id=t.user_id AND u.status='invited'
        JOIN school_memberships m ON m.school_id=t.school_id AND m.user_id=t.user_id AND m.status='invited'
        JOIN students st ON st.school_id=t.school_id AND st.id=t.student_id AND st.user_id=t.user_id AND st.status='active'
        WHERE t.token_hash=$hash AND t.used_at IS NULL AND t.expires_at>now()
        FOR UPDATE OF t,u,m`, { bind: { hash: tokenHash }, type: QueryTypes.SELECT, transaction });
      const item = tokens[0];
      if (!item) return false;
      await this.database.query(`UPDATE users SET password_hash=$passwordHash,status='active',updated_at=now() WHERE id=$user AND status='invited'`, { bind: { user: item.user_id, passwordHash }, type: QueryTypes.UPDATE, transaction });
      await this.database.query(`UPDATE school_memberships SET status='active',updated_at=now() WHERE school_id=$school AND user_id=$user AND status='invited'`, { bind: { school: item.school_id, user: item.user_id }, type: QueryTypes.UPDATE, transaction });
      await this.database.query(`UPDATE student_activation_tokens SET used_at=now(),updated_at=now() WHERE id=$id AND used_at IS NULL`, { bind: { id: item.id }, type: QueryTypes.UPDATE, transaction });
      await this.database.query(`UPDATE auth_sessions SET revoked_at=now(),revoke_reason='student_account_activated',updated_at=now()
        WHERE school_id=$school AND user_id=$user AND revoked_at IS NULL`, {
        bind: { school: item.school_id, user: item.user_id }, type: QueryTypes.UPDATE, transaction,
      });
      await this.database.query(`UPDATE auth_refresh_tokens SET revoked_at=now(),updated_at=now()
        WHERE school_id=$school AND auth_session_id IN (
          SELECT id FROM auth_sessions WHERE school_id=$school AND user_id=$user
        ) AND revoked_at IS NULL`, {
        bind: { school: item.school_id, user: item.user_id }, type: QueryTypes.UPDATE, transaction,
      });
      return true;
    });
  }
}

export const studentActivationService = new StudentActivationService();
