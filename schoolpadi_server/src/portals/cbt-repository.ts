import { randomUUID } from 'node:crypto';
import { QueryTypes, type Transaction } from 'sequelize';
import { productionDatabase, type PortalDatabase, type PortalQueryOptions, assertNamedBinds } from './repository.js';
import type { z } from 'zod';
import type { createExamSchema } from './schemas.js';

type Row = Record<string, unknown>;

/** CBT SQL is deliberately school scoped, and answer-key columns are selected only for admin grading. */
export class CbtRepository {
  constructor(private readonly db: PortalDatabase = productionDatabase) {}
  private query<T>(sql: string, options: PortalQueryOptions): Promise<T[]> {
    assertNamedBinds(sql, options.bind);
    return this.db.query<T>(sql, options);
  }
  private select<T extends Row>(sql: string, bind: Record<string, unknown>): Promise<T[]> {
    return this.query<T>(sql, { bind, type: QueryTypes.SELECT });
  }

  listAdmin(school: string, status?: string) {
    return this.select(`SELECT e.id,e.title,e.status,e.duration_minutes,e.starts_at,e.ends_at,su.name AS subject,c.name AS class,count(DISTINCT a.id) AS attempts FROM exams e JOIN class_subjects cs ON cs.school_id=e.school_id AND cs.id=e.class_subject_id JOIN classes c ON c.school_id=cs.school_id AND c.id=cs.class_id JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id LEFT JOIN exam_attempts a ON a.school_id=e.school_id AND a.exam_id=e.id WHERE e.school_id=$school AND ($status::exam_status IS NULL OR e.status=$status) GROUP BY e.id,su.name,c.name ORDER BY e.created_at DESC`, { school, status: status ?? null });
  }

  async create(school: string, value: z.infer<typeof createExamSchema>) {
    return this.db.transaction(async (tx) => {
      const matches = await this.query<{ cs: string; term: string }>(`SELECT cs.id AS cs,t.id AS term FROM class_subjects cs JOIN classes c ON c.school_id=cs.school_id AND c.id=cs.class_id JOIN subjects s ON s.school_id=cs.school_id AND s.id=cs.subject_id JOIN academic_years y ON y.school_id=cs.school_id AND y.id=cs.academic_year_id AND y.status='active' JOIN terms t ON t.school_id=y.school_id AND t.academic_year_id=y.id AND t.status='active' WHERE cs.school_id=$school AND lower(c.name)=lower($class) AND (($subject::text IS NOT NULL AND lower(s.name)=lower($subject)) OR ($subject::text IS NULL AND (lower($title)=lower(s.name) OR lower($title) LIKE lower(s.name)||' — %' OR lower($title) LIKE lower(s.name)||' - %'))) ORDER BY length(s.name) DESC LIMIT 1 FOR UPDATE OF cs`, { bind: { school, class: value.className, subject: value.subject ?? null, title: value.title }, type: QueryTypes.SELECT, transaction: tx });
      if (!matches[0]) throw new Error('CLASS_SUBJECT_NOT_FOUND');
      const id = randomUUID();
      await this.query(`INSERT INTO exams(id,school_id,class_subject_id,term_id,title,duration_minutes,status) VALUES($id,$school,$cs,$term,$title,20,'draft')`, { bind: { id, school, cs: matches[0].cs, term: matches[0].term, title: value.title }, transaction: tx });
      for (let i = 0; i < value.questions.length; i++) {
        const q = value.questions[i]!; const qid = randomUUID();
        await this.query(`INSERT INTO questions(id,school_id,exam_id,position,prompt,points) VALUES($id,$school,$exam,$position,$prompt,1)`, { bind: { id: qid, school, exam: id, position: i + 1, prompt: q.prompt }, transaction: tx });
        for (let j = 0; j < q.options.length; j++) await this.query(`INSERT INTO question_options(id,school_id,question_id,position,label,is_correct) VALUES($id,$school,$question,$position,$label,$correct)`, { bind: { id: randomUUID(), school, question: qid, position: j + 1, label: q.options[j], correct: j === q.correctOptionIndex }, transaction: tx });
      }
      return { id, title: value.title, className: value.className, subject: value.subject, status: 'draft', durationMinutes: 20, questionCount: value.questions.length };
    });
  }

  async detail(school: string, exam: string, admin = true) {
    const exams = await this.select(`SELECT e.id,e.title,e.status,e.duration_minutes,e.starts_at,e.ends_at,su.name AS subject,c.name AS class FROM exams e JOIN class_subjects cs ON cs.school_id=e.school_id AND cs.id=e.class_subject_id JOIN classes c ON c.school_id=cs.school_id AND c.id=cs.class_id JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id WHERE e.school_id=$school AND e.id=$exam`, { school, exam });
    if (!exams[0]) return null;
    const questions = await this.select(`SELECT q.id,q.position,q.prompt,q.points,qo.id AS option_id,qo.position AS option_position,qo.label${admin ? ',qo.is_correct' : ''} FROM questions q JOIN question_options qo ON qo.school_id=q.school_id AND qo.question_id=q.id WHERE q.school_id=$school AND q.exam_id=$exam ORDER BY q.position,qo.position`, { school, exam });
    return { ...exams[0], questions };
  }

  async updateDraft(school: string, exam: string, value: z.infer<typeof createExamSchema>) {
    return this.db.transaction(async (tx) => {
      const existing = await this.query<{ id: string }>(`SELECT e.id FROM exams e WHERE e.school_id=$school AND e.id=$exam AND e.status='draft' AND NOT EXISTS(SELECT 1 FROM exam_attempts a WHERE a.school_id=e.school_id AND a.exam_id=e.id) FOR UPDATE`, { bind: { school, exam }, type: QueryTypes.SELECT, transaction: tx });
      if (!existing[0]) throw new Error('EXAM_NOT_EDITABLE');
      const target = await this.query<{ cs: string; term: string }>(`SELECT cs.id AS cs,t.id AS term FROM class_subjects cs JOIN classes c ON c.school_id=cs.school_id AND c.id=cs.class_id JOIN subjects s ON s.school_id=cs.school_id AND s.id=cs.subject_id JOIN academic_years y ON y.school_id=cs.school_id AND y.id=cs.academic_year_id AND y.status='active' JOIN terms t ON t.school_id=y.school_id AND t.academic_year_id=y.id AND t.status='active' WHERE cs.school_id=$school AND lower(c.name)=lower($class) AND (($subject::text IS NOT NULL AND lower(s.name)=lower($subject)) OR ($subject::text IS NULL AND (lower($title)=lower(s.name) OR lower($title) LIKE lower(s.name)||' — %' OR lower($title) LIKE lower(s.name)||' - %'))) ORDER BY length(s.name) DESC LIMIT 1 FOR UPDATE OF cs`, { bind: { school, class: value.className, subject: value.subject ?? null, title: value.title }, type: QueryTypes.SELECT, transaction: tx });
      if (!target[0]) throw new Error('CLASS_SUBJECT_NOT_FOUND');
      await this.query(`UPDATE exams SET title=$title,class_subject_id=$cs,term_id=$term,updated_at=now() WHERE school_id=$school AND id=$exam`, { bind: { school, exam, title: value.title, cs: target[0].cs, term: target[0].term }, transaction: tx });
      await this.query(`DELETE FROM questions WHERE school_id=$school AND exam_id=$exam`, { bind: { school, exam }, transaction: tx });
      for (let i=0;i<value.questions.length;i++) { const q=value.questions[i]!; const qid=randomUUID(); await this.query(`INSERT INTO questions(id,school_id,exam_id,position,prompt,points) VALUES($id,$school,$exam,$position,$prompt,1)`,{bind:{id:qid,school,exam,position:i+1,prompt:q.prompt},transaction:tx}); for(let j=0;j<4;j++) await this.query(`INSERT INTO question_options(id,school_id,question_id,position,label,is_correct) VALUES($id,$school,$question,$position,$label,$correct)`,{bind:{id:randomUUID(),school,question:qid,position:j+1,label:q.options[j],correct:j===q.correctOptionIndex},transaction:tx}); }
      return { id: exam, updated: true };
    });
  }

  async publish(school: string, exam: string, startsAt: string | null, endsAt: string | null) {
    return this.db.transaction(async (tx) => {
      const complete = await this.query<{ id: string }>(`SELECT e.id FROM exams e WHERE e.school_id=$school AND e.id=$exam AND e.status='draft' AND EXISTS(SELECT 1 FROM questions q WHERE q.school_id=e.school_id AND q.exam_id=e.id) AND NOT EXISTS(SELECT 1 FROM questions q WHERE q.school_id=e.school_id AND q.exam_id=e.id AND ((SELECT count(*) FROM question_options qo WHERE qo.school_id=q.school_id AND qo.question_id=q.id)<>4 OR (SELECT count(*) FROM question_options qo WHERE qo.school_id=q.school_id AND qo.question_id=q.id AND qo.is_correct)<>1)) FOR UPDATE`, { bind: { school, exam }, type: QueryTypes.SELECT, transaction: tx });
      if (!complete[0]) throw new Error('EXAM_NOT_PUBLISHABLE');
      const now = await this.query<{ now: Date }>(`SELECT clock_timestamp() AS now`, { bind: {}, type: QueryTypes.SELECT, transaction: tx });
      if (startsAt && Date.parse(endsAt!) <= now[0]!.now.getTime()) throw new Error('INVALID_SCHEDULE');
      const updated = await this.query<{ status: 'open' | 'scheduled' }>(`UPDATE exams SET starts_at=$starts,ends_at=$ends,status=CASE WHEN $starts::timestamptz IS NOT NULL AND $starts::timestamptz>clock_timestamp() THEN 'scheduled'::exam_status ELSE 'open'::exam_status END,updated_at=now() WHERE school_id=$school AND id=$exam RETURNING status`, { bind: { school, exam, starts: startsAt, ends: endsAt }, type: QueryTypes.SELECT, transaction: tx });
      return { id: exam, status: updated[0]!.status };
    });
  }

  async close(school: string, exam: string) {
    return this.db.transaction(async (tx) => {
      const row = await this.query<{ id: string }>(`UPDATE exams SET status='closed',updated_at=now() WHERE school_id=$school AND id=$exam AND status IN('scheduled','open') RETURNING id`, { bind: { school, exam }, type: QueryTypes.SELECT, transaction: tx });
      if (!row[0]) throw new Error('EXAM_NOT_CLOSABLE');
      await this.gradeAttempts(school, exam, tx);
      return { id: exam, status: 'closed' };
    });
  }

  async release(school: string, exam: string) {
    return this.db.transaction(async (tx) => {
      const exams = await this.query<{ id: string }>(`UPDATE exams SET status='published',updated_at=now() WHERE school_id=$school AND id=$exam AND status='closed' RETURNING id`, { bind: { school, exam }, type: QueryTypes.SELECT, transaction: tx });
      if (!exams[0]) throw new Error('EXAM_NOT_RELEASABLE');
      await this.gradeAttempts(school, exam, tx);
      await this.query(`UPDATE exam_attempts SET published_at=clock_timestamp(),updated_at=now() WHERE school_id=$school AND exam_id=$exam AND status='scored'`, { bind: { school, exam }, transaction: tx });
      return { id: exam, status: 'published' };
    });
  }

  listAttempts(school: string, exam: string) {
    return this.select(`SELECT a.id,a.student_id,st.admission_number,concat_ws(' ',st.first_name,st.last_name) AS student,a.status,a.started_at,a.submitted_at,a.score,a.published_at FROM exam_attempts a JOIN exams e ON e.school_id=a.school_id AND e.id=a.exam_id JOIN students st ON st.school_id=a.school_id AND st.id=a.student_id WHERE e.school_id=$school AND e.id=$exam ORDER BY a.started_at DESC`, { school, exam });
  }

  async adminAttempt(school: string, exam: string, attempt: string) {
    const rows = await this.select(`SELECT a.id,a.student_id,concat_ws(' ',st.first_name,st.last_name) AS student,a.status,a.started_at,a.deadline_at,a.submitted_at,a.score,a.published_at FROM exam_attempts a JOIN students st ON st.school_id=a.school_id AND st.id=a.student_id WHERE a.school_id=$school AND a.exam_id=$exam AND a.id=$attempt`, { school, exam, attempt });
    if (!rows[0]) return null;
    const answers = await this.select(`SELECT q.id AS question_id,q.prompt,qo.label AS selected_option,correct.label AS correct_option,ans.awarded_score,q.points FROM answers ans JOIN questions q ON q.school_id=ans.school_id AND q.exam_id=ans.exam_id AND q.id=ans.question_id LEFT JOIN question_options qo ON qo.school_id=ans.school_id AND qo.question_id=q.id AND qo.id=ans.selected_option_id LEFT JOIN question_options correct ON correct.school_id=q.school_id AND correct.question_id=q.id AND correct.is_correct WHERE ans.school_id=$school AND ans.exam_attempt_id=$attempt ORDER BY q.position`, { school, attempt });
    return { ...rows[0], answers };
  }

  listAvailable(school: string, student: string) {
    return this.select(`SELECT e.id,e.title,e.duration_minutes,e.starts_at,e.ends_at,su.name AS subject,count(q.id) AS questions,COALESCE(active.id,NULL) AS active_attempt_id FROM students st JOIN enrollments en ON en.school_id=st.school_id AND en.student_id=st.id AND en.status='active' JOIN academic_years ay ON ay.school_id=en.school_id AND ay.id=en.academic_year_id AND ay.status='active' JOIN class_subjects cs ON cs.school_id=en.school_id AND cs.class_id=en.class_id AND cs.academic_year_id=ay.id JOIN exams e ON e.school_id=cs.school_id AND e.class_subject_id=cs.id AND e.term_id IN(SELECT t.id FROM terms t WHERE t.school_id=ay.school_id AND t.academic_year_id=ay.id AND t.status='active') JOIN subjects su ON su.school_id=cs.school_id AND su.id=cs.subject_id LEFT JOIN questions q ON q.school_id=e.school_id AND q.exam_id=e.id LEFT JOIN LATERAL(SELECT a.id FROM exam_attempts a WHERE a.school_id=e.school_id AND a.exam_id=e.id AND a.student_id=st.id AND a.status='in_progress') active ON true WHERE st.school_id=$school AND e.school_id=$school AND st.id=$student AND en.student_id=$student AND st.status='active' AND e.status IN('open','scheduled') AND (e.starts_at IS NULL OR e.starts_at<=clock_timestamp()) AND (e.ends_at IS NULL OR e.ends_at>clock_timestamp()) GROUP BY e.id,su.name,active.id ORDER BY e.title`, { school, student });
  }

  async start(school: string, student: string, exam: string) {
    return this.db.transaction(async (tx) => {
      const rows = await this.query<{ id:string; duration_minutes:number; ends_at:Date|null }>(`SELECT e.id,e.duration_minutes,e.ends_at FROM exams e JOIN class_subjects cs ON cs.school_id=e.school_id AND cs.id=e.class_subject_id JOIN enrollments en ON en.school_id=cs.school_id AND en.class_id=cs.class_id AND en.academic_year_id=cs.academic_year_id AND en.student_id=$student AND en.status='active' JOIN academic_years ay ON ay.school_id=en.school_id AND ay.id=en.academic_year_id AND ay.status='active' JOIN terms t ON t.school_id=e.school_id AND t.id=e.term_id AND t.academic_year_id=ay.id AND t.status='active' JOIN students st ON st.school_id=en.school_id AND st.id=en.student_id AND st.status='active' WHERE e.school_id=$school AND e.id=$exam AND e.status IN('open','scheduled') AND (e.starts_at IS NULL OR e.starts_at<=clock_timestamp()) AND (e.ends_at IS NULL OR e.ends_at>clock_timestamp()) FOR UPDATE OF e`, { bind: { school, student, exam }, type: QueryTypes.SELECT, transaction: tx });
      if (!rows[0]) throw new Error('EXAM_UNAVAILABLE');
      await this.expireForStudent(school, student, tx);
      const active = await this.query<{id:string}>(`SELECT id FROM exam_attempts WHERE school_id=$school AND exam_id=$exam AND student_id=$student AND status='in_progress' FOR UPDATE`,{bind:{school,exam,student},type:QueryTypes.SELECT,transaction:tx});
      if (active[0]) return this.attemptPayload(school,active[0].id,student,tx);
      const now = await this.query<{now:Date}>(`SELECT clock_timestamp() AS now`,{bind:{},type:QueryTypes.SELECT,transaction:tx});
      const started = now[0]!.now; const deadline = new Date(Math.min(started.getTime()+Number(rows[0].duration_minutes)*60000, rows[0].ends_at?.getTime() ?? Number.MAX_SAFE_INTEGER)); const id=randomUUID();
      await this.query(`INSERT INTO exam_attempts(id,school_id,exam_id,student_id,started_at,deadline_at,status) VALUES($id,$school,$exam,$student,$started,$deadline,'in_progress')`,{bind:{id,school,exam,student,started,deadline},transaction:tx});
      return this.attemptPayload(school,id,student,tx);
    });
  }

  async resume(school:string,student:string,attempt:string) { return this.db.transaction(async(tx)=>{ await this.expireAttempt(school,student,attempt,tx); return this.attemptPayload(school,attempt,student,tx); }); }
  private async attemptPayload(school:string,attempt:string,student:string,tx:Transaction) {
    const rows=await this.query(`SELECT a.id,a.exam_id,a.status,a.started_at,a.deadline_at,greatest(0,floor(extract(epoch FROM (a.deadline_at-clock_timestamp())))::int) AS remaining_seconds,e.title,e.duration_minutes FROM exam_attempts a JOIN exams e ON e.school_id=a.school_id AND e.id=a.exam_id WHERE a.school_id=$school AND a.student_id=$student AND a.id=$attempt`,{bind:{school,student,attempt},type:QueryTypes.SELECT,transaction:tx});
    if(!rows[0])throw new Error('ATTEMPT_NOT_FOUND');
    const questions=await this.query(`SELECT q.id,q.position,q.prompt,qo.id AS option_id,qo.position AS option_position,qo.label,ans.selected_option_id FROM questions q JOIN question_options qo ON qo.school_id=q.school_id AND qo.question_id=q.id LEFT JOIN answers ans ON ans.school_id=q.school_id AND ans.question_id=q.id AND ans.exam_attempt_id=$attempt WHERE q.school_id=$school AND q.exam_id=(SELECT exam_id FROM exam_attempts WHERE school_id=$school AND id=$attempt) ORDER BY q.position,qo.position`,{bind:{school,attempt},type:QueryTypes.SELECT,transaction:tx});
    return { ...rows[0], questions };
  }

  async saveAnswer(school:string,student:string,attempt:string,value:{questionId:string;optionId:string}) { return this.db.transaction(async(tx)=>{ const state=await this.expireAttempt(school,student,attempt,tx); if(!state)throw new Error('ATTEMPT_NOT_FOUND'); if(state.status!=='in_progress')throw new Error('ATTEMPT_CLOSED'); const valid=await this.query<{id:string}>(`SELECT q.id FROM exam_attempts a JOIN questions q ON q.school_id=a.school_id AND q.exam_id=a.exam_id JOIN question_options o ON o.school_id=q.school_id AND o.question_id=q.id WHERE a.school_id=$school AND a.student_id=$student AND a.id=$attempt AND q.id=$question AND o.id=$option AND a.deadline_at>clock_timestamp()`,{bind:{school,student,attempt,question:value.questionId,option:value.optionId},type:QueryTypes.SELECT,transaction:tx}); if(!valid[0])throw new Error('INVALID_ANSWER'); await this.query(`INSERT INTO answers(id,school_id,exam_id,exam_attempt_id,question_id,selected_option_id) SELECT $id,a.school_id,a.exam_id,a.id,$question,$option FROM exam_attempts a WHERE a.school_id=$school AND a.id=$attempt ON CONFLICT(school_id,exam_attempt_id,question_id) DO UPDATE SET selected_option_id=EXCLUDED.selected_option_id,updated_at=now()`,{bind:{id:randomUUID(),school,attempt,question:value.questionId,option:value.optionId},transaction:tx}); return {saved:true}; }); }

  async submit(school:string,student:string,attempt:string) { return this.db.transaction(async(tx)=>{ const state=await this.expireAttempt(school,student,attempt,tx); if(!state)throw new Error('ATTEMPT_NOT_FOUND'); if(state.status==='in_progress')await this.gradeAttempt(school,attempt,tx); const result=await this.query(`SELECT id,status,submitted_at,CASE WHEN published_at IS NOT NULL THEN score ELSE NULL END AS score,published_at IS NOT NULL AS released FROM exam_attempts WHERE school_id=$school AND student_id=$student AND id=$attempt`,{bind:{school,student,attempt},type:QueryTypes.SELECT,transaction:tx}); return result[0]; }); }

  async studentResult(school:string,student:string,attempt:string) { const rows=await this.select(`SELECT a.id,a.exam_id,e.title,a.status,a.submitted_at,a.score AS score,true AS released,(SELECT sum(q.points) FROM questions q WHERE q.school_id=e.school_id AND q.exam_id=e.id) AS maximum_score FROM exam_attempts a JOIN exams e ON e.school_id=a.school_id AND e.id=a.exam_id WHERE a.school_id=$school AND a.student_id=$student AND a.id=$attempt AND a.status IN('scored','submitted') AND a.published_at IS NOT NULL`,{school,student,attempt}); return rows[0]??null; }

  private async expireForStudent(school:string,student:string,tx:Transaction) { const rows=await this.query<{id:string}>(`SELECT id FROM exam_attempts WHERE school_id=$school AND student_id=$student AND status='in_progress' AND deadline_at<=clock_timestamp() FOR UPDATE`,{bind:{school,student},type:QueryTypes.SELECT,transaction:tx}); for(const row of rows)await this.gradeAttempt(school,row.id,tx); }
  private async expireAttempt(school:string,student:string,attempt:string,tx:Transaction) { const rows=await this.query<{status:string;exam_id:string;expired:boolean}>(`SELECT status,exam_id,deadline_at<=clock_timestamp() AS expired FROM exam_attempts WHERE school_id=$school AND student_id=$student AND id=$attempt FOR UPDATE`,{bind:{school,student,attempt},type:QueryTypes.SELECT,transaction:tx}); if(!rows[0])return null; if(rows[0].status==='in_progress'&&rows[0].expired)await this.gradeAttempt(school,attempt,tx); return rows[0]; }
  private async gradeAttempt(school:string,attempt:string,tx:Transaction) { await this.query(`UPDATE answers an SET awarded_score=CASE WHEN EXISTS(SELECT 1 FROM question_options o WHERE o.school_id=an.school_id AND o.question_id=an.question_id AND o.id=an.selected_option_id AND o.is_correct) THEN q.points ELSE 0 END,updated_at=now() FROM questions q WHERE an.school_id=$school AND an.exam_attempt_id=$attempt AND q.school_id=an.school_id AND q.exam_id=an.exam_id AND q.id=an.question_id`,{bind:{school,attempt},transaction:tx}); await this.query(`UPDATE exam_attempts a SET status='scored',submitted_at=LEAST(clock_timestamp(),a.deadline_at),score=COALESCE((SELECT sum(an.awarded_score) FROM answers an WHERE an.school_id=a.school_id AND an.exam_attempt_id=a.id),0),updated_at=now() WHERE a.school_id=$school AND a.id=$attempt AND a.status='in_progress'`,{bind:{school,attempt},transaction:tx}); }
  private async gradeAttempts(school:string,exam:string,tx:Transaction) { const ids=await this.query<{id:string}>(`SELECT id FROM exam_attempts WHERE school_id=$school AND exam_id=$exam AND status='in_progress' FOR UPDATE`,{bind:{school,exam},type:QueryTypes.SELECT,transaction:tx}); for(const a of ids)await this.gradeAttempt(school,a.id,tx); }
  async expireDueAttempts(limit=100) { return this.db.transaction(async(tx)=>{ const rows=await this.query<{id:string}>(`SELECT id FROM exam_attempts WHERE status='in_progress' AND deadline_at<=clock_timestamp() ORDER BY deadline_at FOR UPDATE SKIP LOCKED LIMIT $limit`,{bind:{limit},type:QueryTypes.SELECT,transaction:tx}); for(const row of rows)await this.gradeAttemptForDue(row.id,tx); return rows.length; }); }
  private async gradeAttemptForDue(attempt:string,tx:Transaction) { const rows=await this.query<{school_id:string}>(`SELECT school_id FROM exam_attempts WHERE id=$attempt`,{bind:{attempt},type:QueryTypes.SELECT,transaction:tx}); if(rows[0])await this.gradeAttempt(rows[0].school_id,attempt,tx); }
}
