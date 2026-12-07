import assert from 'node:assert/strict';
import test from 'node:test';
import type { Transaction } from 'sequelize';
import type { PortalDatabase, PortalQueryOptions } from '../portals/repository.js';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const { CbtRepository } = await import('../portals/cbt-repository.js');

class FakeDatabase implements PortalDatabase {
  calls: { sql: string; options: PortalQueryOptions }[] = [];
  failOn: string | null = null;
  responder: (sql: string) => unknown[] = () => [];
  async query<T>(sql: string, options: PortalQueryOptions): Promise<T[]> {
    this.calls.push({ sql, options });
    if (this.failOn && sql.includes(this.failOn)) throw new Error('database failure');
    return this.responder(sql) as T[];
  }
  async transaction<T>(callback: (transaction: Transaction) => Promise<T>): Promise<T> { return callback({} as Transaction); }
}

test('student available-exam query is scoped to active school enrollment and never selects answer keys', async () => {
  const db = new FakeDatabase();
  await new CbtRepository(db).listAvailable('school-a', 'student-a');
  const { sql, options } = db.calls[0]!;
  assert.match(sql, /st\.school_id=\$school/);
  assert.match(sql, /en\.student_id=\$student/);
  assert.match(sql, /en\.status='active'/);
  assert.match(sql, /ay\.status='active'/);
  assert.match(sql, /e\.status IN\('open','scheduled'\)/);
  assert.doesNotMatch(sql, /is_correct|awarded_score|password_hash/);
  assert.deepEqual(options.bind, { school: 'school-a', student: 'student-a' });
});

test('student-safe exam details omit the correct-answer column', async () => {
  const db = new FakeDatabase();
  db.responder = (sql) => sql.includes('FROM exams e') ? [{ id: 'exam-a' }] : [];
  await new CbtRepository(db).detail('school-a', 'exam-a', false);
  const questionSql = db.calls.find((call) => call.sql.includes('FROM questions q'))!.sql;
  assert.doesNotMatch(questionSql, /is_correct/);
  assert.match(questionSql, /school_id=\$school/);
});

test('answer updates are transactional, attempt-owned and idempotent by question', async () => {
  const db = new FakeDatabase();
  db.responder = (sql) => sql.includes('SELECT status,exam_id,deadline_at') ? [{ status: 'in_progress', expired: false }] : sql.includes('SELECT q.id FROM exam_attempts') ? [{ id: 'q' }] : [];
  const repository = new CbtRepository(db);
  await repository.saveAnswer('s', 'st', 'a', { questionId: 'q', optionId: 'o' });
  await repository.saveAnswer('s', 'st', 'a', { questionId: 'q', optionId: 'o' });
  const writes = db.calls.filter(({ sql }) => sql.includes('INSERT INTO answers'));
  assert.equal(writes.length, 2);
  assert.ok(writes.every(({ sql }) => /ON CONFLICT\(school_id,exam_attempt_id,question_id\) DO UPDATE/.test(sql)));
  assert.ok(writes.every(({ options }) => !('score' in options.bind) && !('is_correct' in options.bind)));
  assert.ok(writes.every(({ options }) => options.transaction !== undefined));
});

test('failed transactional CBT writes reject to the caller', async () => {
  const db = new FakeDatabase();
  db.failOn = 'INSERT INTO exams';
  db.responder = () => [{ cs: 'cs-a', term: 'term-a' }];
  const repo = new CbtRepository(db);
  await assert.rejects(repo.create('s', { title: 'Test', className: 'JSS 2A', subject: 'Maths', questions: [{ prompt: '2+2?', options: ['1','2','3','4'], correctOptionIndex: 3 }] }), /database failure/);
});

test('admin exam mutations return response data for API envelopes', async () => {
  const updateDb = new FakeDatabase();
  updateDb.responder = (sql) => sql.includes('SELECT e.id FROM exams') ? [{ id: 'exam-a' }]
    : sql.includes('SELECT cs.id AS cs,t.id AS term') ? [{ cs: 'class-subject-a', term: 'term-a' }] : [];
  const input = { title: 'Mathematics First Term', className: 'JSS 2A', subject: 'Mathematics', questions: [{ prompt: '2+2?', options: ['1','2','3','4'], correctOptionIndex: 3 }] };
  assert.deepEqual(await new CbtRepository(updateDb).updateDraft('school-a', 'exam-a', input), { id: 'exam-a', updated: true });

  const publishDb = new FakeDatabase();
  publishDb.responder = (sql) => sql.includes("status='draft' AND EXISTS") ? [{ id: 'exam-a' }]
    : sql.includes('SELECT clock_timestamp()') ? [{ now: new Date(Date.now() - 1000) }]
      : sql.includes('UPDATE exams SET starts_at=') ? [{ status: 'open' }] : [];
  assert.deepEqual(await new CbtRepository(publishDb).publish('school-a', 'exam-a', null, null), { id: 'exam-a', status: 'open' });

  const closeDb = new FakeDatabase();
  closeDb.responder = (sql) => sql.includes("SET status='closed'") ? [{ id: 'exam-a' }] : [];
  assert.deepEqual(await new CbtRepository(closeDb).close('school-a', 'exam-a'), { id: 'exam-a', status: 'closed' });

  const releaseDb = new FakeDatabase();
  releaseDb.responder = (sql) => sql.includes("SET status='published'") ? [{ id: 'exam-a' }] : [];
  assert.deepEqual(await new CbtRepository(releaseDb).release('school-a', 'exam-a'), { id: 'exam-a', status: 'published' });
});

test('submission of an already-scored attempt is idempotent and does not regrade', async () => {
  const db = new FakeDatabase();
  db.responder = (sql) => sql.includes('SELECT status,exam_id,deadline_at') ? [{ status: 'scored', expired: false }] : sql.includes('SELECT id,status,submitted_at') ? [{ id: 'a', status: 'scored' }] : [];
  await new CbtRepository(db).submit('s', 'st', 'a');
  assert.equal(db.calls.some(({ sql }) => sql.includes('UPDATE answers an SET awarded_score')), false);
  assert.equal(db.calls.some(({ sql }) => sql.includes("SET status='scored'")), false);
});

test('published result query is strictly owner scoped and requires release', async () => {
  const db = new FakeDatabase();
  await new CbtRepository(db).studentResult('s','student-a','attempt-a');
  const { sql, options } = db.calls[0]!;
  assert.match(sql, /a\.student_id=\$student/);
  assert.match(sql, /a\.published_at IS NOT NULL/);
  assert.deepEqual(options.bind, { school: 's', student: 'student-a', attempt: 'attempt-a' });
});

test('start rejects exams outside the active enrolled class and publication window', async () => {
  const db = new FakeDatabase();
  const repo = new CbtRepository(db);
  await assert.rejects(repo.start('school-a','student-a','exam-a'), /EXAM_UNAVAILABLE/);
  const { sql, options } = db.calls[0]!;
  assert.match(sql, /e\.school_id=\$school/);
  assert.match(sql, /en\.student_id=\$student/);
  assert.match(sql, /en\.class_id=cs\.class_id/);
  assert.match(sql, /en\.academic_year_id=cs\.academic_year_id/);
  assert.match(sql, /e\.status IN\('open','scheduled'\)/);
  assert.match(sql, /e\.starts_at<=clock_timestamp\(\)/);
  assert.match(sql, /e\.ends_at>clock_timestamp\(\)/);
  assert.match(sql, /FOR UPDATE OF e/);
  assert.equal(options.bind.school,'school-a');
  assert.equal(db.calls.some((call)=>call.sql.includes('INSERT INTO exam_attempts')),false);
});

test('saving an answer rejects another student’s attempt and checks server deadline', async () => {
  const db = new FakeDatabase();
  db.responder = (sql) => sql.includes('SELECT status,exam_id,deadline_at') ? [] : [];
  await assert.rejects(new CbtRepository(db).saveAnswer('school-a','student-a','owned-by-other',{questionId:'q',optionId:'o'}), /ATTEMPT_NOT_FOUND/);
  assert.match(db.calls[0]!.sql,/school_id=\$school AND student_id=\$student AND id=\$attempt/);
  assert.equal(db.calls.some(({sql})=>sql.includes('INSERT INTO answers')),false);
  const allowedWrite = new FakeDatabase();
  allowedWrite.responder = (sql) => sql.includes('SELECT status,exam_id,deadline_at') ? [{status:'in_progress',expired:false}] : sql.includes('SELECT q.id FROM exam_attempts') ? [{id:'q'}] : [];
  await new CbtRepository(allowedWrite).saveAnswer('school-a','student-a','attempt-a',{questionId:'q',optionId:'o'});
  assert.match(allowedWrite.calls.find(({sql})=>sql.includes('SELECT q.id FROM exam_attempts'))!.sql,/a\.deadline_at>clock_timestamp\(\)/);
});

test('migration protects concurrent duplicate active attempts and paired schedule fields', async () => {
  const sql = await readFile(resolve(process.cwd(),'migrations','003_cbt_active_attempts.sql'),'utf8');
  assert.match(sql,/UNIQUE INDEX exam_attempts_one_active_per_student/);
  assert.match(sql,/WHERE status = 'in_progress'/);
  assert.match(sql,/exams_schedule_boundaries_pair_check/);
});
