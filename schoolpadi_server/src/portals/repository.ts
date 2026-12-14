import { QueryTypes, type Transaction } from 'sequelize';
import { randomUUID } from 'node:crypto';
import { sequelize } from '../config/database.js';
import type { z } from 'zod';
import { createExamSchema, type createStudentSchema, type updateStudentSchema } from './schemas.js';
import { groupPublishedResults, studentFeeStatus, type PublishedAssessmentRow } from './calculations.js';
import type { StudentActivationEmailPayload, StaffActivationEmailPayload } from '../registration/email.js';

export type Row = Record<string, unknown>;
export type PortalQueryOptions = { bind: Record<string, unknown>; type?: QueryTypes; transaction?: Transaction };
export interface PortalDatabase {
  query<T>(sql: string, options: PortalQueryOptions): Promise<T[]>;
  transaction<T>(callback: (transaction: Transaction) => Promise<T>): Promise<T>;
}
export const productionDatabase = sequelize as unknown as PortalDatabase;

export function assertNamedBinds(sql: string, bind: Record<string, unknown>): void {
  const placeholders = new Set([...sql.matchAll(/\$([A-Za-z_][A-Za-z0-9_]*)/g)].map((match) => match[1]!));
  const supplied = new Set(Object.keys(bind));
  const missing = [...placeholders].filter((name) => !supplied.has(name));
  const unused = [...supplied].filter((name) => !placeholders.has(name));
  if (missing.length || unused.length) {
    throw new Error(`SQL bind mismatch (missing: ${missing.join(',') || 'none'}; unused: ${unused.join(',') || 'none'}).`);
  }
}

export class PortalRepository {
  constructor(private readonly database: PortalDatabase = productionDatabase) {}

  private query<T>(sql: string, options: PortalQueryOptions): Promise<T[]> {
    assertNamedBinds(sql, options.bind);
    return this.database.query<T>(sql, options);
  }

  private select<T extends Row>(sql: string, bind: Record<string, unknown>): Promise<T[]> {
    return this.query<T>(sql, { bind, type: QueryTypes.SELECT });
  }

  private async activationStatus(school: string, userId: string | null, profileStatus: string, roleName: 'student'|'teacher', tokensTable: 'student_activation_tokens'|'staff_activation_tokens', emailType: 'student_activation'|'staff_activation') {
    if (!userId) return { activation_status: 'not_linked', activation_email_status: null, activation_expires_at: null, activation_email_accepted_at: null };
    const rows = await this.select<{ user_status:string; membership_status:string; has_role:boolean; token_expires_at:Date|null; token_used_at:Date|null; email_status:string|null; email_accepted_at:Date|null }>(
      `SELECT u.status AS user_status,m.status AS membership_status,
        EXISTS(SELECT 1 FROM membership_roles mr JOIN roles r ON r.school_id=mr.school_id AND r.id=mr.role_id WHERE mr.school_id=m.school_id AND mr.school_membership_id=m.id AND lower(r.name)=$role) AS has_role,
        token.expires_at AS token_expires_at,token.used_at AS token_used_at,email.status AS email_status,email.sent_at AS email_accepted_at
       FROM users u JOIN school_memberships m ON m.school_id=$school AND m.user_id=u.id
       LEFT JOIN LATERAL(SELECT expires_at,used_at FROM ${tokensTable} WHERE school_id=$school AND user_id=u.id ORDER BY created_at DESC,id DESC LIMIT 1) token ON true
       LEFT JOIN LATERAL(SELECT status,sent_at FROM registration_email_outbox WHERE school_id=$school AND user_id=u.id AND email_type=$emailType ORDER BY created_at DESC,id DESC LIMIT 1) email ON true
       WHERE u.id=$user`, { school, user: userId, role: roleName, emailType });
    const row = rows[0];
    let activation_status: string;
    if (profileStatus !== 'active' || !row || !row.has_role || row.user_status === 'disabled' || row.membership_status === 'disabled') activation_status = 'unavailable';
    else if (row.user_status === 'active' && row.membership_status === 'active') activation_status = 'activated';
    else if (row.user_status === 'invited' && row.membership_status === 'invited') activation_status = row.token_expires_at && row.token_used_at === null && new Date(row.token_expires_at) > new Date() ? 'pending' : 'expired';
    else activation_status = 'unavailable';
    const activation_email_status = row?.email_status === 'sent' ? 'provider_accepted' : row?.email_status === 'failed' ? 'failed' : row?.email_status ? 'queued' : null;
    return { activation_status, activation_email_status, activation_expires_at: row?.token_expires_at ?? null, activation_email_accepted_at: row?.email_accepted_at ?? null };
  }

  async studentActivationStatus(school: string, studentId: string, userId: string|null, profileStatus: string) {
    return this.activationStatus(school,userId,profileStatus,'student','student_activation_tokens','student_activation');
  }
  async teacherActivationStatus(school: string, staffId: string, userId: string|null, profileStatus: string) {
    return this.activationStatus(school,userId,profileStatus,'teacher','staff_activation_tokens','staff_activation');
  }

  async activationOutboxStatus(school:string,outboxId:string) {
    const rows=await this.select<{status:string;sent_at:Date|null}>(`SELECT status,sent_at FROM registration_email_outbox WHERE school_id=$school AND id=$id`,{school,id:outboxId});
    const row=rows[0];
    return {emailStatus:row?.status==='sent'?'provider_accepted':row?.status==='failed'?'failed':'queued',emailAcceptedAt:row?.sent_at??null};
  }

  async resendStudentActivation(school:string,studentId:string,input:{tokenHash:string;outboxId:string;makePayload:(details:{studentName:string;admissionNumber:string})=>string}) {
    return this.database.transaction(async(tx)=>{
      const rows=await this.query<{student_id:string;user_id:string;student_status:string;user_status:string;membership_status:string;guardian_email:string|null;student_name:string;admission_number:string}>(`SELECT st.id AS student_id,st.user_id,st.status AS student_status,u.status AS user_status,m.status AS membership_status,g.email AS guardian_email,concat_ws(' ',st.first_name,st.last_name) AS student_name,st.admission_number
        FROM students st LEFT JOIN users u ON u.id=st.user_id LEFT JOIN school_memberships m ON m.school_id=st.school_id AND m.user_id=st.user_id
        LEFT JOIN student_guardians sg ON sg.school_id=st.school_id AND sg.student_id=st.id AND sg.is_primary LEFT JOIN guardians g ON g.school_id=sg.school_id AND g.id=sg.guardian_id
        WHERE st.school_id=$school AND st.id=$student FOR UPDATE OF st`,{bind:{school,student:studentId},type:QueryTypes.SELECT,transaction:tx});
      const row=rows[0]; if(!row)throw new Error('NOT_FOUND');
      const accounts=row.user_id?await this.query<{user_status:string;membership_status:string}>(`SELECT u.status AS user_status,m.status AS membership_status FROM users u JOIN school_memberships m ON m.school_id=$school AND m.user_id=u.id WHERE u.id=$user FOR UPDATE OF u,m`,{bind:{school,user:row.user_id},type:QueryTypes.SELECT,transaction:tx}):[];
      const role=await this.query<{id:string}>(`SELECT r.id FROM membership_roles mr JOIN roles r ON r.school_id=mr.school_id AND r.id=mr.role_id WHERE mr.school_id=$school AND mr.school_membership_id=(SELECT id FROM school_memberships WHERE school_id=$school AND user_id=$user) AND lower(r.name)='student'`,{bind:{school,user:row.user_id},type:QueryTypes.SELECT,transaction:tx});
      if(!row.user_id||!accounts[0]||!role[0]||row.student_status!=='active'||accounts[0].user_status!=='invited'||accounts[0].membership_status!=='invited')throw new Error(accounts[0]?.user_status==='active'&&accounts[0]?.membership_status==='active'?'ACTIVATION_ALREADY_ACTIVE':'ACTIVATION_UNAVAILABLE');
      if(!row.guardian_email)throw new Error('ACTIVATION_EMAIL_REQUIRED');
      await this.query(`UPDATE student_activation_tokens SET used_at=COALESCE(used_at,now()),updated_at=now() WHERE school_id=$school AND student_id=$student AND used_at IS NULL`,{bind:{school,student:studentId},transaction:tx});
      const tokenRows=await this.query<{expires_at:Date}>(`INSERT INTO student_activation_tokens(id,school_id,student_id,user_id,token_hash,expires_at,created_at) VALUES($id,$school,$student,$user,$hash,now()+interval '24 hours',clock_timestamp()) RETURNING expires_at`,{bind:{id:randomUUID(),school,student:studentId,user:row.user_id,hash:input.tokenHash},type:QueryTypes.SELECT,transaction:tx});
      const payload=input.makePayload({studentName:row.student_name,admissionNumber:row.admission_number});
      await this.query(`INSERT INTO registration_email_outbox(id,school_id,user_id,email_type,recipient,encrypted_payload,created_at) VALUES($id,$school,$user,'student_activation',$recipient,$payload,clock_timestamp())`,{bind:{id:input.outboxId,school,user:row.user_id,recipient:row.guardian_email,payload},transaction:tx});
      return {outboxId:input.outboxId,expiresAt:tokenRows[0]!.expires_at,emailStatus:'queued' as const};
    });
  }

  async resendTeacherActivation(school:string,staffId:string,input:{tokenHash:string;outboxId:string;makePayload:(details:{staffName:string;schoolName:string})=>string}) {
    return this.database.transaction(async(tx)=>{
      const rows=await this.query<{staff_id:string;user_id:string|null;staff_status:string;user_status:string;membership_status:string;email:string|null;staff_name:string;school_name:string}>(`SELECT sf.id AS staff_id,sf.user_id,sf.status AS staff_status,u.status AS user_status,m.status AS membership_status,sf.email,sf.full_name AS staff_name,sc.name AS school_name
        FROM staff sf LEFT JOIN users u ON u.id=sf.user_id LEFT JOIN school_memberships m ON m.school_id=sf.school_id AND m.user_id=sf.user_id JOIN schools sc ON sc.id=sf.school_id
        WHERE sf.school_id=$school AND sf.id=$staff FOR UPDATE OF sf`,{bind:{school,staff:staffId},type:QueryTypes.SELECT,transaction:tx});
      const row=rows[0]; if(!row)throw new Error('NOT_FOUND');
      const accounts=row.user_id?await this.query<{user_status:string;membership_status:string}>(`SELECT u.status AS user_status,m.status AS membership_status FROM users u JOIN school_memberships m ON m.school_id=$school AND m.user_id=u.id WHERE u.id=$user FOR UPDATE OF u,m`,{bind:{school,user:row.user_id},type:QueryTypes.SELECT,transaction:tx}):[];
      const role=await this.query<{id:string}>(`SELECT r.id FROM membership_roles mr JOIN roles r ON r.school_id=mr.school_id AND r.id=mr.role_id WHERE mr.school_id=$school AND mr.school_membership_id=(SELECT id FROM school_memberships WHERE school_id=$school AND user_id=$user) AND lower(r.name)='teacher'`,{bind:{school,user:row.user_id},type:QueryTypes.SELECT,transaction:tx});
      if(!row.user_id||!accounts[0]||!role[0]||row.staff_status!=='active'||accounts[0].user_status!=='invited'||accounts[0].membership_status!=='invited')throw new Error(accounts[0]?.user_status==='active'&&accounts[0]?.membership_status==='active'?'ACTIVATION_ALREADY_ACTIVE':'ACTIVATION_UNAVAILABLE');
      if(!row.email)throw new Error('ACTIVATION_EMAIL_REQUIRED');
      await this.query(`UPDATE staff_activation_tokens SET used_at=COALESCE(used_at,now()),updated_at=now() WHERE school_id=$school AND staff_id=$staff AND used_at IS NULL`,{bind:{school,staff:staffId},transaction:tx});
      const tokenRows=await this.query<{expires_at:Date}>(`INSERT INTO staff_activation_tokens(id,school_id,staff_id,user_id,token_hash,expires_at,created_at) VALUES($id,$school,$staff,$user,$hash,now()+interval '24 hours',clock_timestamp()) RETURNING expires_at`,{bind:{id:randomUUID(),school,staff:staffId,user:row.user_id,hash:input.tokenHash},type:QueryTypes.SELECT,transaction:tx});
      const payload=input.makePayload({staffName:row.staff_name,schoolName:row.school_name});
      await this.query(`INSERT INTO registration_email_outbox(id,school_id,user_id,email_type,recipient,encrypted_payload,created_at) VALUES($id,$school,$user,'staff_activation',$recipient,$payload,clock_timestamp())`,{bind:{id:input.outboxId,school,user:row.user_id,recipient:row.email,payload},transaction:tx});
      return {outboxId:input.outboxId,expiresAt:tokenRows[0]!.expires_at,emailStatus:'queued' as const};
    });
  }

  async startOnlinePayment(input: { school: string; student: string; invoice: string; amount: string; reference: string }) {
    return this.database.transaction(async (tx) => {
      const rows = await this.query<{ id: string; student_id: string; currency: string; status: string; invoiced: string; paid: string }>(`SELECT i.id,i.student_id,i.currency,i.status,COALESCE(lines.amount,0)::text AS invoiced,COALESCE(paid.amount,0)::text AS paid FROM invoices i LEFT JOIN LATERAL(SELECT sum(il.amount) AS amount FROM invoice_lines il WHERE il.school_id=i.school_id AND il.invoice_id=i.id) lines ON true LEFT JOIN LATERAL(SELECT sum(pa.amount) AS amount FROM payment_allocations pa JOIN payments p ON p.school_id=pa.school_id AND p.id=pa.payment_id WHERE pa.school_id=i.school_id AND pa.invoice_id=i.id AND p.student_id=i.student_id AND p.currency=i.currency AND (p.status='confirmed' OR (p.status='pending' AND p.created_at>now()-interval '30 minutes'))) paid ON true WHERE i.school_id=$school AND i.student_id=$student AND i.id=$invoice FOR UPDATE OF i`, { bind: { school: input.school, student: input.student, invoice: input.invoice }, type: QueryTypes.SELECT, transaction: tx });
      const invoice = rows[0];
      if (!invoice || invoice.status === 'void' || invoice.status === 'paid' || invoice.currency !== 'NGN') return null;
      const allowed = await this.query<{ allowed: boolean }>(`SELECT $amount::numeric<=GREATEST($invoiced::numeric-$paid::numeric,0) AS allowed`, { bind: { amount: input.amount, invoiced: invoice.invoiced, paid: invoice.paid }, type: QueryTypes.SELECT, transaction: tx });
      if (!allowed[0]?.allowed) throw new Error('PAYMENT_EXCEEDS_BALANCE');
      const paymentId = randomUUID();
      await this.query(`UPDATE payments SET status='failed',updated_at=now() WHERE school_id=$school AND student_id=$student AND status='pending' AND created_at<=now()-interval '30 minutes' AND id IN(SELECT payment_id FROM payment_allocations WHERE school_id=$school AND invoice_id=$invoice)`, { bind: { school: input.school, student: input.student, invoice: input.invoice }, transaction: tx });
      await this.query(`INSERT INTO payments(id,school_id,student_id,amount,currency,method,status,provider_reference) VALUES($id,$school,$student,$amount,$currency,'Paystack','pending',$reference)`, { bind: { id: paymentId, school: input.school, student: input.student, amount: input.amount, currency: invoice.currency, reference: input.reference }, transaction: tx });
      await this.query(`INSERT INTO payment_allocations(id,school_id,payment_id,invoice_id,amount) VALUES($id,$school,$payment,$invoice,$amount)`, { bind: { id: randomUUID(), school: input.school, payment: paymentId, invoice: input.invoice, amount: input.amount }, transaction: tx });
      return { paymentId, currency: invoice.currency };
    });
  }
  async failOnlinePayment(reference: string) { await this.select(`UPDATE payments SET status='failed',updated_at=now() WHERE provider_reference=$reference AND method='Paystack' AND status='pending' RETURNING id`, { reference }); }
  async getOnlinePayment(reference: string) {
    const rows = await this.select<{ payment_id: string; school_id: string; student_id: string; invoice_id: string; amount: string; currency: string; status: string }>(`SELECT p.id AS payment_id,p.school_id,p.student_id,pa.invoice_id,p.amount::text,p.currency,p.status FROM payments p JOIN payment_allocations pa ON pa.school_id=p.school_id AND pa.payment_id=p.id WHERE p.provider_reference=$reference AND p.method='Paystack'`, { reference });
    const row = rows[0]; return row ? { paymentId: row.payment_id, schoolId: row.school_id, studentId: row.student_id, invoiceId: row.invoice_id, amount: row.amount, currency: row.currency, status: row.status } : null;
  }
  async updateOnlinePaymentStatus(reference: string, status: 'failed') { await this.select(`UPDATE payments SET status=$status,updated_at=now() WHERE provider_reference=$reference AND method='Paystack' AND status='pending' RETURNING id`, { reference, status }); }
  async confirmOnlinePayment(reference: string): Promise<'confirmed' | 'already_confirmed' | 'not_payable' | 'not_found'> {
    return this.database.transaction(async (tx) => {
      const payments = await this.query<{ id: string; school_id: string; student_id: string; status: string }>(`SELECT id,school_id,student_id,status FROM payments WHERE provider_reference=$reference AND method='Paystack' FOR UPDATE`, { bind: { reference }, type: QueryTypes.SELECT, transaction: tx });
      const payment = payments[0]; if (!payment) return 'not_found'; if (payment.status === 'confirmed') return 'already_confirmed'; if (payment.status !== 'pending') return 'not_payable';
      const allocations = await this.query<{ invoice_id: string; amount: string; currency: string; status: string; invoiced: string; paid: string }>(`SELECT i.id AS invoice_id,i.currency,i.status,pa.amount::text,COALESCE(lines.amount,0)::text AS invoiced,COALESCE(paid.amount,0)::text AS paid FROM payment_allocations pa JOIN invoices i ON i.school_id=pa.school_id AND i.id=pa.invoice_id LEFT JOIN LATERAL(SELECT sum(il.amount) AS amount FROM invoice_lines il WHERE il.school_id=i.school_id AND il.invoice_id=i.id) lines ON true LEFT JOIN LATERAL(SELECT sum(pa2.amount) AS amount FROM payment_allocations pa2 JOIN payments p ON p.school_id=pa2.school_id AND p.id=pa2.payment_id WHERE pa2.school_id=i.school_id AND pa2.invoice_id=i.id AND p.status='confirmed' AND p.student_id=i.student_id AND p.currency=i.currency) paid ON true WHERE pa.school_id=$school AND pa.payment_id=$payment FOR UPDATE OF i`, { bind: { school: payment.school_id, payment: payment.id }, type: QueryTypes.SELECT, transaction: tx });
      const allocation = allocations[0]; if (!allocation || allocation.status === 'void' || allocation.status === 'paid') return 'not_payable';
      const allowance = await this.query<{ allowed: boolean }>(`SELECT $amount::numeric<=GREATEST($invoiced::numeric-$paid::numeric,0) AS allowed`, { bind: { amount: allocation.amount, invoiced: allocation.invoiced, paid: allocation.paid }, type: QueryTypes.SELECT, transaction: tx });
      if (!allowance[0]?.allowed) return 'not_payable';
      await this.query(`UPDATE payments SET status='confirmed',paid_at=clock_timestamp(),updated_at=now() WHERE id=$payment`, { bind: { payment: payment.id }, transaction: tx });
      await this.query(`UPDATE invoices SET status=CASE WHEN $paid::numeric+$amount::numeric>=$invoiced::numeric THEN 'paid'::invoice_status ELSE 'part_paid'::invoice_status END,updated_at=now() WHERE school_id=$school AND id=$invoice`, { bind: { school: payment.school_id, invoice: allocation.invoice_id, paid: allocation.paid, amount: allocation.amount, invoiced: allocation.invoiced }, transaction: tx });
      return 'confirmed';
    });
  }

  async createExam(school:string,value:z.infer<typeof createExamSchema>) {
    return this.database.transaction(async(tx)=>{
      const matches=await this.query<{class_subject_id:string;term_id:string}>(`SELECT cs.id AS class_subject_id,t.id AS term_id FROM class_subjects cs JOIN classes c ON c.school_id=cs.school_id AND c.id=cs.class_id JOIN subjects s ON s.school_id=cs.school_id AND s.id=cs.subject_id JOIN academic_years y ON y.school_id=cs.school_id AND y.id=cs.academic_year_id AND y.status='active' JOIN terms t ON t.school_id=y.school_id AND t.academic_year_id=y.id AND t.status='active' WHERE cs.school_id=$school AND lower(c.name)=lower($class) AND lower(s.name)=lower($subject) FOR UPDATE OF cs`,{bind:{school,class:value.className,subject:value.subject},type:QueryTypes.SELECT,transaction:tx});
      if(!matches[0]) throw new Error('CLASS_SUBJECT_NOT_FOUND');
      const exam=randomUUID();await this.query(`INSERT INTO exams(id,school_id,class_subject_id,term_id,title,duration_minutes,status) VALUES($id,$school,$cs,$term,$title,20,'draft')`,{bind:{id:exam,school,cs:matches[0].class_subject_id,term:matches[0].term_id,title:value.title},transaction:tx});
      for(let i=0;i<value.questions.length;i++){const q=value.questions[i]!;const question=randomUUID();await this.query(`INSERT INTO questions(id,school_id,exam_id,position,prompt,points) VALUES($id,$school,$exam,$position,$prompt,1)`,{bind:{id:question,school,exam,position:i+1,prompt:q.prompt},transaction:tx});for(let j=0;j<q.options.length;j++)await this.query(`INSERT INTO question_options(id,school_id,question_id,position,label,is_correct) VALUES($id,$school,$question,$position,$label,$correct)`,{bind:{id:randomUUID(),school,question,position:j+1,label:q.options[j],correct:j===q.correctOptionIndex},transaction:tx});}
      return {id:exam,title:value.title,className:value.className,subject:value.subject,status:'draft',durationMinutes:20,questionCount:value.questions.length};
    });
  }
  dashboard(school: string) {
    return this.select(`SELECT (SELECT count(*) FROM students WHERE school_id=$school AND status='active') AS students,(SELECT count(*) FROM staff WHERE school_id=$school AND status='active') AS teachers,(SELECT count(*) FROM classes WHERE school_id=$school AND active) AS classes,(SELECT COALESCE(sum(il.amount),0) FROM invoice_lines il JOIN invoices i ON i.school_id=il.school_id AND i.id=il.invoice_id JOIN academic_years ay ON ay.school_id=i.school_id AND ay.id=i.academic_year_id AND ay.status='active' WHERE i.school_id=$school AND i.status<>'void') AS invoiced,(SELECT COALESCE(sum(pa.amount),0) FROM payment_allocations pa JOIN payments p ON p.school_id=pa.school_id AND p.id=pa.payment_id AND p.status='confirmed' JOIN invoices i ON i.school_id=pa.school_id AND i.id=pa.invoice_id JOIN academic_years ay ON ay.school_id=i.school_id AND ay.id=i.academic_year_id AND ay.status='active' WHERE pa.school_id=$school) AS collected,(SELECT COALESCE(round(100.0*count(*) FILTER(WHERE ar.status IN('present','late'))/NULLIF(count(*) FILTER(WHERE ar.status IN('present','absent','late')),0),1),0) FROM attendance_records ar JOIN attendance_sessions ats ON ats.school_id=ar.school_id AND ats.id=ar.attendance_session_id JOIN schools s ON s.id=ats.school_id JOIN enrollments e ON e.school_id=ats.school_id AND e.student_id=ar.student_id AND e.class_id=ats.class_id AND e.academic_year_id=ats.academic_year_id AND e.status='active' JOIN academic_years ay ON ay.school_id=ats.school_id AND ay.id=ats.academic_year_id AND ay.status='active' JOIN terms tr ON tr.school_id=ats.school_id AND tr.id=ats.term_id AND tr.academic_year_id=ay.id AND tr.status='active' WHERE ar.school_id=$school AND ats.status='submitted' AND ats.held_on<=(now() AT TIME ZONE s.timezone)::date) AS attendance_rate`, { school });
  }
  async students(school: string): Promise<Row[]> {
    const rows = await this.select<Row>(`SELECT st.id,st.user_id,st.admission_number,st.first_name,st.last_name,st.gender,st.status,c.name AS class,COALESCE(inv.invoice_count,0) AS invoice_count,COALESCE(inv.amount,0) AS invoiced,COALESCE(inv.paid,0) AS allocated_confirmed FROM students st LEFT JOIN academic_years ay ON ay.school_id=st.school_id AND ay.status='active' LEFT JOIN enrollments e ON e.school_id=st.school_id AND e.student_id=st.id AND e.academic_year_id=ay.id AND e.status='active' LEFT JOIN classes c ON c.school_id=e.school_id AND c.id=e.class_id LEFT JOIN LATERAL(SELECT count(DISTINCT i.id) AS invoice_count,COALESCE(sum(lines.amount),0) AS amount,COALESCE(sum(lines.paid),0) AS paid FROM invoices i LEFT JOIN LATERAL(SELECT sum(il.amount) AS amount,COALESCE((SELECT sum(pa.amount) FROM payment_allocations pa JOIN payments p ON p.school_id=pa.school_id AND p.id=pa.payment_id WHERE pa.school_id=i.school_id AND pa.invoice_id=i.id AND p.student_id=i.student_id AND p.currency=i.currency AND p.status='confirmed'),0) AS paid FROM invoice_lines il WHERE il.school_id=i.school_id AND il.invoice_id=i.id) lines ON true WHERE i.school_id=st.school_id AND i.student_id=st.id AND i.academic_year_id=ay.id AND i.status<>'void') inv ON true WHERE st.school_id=$school ORDER BY st.last_name,st.first_name`, { school });
    return Promise.all(rows.map(async (row) => { const {user_id,...data}=row; return { ...data, fee_status: studentFeeStatus(Number(row.invoice_count), String(row.invoiced), String(row.allocated_confirmed)), activation: await this.studentActivationStatus(school,String(row.id),user_id ? String(user_id) : null,String(row.status)) }; }));
  }
  async studentProfile(school: string, studentId: string): Promise<Row|null> {
    const [students, guardians, enrollments] = await Promise.all([
      this.select<Row>(`SELECT st.id,st.user_id,st.admission_number,st.first_name,st.last_name,st.gender,st.date_of_birth,st.status,(st.user_id IS NOT NULL) AS has_portal_account FROM students st WHERE st.school_id=$school AND st.id=$student`, { school, student: studentId }),
      this.select<Row>(`SELECT g.id,g.full_name,g.email,g.phone,sg.relationship,sg.is_primary FROM student_guardians sg JOIN guardians g ON g.school_id=sg.school_id AND g.id=sg.guardian_id WHERE sg.school_id=$school AND sg.student_id=$student ORDER BY sg.is_primary DESC,g.full_name`, { school, student: studentId }),
      this.select<Row>(`SELECT e.id,e.class_id,c.name AS class_name,e.academic_year_id,ay.name AS academic_year,e.status,e.enrolled_on,e.left_on FROM enrollments e JOIN classes c ON c.school_id=e.school_id AND c.id=e.class_id JOIN academic_years ay ON ay.school_id=e.school_id AND ay.id=e.academic_year_id WHERE e.school_id=$school AND e.student_id=$student ORDER BY ay.starts_on DESC,e.enrolled_on DESC`, { school, student: studentId }),
    ]);
    const student = students[0];
    if(!student)return null;
    const {user_id,...profile}=student;
    return { ...profile, activation: await this.studentActivationStatus(school,studentId,user_id ? String(user_id) : null,String(student.status)), guardians, enrollments };
  }
  private async validateStudentEnrollment(school: string, value: { classId: string; academicYearId: string; enrolledOn: string }, transaction: Transaction) {
    const rows = await this.query<{ id: string }>(`SELECT c.id FROM classes c JOIN academic_years ay ON ay.school_id=c.school_id AND ay.id=$year AND ay.status<>'closed' WHERE c.school_id=$school AND c.id=$class AND c.active AND $enrolledOn::date BETWEEN ay.starts_on AND ay.ends_on FOR SHARE OF c,ay`, { bind: { school, class: value.classId, year: value.academicYearId, enrolledOn: value.enrolledOn }, type: QueryTypes.SELECT, transaction });
    if (!rows[0]) throw new Error('STUDENT_ENROLLMENT_REFERENCE_INVALID');
  }
  async createStudent(school: string, value: z.infer<typeof createStudentSchema>, passwordHash: string, activation: { tokenHash: string; outboxId: string; recipient: string; encryptedPayload: string }) {
    return this.database.transaction(async (transaction) => {
      await this.validateStudentEnrollment(school, value.enrollment, transaction);
      const roles = await this.query<{ id: string }>(`SELECT id FROM roles WHERE school_id=$school AND lower(name)='student' FOR SHARE`, { bind: { school }, type: QueryTypes.SELECT, transaction });
      if (!roles[0]) throw new Error('STUDENT_ROLE_NOT_CONFIGURED');
      const userId = randomUUID(), membershipId = randomUUID(), studentId = randomUUID(), guardianId = randomUUID();
      await this.query(`INSERT INTO users(id,email,password_hash,status) VALUES($user,NULL,$passwordHash,'invited')`, { bind: { user: userId, passwordHash }, transaction });
      await this.query(`INSERT INTO school_memberships(id,school_id,user_id,status) VALUES($membership,$school,$user,'invited')`, { bind: { membership: membershipId, school, user: userId }, transaction });
      await this.query(`INSERT INTO membership_roles(id,school_id,school_membership_id,role_id) VALUES($id,$school,$membership,$role)`, { bind: { id: randomUUID(), school, membership: membershipId, role: roles[0].id }, transaction });
      await this.query(`INSERT INTO students(id,school_id,user_id,admission_number,first_name,last_name,gender,date_of_birth) VALUES($student,$school,$user,$admissionNumber,$firstName,$lastName,$gender,$dateOfBirth)`, { bind: { student: studentId, school, user: userId, admissionNumber: value.admissionNumber, firstName: value.firstName, lastName: value.lastName, gender: value.gender, dateOfBirth: value.dateOfBirth }, transaction });
      await this.query(`INSERT INTO guardians(id,school_id,full_name,email,phone) VALUES($guardian,$school,$fullName,$email,$phone)`, { bind: { guardian: guardianId, school, fullName: value.guardian.fullName, email: value.guardian.email, phone: value.guardian.phone }, transaction });
      await this.query(`INSERT INTO student_guardians(id,school_id,student_id,guardian_id,relationship,is_primary) VALUES($id,$school,$student,$guardian,$relationship,true)`, { bind: { id: randomUUID(), school, student: studentId, guardian: guardianId, relationship: value.guardian.relationship }, transaction });
      const enrollmentId = randomUUID();
      await this.query(`INSERT INTO enrollments(id,school_id,student_id,class_id,academic_year_id,status,enrolled_on) VALUES($id,$school,$student,$class,$year,'active',$enrolledOn)`, { bind: { id: enrollmentId, school, student: studentId, class: value.enrollment.classId, year: value.enrollment.academicYearId, enrolledOn: value.enrollment.enrolledOn }, transaction });
      await this.query(`INSERT INTO student_activation_tokens(id,school_id,student_id,user_id,token_hash,expires_at,created_at) VALUES($id,$school,$student,$user,$tokenHash,now()+interval '24 hours',clock_timestamp())`, { bind: { id: randomUUID(), school, student: studentId, user: userId, tokenHash: activation.tokenHash }, transaction });
      await this.query(`INSERT INTO registration_email_outbox(id,school_id,user_id,email_type,recipient,encrypted_payload,created_at) VALUES($id,$school,$user,'student_activation',$recipient,$payload,clock_timestamp())`, { bind: { id: activation.outboxId, school, user: userId, recipient: activation.recipient, payload: activation.encryptedPayload }, transaction });
      return { id: studentId, admission_number: value.admissionNumber, first_name: value.firstName, last_name: value.lastName, gender: value.gender, date_of_birth: value.dateOfBirth, status: 'active', has_portal_account: true, activation:{activation_status:'pending',activation_email_status:'queued',activation_expires_at:null,activation_email_accepted_at:null}, activation_email_status: 'pending', guardian: { id: guardianId, full_name: value.guardian.fullName, email: value.guardian.email, phone: value.guardian.phone, relationship: value.guardian.relationship }, enrollment: { id: enrollmentId, class_id: value.enrollment.classId, academic_year_id: value.enrollment.academicYearId, enrolled_on: value.enrollment.enrolledOn } };
    });
  }
  async updateStudent(school: string, studentId: string, value: z.infer<typeof updateStudentSchema>) {
    const updated = await this.database.transaction(async (transaction) => {
      const students = await this.query<{ id: string }>(`SELECT id FROM students WHERE school_id=$school AND id=$student FOR UPDATE`, { bind: { school, student: studentId }, type: QueryTypes.SELECT, transaction });
      if (!students[0]) return null;
      await this.validateStudentEnrollment(school, value.enrollment, transaction);
      await this.query(`UPDATE students SET admission_number=$admissionNumber,first_name=$firstName,last_name=$lastName,gender=$gender,date_of_birth=$dateOfBirth,updated_at=now() WHERE school_id=$school AND id=$student`, { bind: { school, student: studentId, admissionNumber: value.admissionNumber, firstName: value.firstName, lastName: value.lastName, gender: value.gender, dateOfBirth: value.dateOfBirth }, transaction });
      const guardians = await this.query<{ guardian_id: string }>(`SELECT guardian_id FROM student_guardians WHERE school_id=$school AND student_id=$student AND is_primary FOR UPDATE`, { bind: { school, student: studentId }, type: QueryTypes.SELECT, transaction });
      if (guardians[0]) await this.query(`UPDATE guardians SET full_name=$fullName,email=$email,phone=$phone,updated_at=now() WHERE school_id=$school AND id=$guardian`, { bind: { school, guardian: guardians[0].guardian_id, fullName: value.guardian.fullName, email: value.guardian.email, phone: value.guardian.phone }, transaction });
      else {
        const guardianId = randomUUID();
        await this.query(`INSERT INTO guardians(id,school_id,full_name,email,phone) VALUES($guardian,$school,$fullName,$email,$phone)`, { bind: { guardian: guardianId, school, fullName: value.guardian.fullName, email: value.guardian.email, phone: value.guardian.phone }, transaction });
        await this.query(`INSERT INTO student_guardians(id,school_id,student_id,guardian_id,relationship,is_primary) VALUES($id,$school,$student,$guardian,$relationship,true)`, { bind: { id: randomUUID(), school, student: studentId, guardian: guardianId, relationship: value.guardian.relationship }, transaction });
      }
      if (guardians[0]) await this.query(`UPDATE student_guardians SET relationship=$relationship,updated_at=now() WHERE school_id=$school AND student_id=$student AND guardian_id=$guardian`, { bind: { school, student: studentId, guardian: guardians[0].guardian_id, relationship: value.guardian.relationship }, transaction });
      const existing = await this.query<{ id: string }>(`SELECT id FROM enrollments WHERE school_id=$school AND student_id=$student AND academic_year_id=$year FOR UPDATE`, { bind: { school, student: studentId, year: value.enrollment.academicYearId }, type: QueryTypes.SELECT, transaction });
      if (existing[0]) await this.query(`UPDATE enrollments SET class_id=$class,enrolled_on=$enrolledOn,status='active',left_on=NULL,updated_at=now() WHERE school_id=$school AND id=$enrollment`, { bind: { school, enrollment: existing[0].id, class: value.enrollment.classId, enrolledOn: value.enrollment.enrolledOn }, transaction });
      else await this.query(`INSERT INTO enrollments(id,school_id,student_id,class_id,academic_year_id,status,enrolled_on) VALUES($id,$school,$student,$class,$year,'active',$enrolledOn)`, { bind: { id: randomUUID(), school, student: studentId, class: value.enrollment.classId, year: value.enrollment.academicYearId, enrolledOn: value.enrollment.enrolledOn }, transaction });
      return true;
    });
    return updated ? this.studentProfile(school, studentId) : null;
  }
  async teachers(school: string): Promise<Row[]> { const rows=await this.select<Row>(`SELECT sf.id,sf.user_id,sf.full_name AS name,sf.email,sf.phone,sf.status,(sf.user_id IS NOT NULL) AS has_portal_account,COALESCE(array_agg(DISTINCT su.name) FILTER(WHERE su.name IS NOT NULL),'{}') AS subjects,COALESCE(array_agg(DISTINCT c.name) FILTER(WHERE c.name IS NOT NULL),'{}') AS classes FROM staff sf LEFT JOIN academic_years ay ON ay.school_id=sf.school_id AND ay.status='active' LEFT JOIN class_teachers ct ON ct.school_id=sf.school_id AND ct.staff_id=sf.id AND ct.academic_year_id=ay.id LEFT JOIN classes c ON c.school_id=ct.school_id AND c.id=ct.class_id LEFT JOIN class_subjects cs ON cs.school_id=ct.school_id AND cs.id=ct.class_subject_id AND cs.academic_year_id=ay.id LEFT JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id WHERE sf.school_id=$school GROUP BY sf.id ORDER BY sf.full_name`, { school }); return Promise.all(rows.map(async(row)=>{const {user_id,...data}=row;return {...data,activation:await this.teacherActivationStatus(school,String(row.id),user_id?String(user_id):null,String(row.status))};})); }
  async teacher(school: string, staffId: string): Promise<Row | null> {
    const rows = await this.select<Row>(`SELECT sf.id,sf.user_id,sf.full_name AS name,sf.email,sf.phone,sf.status,(sf.user_id IS NOT NULL) AS has_portal_account,COALESCE(array_agg(DISTINCT su.name) FILTER(WHERE su.name IS NOT NULL),'{}') AS subjects,COALESCE(array_agg(DISTINCT c.name) FILTER(WHERE c.name IS NOT NULL),'{}') AS classes FROM staff sf LEFT JOIN academic_years ay ON ay.school_id=sf.school_id AND ay.status='active' LEFT JOIN class_teachers ct ON ct.school_id=sf.school_id AND ct.staff_id=sf.id AND ct.academic_year_id=ay.id LEFT JOIN classes c ON c.school_id=ct.school_id AND c.id=ct.class_id LEFT JOIN class_subjects cs ON cs.school_id=ct.school_id AND cs.id=ct.class_subject_id AND cs.academic_year_id=ay.id LEFT JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id WHERE sf.school_id=$school AND sf.id=$staff GROUP BY sf.id`, { school, staff: staffId });
    if(!rows[0])return null;
    const {user_id,...profile}=rows[0];
    return {...profile,activation:await this.teacherActivationStatus(school,staffId,user_id?String(user_id):null,String(rows[0].status))};
  }
  async createTeacher(school: string, value: { fullName: string; email: string | null; phone: string | null }) {
    const rows = await this.query<Row>(`INSERT INTO staff(id,school_id,full_name,email,phone) VALUES($id,$school,$name,$email,$phone) RETURNING id,full_name AS name,email,phone,status`, { bind: { id: randomUUID(), school, name: value.fullName, email: value.email, phone: value.phone }, type: QueryTypes.SELECT });
    return rows[0]!;
  }
  async teacherAccountEmailExists(email: string): Promise<boolean> {
    const rows = await this.select<{ id: string }>(`SELECT id FROM users WHERE lower(email)=lower($email) LIMIT 1`, { email });
    return !!rows[0];
  }
  async schoolDisplayName(school: string): Promise<string | null> {
    const rows = await this.select<{ name: string }>('SELECT name FROM schools WHERE id=$school', { school });
    return rows[0]?.name ?? null;
  }
  async teacherAssignmentsForSelf(school: string, staff: string) {
    return this.select(`SELECT ct.id,ct.class_id,c.name AS class_name,ct.academic_year_id,ay.name AS academic_year,ct.class_subject_id,su.name AS subject_name,t.id AS term_id,t.name AS term_name
      FROM class_teachers ct JOIN classes c ON c.school_id=ct.school_id AND c.id=ct.class_id
      JOIN academic_years ay ON ay.school_id=ct.school_id AND ay.id=ct.academic_year_id
      LEFT JOIN terms t ON t.school_id=ay.school_id AND t.academic_year_id=ay.id AND t.status='active'
      LEFT JOIN class_subjects cs ON cs.school_id=ct.school_id AND cs.id=ct.class_subject_id
      LEFT JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id
      WHERE ct.school_id=$school AND ct.staff_id=$staff AND ay.status<>'closed' ORDER BY ay.starts_on DESC,c.name,su.name`, { school, staff });
  }
  async teacherCanTeach(school: string, staff: string, classId: string, year: string, classSubjectId?: string | null): Promise<boolean> {
    const rows = await this.select<{ ok: boolean }>(`SELECT EXISTS(SELECT 1 FROM class_teachers ct
      WHERE ct.school_id=$school AND ct.staff_id=$staff AND ct.class_id=$class AND ct.academic_year_id=$year
      AND (NOT $classSubjectProvided::boolean OR ($classSubject::uuid IS NULL AND ct.class_subject_id IS NULL)
        OR ($classSubject::uuid IS NOT NULL AND (ct.class_subject_id IS NULL OR ct.class_subject_id=$classSubject)))) AS ok`,
      { school, staff, class: classId, year, classSubject: classSubjectId ?? null, classSubjectProvided: classSubjectId !== undefined });
    return rows[0]?.ok === true;
  }
  async teacherCanManageAttendance(school: string, staff: string, classId: string, year: string): Promise<boolean> {
    const rows = await this.select<{ ok: boolean }>(`SELECT EXISTS(SELECT 1 FROM class_teachers ct
      WHERE ct.school_id=$school AND ct.staff_id=$staff AND ct.class_id=$class AND ct.academic_year_id=$year AND ct.class_subject_id IS NULL) AS ok`,
      { school, staff, class: classId, year });
    return rows[0]?.ok === true;
  }
  async teacherStudents(school: string, staff: string, classId: string, year: string, classSubjectId: string | null) {
    if (!await this.teacherCanTeach(school, staff, classId, year, classSubjectId)) return null;
    const assignments = await this.select<{ id: string }>(`SELECT id FROM class_teachers WHERE school_id=$school AND staff_id=$staff AND class_id=$class AND academic_year_id=$year AND (class_subject_id IS NULL OR class_subject_id IS NOT DISTINCT FROM $classSubject::uuid)`, { school, staff, class: classId, year, classSubject: classSubjectId });
    if (!assignments.length) return null;
    return this.select(`SELECT st.id,st.admission_number,concat_ws(' ',st.first_name,st.last_name) AS name,en.status
      FROM enrollments en JOIN students st ON st.school_id=en.school_id AND st.id=en.student_id
      WHERE en.school_id=$school AND en.class_id=$class AND en.academic_year_id=$year AND en.status='active' AND st.status='active'
      ORDER BY st.last_name,st.first_name`, { school, class: classId, year });
  }
  async teacherTimetable(school: string, staff: string) {
    return this.select(`SELECT tt.id,tt.class_id,c.name AS class,tt.academic_year_id,ay.name AS academic_year,tt.term_id,t.name AS term,
      tt.weekday,tt.starts_at,tt.ends_at,tt.label,su.name AS subject FROM timetable_entries tt
      JOIN classes c ON c.school_id=tt.school_id AND c.id=tt.class_id JOIN academic_years ay ON ay.school_id=tt.school_id AND ay.id=tt.academic_year_id
      LEFT JOIN terms t ON t.school_id=tt.school_id AND t.id=tt.term_id
      LEFT JOIN class_subjects cs ON cs.school_id=tt.school_id AND cs.id=tt.class_subject_id LEFT JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id
      WHERE tt.school_id=$school AND tt.staff_id=$staff AND EXISTS(SELECT 1 FROM class_teachers ct WHERE ct.school_id=tt.school_id AND ct.staff_id=$staff AND ct.class_id=tt.class_id AND ct.academic_year_id=tt.academic_year_id AND (ct.class_subject_id IS NULL OR ct.class_subject_id=tt.class_subject_id))
      ORDER BY tt.weekday,tt.starts_at`, { school, staff });
  }
  async teacherAssessmentContext(school: string, assessment: string) {
    const rows = await this.select<{ class_id: string; academic_year_id: string; class_subject_id: string }>(`SELECT cs.class_id,cs.academic_year_id,cs.id AS class_subject_id FROM assessments a JOIN class_subjects cs ON cs.school_id=a.school_id AND cs.id=a.class_subject_id WHERE a.school_id=$school AND a.id=$assessment`, { school, assessment });
    return rows[0] ?? null;
  }
  async teacherAttendanceSessionContext(school: string, staff: string, session: string) {
    const rows = await this.select<{ class_id: string; academic_year_id: string }>(`SELECT ats.class_id,ats.academic_year_id FROM attendance_sessions ats
      WHERE ats.school_id=$school AND ats.id=$session AND EXISTS(SELECT 1 FROM class_teachers ct WHERE ct.school_id=ats.school_id AND ct.staff_id=$staff AND ct.class_id=ats.class_id AND ct.academic_year_id=ats.academic_year_id AND ct.class_subject_id IS NULL)`, { school, staff, session });
    return rows[0] ?? null;
  }
  async createTeacherAccount(school: string, value: { fullName: string; email: string; phone: string | null }, account: { userId: string; membershipId: string; staffId: string; tokenHash: string; outboxId: string; passwordHash: string; encryptedPayload: string }): Promise<Row> {
    return this.database.transaction(async (tx) => {
      const existingRole = await this.query<{ id: string }>(`SELECT id FROM roles WHERE school_id=$school AND lower(name)='teacher' FOR UPDATE`, { bind: { school }, type: QueryTypes.SELECT, transaction: tx });
      const insertedRole = existingRole[0] ? [] : await this.query<{ id: string }>(`INSERT INTO roles(id,school_id,name) VALUES($id,$school,'teacher') ON CONFLICT(school_id,name) DO NOTHING RETURNING id`, { bind: { id: randomUUID(), school }, type: QueryTypes.SELECT, transaction: tx });
      const roleId = existingRole[0]?.id ?? insertedRole[0]?.id ?? (await this.query<{ id: string }>(`SELECT id FROM roles WHERE school_id=$school AND lower(name)='teacher'`, { bind: { school }, type: QueryTypes.SELECT, transaction: tx }))[0]?.id;
      if (!roleId) throw new Error('TEACHER_ROLE_PROVISIONING_FAILED');
      await this.query(`INSERT INTO users(id,email,full_name,password_hash,status)
        VALUES($id,$email,$name,$passwordHash,'invited')`, {
        bind: { id: account.userId, email: value.email, name: value.fullName, passwordHash: account.passwordHash }, transaction: tx,
      });
      const memberships = await this.query<{ id: string }>(`INSERT INTO school_memberships(id,school_id,user_id,status,school_code_login)
        VALUES($id,$school,$user,'invited',false) RETURNING id`, {
        bind: { id: account.membershipId, school, user: account.userId }, type: QueryTypes.SELECT, transaction: tx,
      });
      await this.query(`INSERT INTO membership_roles(id,school_id,school_membership_id,role_id)
        VALUES($id,$school,$membership,$role)`, {
        bind: { id: randomUUID(), school, membership: memberships[0]!.id, role: roleId }, transaction: tx,
      });
      const staff = await this.query<Row>(`INSERT INTO staff(id,school_id,user_id,full_name,email,phone,status)
        VALUES($id,$school,$user,$name,$email,$phone,'active')
        RETURNING id,full_name AS name,email,phone,status`, {
        bind: { id: account.staffId, school, user: account.userId, name: value.fullName, email: value.email, phone: value.phone }, type: QueryTypes.SELECT, transaction: tx,
      });
      await this.query(`INSERT INTO staff_activation_tokens(id,school_id,staff_id,user_id,token_hash,expires_at,created_at)
        VALUES($id,$school,$staff,$user,$tokenHash,now()+interval '24 hours',clock_timestamp())`, {
        bind: { id: randomUUID(), school, staff: account.staffId, user: account.userId, tokenHash: account.tokenHash }, transaction: tx,
      });
      await this.query(`INSERT INTO registration_email_outbox(id,school_id,user_id,email_type,recipient,encrypted_payload,created_at)
        VALUES($id,$school,$user,'staff_activation',$recipient,$payload,clock_timestamp())`, {
        bind: { id: account.outboxId, school, user: account.userId, recipient: value.email, payload: account.encryptedPayload }, transaction: tx,
      });
      return { ...staff[0], has_portal_account: true, activation:{activation_status:'pending',activation_email_status:'queued',activation_expires_at:null,activation_email_accepted_at:null}, activation_email_status: 'pending' as const };
    });
  }
  async updateTeacher(school: string, staffId: string, value: { fullName: string; email: string | null; phone: string | null; status: 'active' | 'inactive' }): Promise<Row | null> {
    return this.database.transaction(async (tx) => {
      const found = await this.query<{ user_id: string | null; email: string | null }>(`SELECT user_id,email FROM staff WHERE school_id=$school AND id=$staff FOR UPDATE`, { bind: { school, staff: staffId }, type: QueryTypes.SELECT, transaction: tx });
      const current = found[0]; if (!current) return null;
      if (current.user_id && (current.email ?? '').toLowerCase() !== (value.email ?? '').toLowerCase()) throw new Error('TEACHER_EMAIL_IMMUTABLE');
      const rows = await this.query<Row>(`UPDATE staff SET full_name=$name,email=$email,phone=$phone,status=$status,updated_at=now() WHERE school_id=$school AND id=$staff RETURNING id,full_name AS name,email,phone,status,(user_id IS NOT NULL) AS has_portal_account`, { bind: { school, staff: staffId, name: value.fullName, email: value.email, phone: value.phone, status: value.status }, type: QueryTypes.SELECT, transaction: tx });
      if (current.user_id) {
        await this.query(`UPDATE users SET full_name=$name,updated_at=now() WHERE id=$user`, { bind: { user: current.user_id, name: value.fullName }, transaction: tx });
        if (value.status === 'inactive') {
          await this.query(`UPDATE auth_sessions SET revoked_at=now(),revoke_reason='staff_deactivated',updated_at=now() WHERE school_id=$school AND user_id=$user AND revoked_at IS NULL`, { bind: { school, user: current.user_id }, transaction: tx });
          await this.query(`UPDATE auth_refresh_tokens SET revoked_at=now(),updated_at=now() WHERE school_id=$school AND auth_session_id IN(SELECT id FROM auth_sessions WHERE school_id=$school AND user_id=$user) AND revoked_at IS NULL`, { bind: { school, user: current.user_id }, transaction: tx });
        }
      }
      return rows[0] ?? null;
    });
  }
  async teacherAssignments(school: string, staffId: string, yearId: string) {
    const exists = await this.select(`SELECT sf.id FROM staff sf JOIN academic_years ay ON ay.school_id=sf.school_id AND ay.id=$year WHERE sf.school_id=$school AND sf.id=$staff`, { school, staff: staffId, year: yearId });
    if (!exists[0]) return null;
    return this.select(`SELECT ct.id,ct.staff_id,ct.class_id,c.name AS class_name,ct.class_subject_id,cs.subject_id,s.name AS subject_name,ct.academic_year_id,ay.name AS academic_year,ct.is_primary FROM class_teachers ct JOIN classes c ON c.school_id=ct.school_id AND c.id=ct.class_id JOIN academic_years ay ON ay.school_id=ct.school_id AND ay.id=ct.academic_year_id LEFT JOIN class_subjects cs ON cs.school_id=ct.school_id AND cs.id=ct.class_subject_id AND cs.class_id=ct.class_id AND cs.academic_year_id=ct.academic_year_id LEFT JOIN subjects s ON s.school_id=cs.school_id AND s.id=cs.subject_id WHERE ct.school_id=$school AND ct.staff_id=$staff AND ct.academic_year_id=$year ORDER BY c.name,s.name NULLS FIRST,ct.id`, { school, staff: staffId, year: yearId });
  }
  private async validateTeacherAssignment(school: string, staffId: string, value: { classId: string; academicYearId: string; classSubjectId: string | null }, transaction: Transaction) {
    const references = await this.query<{ id: string }>(`SELECT sf.id FROM staff sf JOIN classes c ON c.school_id=sf.school_id AND c.id=$class AND c.active JOIN academic_years ay ON ay.school_id=sf.school_id AND ay.id=$year AND ay.status<>'closed' WHERE sf.school_id=$school AND sf.id=$staff AND sf.status='active' FOR UPDATE OF sf,c,ay`, { bind: { school, staff: staffId, class: value.classId, year: value.academicYearId }, type: QueryTypes.SELECT, transaction });
    if (!references[0]) throw new Error('TEACHER_ASSIGNMENT_REFERENCE_INVALID');
    if (value.classSubjectId) {
      const classSubjects = await this.query<{ id: string }>(`SELECT cs.id FROM class_subjects cs JOIN subjects s ON s.school_id=cs.school_id AND s.id=cs.subject_id AND s.active WHERE cs.school_id=$school AND cs.id=$classSubject AND cs.class_id=$class AND cs.academic_year_id=$year FOR UPDATE OF cs,s`, { bind: { school, classSubject: value.classSubjectId, class: value.classId, year: value.academicYearId }, type: QueryTypes.SELECT, transaction });
      if (!classSubjects[0]) throw new Error('TEACHER_ASSIGNMENT_SUBJECT_INVALID');
    }
  }
  async createTeacherAssignment(school: string, staffId: string, value: { classId: string; academicYearId: string; classSubjectId: string | null }) {
    return this.database.transaction(async (tx) => {
      await this.validateTeacherAssignment(school, staffId, value, tx);
      const rows = await this.query<Row>(`INSERT INTO class_teachers(id,school_id,staff_id,class_id,class_subject_id,academic_year_id) VALUES($id,$school,$staff,$class,$classSubject,$year) RETURNING id,staff_id,class_id,class_subject_id,academic_year_id,is_primary`, { bind: { id: randomUUID(), school, staff: staffId, class: value.classId, classSubject: value.classSubjectId, year: value.academicYearId }, type: QueryTypes.SELECT, transaction: tx });
      return rows[0]!;
    });
  }
  async updateTeacherAssignment(school: string, staffId: string, assignmentId: string, value: { classId: string; academicYearId: string; classSubjectId: string | null }) {
    return this.database.transaction(async (tx) => {
      const existing = await this.query<{ id: string }>(`SELECT id FROM class_teachers WHERE school_id=$school AND staff_id=$staff AND id=$assignment FOR UPDATE`, { bind: { school, staff: staffId, assignment: assignmentId }, type: QueryTypes.SELECT, transaction: tx });
      if (!existing[0]) return null;
      await this.validateTeacherAssignment(school, staffId, value, tx);
      const rows = await this.query<Row>(`UPDATE class_teachers SET class_id=$class,class_subject_id=$classSubject,academic_year_id=$year,updated_at=now() WHERE school_id=$school AND staff_id=$staff AND id=$assignment RETURNING id,staff_id,class_id,class_subject_id,academic_year_id,is_primary`, { bind: { school, staff: staffId, assignment: assignmentId, class: value.classId, classSubject: value.classSubjectId, year: value.academicYearId }, type: QueryTypes.SELECT, transaction: tx });
      return rows[0] ?? null;
    });
  }
  async removeTeacherAssignment(school: string, staffId: string, assignmentId: string) {
    const rows = await this.query<Row>(`DELETE FROM class_teachers WHERE school_id=$school AND staff_id=$staff AND id=$assignment RETURNING id`, { bind: { school, staff: staffId, assignment: assignmentId }, type: QueryTypes.SELECT });
    return rows.length > 0;
  }
  classes(school: string) { return this.select(`SELECT c.id,c.name,c.active,COALESCE(count(DISTINCT e.student_id),0) AS students,COALESCE(array_agg(DISTINCT sf.full_name) FILTER(WHERE sf.full_name IS NOT NULL),'{}') AS teachers FROM classes c LEFT JOIN academic_years ay ON ay.school_id=c.school_id AND ay.status='active' LEFT JOIN enrollments e ON e.school_id=c.school_id AND e.class_id=c.id AND e.academic_year_id=ay.id AND e.status='active' LEFT JOIN class_teachers ct ON ct.school_id=c.school_id AND ct.class_id=c.id AND ct.academic_year_id=ay.id LEFT JOIN staff sf ON sf.school_id=ct.school_id AND sf.id=ct.staff_id WHERE c.school_id=$school GROUP BY c.id ORDER BY c.name`, { school }); }
  async createClass(school: string, name: string) {
    const rows = await this.query<{ id: string; name: string; active: boolean }>(`INSERT INTO classes(id,school_id,name) VALUES($id,$school,$name) RETURNING id,name,active`, { bind: { id: randomUUID(), school, name }, type: QueryTypes.SELECT });
    return rows[0]!;
  }
  academicYears(school: string) { return this.select(`SELECT id,name,starts_on,ends_on,status FROM academic_years WHERE school_id=$school ORDER BY starts_on DESC,name`, { school }); }
  async createAcademicYear(school: string, value: { name: string; startsOn: string; endsOn: string }) {
    const rows = await this.query<Row>(`INSERT INTO academic_years(id,school_id,name,starts_on,ends_on) VALUES($id,$school,$name,$startsOn,$endsOn) RETURNING id,name,starts_on,ends_on,status`, { bind: { id: randomUUID(), school, name: value.name, startsOn: value.startsOn, endsOn: value.endsOn }, type: QueryTypes.SELECT });
    return rows[0]!;
  }
  async updateAcademicYear(school: string, yearId: string, value: { name: string; startsOn: string; endsOn: string; status: 'planned' | 'active' | 'closed' }) {
    return this.database.transaction(async (tx) => {
      const existing = await this.query<{ id: string; status: string }>(`SELECT id,status FROM academic_years WHERE school_id=$school AND id=$year FOR UPDATE`, { bind: { school, year: yearId }, type: QueryTypes.SELECT, transaction: tx });
      if (!existing[0]) throw new Error('NOT_FOUND');
      if (value.status === 'active' && existing[0].status !== 'active') throw new Error('ACTIVE_YEAR_REQUIRES_SETTINGS');
      if (existing[0].status === 'active' && value.status !== 'active') throw new Error('ACTIVE_YEAR_SWITCH_REQUIRED');
      if (value.status !== 'active') {
        const activeTerm = await this.query<{ id: string }>(`SELECT id FROM terms WHERE school_id=$school AND academic_year_id=$year AND status='active' LIMIT 1 FOR UPDATE`, { bind: { school, year: yearId }, type: QueryTypes.SELECT, transaction: tx });
        if (activeTerm[0]) throw new Error('ACADEMIC_YEAR_HAS_ACTIVE_TERM');
      }
      const outOfRange = await this.query<{ id: string }>(`SELECT id FROM terms WHERE school_id=$school AND academic_year_id=$year AND (starts_on<$startsOn OR ends_on>$endsOn) LIMIT 1 FOR UPDATE`, { bind: { school, year: yearId, startsOn: value.startsOn, endsOn: value.endsOn }, type: QueryTypes.SELECT, transaction: tx });
      if (outOfRange[0]) throw new Error('YEAR_DATES_CONFLICT');
      const rows = await this.query<Row>(`UPDATE academic_years SET name=$name,starts_on=$startsOn,ends_on=$endsOn,status=$status,updated_at=now() WHERE school_id=$school AND id=$year RETURNING id,name,starts_on,ends_on,status`, { bind: { school, year: yearId, name: value.name, startsOn: value.startsOn, endsOn: value.endsOn, status: value.status }, type: QueryTypes.SELECT, transaction: tx });
      return rows[0]!;
    });
  }
  async createTerm(school: string, yearId: string, value: { name: string; sequence: number; startsOn: string; endsOn: string }) {
    return this.database.transaction(async (tx) => {
      const years = await this.query<{ starts_on: string; ends_on: string; status: string }>(`SELECT starts_on,ends_on,status FROM academic_years WHERE school_id=$school AND id=$year FOR UPDATE`, { bind: { school, year: yearId }, type: QueryTypes.SELECT, transaction: tx });
      if (!years[0]) throw new Error('NOT_FOUND');
      if (years[0].status === 'closed') throw new Error('ACADEMIC_YEAR_CLOSED');
      if (value.startsOn < String(years[0].starts_on).slice(0, 10) || value.endsOn > String(years[0].ends_on).slice(0, 10)) throw new Error('TERM_OUTSIDE_ACADEMIC_YEAR');
      const rows = await this.query<Row>(`INSERT INTO terms(id,school_id,academic_year_id,name,sequence,starts_on,ends_on) VALUES($id,$school,$year,$name,$sequence,$startsOn,$endsOn) RETURNING id,academic_year_id,name,sequence,starts_on,ends_on,status`, { bind: { id: randomUUID(), school, year: yearId, name: value.name, sequence: value.sequence, startsOn: value.startsOn, endsOn: value.endsOn }, type: QueryTypes.SELECT, transaction: tx });
      return rows[0]!;
    });
  }
  async updateTerm(school: string, yearId: string, termId: string, value: { name: string; sequence: number; startsOn: string; endsOn: string }) {
    return this.database.transaction(async (tx) => {
      const years = await this.query<{ starts_on: string; ends_on: string }>(`SELECT starts_on,ends_on FROM academic_years WHERE school_id=$school AND id=$year FOR UPDATE`, { bind: { school, year: yearId }, type: QueryTypes.SELECT, transaction: tx });
      if (!years[0]) throw new Error('NOT_FOUND');
      const terms = await this.query<{ id: string; status: string }>(`SELECT id,status FROM terms WHERE school_id=$school AND academic_year_id=$year AND id=$term FOR UPDATE`, { bind: { school, year: yearId, term: termId }, type: QueryTypes.SELECT, transaction: tx });
      if (!terms[0]) throw new Error('NOT_FOUND');
      if (value.startsOn < String(years[0].starts_on).slice(0, 10) || value.endsOn > String(years[0].ends_on).slice(0, 10)) throw new Error('TERM_OUTSIDE_ACADEMIC_YEAR');
      const rows = await this.query<Row>(`UPDATE terms SET name=$name,sequence=$sequence,starts_on=$startsOn,ends_on=$endsOn,updated_at=now() WHERE school_id=$school AND academic_year_id=$year AND id=$term RETURNING id,academic_year_id,name,sequence,starts_on,ends_on,status`, { bind: { school, year: yearId, term: termId, name: value.name, sequence: value.sequence, startsOn: value.startsOn, endsOn: value.endsOn }, type: QueryTypes.SELECT, transaction: tx });
      return rows[0]!;
    });
  }
  subjects(school: string) { return this.select(`SELECT id,name,active FROM subjects WHERE school_id=$school ORDER BY lower(name),id`, { school }); }
  async createSubject(school: string, name: string) {
    const rows = await this.query<Row>(`INSERT INTO subjects(id,school_id,name) VALUES($id,$school,$name) RETURNING id,name,active`, { bind: { id: randomUUID(), school, name }, type: QueryTypes.SELECT });
    return rows[0]!;
  }
  async updateSubject(school: string, subjectId: string, value: { name: string; active: boolean }) {
    const rows = await this.query<Row>(`UPDATE subjects SET name=$name,active=$active,updated_at=now() WHERE school_id=$school AND id=$subject RETURNING id,name,active`, { bind: { school, subject: subjectId, name: value.name, active: value.active }, type: QueryTypes.SELECT });
    return rows[0] ?? null;
  }
  async classSubjectOptions(school: string, classId: string, yearId: string) {
    const valid = await this.select<{ id: string }>(`SELECT c.id FROM classes c JOIN academic_years ay ON ay.school_id=c.school_id AND ay.id=$year WHERE c.school_id=$school AND c.id=$class`, { school, class: classId, year: yearId });
    if (!valid[0]) return null;
    const assigned = await this.select<Row>(`SELECT cs.id,cs.class_id,cs.subject_id,cs.academic_year_id,s.name AS subject_name,s.active AS subject_active FROM class_subjects cs JOIN subjects s ON s.school_id=cs.school_id AND s.id=cs.subject_id WHERE cs.school_id=$school AND cs.class_id=$class AND cs.academic_year_id=$year ORDER BY lower(s.name),s.id`, { school, class: classId, year: yearId });
    const available = await this.select<Row>(`SELECT s.id,s.name,s.active FROM subjects s WHERE s.school_id=$school AND s.active AND NOT EXISTS(SELECT 1 FROM class_subjects cs WHERE cs.school_id=s.school_id AND cs.subject_id=s.id AND cs.class_id=$class AND cs.academic_year_id=$year) ORDER BY lower(s.name),s.id`, { school, class: classId, year: yearId });
    return { classId, academicYearId: yearId, assigned, available };
  }
  async assignClassSubject(school: string, classId: string, value: { subjectId: string; academicYearId: string }) {
    return this.database.transaction(async (tx) => {
      const valid = await this.query<{ class_id: string }>(`SELECT c.id AS class_id FROM classes c JOIN subjects s ON s.school_id=c.school_id AND s.active JOIN academic_years ay ON ay.school_id=c.school_id AND ay.status<>'closed' WHERE c.school_id=$school AND c.id=$class AND c.active AND s.id=$subject AND ay.id=$year FOR UPDATE OF c,s,ay`, { bind: { school, class: classId, subject: value.subjectId, year: value.academicYearId }, type: QueryTypes.SELECT, transaction: tx });
      if (!valid[0]) throw new Error('CLASS_SUBJECT_REFERENCE_INVALID');
      const rows = await this.query<Row>(`INSERT INTO class_subjects(id,school_id,class_id,subject_id,academic_year_id) VALUES($id,$school,$class,$subject,$year) RETURNING id,class_id,subject_id,academic_year_id`, { bind: { id: randomUUID(), school, class: classId, subject: value.subjectId, year: value.academicYearId }, type: QueryTypes.SELECT, transaction: tx });
      return rows[0]!;
    });
  }
  async removeClassSubject(school: string, classId: string, assignmentId: string) {
    const rows = await this.query<Row>(`DELETE FROM class_subjects WHERE school_id=$school AND class_id=$class AND id=$assignment RETURNING id`, { bind: { school, class: classId, assignment: assignmentId }, type: QueryTypes.SELECT });
    return rows.length > 0;
  }
  async resultAssessments(school: string, context: { academicYearId: string; termId: string; classId: string; classSubjectId: string }) {
    const valid = await this.select<{ id: string }>(`SELECT cs.id FROM class_subjects cs JOIN terms t ON t.school_id=cs.school_id AND t.id=$term AND t.academic_year_id=cs.academic_year_id JOIN academic_years ay ON ay.school_id=t.school_id AND ay.id=t.academic_year_id WHERE cs.school_id=$school AND cs.id=$classSubject AND cs.class_id=$class AND cs.academic_year_id=$year AND ay.id=$year`, { school, term: context.termId, classSubject: context.classSubjectId, class: context.classId, year: context.academicYearId });
    if (!valid[0]) throw new Error('RESULTS_CONTEXT_INVALID');
    return this.select(`SELECT a.id,a.name,a.component,a.maximum_score,a.held_on,a.status,COALESCE(jsonb_agg(jsonb_build_object('studentId',st.id,'admissionNumber',st.admission_number,'name',concat_ws(' ',st.first_name,st.last_name),'score',r.score) ORDER BY st.last_name,st.first_name) FILTER(WHERE st.id IS NOT NULL),'[]'::jsonb) AS students FROM assessments a JOIN class_subjects cs ON cs.school_id=a.school_id AND cs.id=a.class_subject_id LEFT JOIN enrollments en ON en.school_id=a.school_id AND en.class_id=cs.class_id AND en.academic_year_id=cs.academic_year_id AND en.status='active' LEFT JOIN students st ON st.school_id=en.school_id AND st.id=en.student_id LEFT JOIN results r ON r.school_id=a.school_id AND r.assessment_id=a.id AND r.student_id=en.student_id WHERE a.school_id=$school AND a.term_id=$term AND a.class_subject_id=$classSubject GROUP BY a.id ORDER BY a.created_at`, { school, term: context.termId, classSubject: context.classSubjectId });
  }
  async createResultAssessment(school: string, value: { academicYearId: string; termId: string; classId: string; classSubjectId: string; name: string; component: 'ca'|'exam'|'other'; maximumScore: number; heldOn?: string|null }) {
    return this.database.transaction(async (tx) => {
      const assignment = await this.query<{ id: string }>(`SELECT cs.id FROM class_subjects cs JOIN terms t ON t.school_id=cs.school_id AND t.id=$term AND t.academic_year_id=cs.academic_year_id JOIN academic_years ay ON ay.school_id=t.school_id AND ay.id=t.academic_year_id WHERE cs.school_id=$school AND cs.id=$classSubject AND cs.class_id=$class AND cs.academic_year_id=$year AND ay.id=$year AND ay.status<>'closed' AND t.status<>'closed' FOR UPDATE OF cs`, { bind: { school, term: value.termId, classSubject: value.classSubjectId, class: value.classId, year: value.academicYearId }, type: QueryTypes.SELECT, transaction: tx });
      if (!assignment[0]) throw new Error('RESULTS_CONTEXT_INVALID');
      const roster = await this.query<{ student_id: string }>(`SELECT student_id FROM enrollments WHERE school_id=$school AND class_id=$class AND academic_year_id=$year AND status='active' ORDER BY student_id FOR SHARE`, { bind: { school, class: value.classId, year: value.academicYearId }, type: QueryTypes.SELECT, transaction: tx });
      if (!roster.length) throw new Error('RESULTS_ROSTER_EMPTY');
      const id = randomUUID();
      const created = await this.query<Row>(`INSERT INTO assessments(id,school_id,term_id,class_subject_id,name,component,maximum_score,held_on,status) VALUES($id,$school,$term,$classSubject,$name,$component,$maximum,$heldOn,'draft') RETURNING id,name,component,maximum_score,held_on,status`, { bind: { id, school, term: value.termId, classSubject: value.classSubjectId, name: value.name, component: value.component, maximum: value.maximumScore, heldOn: value.heldOn ?? null }, type: QueryTypes.SELECT, transaction: tx });
      for (const row of roster) await this.query(`INSERT INTO results(id,school_id,assessment_id,student_id,status) VALUES($id,$school,$assessment,$student,'draft')`, { bind: { id: randomUUID(), school, assessment: id, student: row.student_id }, transaction: tx });
      return { ...created[0], students: roster.length };
    });
  }
  async saveResultScores(school: string, assessmentId: string, scores: Array<{ studentId: string; score: number|null }>) {
    return this.database.transaction(async (tx) => {
      const assessment = await this.query<{ id: string; maximum_score: string|number }>(`SELECT id,maximum_score FROM assessments WHERE school_id=$school AND id=$assessment AND status='draft' FOR UPDATE`, { bind: { school, assessment: assessmentId }, type: QueryTypes.SELECT, transaction: tx });
      if (!assessment[0]) throw new Error('ASSESSMENT_NOT_EDITABLE');
      for (const item of scores) {
        if (item.score !== null && item.score > Number(assessment[0].maximum_score)) throw new Error('SCORE_OUT_OF_RANGE');
        const updated = await this.query<{ id: string }>(`INSERT INTO results(id,school_id,assessment_id,student_id,score,status) SELECT $id,$school,a.id,en.student_id,$score,'draft' FROM assessments a JOIN class_subjects cs ON cs.school_id=a.school_id AND cs.id=a.class_subject_id JOIN enrollments en ON en.school_id=a.school_id AND en.class_id=cs.class_id AND en.academic_year_id=cs.academic_year_id AND en.student_id=$student AND en.status='active' WHERE a.school_id=$school AND a.id=$assessment AND a.status='draft' ON CONFLICT(school_id,assessment_id,student_id) DO UPDATE SET score=EXCLUDED.score,updated_at=now() WHERE results.status='draft' RETURNING id`, { bind: { id: randomUUID(), school, assessment: assessmentId, student: item.studentId, score: item.score }, type: QueryTypes.SELECT, transaction: tx });
        if (!updated[0]) throw new Error('STUDENT_NOT_IN_ROSTER');
      }
      return { updated: scores.length };
    });
  }
  async finalizeResultAssessment(school: string, assessmentId: string) {
    return this.database.transaction(async (tx) => {
      const rows = await this.query<{ id: string; class_id: string; academic_year_id: string; maximum_score: string|number }>(`SELECT a.id,cs.class_id,cs.academic_year_id,a.maximum_score FROM assessments a JOIN class_subjects cs ON cs.school_id=a.school_id AND cs.id=a.class_subject_id WHERE a.school_id=$school AND a.id=$assessment AND a.status='draft' FOR UPDATE OF a`, { bind: { school, assessment: assessmentId }, type: QueryTypes.SELECT, transaction: tx });
      const item = rows[0]; if (!item) throw new Error('ASSESSMENT_NOT_EDITABLE');
      const check = await this.query<{ roster: string; ready: string }>(`SELECT count(DISTINCT en.student_id) AS roster,count(DISTINCT r.id) FILTER(WHERE r.score IS NOT NULL AND r.score<= $maximum AND r.score>=0) AS ready FROM enrollments en LEFT JOIN results r ON r.school_id=en.school_id AND r.student_id=en.student_id AND r.assessment_id=$assessment AND r.status='draft' WHERE en.school_id=$school AND en.class_id=$class AND en.academic_year_id=$year AND en.status='active'`, { bind: { school, assessment: assessmentId, class: item.class_id, year: item.academic_year_id, maximum: item.maximum_score }, type: QueryTypes.SELECT, transaction: tx });
      if (!check[0] || Number(check[0].roster) === 0 || Number(check[0].roster) !== Number(check[0].ready)) throw new Error('RESULTS_INCOMPLETE');
      await this.query(`UPDATE results SET status='final',updated_at=now() WHERE school_id=$school AND assessment_id=$assessment AND status='draft'`, { bind: { school, assessment: assessmentId }, transaction: tx });
      await this.query(`UPDATE assessments SET status='final',updated_at=now() WHERE school_id=$school AND id=$assessment`, { bind: { school, assessment: assessmentId }, transaction: tx });
      return { id: assessmentId, status: 'final' };
    });
  }
  results(school: string) { return this.select(`WITH per_student AS (SELECT c.id AS class_id,c.name AS class,su.id AS subject_id,su.name AS subject,st.id AS student_id,st.first_name,st.last_name,sum(r.score) AS score,sum(a.maximum_score) AS maximum_score,CASE WHEN count(DISTINCT r.grade)=1 AND count(r.grade)=count(*) THEN min(r.grade) ELSE NULL END AS grade FROM results r JOIN assessments a ON a.school_id=r.school_id AND a.id=r.assessment_id JOIN class_subjects cs ON cs.school_id=a.school_id AND cs.id=a.class_subject_id JOIN classes c ON c.school_id=cs.school_id AND c.id=cs.class_id JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id JOIN students st ON st.school_id=r.school_id AND st.id=r.student_id JOIN terms t ON t.school_id=a.school_id AND t.id=a.term_id AND t.status='active' JOIN academic_years ay ON ay.school_id=t.school_id AND ay.id=t.academic_year_id AND ay.id=cs.academic_year_id AND ay.status='active' JOIN enrollments en ON en.school_id=r.school_id AND en.student_id=r.student_id AND en.class_id=cs.class_id AND en.academic_year_id=ay.id AND en.status='active' WHERE r.school_id=$school AND r.status='published' AND r.score IS NOT NULL GROUP BY c.id,c.name,su.id,su.name,st.id,st.first_name,st.last_name), ranked AS (SELECT *,100.0*score/NULLIF(maximum_score,0) AS percent,row_number() OVER(PARTITION BY class_id,subject_id ORDER BY 100.0*score/NULLIF(maximum_score,0) DESC,last_name,first_name) AS position FROM per_student) SELECT class,subject,round(avg(percent),2) AS average,max(first_name||' '||last_name) FILTER(WHERE position=1) AS top_student,max(grade) FILTER(WHERE position=1) AS grade FROM ranked GROUP BY class_id,class,subject_id,subject ORDER BY class,subject`, { school }); }
  async publishResults(school: string, membership: string) {
    return this.database.transaction(async (tx) => {
      const assessments = await this.query<{ id: string; class_id: string; academic_year_id: string; maximum_score: string | number }>(`SELECT a.id,cs.class_id,cs.academic_year_id,a.maximum_score FROM assessments a JOIN terms t ON t.school_id=a.school_id AND t.id=a.term_id JOIN academic_years ay ON ay.school_id=t.school_id AND ay.id=t.academic_year_id JOIN class_subjects cs ON cs.school_id=a.school_id AND cs.id=a.class_subject_id AND cs.academic_year_id=ay.id WHERE a.school_id=$school AND a.status='final' AND t.status='active' AND ay.status='active' ORDER BY a.id FOR UPDATE OF a`, { bind: { school }, type: QueryTypes.SELECT, transaction: tx });
      if (!assessments.length) {
        const published = await this.query<{ count: string }>(`SELECT count(*) AS count FROM results r JOIN assessments a ON a.school_id=r.school_id AND a.id=r.assessment_id JOIN terms t ON t.school_id=a.school_id AND t.id=a.term_id AND t.status='active' JOIN academic_years ay ON ay.school_id=t.school_id AND ay.id=t.academic_year_id AND ay.status='active' WHERE r.school_id=$school AND r.status='published'`, { bind: { school }, type: QueryTypes.SELECT, transaction: tx });
        if (Number(published[0]?.count ?? 0) > 0) return { publishedResults: 0, publishedAssessments: 0, alreadyPublished: true };
        throw new Error('RESULTS_NOT_READY');
      }
      let publishedResults = 0;
      for (const assessment of assessments) {
        const readiness = await this.query<{ roster: string; ready: string }>(`SELECT count(DISTINCT en.student_id) AS roster,count(DISTINCT r.id) FILTER(WHERE r.status IN('final','published') AND r.score IS NOT NULL AND r.score<=a.maximum_score) AS ready FROM assessments a JOIN enrollments en ON en.school_id=a.school_id AND en.class_id=$class AND en.academic_year_id=$year AND en.status='active' LEFT JOIN results r ON r.school_id=a.school_id AND r.assessment_id=a.id AND r.student_id=en.student_id WHERE a.school_id=$school AND a.id=$assessment`, { bind: { school, assessment: assessment.id, class: assessment.class_id, year: assessment.academic_year_id }, type: QueryTypes.SELECT, transaction: tx });
        if (!readiness[0] || Number(readiness[0].roster) === 0 || Number(readiness[0].roster) !== Number(readiness[0].ready)) throw new Error('RESULTS_INCOMPLETE');
        const updated = await this.query<{ id: string }>(`UPDATE results r SET status='published',published_at=COALESCE(r.published_at,clock_timestamp()),published_by_membership_id=$membership,updated_at=now() WHERE r.school_id=$school AND r.assessment_id=$assessment AND r.status='final' AND r.score IS NOT NULL AND r.score<=$maximum AND EXISTS(SELECT 1 FROM enrollments en WHERE en.school_id=r.school_id AND en.student_id=r.student_id AND en.class_id=$class AND en.academic_year_id=$year AND en.status='active') RETURNING r.id`, { bind: { school, assessment: assessment.id, membership, maximum: assessment.maximum_score, class: assessment.class_id, year: assessment.academic_year_id }, type: QueryTypes.SELECT, transaction: tx });
        publishedResults += updated.length;
        await this.query(`UPDATE assessments SET status='published',updated_at=now() WHERE school_id=$school AND id=$assessment`, { bind: { school, assessment: assessment.id }, transaction: tx });
      }
      return { publishedResults, publishedAssessments: assessments.length, alreadyPublished: false };
    });
  }
  exams(school: string) { return this.select(`SELECT e.id,e.title,e.status,e.duration_minutes,su.name AS subject,c.name AS class,count(DISTINCT a.id) AS attempts FROM exams e JOIN class_subjects cs ON cs.school_id=e.school_id AND cs.id=e.class_subject_id JOIN classes c ON c.school_id=cs.school_id AND c.id=cs.class_id JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id LEFT JOIN exam_attempts a ON a.school_id=e.school_id AND a.exam_id=e.id WHERE e.school_id=$school GROUP BY e.id,su.name,c.name ORDER BY e.created_at DESC`, { school }); }
  async fees(school: string) {
    return this.database.transaction(async (tx) => {
      await this.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY', { bind: {}, transaction: tx });
      const [summary, recentPayments, outstandingStudents] = await Promise.all([
        this.query(`WITH active_invoices AS (SELECT i.id,i.school_id,i.student_id,i.currency FROM invoices i JOIN academic_years ay ON ay.school_id=i.school_id AND ay.id=i.academic_year_id AND ay.status='active' WHERE i.school_id=$school AND i.status<>'void'), totals AS (SELECT ai.id,COALESCE(sum(il.amount),0) AS amount,COALESCE((SELECT sum(pa.amount) FROM payment_allocations pa JOIN payments p ON p.school_id=pa.school_id AND p.id=pa.payment_id WHERE pa.school_id=ai.school_id AND pa.invoice_id=ai.id AND p.student_id=ai.student_id AND p.currency=ai.currency AND p.status='confirmed'),0) AS paid FROM active_invoices ai LEFT JOIN invoice_lines il ON il.school_id=ai.school_id AND il.invoice_id=ai.id GROUP BY ai.id,ai.school_id,ai.student_id,ai.currency) SELECT COALESCE(sum(amount),0) AS expected,COALESCE(sum(paid),0) AS collected,COALESCE(sum(greatest(amount-paid,0)),0) AS outstanding,COALESCE(round(100.0*sum(paid)/NULLIF(sum(amount),0),1),0) AS collection_rate FROM totals`, { bind: { school }, type: QueryTypes.SELECT, transaction: tx }),
        this.query(`SELECT p.id,COALESCE(g.full_name,concat_ws(' ',st.first_name,st.last_name)) AS payer,c.name AS class,p.amount,p.currency,p.method,p.provider_reference,COALESCE(p.paid_at,p.created_at) AS date,p.status FROM payments p JOIN students st ON st.school_id=p.school_id AND st.id=p.student_id LEFT JOIN student_guardians sg ON sg.school_id=st.school_id AND sg.student_id=st.id AND sg.is_primary LEFT JOIN guardians g ON g.school_id=sg.school_id AND g.id=sg.guardian_id LEFT JOIN academic_years ay ON ay.school_id=st.school_id AND ay.status='active' LEFT JOIN enrollments e ON e.school_id=st.school_id AND e.student_id=st.id AND e.academic_year_id=ay.id AND e.status='active' LEFT JOIN classes c ON c.school_id=e.school_id AND c.id=e.class_id WHERE p.school_id=$school ORDER BY p.created_at DESC LIMIT 20`, { bind: { school }, type: QueryTypes.SELECT, transaction: tx }),
        this.query(`WITH invoice_amounts AS (SELECT i.id,i.school_id,i.student_id,COALESCE(sum(il.amount),0) AS amount,COALESCE((SELECT sum(pa.amount) FROM payment_allocations pa JOIN payments p ON p.school_id=pa.school_id AND p.id=pa.payment_id WHERE pa.school_id=i.school_id AND pa.invoice_id=i.id AND p.student_id=i.student_id AND p.currency=i.currency AND p.status='confirmed'),0) AS paid FROM invoices i JOIN academic_years ay ON ay.school_id=i.school_id AND ay.id=i.academic_year_id AND ay.status='active' LEFT JOIN invoice_lines il ON il.school_id=i.school_id AND il.invoice_id=i.id WHERE i.school_id=$school AND i.status<>'void' GROUP BY i.id,i.school_id,i.student_id,i.currency), student_totals AS (SELECT student_id,sum(amount) AS invoiced,sum(paid) AS paid,greatest(sum(amount)-sum(paid),0) AS balance,count(*) AS invoice_count FROM invoice_amounts GROUP BY student_id) SELECT st.id,concat_ws(' ',st.first_name,st.last_name) AS student,c.name AS class,st.admission_number,totals.invoiced,totals.paid,totals.balance,round(100.0*totals.paid/NULLIF(totals.invoiced,0),1) AS paid_percent,CASE WHEN totals.paid>=totals.invoiced THEN 'paid' WHEN totals.paid>0 THEN 'part_paid' ELSE 'due' END AS fee_status FROM student_totals totals JOIN students st ON st.school_id=$school AND st.id=totals.student_id LEFT JOIN academic_years ay ON ay.school_id=st.school_id AND ay.status='active' LEFT JOIN enrollments en ON en.school_id=st.school_id AND en.student_id=st.id AND en.academic_year_id=ay.id AND en.status='active' LEFT JOIN classes c ON c.school_id=en.school_id AND c.id=en.class_id WHERE totals.balance>0 ORDER BY totals.balance DESC,st.last_name,st.first_name LIMIT 5`, { bind: { school }, type: QueryTypes.SELECT, transaction: tx }),
      ]);
      return { summary: summary[0] ?? { expected: 0, collected: 0, outstanding: 0, collection_rate: 0 }, recentPayments, outstandingStudents };
    });
  }
  feeItems(school: string, yearId: string) {
    return this.select(`SELECT fi.id,fi.academic_year_id,fi.term_id,fi.name,fi.amount,fi.currency,fi.active,ay.name AS academic_year,t.name AS term FROM fee_items fi JOIN academic_years ay ON ay.school_id=fi.school_id AND ay.id=fi.academic_year_id LEFT JOIN terms t ON t.school_id=fi.school_id AND t.id=fi.term_id AND t.academic_year_id=fi.academic_year_id WHERE fi.school_id=$school AND fi.academic_year_id=$year ORDER BY fi.active DESC,fi.name,fi.id`, { school, year: yearId });
  }
  async createFeeItem(school: string, value: { academicYearId: string; termId: string|null; name: string; amount: string; currency: string }) {
    return this.database.transaction(async (tx) => {
      const year = await this.query<{ id: string }>(`SELECT id FROM academic_years WHERE school_id=$school AND id=$year AND status<>'closed' FOR UPDATE`, { bind: { school, year: value.academicYearId }, type: QueryTypes.SELECT, transaction: tx });
      if (!year[0]) throw new Error('FEE_CONTEXT_INVALID');
      if (value.termId) {
        const term = await this.query<{ id: string }>(`SELECT id FROM terms WHERE school_id=$school AND academic_year_id=$year AND id=$term AND status<>'closed' FOR UPDATE`, { bind: { school, year: value.academicYearId, term: value.termId }, type: QueryTypes.SELECT, transaction: tx });
        if (!term[0]) throw new Error('FEE_CONTEXT_INVALID');
      }
      const rows = await this.query<Row>(`INSERT INTO fee_items(id,school_id,academic_year_id,term_id,name,amount,currency) VALUES($id,$school,$year,$term,$name,$amount,$currency) RETURNING id,academic_year_id,term_id,name,amount,currency,active`, { bind: { id: randomUUID(), school, year: value.academicYearId, term: value.termId, name: value.name, amount: value.amount, currency: value.currency }, type: QueryTypes.SELECT, transaction: tx });
      return rows[0]!;
    });
  }
  async updateFeeItem(school: string, feeItemId: string, value: { academicYearId: string; termId: string|null; name: string; amount: string; currency: string; active: boolean }) {
    return this.database.transaction(async (tx) => {
      const existing = await this.query<{ id: string }>(`SELECT id FROM fee_items WHERE school_id=$school AND id=$feeItem FOR UPDATE`, { bind: { school, feeItem: feeItemId }, type: QueryTypes.SELECT, transaction: tx });
      if (!existing[0]) return null;
      const year = await this.query<{ id: string }>(`SELECT id FROM academic_years WHERE school_id=$school AND id=$year AND status<>'closed' FOR UPDATE`, { bind: { school, year: value.academicYearId }, type: QueryTypes.SELECT, transaction: tx });
      if (!year[0]) throw new Error('FEE_CONTEXT_INVALID');
      if (value.termId) {
        const term = await this.query<{ id: string }>(`SELECT id FROM terms WHERE school_id=$school AND academic_year_id=$year AND id=$term AND status<>'closed' FOR UPDATE`, { bind: { school, year: value.academicYearId, term: value.termId }, type: QueryTypes.SELECT, transaction: tx });
        if (!term[0]) throw new Error('FEE_CONTEXT_INVALID');
      }
      const rows = await this.query<Row>(`UPDATE fee_items SET academic_year_id=$year,term_id=$term,name=$name,amount=$amount,currency=$currency,active=$active,updated_at=now() WHERE school_id=$school AND id=$feeItem RETURNING id,academic_year_id,term_id,name,amount,currency,active`, { bind: { school, feeItem: feeItemId, year: value.academicYearId, term: value.termId, name: value.name, amount: value.amount, currency: value.currency, active: value.active }, type: QueryTypes.SELECT, transaction: tx });
      return rows[0] ?? null;
    });
  }
  async generateInvoices(school: string, value: { academicYearId: string; termId: string|null; classId: string|null; studentIds: string[]; feeItemIds: string[]; dueOn: string|null }) {
    return this.database.transaction(async (tx) => {
      const year = await this.query<{ id: string }>(`SELECT id FROM academic_years WHERE school_id=$school AND id=$year AND status='active' FOR UPDATE`, { bind: { school, year: value.academicYearId }, type: QueryTypes.SELECT, transaction: tx });
      if (!year[0]) throw new Error('INVOICE_CONTEXT_INVALID');
      if (value.termId) {
        const term = await this.query<{ id: string }>(`SELECT id FROM terms WHERE school_id=$school AND academic_year_id=$year AND id=$term AND status='active' FOR UPDATE`, { bind: { school, year: value.academicYearId, term: value.termId }, type: QueryTypes.SELECT, transaction: tx });
        if (!term[0]) throw new Error('INVOICE_CONTEXT_INVALID');
      }
      const fees = await this.query<{ id: string; name: string; amount: string|number; currency: string }>(`SELECT id,name,amount,currency FROM fee_items WHERE school_id=$school AND academic_year_id=$year AND active AND (term_id IS NULL OR term_id IS NOT DISTINCT FROM $term::uuid) AND id=ANY($feeItems::uuid[]) ORDER BY id FOR UPDATE`, { bind: { school, year: value.academicYearId, term: value.termId, feeItems: value.feeItemIds }, type: QueryTypes.SELECT, transaction: tx });
      if (fees.length !== value.feeItemIds.length || fees.some((fee) => fee.currency !== fees[0]?.currency)) throw new Error('FEE_ITEMS_INVALID');
      const students = value.classId
        ? await this.query<{ id: string }>(`SELECT st.id FROM classes c JOIN enrollments en ON en.school_id=c.school_id AND en.class_id=c.id AND en.academic_year_id=$year AND en.status='active' JOIN students st ON st.school_id=en.school_id AND st.id=en.student_id AND st.status='active' WHERE c.school_id=$school AND c.id=$class AND c.active ORDER BY st.id FOR UPDATE OF c,en,st`, { bind: { school, class: value.classId, year: value.academicYearId }, type: QueryTypes.SELECT, transaction: tx })
        : await this.query<{ id: string }>(`SELECT st.id FROM students st WHERE st.school_id=$school AND st.id=ANY($students::uuid[]) AND st.status='active' AND EXISTS(SELECT 1 FROM enrollments en WHERE en.school_id=st.school_id AND en.student_id=st.id AND en.academic_year_id=$year AND en.status='active') ORDER BY st.id FOR UPDATE OF st`, { bind: { school, students: value.studentIds, year: value.academicYearId }, type: QueryTypes.SELECT, transaction: tx });
      if (!students.length || (!value.classId && students.length !== value.studentIds.length)) throw new Error('INVOICE_STUDENTS_INVALID');
      let invoicesCreated = 0, studentsBilled = 0, duplicateFeeAssignments = 0;
      for (const student of students) {
        const existing = await this.query<{ fee_item_id: string }>(`SELECT DISTINCT il.fee_item_id FROM invoice_lines il JOIN invoices i ON i.school_id=il.school_id AND i.id=il.invoice_id WHERE i.school_id=$school AND i.student_id=$student AND i.academic_year_id=$year AND i.term_id IS NOT DISTINCT FROM $term::uuid AND i.status<>'void' AND il.fee_item_id=ANY($feeItems::uuid[])`, { bind: { school, student: student.id, year: value.academicYearId, term: value.termId, feeItems: value.feeItemIds }, type: QueryTypes.SELECT, transaction: tx });
        const duplicates = new Set(existing.map(({ fee_item_id }) => fee_item_id));
        duplicateFeeAssignments += duplicates.size;
        const newFees = fees.filter((fee) => !duplicates.has(fee.id));
        if (!newFees.length) continue;
        const invoiceId = randomUUID();
        const invoiceNumber = `INV-${invoiceId.replaceAll('-', '').slice(0, 20).toUpperCase()}`;
        await this.query(`INSERT INTO invoices(id,school_id,student_id,academic_year_id,term_id,invoice_number,due_on,status,currency) VALUES($id,$school,$student,$year,$term,$number,$dueOn,'issued',$currency)`, { bind: { id: invoiceId, school, student: student.id, year: value.academicYearId, term: value.termId, number: invoiceNumber, dueOn: value.dueOn, currency: fees[0]!.currency }, transaction: tx });
        for (const fee of newFees) await this.query(`INSERT INTO invoice_lines(id,school_id,invoice_id,fee_item_id,description,amount) VALUES($id,$school,$invoice,$feeItem,$description,$amount)`, { bind: { id: randomUUID(), school, invoice: invoiceId, feeItem: fee.id, description: fee.name, amount: fee.amount }, transaction: tx });
        invoicesCreated++; studentsBilled++;
      }
      return { invoicesCreated, studentsBilled, duplicateFeeAssignments };
    });
  }
  adminInvoices(school: string, yearId: string) {
    return this.select(`SELECT i.id,i.invoice_number,i.student_id,st.admission_number,concat_ws(' ',st.first_name,st.last_name) AS student,c.name AS class,i.academic_year_id,ay.name AS academic_year,i.term_id,t.name AS term,i.status,i.currency,i.issued_at,i.due_on,COALESCE(lines.invoiced,0) AS invoiced,COALESCE(paid.amount,0) AS paid,GREATEST(COALESCE(lines.invoiced,0)-COALESCE(paid.amount,0),0) AS balance,COALESCE(lines.items,'[]'::jsonb) AS items FROM invoices i JOIN students st ON st.school_id=i.school_id AND st.id=i.student_id JOIN academic_years ay ON ay.school_id=i.school_id AND ay.id=i.academic_year_id LEFT JOIN terms t ON t.school_id=i.school_id AND t.id=i.term_id AND t.academic_year_id=i.academic_year_id LEFT JOIN LATERAL(SELECT sum(il.amount) AS invoiced,jsonb_agg(jsonb_build_object('description',il.description,'amount',il.amount,'fee_item_id',il.fee_item_id) ORDER BY il.description) AS items FROM invoice_lines il WHERE il.school_id=i.school_id AND il.invoice_id=i.id) lines ON true LEFT JOIN LATERAL(SELECT sum(pa.amount) AS amount FROM payment_allocations pa JOIN payments p ON p.school_id=pa.school_id AND p.id=pa.payment_id WHERE pa.school_id=i.school_id AND pa.invoice_id=i.id AND p.student_id=i.student_id AND p.currency=i.currency AND p.status='confirmed') paid ON true LEFT JOIN enrollments en ON en.school_id=i.school_id AND en.student_id=i.student_id AND en.academic_year_id=i.academic_year_id AND en.status='active' LEFT JOIN classes c ON c.school_id=en.school_id AND c.id=en.class_id WHERE i.school_id=$school AND i.academic_year_id=$year AND i.status<>'void' ORDER BY i.issued_at DESC,i.id DESC LIMIT 200`, { school, year: yearId });
  }
  async recordManualPayment(school: string, invoiceId: string, value: { amount: string; method: string; providerReference: string|null }) {
    return this.database.transaction(async (tx) => {
      const invoices = await this.query<{ id: string; student_id: string; currency: string; status: string; invoiced: string; paid: string }>(`SELECT i.id,i.student_id,i.currency,i.status,COALESCE(lines.amount,0)::text AS invoiced,COALESCE(paid.amount,0)::text AS paid FROM invoices i LEFT JOIN LATERAL(SELECT sum(il.amount) AS amount FROM invoice_lines il WHERE il.school_id=i.school_id AND il.invoice_id=i.id) lines ON true LEFT JOIN LATERAL(SELECT sum(pa.amount) AS amount FROM payment_allocations pa JOIN payments p ON p.school_id=pa.school_id AND p.id=pa.payment_id WHERE pa.school_id=i.school_id AND pa.invoice_id=i.id AND p.student_id=i.student_id AND p.currency=i.currency AND p.status='confirmed') paid ON true WHERE i.school_id=$school AND i.id=$invoice FOR UPDATE OF i`, { bind: { school, invoice: invoiceId }, type: QueryTypes.SELECT, transaction: tx });
      const invoice = invoices[0];
      if (!invoice) return null;
      if (invoice.status === 'void' || invoice.status === 'paid') throw new Error('INVOICE_NOT_PAYABLE');
      const allowance = await this.query<{ allowed: boolean }>(`SELECT $amount::numeric<=GREATEST($invoiced::numeric-$paid::numeric,0) AS allowed`, { bind: { amount: value.amount, invoiced: invoice.invoiced, paid: invoice.paid }, type: QueryTypes.SELECT, transaction: tx });
      if (!allowance[0]?.allowed) throw new Error('PAYMENT_EXCEEDS_BALANCE');
      const paymentId = randomUUID();
      const reference = value.providerReference?.trim() || null;
      const payments = await this.query<Row>(`INSERT INTO payments(id,school_id,student_id,amount,currency,method,status,provider_reference,paid_at) VALUES($id,$school,$student,$amount,$currency,$method,'confirmed',$reference,clock_timestamp()) RETURNING id,student_id,amount,currency,method,status,provider_reference,paid_at`, { bind: { id: paymentId, school, student: invoice.student_id, amount: value.amount, currency: invoice.currency, method: value.method, reference }, type: QueryTypes.SELECT, transaction: tx });
      await this.query(`INSERT INTO payment_allocations(id,school_id,payment_id,invoice_id,amount) VALUES($id,$school,$payment,$invoice,$amount)`, { bind: { id: randomUUID(), school, payment: paymentId, invoice: invoiceId, amount: value.amount }, transaction: tx });
      await this.query(`UPDATE invoices SET status=CASE WHEN $paid::numeric+$amount::numeric>=$invoiced::numeric THEN 'paid'::invoice_status ELSE 'part_paid'::invoice_status END,updated_at=now() WHERE school_id=$school AND id=$invoice`, { bind: { school, invoice: invoiceId, amount: value.amount, paid: invoice.paid, invoiced: invoice.invoiced }, transaction: tx });
      return payments[0]!;
    });
  }
  private async validateAttendanceContext(school: string, value: { classId: string; academicYearId: string; termId: string; heldOn: string }, transaction: Transaction, lock = true) {
    const rows = await this.query<{ class_id: string }>(`SELECT c.id AS class_id FROM classes c JOIN academic_years ay ON ay.school_id=c.school_id AND ay.id=$year AND ay.status='active' JOIN terms t ON t.school_id=ay.school_id AND t.academic_year_id=ay.id AND t.id=$term AND t.status='active' WHERE c.school_id=$school AND c.id=$class AND c.active AND $heldOn::date BETWEEN t.starts_on AND t.ends_on AND $heldOn::date BETWEEN ay.starts_on AND ay.ends_on${lock ? ' FOR UPDATE OF c,ay,t' : ''}`, { bind: { school, class: value.classId, year: value.academicYearId, term: value.termId, heldOn: value.heldOn }, type: QueryTypes.SELECT, transaction });
    if (!rows[0]) throw new Error('ATTENDANCE_CONTEXT_INVALID');
  }
  async attendanceSession(school: string, value: { classId: string; academicYearId: string; termId: string; heldOn: string }) {
    return this.database.transaction(async (tx) => {
      await this.validateAttendanceContext(school, value, tx, false);
      const sessions = await this.query<{ id: string; status: 'open'|'submitted'; academic_year_id: string; term_id: string }>(`SELECT id,status,academic_year_id,term_id FROM attendance_sessions WHERE school_id=$school AND class_id=$class AND held_on=$heldOn`, { bind: { school, class: value.classId, heldOn: value.heldOn }, type: QueryTypes.SELECT, transaction: tx });
      const session: { id: string; status: 'open'|'submitted'; academic_year_id: string; term_id: string } | null = sessions.length ? sessions[0]! : null;
      if (session && (session.academic_year_id !== value.academicYearId || session.term_id !== value.termId)) throw new Error('ATTENDANCE_SESSION_CONFLICT');
      const students = await this.query<Row>(`SELECT st.id AS student_id,st.admission_number,concat_ws(' ',st.first_name,st.last_name) AS name,ar.status FROM enrollments en JOIN students st ON st.school_id=en.school_id AND st.id=en.student_id LEFT JOIN attendance_records ar ON ar.school_id=en.school_id AND ar.student_id=en.student_id AND ar.attendance_session_id=$session WHERE en.school_id=$school AND en.class_id=$class AND en.academic_year_id=$year AND en.status='active' AND st.status='active' ORDER BY st.last_name,st.first_name,st.id`, { bind: { school, class: value.classId, year: value.academicYearId, session: session?.id ?? null }, type: QueryTypes.SELECT, transaction: tx });
      return { session, students };
    });
  }
  async openAttendanceSession(school: string, membership: string, value: { classId: string; academicYearId: string; termId: string; heldOn: string }) {
    return this.database.transaction(async (tx) => {
      await this.validateAttendanceContext(school, value, tx);
      const roster = await this.query<{ id: string }>(`SELECT en.student_id AS id FROM enrollments en JOIN students st ON st.school_id=en.school_id AND st.id=en.student_id AND st.status='active' WHERE en.school_id=$school AND en.class_id=$class AND en.academic_year_id=$year AND en.status='active' ORDER BY en.student_id FOR SHARE OF en`, { bind: { school, class: value.classId, year: value.academicYearId }, type: QueryTypes.SELECT, transaction: tx });
      if (!roster.length) throw new Error('ATTENDANCE_ROSTER_EMPTY');
      const rows = await this.query<Row>(`INSERT INTO attendance_sessions(id,school_id,class_id,academic_year_id,term_id,held_on,taken_by_membership_id,status) VALUES($id,$school,$class,$year,$term,$heldOn,$membership,'open') RETURNING id,status,class_id,academic_year_id,term_id,held_on`, { bind: { id: randomUUID(), school, class: value.classId, year: value.academicYearId, term: value.termId, heldOn: value.heldOn, membership }, type: QueryTypes.SELECT, transaction: tx });
      return { session: rows[0], students: roster.map(({ id }) => ({ student_id: id, status: null })) };
    });
  }
  async saveAttendanceRecords(school: string, sessionId: string, records: Array<{ studentId: string; status: 'present'|'absent'|'late'|'excused' }>) {
    return this.database.transaction(async (tx) => {
      const sessions = await this.query<{ id: string; class_id: string; academic_year_id: string }>(`SELECT id,class_id,academic_year_id FROM attendance_sessions WHERE school_id=$school AND id=$session FOR UPDATE`, { bind: { school, session: sessionId }, type: QueryTypes.SELECT, transaction: tx });
      const session = sessions[0]; if (!session) throw new Error('ATTENDANCE_SESSION_NOT_FOUND');
      const roster = await this.query<{ student_id: string }>(`SELECT en.student_id FROM enrollments en JOIN students st ON st.school_id=en.school_id AND st.id=en.student_id AND st.status='active' WHERE en.school_id=$school AND en.class_id=$class AND en.academic_year_id=$year AND en.status='active' ORDER BY en.student_id FOR SHARE OF en`, { bind: { school, class: session.class_id, year: session.academic_year_id }, type: QueryTypes.SELECT, transaction: tx });
      const allowed = new Set(roster.map(({ student_id }) => student_id));
      if (records.length !== allowed.size || records.some(({ studentId }) => !allowed.has(studentId))) throw new Error('ATTENDANCE_ROSTER_MISMATCH');
      for (const record of records) await this.query(`INSERT INTO attendance_records(id,school_id,attendance_session_id,student_id,status) VALUES($id,$school,$session,$student,$status) ON CONFLICT(school_id,attendance_session_id,student_id) DO UPDATE SET status=EXCLUDED.status,updated_at=now()`, { bind: { id: randomUUID(), school, session: sessionId, student: record.studentId, status: record.status }, transaction: tx });
      await this.query(`UPDATE attendance_sessions SET status='submitted',updated_at=now() WHERE school_id=$school AND id=$session`, { bind: { school, session: sessionId }, transaction: tx });
      return { sessionId, status: 'submitted', updated: records.length };
    });
  }
  attendance(school: string) {
    return this.select(`SELECT c.id,c.name,count(ar.id) FILTER(WHERE ar.status IN('present','absent','late')) AS marked,count(ar.id) FILTER(WHERE ar.status='present') AS present,count(ar.id) FILTER(WHERE ar.status='absent') AS absent,count(ar.id) FILTER(WHERE ar.status='late') AS late,count(ar.id) FILTER(WHERE ar.status='excused') AS excused,COALESCE(round(100.0*count(ar.id) FILTER(WHERE ar.status IN('present','late'))/NULLIF(count(ar.id) FILTER(WHERE ar.status IN('present','absent','late')),0),1),0) AS rate FROM classes c JOIN schools s ON s.id=c.school_id LEFT JOIN academic_years ay ON ay.school_id=c.school_id AND ay.status='active' LEFT JOIN terms tr ON tr.school_id=c.school_id AND tr.academic_year_id=ay.id AND tr.status='active' LEFT JOIN attendance_sessions ats ON ats.school_id=c.school_id AND ats.class_id=c.id AND ats.academic_year_id=ay.id AND ats.term_id=tr.id AND ats.status='submitted' AND ats.held_on=(now() AT TIME ZONE s.timezone)::date LEFT JOIN attendance_records ar ON ar.school_id=ats.school_id AND ar.attendance_session_id=ats.id LEFT JOIN enrollments e ON e.school_id=ats.school_id AND e.student_id=ar.student_id AND e.class_id=ats.class_id AND e.academic_year_id=ats.academic_year_id AND e.status='active' WHERE c.school_id=$school AND (ar.id IS NULL OR e.id IS NOT NULL) GROUP BY c.id ORDER BY c.name`, { school });
  }
  async validateTimetableEntry(school: string, value: { classId: string; academicYearId: string; termId: string|null; classSubjectId: string|null; staffId: string|null; weekday: number; startsAt: string; endsAt: string; label: string }, excludeId: string|null, transaction: Transaction) {
    const classes = await this.query<{ id: string }>(`SELECT c.id FROM classes c JOIN academic_years ay ON ay.school_id=c.school_id AND ay.id=$year AND ay.status='active' WHERE c.school_id=$school AND c.id=$class AND c.active FOR UPDATE OF c,ay`, { bind: { school, class: value.classId, year: value.academicYearId }, type: QueryTypes.SELECT, transaction });
    if (!classes[0]) throw new Error('TIMETABLE_REFERENCE_INVALID');
    if (value.termId) {
      const terms = await this.query<{ id: string }>(`SELECT id FROM terms WHERE school_id=$school AND academic_year_id=$year AND id=$term AND status='active' FOR UPDATE`, { bind: { school, year: value.academicYearId, term: value.termId }, type: QueryTypes.SELECT, transaction });
      if (!terms[0]) throw new Error('TIMETABLE_REFERENCE_INVALID');
    }
    if (value.classSubjectId) {
      const subjects = await this.query<{ id: string }>(`SELECT cs.id FROM class_subjects cs JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id AND su.active WHERE cs.school_id=$school AND cs.id=$classSubject AND cs.class_id=$class AND cs.academic_year_id=$year FOR UPDATE OF cs,su`, { bind: { school, classSubject: value.classSubjectId, class: value.classId, year: value.academicYearId }, type: QueryTypes.SELECT, transaction });
      if (!subjects[0]) throw new Error('TIMETABLE_REFERENCE_INVALID');
    }
    if (value.staffId) {
      const staff = await this.query<{ id: string }>(`SELECT sf.id FROM staff sf WHERE sf.school_id=$school AND sf.id=$staff AND sf.status='active' AND EXISTS(SELECT 1 FROM class_teachers ct WHERE ct.school_id=sf.school_id AND ct.staff_id=sf.id AND ct.class_id=$class AND ct.academic_year_id=$year AND (ct.class_subject_id IS NULL OR ct.class_subject_id=$classSubject)) FOR UPDATE OF sf`, { bind: { school, staff: value.staffId, class: value.classId, year: value.academicYearId, classSubject: value.classSubjectId }, type: QueryTypes.SELECT, transaction });
      if (!staff[0]) throw new Error('TIMETABLE_REFERENCE_INVALID');
    }
    const conflicts = await this.query<{ id: string }>(`SELECT t.id FROM timetable_entries t WHERE t.school_id=$school AND t.academic_year_id=$year AND t.weekday=$weekday AND ($exclude::uuid IS NULL OR t.id<>$exclude) AND (t.term_id IS NULL OR $term::uuid IS NULL OR t.term_id=$term) AND (t.class_id=$class OR ($staff::uuid IS NOT NULL AND t.staff_id=$staff)) AND t.starts_at<$endsAt::time AND t.ends_at>$startsAt::time LIMIT 1 FOR UPDATE`, { bind: { school, year: value.academicYearId, weekday: value.weekday, exclude: excludeId, term: value.termId, class: value.classId, staff: value.staffId, startsAt: value.startsAt, endsAt: value.endsAt }, type: QueryTypes.SELECT, transaction });
    if (conflicts[0]) throw new Error('TIMETABLE_CONFLICT');
  }
  async createTimetableEntry(school: string, value: { classId: string; academicYearId: string; termId: string|null; classSubjectId: string|null; staffId: string|null; weekday: number; startsAt: string; endsAt: string; label: string }) {
    return this.database.transaction(async (tx) => {
      await this.validateTimetableEntry(school, value, null, tx);
      const rows = await this.query<Row>(`INSERT INTO timetable_entries(id,school_id,class_id,class_subject_id,staff_id,academic_year_id,term_id,weekday,starts_at,ends_at,label) VALUES($id,$school,$class,$classSubject,$staff,$year,$term,$weekday,$startsAt,$endsAt,$label) RETURNING id,class_id,class_subject_id,staff_id,academic_year_id,term_id,weekday,starts_at,ends_at,label`, { bind: { id: randomUUID(), school, class: value.classId, classSubject: value.classSubjectId, staff: value.staffId, year: value.academicYearId, term: value.termId, weekday: value.weekday, startsAt: value.startsAt, endsAt: value.endsAt, label: value.label }, type: QueryTypes.SELECT, transaction: tx });
      return rows[0]!;
    });
  }
  async updateTimetableEntry(school: string, entryId: string, value: { classId: string; academicYearId: string; termId: string|null; classSubjectId: string|null; staffId: string|null; weekday: number; startsAt: string; endsAt: string; label: string }) {
    return this.database.transaction(async (tx) => {
      const exists = await this.query<{ id: string }>(`SELECT id FROM timetable_entries WHERE school_id=$school AND id=$entry FOR UPDATE`, { bind: { school, entry: entryId }, type: QueryTypes.SELECT, transaction: tx });
      if (!exists[0]) return null;
      await this.validateTimetableEntry(school, value, entryId, tx);
      const rows = await this.query<Row>(`UPDATE timetable_entries SET class_id=$class,class_subject_id=$classSubject,staff_id=$staff,academic_year_id=$year,term_id=$term,weekday=$weekday,starts_at=$startsAt,ends_at=$endsAt,label=$label,updated_at=now() WHERE school_id=$school AND id=$entry RETURNING id,class_id,class_subject_id,staff_id,academic_year_id,term_id,weekday,starts_at,ends_at,label`, { bind: { school, entry: entryId, class: value.classId, classSubject: value.classSubjectId, staff: value.staffId, year: value.academicYearId, term: value.termId, weekday: value.weekday, startsAt: value.startsAt, endsAt: value.endsAt, label: value.label }, type: QueryTypes.SELECT, transaction: tx });
      return rows[0] ?? null;
    });
  }
  timetable(school: string) {
    return this.select(`SELECT t.id,t.class_id,t.class_subject_id,t.staff_id,t.academic_year_id,t.term_id,t.weekday,CASE t.weekday WHEN 1 THEN 'Monday' WHEN 2 THEN 'Tuesday' WHEN 3 THEN 'Wednesday' WHEN 4 THEN 'Thursday' WHEN 5 THEN 'Friday' END AS weekday_name,t.starts_at,t.ends_at,t.label,c.name AS class,su.name AS subject,sf.full_name AS teacher FROM timetable_entries t JOIN academic_years ay ON ay.school_id=t.school_id AND ay.id=t.academic_year_id AND ay.status='active' JOIN classes c ON c.school_id=t.school_id AND c.id=t.class_id LEFT JOIN class_subjects cs ON cs.school_id=t.school_id AND cs.id=t.class_subject_id AND cs.class_id=t.class_id AND cs.academic_year_id=t.academic_year_id LEFT JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id LEFT JOIN staff sf ON sf.school_id=t.school_id AND sf.id=t.staff_id WHERE t.school_id=$school AND (t.class_subject_id IS NULL OR cs.id IS NOT NULL) AND (t.term_id IS NULL OR EXISTS(SELECT 1 FROM terms tr WHERE tr.school_id=t.school_id AND tr.id=t.term_id AND tr.academic_year_id=t.academic_year_id AND tr.status='active')) ORDER BY c.name,t.weekday,t.starts_at,t.ends_at,t.id`, { school });
  }
  async settings(school: string) {
    return this.database.transaction(async (tx) => {
      await this.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY', { bind: {}, transaction: tx });
      const rows = await this.query<Row>(`SELECT s.id,s.name,s.code,s.email,s.phone,s.address,y.id AS "academicYearId",y.name AS "academicYear",t.id AS "termId",t.name AS "currentTerm" FROM schools s LEFT JOIN academic_years y ON y.school_id=s.id AND y.status='active' LEFT JOIN terms t ON t.school_id=y.school_id AND t.academic_year_id=y.id AND t.status='active' WHERE s.id=$school`, { bind: { school }, type: QueryTypes.SELECT, transaction: tx });
      const academicYears = await this.query<Row>(`SELECT id,name,starts_on,ends_on,status FROM academic_years WHERE school_id=$school ORDER BY starts_on DESC,name`, { bind: { school }, type: QueryTypes.SELECT, transaction: tx });
      const terms = await this.query<Row>(`SELECT id,academic_year_id,name,sequence,starts_on,ends_on,status FROM terms WHERE school_id=$school ORDER BY academic_year_id,sequence`, { bind: { school }, type: QueryTypes.SELECT, transaction: tx });
      return rows[0] ? { ...rows[0], academicYears, terms } : null;
    });
  }
  async updateSettings(school: string, value: { name: string; email: string | null; phone: string | null; address: string | null; academicYearId?: string; termId?: string }) {
    return this.database.transaction(async (tx) => {
      let yearId: string | undefined;
      if (value.academicYearId && value.termId) {
        const context = await this.query<{ id: string; academic_year_id: string }>(`SELECT t.id,t.academic_year_id FROM terms t JOIN academic_years ay ON ay.school_id=t.school_id AND ay.id=t.academic_year_id WHERE t.school_id=$school AND ay.id=$year AND t.id=$term AND ay.status<>'closed' AND t.status<>'closed' FOR UPDATE OF ay,t`, { bind: { school, year: value.academicYearId, term: value.termId }, type: QueryTypes.SELECT, transaction: tx });
        if (!context[0]) throw new Error('ACADEMIC_CONTEXT_INVALID');
        yearId = context[0].academic_year_id;
      }
      await this.query(`UPDATE schools SET name=$name,email=$email,phone=$phone,address=$address,updated_at=now() WHERE id=$school`, { bind: { name: value.name, email: value.email, phone: value.phone, address: value.address, school }, transaction: tx });
      if (!yearId || !value.termId) return;
      await this.query(`UPDATE academic_years SET status='planned',updated_at=now() WHERE school_id=$school AND status='active' AND id<>$year`, { bind: { school, year: yearId }, transaction: tx });
      await this.query(`UPDATE academic_years SET status='active',updated_at=now() WHERE school_id=$school AND id=$year`, { bind: { school, year: yearId }, transaction: tx });
      await this.query(`UPDATE terms SET status='planned',updated_at=now() WHERE school_id=$school AND academic_year_id=$year AND status='active' AND id<>$term`, { bind: { school, year: yearId, term: value.termId }, transaction: tx });
      await this.query(`UPDATE terms SET status='active',updated_at=now() WHERE school_id=$school AND academic_year_id=$year AND id=$term`, { bind: { school, year: yearId, term: value.termId }, transaction: tx });
    });
  }
  async studentOverview(school: string, student: string) { const rows=await this.select(`SELECT st.id,st.admission_number,st.first_name,st.last_name,concat_ws(' ',st.first_name,st.last_name) AS full_name,st.status,c.name AS class,y.name AS "academicYear",t.id AS "termId",t.name AS term FROM students st LEFT JOIN academic_years y ON y.school_id=st.school_id AND y.status='active' LEFT JOIN enrollments e ON e.school_id=st.school_id AND e.student_id=st.id AND e.academic_year_id=y.id AND e.status='active' LEFT JOIN classes c ON c.school_id=e.school_id AND c.id=e.class_id LEFT JOIN terms t ON t.school_id=y.school_id AND t.academic_year_id=y.id AND t.status='active' WHERE st.school_id=$school AND st.id=$student AND st.status='active'`,{school,student}); return rows[0]??null; }
  studentOverviewStats(school:string,student:string) { return this.select(`WITH active_enrollment AS (SELECT e.class_id,e.academic_year_id FROM enrollments e JOIN academic_years ay ON ay.school_id=e.school_id AND ay.id=e.academic_year_id AND ay.status='active' WHERE e.school_id=$school AND e.student_id=$student AND e.status='active'), student_scores AS (SELECT r.student_id,ae.class_id,ae.academic_year_id,sum(r.score) AS score,sum(a.maximum_score) AS maximum_score FROM results r JOIN assessments a ON a.school_id=r.school_id AND a.id=r.assessment_id JOIN terms tr ON tr.school_id=a.school_id AND tr.id=a.term_id AND tr.status='active' JOIN active_enrollment ae ON ae.academic_year_id=tr.academic_year_id JOIN enrollments roster ON roster.school_id=r.school_id AND roster.student_id=r.student_id AND roster.class_id=ae.class_id AND roster.academic_year_id=ae.academic_year_id AND roster.status='active' JOIN class_subjects cs ON cs.school_id=a.school_id AND cs.id=a.class_subject_id AND cs.class_id=ae.class_id AND cs.academic_year_id=ae.academic_year_id WHERE r.school_id=$school AND r.status='published' AND r.score IS NOT NULL GROUP BY r.student_id,ae.class_id,ae.academic_year_id), ranked AS (SELECT ss.*,row_number() OVER(ORDER BY 100.0*score/NULLIF(maximum_score,0) DESC,student_id) AS position FROM student_scores ss) SELECT round(100.0*score/NULLIF(maximum_score,0),2) AS term_average,position,(SELECT count(*) FROM enrollments en WHERE en.school_id=$school AND en.class_id=ranked.class_id AND en.academic_year_id=ranked.academic_year_id AND en.status='active') AS class_size FROM ranked WHERE student_id=$student`,{school,student}); }
  async studentResults(school:string, student:string) { const rows=await this.select<PublishedAssessmentRow>(`SELECT su.name AS subject,a.component,a.name AS assessment,a.maximum_score,r.score,r.grade FROM results r JOIN assessments a ON a.school_id=r.school_id AND a.id=r.assessment_id JOIN class_subjects cs ON cs.school_id=a.school_id AND cs.id=a.class_subject_id JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id JOIN terms t ON t.school_id=a.school_id AND t.id=a.term_id AND t.status='active' JOIN academic_years ay ON ay.school_id=t.school_id AND ay.id=t.academic_year_id AND ay.status='active' JOIN enrollments en ON en.school_id=r.school_id AND en.student_id=r.student_id AND en.class_id=cs.class_id AND en.academic_year_id=ay.id AND en.academic_year_id=cs.academic_year_id AND en.status='active' WHERE r.school_id=$school AND r.student_id=$student AND r.status='published' ORDER BY su.name,a.component,a.name`,{school,student}); return groupPublishedResults(rows); }
  async studentReportCard(school: string, student: string) {
    return this.database.transaction(async (tx) => {
      await this.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY', { bind: {}, transaction: tx });
      const profile = await this.query<{ school_name: string; school_code: string; student_id: string; admission_number: string; student_name: string; class_name: string; academic_year: string; term_name: string }>(`SELECT sc.name AS school_name,sc.code AS school_code,st.id AS student_id,st.admission_number,concat_ws(' ',st.first_name,st.last_name) AS student_name,c.name AS class_name,ay.name AS academic_year,t.name AS term_name FROM students st JOIN schools sc ON sc.id=st.school_id JOIN enrollments en ON en.school_id=st.school_id AND en.student_id=st.id AND en.status='active' JOIN classes c ON c.school_id=en.school_id AND c.id=en.class_id JOIN academic_years ay ON ay.school_id=en.school_id AND ay.id=en.academic_year_id AND ay.status='active' JOIN terms t ON t.school_id=ay.school_id AND t.academic_year_id=ay.id AND t.status='active' WHERE st.school_id=$school AND st.id=$student AND st.status='active'`, { bind: { school, student }, type: QueryTypes.SELECT, transaction: tx });
      if (!profile[0]) return null;
      const rows = await this.query<PublishedAssessmentRow>(`SELECT su.name AS subject,a.component,a.name AS assessment,a.maximum_score,r.score,r.grade FROM results r JOIN assessments a ON a.school_id=r.school_id AND a.id=r.assessment_id JOIN class_subjects cs ON cs.school_id=a.school_id AND cs.id=a.class_subject_id JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id JOIN terms t ON t.school_id=a.school_id AND t.id=a.term_id AND t.status='active' JOIN academic_years ay ON ay.school_id=t.school_id AND ay.id=t.academic_year_id AND ay.status='active' JOIN enrollments en ON en.school_id=r.school_id AND en.student_id=r.student_id AND en.class_id=cs.class_id AND en.academic_year_id=ay.id AND en.academic_year_id=cs.academic_year_id AND en.status='active' WHERE r.school_id=$school AND r.student_id=$student AND r.status='published' ORDER BY su.name,a.component,a.name`, { bind: { school, student }, type: QueryTypes.SELECT, transaction: tx });
      const context = profile[0];
      return { school: { name: context.school_name, code: context.school_code }, student: { id: context.student_id, admissionNumber: context.admission_number, name: context.student_name }, class: context.class_name, academicYear: context.academic_year, term: context.term_name, subjects: groupPublishedResults(rows) };
    });
  }
  studentExams(school:string,student:string) { return this.select(`SELECT e.id,e.title,e.duration_minutes,su.name AS subject,count(q.id) AS questions FROM exams e JOIN class_subjects cs ON cs.school_id=e.school_id AND cs.id=e.class_subject_id JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id JOIN enrollments en ON en.school_id=e.school_id AND en.class_id=cs.class_id AND en.student_id=$student AND en.status='active' JOIN academic_years y ON y.school_id=en.school_id AND y.id=en.academic_year_id AND y.status='active' AND y.id=cs.academic_year_id JOIN terms tr ON tr.school_id=e.school_id AND tr.id=e.term_id AND tr.academic_year_id=y.id AND tr.status='active' LEFT JOIN questions q ON q.school_id=e.school_id AND q.exam_id=e.id WHERE e.school_id=$school AND e.status='open' GROUP BY e.id,su.name ORDER BY e.title`,{school,student}); }
  async studentFees(school:string,student:string) {
    return this.database.transaction(async (tx) => {
      await this.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY', { bind: {}, transaction: tx });
      const [invoices, lines, payments, totals] = await Promise.all([
        this.query(`SELECT i.id,i.invoice_number,i.status,i.currency,i.issued_at,i.due_on,COALESCE(lines.amount,0) AS invoiced,COALESCE(allocated.paid,0) AS paid,GREATEST(COALESCE(lines.amount,0)-COALESCE(allocated.paid,0),0) AS balance,CASE WHEN COALESCE(allocated.paid,0)>=COALESCE(lines.amount,0) THEN 'paid' WHEN COALESCE(allocated.paid,0)>0 THEN 'part_paid' ELSE 'due' END AS fee_status FROM invoices i JOIN academic_years ay ON ay.school_id=i.school_id AND ay.id=i.academic_year_id AND ay.status='active' LEFT JOIN LATERAL(SELECT sum(il.amount) AS amount FROM invoice_lines il WHERE il.school_id=i.school_id AND il.invoice_id=i.id) lines ON true LEFT JOIN LATERAL(SELECT sum(pa.amount) AS paid FROM payment_allocations pa JOIN payments p ON p.school_id=pa.school_id AND p.id=pa.payment_id WHERE pa.school_id=i.school_id AND pa.invoice_id=i.id AND p.student_id=i.student_id AND p.currency=i.currency AND p.status='confirmed') allocated ON true WHERE i.school_id=$school AND i.student_id=$student AND i.status<>'void' AND (i.term_id IS NULL OR EXISTS(SELECT 1 FROM terms tr WHERE tr.school_id=i.school_id AND tr.id=i.term_id AND tr.academic_year_id=ay.id AND tr.status='active')) ORDER BY i.issued_at DESC`, { bind: { school, student }, type: QueryTypes.SELECT, transaction: tx }),
        this.query(`SELECT il.invoice_id,il.description,il.amount FROM invoice_lines il JOIN invoices i ON i.school_id=il.school_id AND i.id=il.invoice_id JOIN academic_years ay ON ay.school_id=i.school_id AND ay.id=i.academic_year_id AND ay.status='active' WHERE il.school_id=$school AND i.student_id=$student AND i.status<>'void' AND (i.term_id IS NULL OR EXISTS(SELECT 1 FROM terms tr WHERE tr.school_id=i.school_id AND tr.id=i.term_id AND tr.academic_year_id=ay.id AND tr.status='active')) ORDER BY i.issued_at DESC,il.created_at`, { bind: { school, student }, type: QueryTypes.SELECT, transaction: tx }),
        this.query(`SELECT p.id,p.currency,p.amount,p.method,p.status,p.provider_reference,COALESCE(p.paid_at,p.created_at) AS date,COALESCE(string_agg(DISTINCT il.description,', '),'Payment') AS description FROM payments p LEFT JOIN payment_allocations pa ON pa.school_id=p.school_id AND pa.payment_id=p.id LEFT JOIN invoices i ON i.school_id=pa.school_id AND i.id=pa.invoice_id AND i.student_id=p.student_id AND i.currency=p.currency LEFT JOIN invoice_lines il ON il.school_id=i.school_id AND il.invoice_id=i.id WHERE p.school_id=$school AND p.student_id=$student GROUP BY p.id ORDER BY p.created_at DESC`, { bind: { school, student }, type: QueryTypes.SELECT, transaction: tx }),
        this.query(`WITH invoice_totals AS (SELECT i.id,i.school_id,i.student_id,COALESCE(sum(il.amount),0) AS invoiced,COALESCE((SELECT sum(pa.amount) FROM payment_allocations pa JOIN payments p ON p.school_id=pa.school_id AND p.id=pa.payment_id WHERE pa.school_id=i.school_id AND pa.invoice_id=i.id AND p.student_id=i.student_id AND p.currency=i.currency AND p.status='confirmed'),0) AS paid FROM invoices i JOIN academic_years ay ON ay.school_id=i.school_id AND ay.id=i.academic_year_id AND ay.status='active' LEFT JOIN invoice_lines il ON il.school_id=i.school_id AND il.invoice_id=i.id WHERE i.school_id=$school AND i.student_id=$student AND i.status<>'void' AND (i.term_id IS NULL OR EXISTS(SELECT 1 FROM terms tr WHERE tr.school_id=i.school_id AND tr.id=i.term_id AND tr.academic_year_id=ay.id AND tr.status='active')) GROUP BY i.id,i.school_id,i.student_id,i.currency) SELECT count(*) AS invoice_count,COALESCE(sum(invoiced),0) AS invoiced,COALESCE(sum(paid),0) AS paid,COALESCE(sum(greatest(invoiced-paid,0)),0) AS balance,CASE WHEN count(*)=0 THEN 'not_invoiced' WHEN sum(paid)>=sum(invoiced) THEN 'paid' WHEN sum(paid)>0 THEN 'part_paid' ELSE 'due' END AS fee_status FROM invoice_totals`, { bind: { school, student }, type: QueryTypes.SELECT, transaction: tx }),
      ]);
      return { invoices, lines, payments, summary: totals[0] ?? { invoice_count: 0, invoiced: '0.00', paid: '0.00', balance: '0.00', fee_status: 'not_invoiced' } };
    });
  }
  async studentAttendance(school:string,student:string) {
    const [records, rates] = await Promise.all([
      this.select(`WITH local_day AS (SELECT (now() AT TIME ZONE s.timezone)::date AS today FROM schools s WHERE s.id=$school) SELECT a.held_on,ar.status FROM attendance_records ar JOIN attendance_sessions a ON a.school_id=ar.school_id AND a.id=ar.attendance_session_id JOIN enrollments e ON e.school_id=a.school_id AND e.student_id=ar.student_id AND e.class_id=a.class_id AND e.academic_year_id=a.academic_year_id AND e.status='active' JOIN academic_years ay ON ay.school_id=a.school_id AND ay.id=a.academic_year_id AND ay.status='active' JOIN terms tr ON tr.school_id=a.school_id AND tr.id=a.term_id AND tr.academic_year_id=ay.id AND tr.status='active' CROSS JOIN local_day d WHERE ar.school_id=$school AND ar.student_id=$student AND a.status='submitted' AND a.held_on BETWEEN d.today-(extract(isodow from d.today)::int-1) AND d.today ORDER BY a.held_on`,{school,student}),
      this.select(`WITH local_day AS (SELECT (now() AT TIME ZONE s.timezone)::date AS today FROM schools s WHERE s.id=$school) SELECT COALESCE(round(100.0*count(*) FILTER(WHERE ar.status IN('present','late'))/NULLIF(count(*) FILTER(WHERE ar.status IN('present','absent','late')),0),1),0) AS term_attendance_rate FROM attendance_records ar JOIN attendance_sessions a ON a.school_id=ar.school_id AND a.id=ar.attendance_session_id JOIN enrollments e ON e.school_id=a.school_id AND e.student_id=ar.student_id AND e.class_id=a.class_id AND e.academic_year_id=a.academic_year_id AND e.status='active' JOIN academic_years ay ON ay.school_id=a.school_id AND ay.id=a.academic_year_id AND ay.status='active' JOIN terms tr ON tr.school_id=a.school_id AND tr.id=a.term_id AND tr.academic_year_id=ay.id AND tr.status='active' CROSS JOIN local_day d WHERE ar.school_id=$school AND ar.student_id=$student AND a.status='submitted' AND a.held_on<=d.today`,{school,student}),
    ]);
    return { records, termAttendanceRate: rates[0]?.term_attendance_rate ?? 0 };
  }
  studentTimetable(school:string,student:string) { return this.select(`SELECT t.id,t.weekday,CASE t.weekday WHEN 1 THEN 'Monday' WHEN 2 THEN 'Tuesday' WHEN 3 THEN 'Wednesday' WHEN 4 THEN 'Thursday' WHEN 5 THEN 'Friday' END AS weekday_name,t.starts_at,t.ends_at,t.label,su.name AS subject,sf.full_name AS teacher,c.name AS class FROM timetable_entries t JOIN enrollments e ON e.school_id=t.school_id AND e.class_id=t.class_id AND e.student_id=$student AND e.status='active' JOIN academic_years y ON y.school_id=t.school_id AND y.id=t.academic_year_id AND y.status='active' AND y.id=e.academic_year_id JOIN classes c ON c.school_id=t.school_id AND c.id=t.class_id LEFT JOIN class_subjects cs ON cs.school_id=t.school_id AND cs.id=t.class_subject_id AND cs.class_id=t.class_id AND cs.academic_year_id=t.academic_year_id LEFT JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id LEFT JOIN staff sf ON sf.school_id=t.school_id AND sf.id=t.staff_id LEFT JOIN terms tr ON tr.school_id=t.school_id AND tr.id=t.term_id AND tr.academic_year_id=t.academic_year_id AND tr.status='active' WHERE t.school_id=$school AND (t.class_subject_id IS NULL OR cs.id IS NOT NULL) AND (t.term_id IS NULL OR tr.id IS NOT NULL) ORDER BY t.weekday,t.starts_at,t.ends_at,t.id`,{school,student}); }
  async studentContacts(school:string,student:string) { const rows=await this.select(`SELECT st.first_name,st.last_name,concat_ws(' ',st.first_name,st.last_name) AS "fullName",g.email AS "parentEmail",g.phone AS "parentPhone" FROM students st LEFT JOIN student_guardians sg ON sg.school_id=st.school_id AND sg.student_id=st.id AND sg.is_primary LEFT JOIN guardians g ON g.school_id=sg.school_id AND g.id=sg.guardian_id WHERE st.school_id=$school AND st.id=$student`,{school,student});return rows[0]??null; }
  async updateStudentSettings(school:string,student:string,value:{fullName:string;parentEmail:string|null;parentPhone:string|null}) { return this.database.transaction(async(tx:Transaction)=>{const parts=value.fullName.trim().split(/\s+/);const first=parts.shift()!;const last=parts.join(' ')||first;const rows=await this.query<{id:string}>(`SELECT id FROM students WHERE school_id=$school AND id=$student FOR UPDATE`,{bind:{school,student},type:QueryTypes.SELECT,transaction:tx});if(!rows[0])throw new Error('NOT_FOUND');await this.query(`UPDATE students SET first_name=$first,last_name=$last,updated_at=now() WHERE school_id=$school AND id=$student`,{bind:{school,student,first,last},transaction:tx});const guardians=await this.query<{guardian_id:string}>(`SELECT guardian_id FROM student_guardians WHERE school_id=$school AND student_id=$student AND is_primary FOR UPDATE`,{bind:{school,student},type:QueryTypes.SELECT,transaction:tx});if(guardians[0]) await this.query(`UPDATE guardians SET email=$email,phone=$phone,updated_at=now() WHERE school_id=$school AND id=$guardian`,{bind:{school,guardian:guardians[0].guardian_id,email:value.parentEmail,phone:value.parentPhone},transaction:tx});else {const id=randomUUID();await this.query(`INSERT INTO guardians(id,school_id,email,phone) VALUES($id,$school,$email,$phone)`,{bind:{id,school,email:value.parentEmail,phone:value.parentPhone},transaction:tx});await this.query(`INSERT INTO student_guardians(id,school_id,student_id,guardian_id,is_primary) VALUES($id,$school,$student,$guardian,true)`,{bind:{id:randomUUID(),school,student,guardian:id},transaction:tx});}}); }
}
