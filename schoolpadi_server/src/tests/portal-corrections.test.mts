import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';
import { QueryTypes, type Transaction } from 'sequelize';
import { attendanceRate, groupPublishedResults, studentFeeStatus } from '../portals/calculations.js';
import { assertNamedBinds, PortalRepository, type PortalDatabase, type PortalQueryOptions } from '../portals/repository.js';
import { createExamSchema } from '../portals/schemas.js';

class FakeDatabase implements PortalDatabase {
  calls: Array<{ sql: string; options: { bind: Record<string, unknown>; type?: QueryTypes; transaction?: Transaction } }> = [];
  transactionStarted = false;
  transactionRolledBack = false;
  failQuestionOptionInsert = false;
  missingAcademicContext = false;
  private readonly tx = { id: 'fake-transaction' } as unknown as Transaction;

  async query<T>(sql: string, options: { bind: Record<string, unknown>; type?: QueryTypes; transaction?: Transaction }): Promise<T[]> {
    assertNamedBinds(sql, options.bind);
    this.calls.push({ sql, options });
    if (sql.includes('SELECT cs.id AS class_subject_id')) return [{ class_subject_id: 'cs-id', term_id: 'term-id' }] as T[];
    if (sql.includes('SELECT t.id,t.academic_year_id FROM terms')) return this.missingAcademicContext ? [] : [{ id: 'term-id', academic_year_id: 'year-id' }] as T[];
    if (sql.includes('SELECT starts_on,ends_on,status FROM academic_years')) return [{ starts_on: '2026-08-01', ends_on: '2027-07-31', status: 'planned' }] as T[];
    if (sql.includes('SELECT starts_on,ends_on FROM academic_years')) return [{ starts_on: '2026-08-01', ends_on: '2027-07-31' }] as T[];
    if (sql.includes('SELECT id,status FROM academic_years')) return [{ id: 'year-id', status: 'planned' }] as T[];
    if (sql.includes('SELECT id,status FROM terms')) return [{ id: 'term-id', status: 'planned' }] as T[];
    if (sql.includes('SELECT c.id AS class_id FROM classes')) return [{ class_id: 'class-id' }] as T[];
    if (sql.includes('SELECT c.id FROM classes c JOIN academic_years')) return [{ id: 'class-id' }] as T[];
    if (sql.includes('SELECT sf.id FROM staff sf JOIN classes c')) return [{ id: 'staff-id' }] as T[];
    if (sql.includes('SELECT cs.id FROM class_subjects cs JOIN subjects')) return [{ id: 'class-subject-id' }] as T[];
    if (sql.includes('SELECT sf.id FROM staff sf JOIN academic_years ay')) return [{ id: 'staff-id' }] as T[];
    if (sql.includes('SELECT id FROM class_teachers WHERE')) return [{ id: 'assignment-id' }] as T[];
    if (sql.includes('SELECT id FROM academic_years')) return [{ id: 'year-id' }] as T[];
    if (sql.includes('INSERT INTO classes')) return [{ id: options.bind.id, name: options.bind.name, active: true }] as T[];
    if (sql.includes('INSERT INTO academic_years')) return [{ id: options.bind.id, name: options.bind.name, starts_on: options.bind.startsOn, ends_on: options.bind.endsOn, status: 'planned' }] as T[];
    if (sql.includes('INSERT INTO terms')) return [{ id: options.bind.id, academic_year_id: options.bind.year, name: options.bind.name, sequence: options.bind.sequence, starts_on: options.bind.startsOn, ends_on: options.bind.endsOn, status: 'planned' }] as T[];
    if (sql.includes('INSERT INTO subjects')) return [{ id: options.bind.id, name: options.bind.name, active: true }] as T[];
    if (sql.includes('INSERT INTO class_subjects')) return [{ id: options.bind.id, class_id: options.bind.class, subject_id: options.bind.subject, academic_year_id: options.bind.year }] as T[];
    if (sql.includes('INSERT INTO staff')) return [{ id: options.bind.id, name: options.bind.name, email: options.bind.email, phone: options.bind.phone, status: 'active' }] as T[];
    if (sql.includes('INSERT INTO class_teachers')) return [{ id: options.bind.id, staff_id: options.bind.staff, class_id: options.bind.class, class_subject_id: options.bind.classSubject, academic_year_id: options.bind.year, is_primary: false }] as T[];
    if (sql.includes('UPDATE staff SET')) return [{ id: options.bind.staff, name: options.bind.name, email: options.bind.email, phone: options.bind.phone, status: options.bind.status }] as T[];
    if (sql.includes('UPDATE class_teachers SET')) return [{ id: options.bind.assignment, staff_id: options.bind.staff, class_id: options.bind.class, class_subject_id: options.bind.classSubject, academic_year_id: options.bind.year, is_primary: false }] as T[];
    if (sql.startsWith('DELETE FROM class_teachers')) return [{ id: options.bind.assignment }] as T[];
    if (sql.includes('SELECT id FROM students')) return [{ id: 'student-id' }] as T[];
    if (this.failQuestionOptionInsert && sql.includes('INSERT INTO question_options')) throw new Error('simulated insert failure');
    return [];
  }

  async transaction<T>(callback: (transaction: Transaction) => Promise<T>): Promise<T> {
    this.transactionStarted = true;
    try { return await callback(this.tx); }
    catch (error) { this.transactionRolledBack = true; throw error; }
  }
}

class FakeFeeDatabase implements PortalDatabase {
  calls: Array<{sql:string;bind:Record<string,unknown>}> = [];
  invoices: string[] = [];
  lineFees = new Map<string,Set<string>>();
  invoiceStudents = new Map<string,string>();
  paymentInserts = 0;
  private readonly tx = {id:'fee-transaction'} as unknown as Transaction;
  async query<T>(sql:string,options:PortalQueryOptions):Promise<T[]> {
    assertNamedBinds(sql,options.bind); this.calls.push({sql,bind:options.bind});
    if (sql.includes('SELECT id,name,amount,currency FROM fee_items')) return [{id:'fee-id',name:'Tuition',amount:'100.00',currency:'NGN'}] as T[];
    if (sql.includes('SELECT DISTINCT il.fee_item_id')) return this.invoices.flatMap((invoice)=>this.invoiceStudents.get(invoice)===String(options.bind.student)?[...(this.lineFees.get(invoice)??[])]:[]).map((fee_item_id)=>({fee_item_id})) as T[];
    if (sql.includes('SELECT st.id FROM classes c')) return [{id:'student-id'}] as T[];
    if (sql.includes('SELECT id FROM academic_years')) return [{id:'year-id'}] as T[];
    if (sql.includes('SELECT id FROM terms')) return [{id:'term-id'}] as T[];
    if (sql.includes('SELECT id FROM fee_items WHERE')) return [{id:'fee-id'}] as T[];
    if (sql.includes('INSERT INTO fee_items')) return [{id:options.bind.id,academic_year_id:options.bind.year,term_id:options.bind.term,name:options.bind.name,amount:options.bind.amount,currency:options.bind.currency,active:true}] as T[];
    if (sql.includes('UPDATE fee_items SET')) return [{id:options.bind.feeItem,academic_year_id:options.bind.year,term_id:options.bind.term,name:options.bind.name,amount:options.bind.amount,currency:options.bind.currency,active:options.bind.active}] as T[];
    if (sql.startsWith('INSERT INTO invoices')) { this.invoices.push(String(options.bind.id)); this.invoiceStudents.set(String(options.bind.id),String(options.bind.student)); return [] as T[]; }
    if (sql.startsWith('INSERT INTO invoice_lines')) { const set=this.lineFees.get(String(options.bind.invoice))??new Set<string>();set.add(String(options.bind.feeItem));this.lineFees.set(String(options.bind.invoice),set);return [] as T[]; }
    if (sql.includes('SELECT i.id,i.student_id,i.currency,i.status')) return [{id:'invoice-id',student_id:'student-id',currency:'NGN',status:'issued',invoiced:'100.00',paid:'0.00'}] as T[];
    if (sql.includes('AS allowed')) { const cents=(value:unknown)=>{const [whole,fraction='']=String(value).split('.');return BigInt(whole!)*100n+BigInt(fraction.padEnd(2,'0'));};return [{allowed:cents(options.bind.amount)<=cents(options.bind.invoiced)-cents(options.bind.paid)}] as T[]; }
    if (sql.startsWith('INSERT INTO payments')) { this.paymentInserts++; return [{id:options.bind.id,student_id:options.bind.student,amount:options.bind.amount,currency:options.bind.currency,method:options.bind.method,status:'confirmed',provider_reference:options.bind.reference}] as T[]; }
    return [] as T[];
  }
  async transaction<T>(callback:(transaction:Transaction)=>Promise<T>):Promise<T>{return callback(this.tx);}
}

const examInput = createExamSchema.parse({
  title: 'Science Test', className: 'JSS 2A', subject: 'Basic Science',
  questions: [{ prompt: 'Question?', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 1 }],
});

test('fee statuses distinguish no invoice, paid, partial and outstanding', () => {
  assert.equal(studentFeeStatus(0, 0, 0), 'not_invoiced');
  assert.equal(studentFeeStatus(2, 100, 100), 'paid');
  assert.equal(studentFeeStatus(2, 100, 30), 'part_paid');
  assert.equal(studentFeeStatus(1, 100, 0), 'due');
  assert.equal(studentFeeStatus(1, 100, 110), 'paid');
  assert.equal(studentFeeStatus(1, '9007199254740993.10', '9007199254740993.09'), 'part_paid');
  assert.equal(studentFeeStatus(1, '0.30', '0.29'), 'part_paid');
});

test('fee item writes and invoice generation stay transactional, school scoped and skip duplicate student fee-period assignments', async () => {
  const database=new FakeFeeDatabase(), repository=new PortalRepository(database);
  const item=await repository.createFeeItem('school-id',{academicYearId:'year-id',termId:'term-id',name:'Tuition',amount:'100.00',currency:'NGN'});
  assert.equal(item.name,'Tuition');
  const updated=await repository.updateFeeItem('school-id','fee-id',{academicYearId:'year-id',termId:'term-id',name:'Tuition',amount:'100.00',currency:'NGN',active:false});
  assert.equal(updated?.active,false);
  const request={academicYearId:'year-id',termId:'term-id',classId:'class-id',studentIds:[],feeItemIds:['fee-id'],dueOn:null};
  const first=await repository.generateInvoices('school-id',request);
  assert.deepEqual(first,{invoicesCreated:1,studentsBilled:1,duplicateFeeAssignments:0});
  const repeated=await repository.generateInvoices('school-id',request);
  assert.deepEqual(repeated,{invoicesCreated:0,studentsBilled:0,duplicateFeeAssignments:1});
  assert.equal(database.invoices.length,1);
  await repository.adminInvoices('school-id','year-id');
  const invoiceRead=database.calls.find(({sql})=>sql.includes('FROM invoices i JOIN students st')&&sql.includes('AS items'));
  assert.equal(invoiceRead?.bind.school,'school-id');
  assert.equal(invoiceRead?.bind.year,'year-id');
  assert.ok(database.calls.filter(({sql})=>sql.startsWith('INSERT INTO fee_items')||sql.startsWith('INSERT INTO invoices')||sql.startsWith('INSERT INTO invoice_lines')).every(({bind})=>bind.school==='school-id'));
});

test('manual payment uses exact decimal balance checks and creates no payment on overpayment', async () => {
  const database=new FakeFeeDatabase(), repository=new PortalRepository(database);
  const payment=await repository.recordManualPayment('school-id','invoice-id',{amount:'40.25',method:'Cash',providerReference:'REF-1'});
  assert.ok(payment);
  assert.equal(payment.status,'confirmed');
  assert.equal(database.paymentInserts,1);
  assert.equal(database.calls.some(({sql})=>sql.includes('INSERT INTO payment_allocations')),true);
  assert.equal(database.calls.some(({sql,bind})=>sql.startsWith('INSERT INTO payments')&&sql.includes('clock_timestamp()')&&bind.reference==='REF-1'),true);
  await assert.rejects(repository.recordManualPayment('school-id','invoice-id',{amount:'100.01',method:'Cash',providerReference:'REF-2'}),/PAYMENT_EXCEEDS_BALANCE/);
  assert.equal(database.paymentInserts,1);
  assert.ok(database.calls.some(({sql})=>sql.includes('$amount::numeric<=GREATEST($invoiced::numeric-$paid::numeric,0)')));
});

test('attendance rate excludes excused records and uses only eligible marks', () => {
  assert.equal(attendanceRate(['present', 'late', 'absent', 'excused']), 66.7);
  assert.equal(attendanceRate(['excused']), 0);
  assert.equal(attendanceRate([]), 0);
});

test('subject result DTO sums CA and exam scores without inventing mixed grades', () => {
  const result = groupPublishedResults([
    { subject: 'Maths', component: 'ca', assessment: 'CA 1', maximum_score: 20, score: 16, grade: 'A' },
    { subject: 'Maths', component: 'exam', assessment: 'Exam', maximum_score: 80, score: 65, grade: 'B' },
  ]);
  assert.deepEqual(result[0], {
    subject: 'Maths', ca: 16, exam: 65, total: 81, grade: null,
    assessments: [
      { subject: 'Maths', component: 'ca', assessment: 'CA 1', maximum_score: 20, score: 16, grade: 'A' },
      { subject: 'Maths', component: 'exam', assessment: 'Exam', maximum_score: 80, score: 65, grade: 'B' },
    ],
  });
});

test('subject result totals remain null when a displayed component is missing or incomplete', () => {
  const missingComponent = groupPublishedResults([
    { subject: 'Maths', component: 'exam', assessment: 'Exam', maximum_score: 80, score: 65, grade: 'A' },
  ]);
  assert.equal(missingComponent[0]?.ca, null);
  assert.equal(missingComponent[0]?.total, null);
  const missingScore = groupPublishedResults([
    { subject: 'Maths', component: 'ca', assessment: 'CA 1', maximum_score: 20, score: null, grade: null },
    { subject: 'Maths', component: 'exam', assessment: 'Exam', maximum_score: 80, score: 65, grade: 'A' },
  ]);
  assert.equal(missingScore[0]?.ca, null);
  assert.equal(missingScore[0]?.total, null);
  assert.equal(missingScore[0]?.grade, null);
});

test('result publication requires complete roster scores and publishes atomically', async () => {
  const calls: Array<{ sql: string; options: { bind: Record<string, unknown>; type?: QueryTypes; transaction?: Transaction } }> = [];
  const tx = { id: 'results-tx' } as unknown as Transaction;
  const database: PortalDatabase = {
    async query<T>(sql: string, options: PortalQueryOptions): Promise<T[]> {
      calls.push({ sql, options });
      if (sql.includes('SELECT a.id,cs.class_id')) return [{ id: 'assessment-1', class_id: 'class-1', academic_year_id: 'year-1', maximum_score: '100' }] as T[];
      if (sql.includes('AS roster')) return [{ roster: '2', ready: '2' }] as T[];
      if (sql.includes('UPDATE results r')) return [{ id: 'result-1' }, { id: 'result-2' }] as T[];
      return [];
    },
    async transaction<T>(callback: (transaction: Transaction) => Promise<T>): Promise<T> { return callback(tx); },
  };
  const published = await new PortalRepository(database).publishResults('school-1','membership-1');
  assert.deepEqual(published,{publishedResults:2,publishedAssessments:1,alreadyPublished:false});
  assert.ok(calls.every(({options})=>options.transaction===tx));
  const select = calls.find(({sql})=>sql.includes('SELECT a.id,cs.class_id'))!.sql;
  assert.match(select,/a\.status='final'/);
  assert.match(select,/t\.status='active'/);
  const readiness = calls.find(({sql})=>sql.includes('AS roster'))!;
  assert.match(readiness.sql,/r\.score<=a\.maximum_score/);
  assert.match(readiness.sql,/en\.status='active'/);
  const update = calls.find(({sql})=>sql.includes('UPDATE results r'))!;
  assert.equal(update.options.bind.school,'school-1');
  assert.equal(update.options.bind.membership,'membership-1');
  assert.match(update.sql,/published_by_membership_id=\$membership/);
});

test('report card query is student-owned, tenant scoped and publishes only released assessment rows', async () => {
  const database = new FakeDatabase();
  database.query = async function<T>(sql: string, options: PortalQueryOptions): Promise<T[]> {
    assertNamedBinds(sql,options.bind);
    this.calls.push({sql,options});
    if(sql.includes('AS school_name')) return [{school_name:'School',school_code:'SCH',student_id:'student-1',admission_number:'ADM-1',student_name:'Ada Student',class_name:'JSS 2A',academic_year:'2026/27',term_name:'Second Term'}] as T[];
    if(sql.includes('AS subject')) return [{subject:'Maths',component:'ca',assessment:'CA',maximum_score:'20',score:'18',grade:'A'},{subject:'Maths',component:'exam',assessment:'Exam',maximum_score:'80',score:'70',grade:'A'}] as T[];
    return [];
  };
  const report = await new PortalRepository(database).studentReportCard('school-1','student-1');
  assert.equal(report?.school.name,'School');
  assert.equal(report?.student.admissionNumber,'ADM-1');
  assert.equal(report?.subjects[0]?.total,88);
  const context = database.calls.find(({sql})=>sql.includes('AS school_name'))!;
  assert.match(context.sql,/st\.school_id=\$school AND st\.id=\$student/);
  const results = database.calls.find(({sql})=>sql.includes('AS subject'))!;
  assert.match(results.sql,/r\.status='published'/);
  assert.doesNotMatch(results.sql,/is_correct|password_hash/);
  assert.ok(database.calls.every(({options})=>options.transaction));
});

test('named SQL bind assertion detects missing and unused values', () => {
  assert.doesNotThrow(() => assertNamedBinds('SELECT $school WHERE id=$id', { school: 's', id: 'x' }));
  assert.throws(() => assertNamedBinds('INSERT INTO exams VALUES($school,$cs)', { school: 's', class_subject_id: 'c' }), /missing: cs/);
  assert.throws(() => assertNamedBinds('SELECT $school', { school: 's', unused: 'x' }), /unused: unused/);
});

test('exam creation checks every SQL bind and stays inside one transaction', async () => {
  const database = new FakeDatabase();
  const created = await new PortalRepository(database).createExam('school-id', examInput);
  assert.equal(created.status, 'draft');
  assert.equal(database.transactionStarted, true);
  assert.equal(database.transactionRolledBack, false);
  assert.ok(database.calls.some(({ sql, options }) => sql.includes('INSERT INTO exams') && options.bind.cs === 'cs-id'));
  assert.ok(database.calls.every(({ options }) => options.transaction === (database.calls[0]?.options.transaction)));
});

test('exam creation propagates transactional failure for rollback', async () => {
  const database = new FakeDatabase();
  database.failQuestionOptionInsert = true;
  await assert.rejects(new PortalRepository(database).createExam('school-id', examInput), /simulated insert failure/);
  assert.equal(database.transactionStarted, true);
  assert.equal(database.transactionRolledBack, true);
});

test('settings writes bind only authenticated tenant/profile IDs and share transactions', async () => {
  const adminDatabase = new FakeDatabase();
  await new PortalRepository(adminDatabase).updateSettings('school-id', {
    name: 'School', email: 'admin@example.test', phone: '08000000000', address: 'Address', academicYearId: 'year-id', termId: 'term-id',
  });
  assert.ok(adminDatabase.calls.every(({ options }) => options.transaction && options.bind.school === 'school-id'));
  assert.equal(adminDatabase.calls.some(({ sql }) => sql.includes('UPDATE schools')), true);
  assert.equal(adminDatabase.calls.some(({ sql }) => sql.includes('UPDATE academic_years SET name=')), false);
  const selection = adminDatabase.calls.find(({ sql }) => sql.includes('SELECT t.id,t.academic_year_id FROM terms'))!;
  assert.match(selection.sql, /t\.school_id=\$school/);
  assert.match(selection.sql, /ay\.id=\$year AND t\.id=\$term/);
  assert.deepEqual(selection.options.bind, { school: 'school-id', year: 'year-id', term: 'term-id' });

  const profileOnly = new FakeDatabase();
  await new PortalRepository(profileOnly).updateSettings('school-id', { name: 'School', email: null, phone: null, address: null });
  assert.equal(profileOnly.calls.some(({ sql }) => sql.includes('UPDATE schools')), true);
  assert.equal(profileOnly.calls.some(({ sql }) => sql.includes('academic_years') || sql.includes('UPDATE terms')), false);

  const mismatchedContext = new FakeDatabase();
  mismatchedContext.missingAcademicContext = true;
  await assert.rejects(new PortalRepository(mismatchedContext).updateSettings('school-id', { name: 'School', email: null, phone: null, address: null, academicYearId: 'year-id', termId: 'term-id' }), /ACADEMIC_CONTEXT_INVALID/);
  assert.equal(mismatchedContext.calls.some(({ sql }) => sql.includes('UPDATE schools')), false);

  const studentDatabase = new FakeDatabase();
  await new PortalRepository(studentDatabase).updateStudentSettings('school-id', 'student-id', {
    fullName: 'Student Example', parentEmail: null, parentPhone: null,
  });
  assert.ok(studentDatabase.calls.every(({ options }) => options.transaction && options.bind.school === 'school-id'));
  assert.ok(studentDatabase.calls.filter(({ sql }) => sql.includes('students') || sql.includes('student_guardians')).every(({ options }) => options.bind.student === 'student-id'));
});

test('settings reads include tenant academic years and terms with active context identifiers', async () => {
  const database = new FakeDatabase();
  await new PortalRepository(database).settings('school-id');
  assert.equal(database.calls.length, 4);
  assert.ok(database.calls.filter(({ sql }) => sql.startsWith('SELECT')).every(({ options }) => options.transaction && options.bind.school === 'school-id'));
  assert.match(database.calls[1]!.sql, /y\.id AS "academicYearId"/);
  assert.match(database.calls[2]!.sql, /FROM academic_years WHERE school_id=\$school/);
  assert.match(database.calls[3]!.sql, /FROM terms WHERE school_id=\$school/);
});

test('class creation inserts the authenticated tenant and relies on database uniqueness', async () => {
  const database = new FakeDatabase();
  const result = await new PortalRepository(database).createClass('school-id', 'JSS 1A');
  assert.deepEqual(result, { id: database.calls[0]!.options.bind.id, name: 'JSS 1A', active: true });
  assert.match(database.calls[0]!.sql, /INSERT INTO classes\(id,school_id,name\)/);
  assert.deepEqual(database.calls[0]!.options.bind, { id: result.id, school: 'school-id', name: 'JSS 1A' });
});

test('academic-period and subject writes are tenant-scoped and validate parent ranges transactionally', async () => {
  const database = new FakeDatabase();
  const repository = new PortalRepository(database);
  await repository.createAcademicYear('school-id', { name: '2026/2027', startsOn: '2026-08-01', endsOn: '2027-07-31' });
  const yearInsert = database.calls.find(({ sql }) => sql.includes('INSERT INTO academic_years'))!;
  assert.deepEqual(yearInsert.options.bind, { id: yearInsert.options.bind.id, school: 'school-id', name: '2026/2027', startsOn: '2026-08-01', endsOn: '2027-07-31' });
  await repository.updateAcademicYear('school-id', 'year-id', { name: '2026/2027', startsOn: '2026-08-01', endsOn: '2027-07-31', status: 'planned' });
  const yearUpdate = database.calls.find(({ sql }) => sql.includes('UPDATE academic_years SET name='))!;
  assert.equal(yearUpdate.options.transaction !== undefined, true);
  assert.equal(yearUpdate.options.bind.school, 'school-id');
  assert.match(database.calls.find(({ sql }) => sql.includes('starts_on<$startsOn OR ends_on>$endsOn'))!.sql, /starts_on<\$startsOn OR ends_on>\$endsOn/);

  await repository.createTerm('school-id', 'year-id', { name: 'First Term', sequence: 1, startsOn: '2026-09-01', endsOn: '2026-12-15' });
  const callsBeforeOutOfRangeTerm = database.calls.length;
  await assert.rejects(repository.createTerm('school-id', 'year-id', { name: 'Out of range', sequence: 2, startsOn: '2027-08-01', endsOn: '2027-08-10' }), /TERM_OUTSIDE_ACADEMIC_YEAR/);
  assert.equal(database.calls.slice(callsBeforeOutOfRangeTerm).some(({ sql }) => sql.includes('INSERT INTO terms')), false);
  await repository.updateTerm('school-id', 'year-id', 'term-id', { name: 'First Term', sequence: 1, startsOn: '2026-09-01', endsOn: '2026-12-15' });
  const termInsert = database.calls.find(({ sql }) => sql.includes('INSERT INTO terms'))!;
  assert.ok(termInsert.options.transaction);
  assert.equal(termInsert.options.bind.school, 'school-id');
  assert.match(database.calls.find(({ sql }) => sql.includes('SELECT starts_on,ends_on,status FROM academic_years'))!.sql, /FOR UPDATE/);

  await repository.createSubject('school-id', 'Mathematics');
  await repository.updateSubject('school-id', 'subject-id', { name: 'Mathematics', active: false });
  assert.ok(database.calls.filter(({ sql }) => sql.includes('subjects')).every(({ options }) => options.bind.school === 'school-id'));
});

test('class-subject assignments check same-school references, scope reads and use a transaction', async () => {
  const database = new FakeDatabase();
  const repository = new PortalRepository(database);
  await repository.classSubjectOptions('school-id', 'class-id', 'year-id');
  const assignment = await repository.assignClassSubject('school-id', 'class-id', { subjectId: 'subject-id', academicYearId: 'year-id' });
  await repository.removeClassSubject('school-id', 'class-id', 'assignment-id');
  const referenceCheck = database.calls.find(({ sql }) => sql.includes('SELECT c.id AS class_id'))!;
  assert.match(referenceCheck.sql, /c\.school_id=\$school/);
  assert.match(referenceCheck.sql, /s\.id=\$subject AND ay\.id=\$year/);
  const insert = database.calls.find(({ sql }) => sql.includes('INSERT INTO class_subjects'))!;
  assert.ok(insert.options.transaction);
  assert.equal(insert.options.bind.school, 'school-id');
  assert.equal(assignment.class_id, 'class-id');
  const deletes = database.calls.find(({ sql }) => sql.startsWith('DELETE FROM class_subjects'))!;
  assert.deepEqual(deletes.options.bind, { school: 'school-id', class: 'class-id', assignment: 'assignment-id' });
  assert.match(database.calls.find(({ sql }) => sql.includes('SELECT c.id FROM classes c JOIN academic_years'))!.sql, /c\.school_id=\$school AND c\.id=\$class/);
});

test('teacher profiles and assignments are tenant-scoped and assignment writes validate references transactionally', async () => {
  const database = new FakeDatabase();
  const repository = new PortalRepository(database);
  await repository.createTeacher('school-id', { fullName: 'Ada Teacher', email: 'ada@example.test', phone: null });
  await repository.updateTeacher('school-id', 'staff-id', { fullName: 'Ada T.', email: 'ada@example.test', phone: '0800000000', status: 'active' });
  await repository.teacher('school-id', 'staff-id');
  await repository.teacherAssignments('school-id', 'staff-id', 'year-id');
  const classWide = await repository.createTeacherAssignment('school-id', 'staff-id', { classId: 'class-id', academicYearId: 'year-id', classSubjectId: null });
  const subjectSpecific = await repository.createTeacherAssignment('school-id', 'staff-id', { classId: 'class-id', academicYearId: 'year-id', classSubjectId: 'class-subject-id' });
  await repository.updateTeacherAssignment('school-id', 'staff-id', 'assignment-id', { classId: 'class-id', academicYearId: 'year-id', classSubjectId: 'class-subject-id' });
  await repository.removeTeacherAssignment('school-id', 'staff-id', 'assignment-id');

  const staffInsert = database.calls.find(({ sql }) => sql.includes('INSERT INTO staff'))!;
  assert.equal(staffInsert.options.bind.school, 'school-id');
  assert.match(staffInsert.sql, /INSERT INTO staff\(id,school_id,full_name,email,phone\)/);
  const guarded = database.calls.filter(({ sql }) => sql.includes('SELECT sf.id FROM staff sf JOIN classes c'));
  assert.equal(guarded.length, 3);
  assert.ok(guarded.every(({ options }) => options.transaction && options.bind.school === 'school-id'));
  assert.match(guarded[0]!.sql, /sf\.status='active'/);
  assert.match(guarded[0]!.sql, /c\.active/);
  assert.match(guarded[0]!.sql, /ay\.status<>'closed'/);
  const subjectCheck = database.calls.find(({ sql }) => sql.includes('SELECT cs.id FROM class_subjects cs JOIN subjects'))!;
  assert.match(subjectCheck.sql, /cs\.class_id=\$class AND cs\.academic_year_id=\$year/);
  assert.match(subjectCheck.sql, /s\.active/);
  assert.equal(classWide.class_subject_id, null);
  assert.equal(subjectSpecific.class_subject_id, 'class-subject-id');
  const assignmentRead = database.calls.find(({ sql }) => sql.includes('FROM class_teachers ct JOIN classes'))!;
  assert.match(assignmentRead.sql, /ct\.school_id=\$school AND ct\.staff_id=\$staff AND ct\.academic_year_id=\$year/);
});

test('staff migration protects school email uniqueness and duplicate teacher assignments', async () => {
  const migration = await readFile(resolve(process.cwd(),'migrations','005_staff_teacher_management.sql'),'utf8');
  assert.match(migration,/staff_school_email_ci_uidx/);
  assert.match(migration,/class_teachers_class_wide_uidx/);
  assert.match(migration,/class_teachers_subject_uidx/);
  assert.match(migration,/GROUP BY school_id, staff_id, class_id, academic_year_id HAVING count\(\*\) > 1/);
  assert.match(migration,/GROUP BY school_id, staff_id, class_id, class_subject_id, academic_year_id HAVING count\(\*\) > 1/);
});

test('teacher assignment authorization distinguishes an exact subject context from any class attendance assignment', async () => {
  const database = new FakeDatabase();
  const repository = new PortalRepository(database);
  await repository.teacherCanTeach('school-id', 'staff-id', 'class-a', 'year-a');
  await repository.teacherCanTeach('school-id', 'staff-id', 'class-a', 'year-a', 'subject-math');
  await repository.teacherCanTeach('school-id', 'staff-id', 'class-a', 'year-a', null);
  await repository.teacherCanManageAttendance('school-id', 'staff-id', 'class-a', 'year-a');
  await repository.teacherAttendanceSessionContext('school-id', 'staff-id', 'session-id');
  const checks = database.calls.filter(({ sql }) => sql.includes('NOT $classSubjectProvided::boolean'));
  assert.equal(checks.length, 3);
  assert.equal(checks[0]?.options.bind.classSubjectProvided, false);
  assert.equal(checks[1]?.options.bind.classSubjectProvided, true);
  assert.equal(checks[1]?.options.bind.classSubject, 'subject-math');
  assert.equal(checks[2]?.options.bind.classSubjectProvided, true);
  assert.equal(checks[2]?.options.bind.classSubject, null);
  assert.ok(checks.every(({ sql, options }) => sql.includes('ct.school_id=$school AND ct.staff_id=$staff AND ct.class_id=$class AND ct.academic_year_id=$year') && options.bind.school === 'school-id'));
  const attendanceGrant = database.calls.find(({ sql }) => sql.includes('academic_year_id=$year AND ct.class_subject_id IS NULL'))!;
  assert.match(attendanceGrant.sql, /ct\.school_id=\$school AND ct\.staff_id=\$staff AND ct\.class_id=\$class AND ct\.academic_year_id=\$year AND ct\.class_subject_id IS NULL/);
  assert.deepEqual(attendanceGrant.options.bind, { school: 'school-id', staff: 'staff-id', class: 'class-a', year: 'year-a' });
  const attendanceAccess = database.calls.find(({ sql }) => sql.includes('FROM attendance_sessions ats'))!;
  assert.match(attendanceAccess.sql, /EXISTS\(SELECT 1 FROM class_teachers ct/);
  assert.match(attendanceAccess.sql, /ct\.class_subject_id IS NULL/);
  assert.match(attendanceAccess.sql, /ct\.class_id=ats\.class_id AND ct\.academic_year_id=ats\.academic_year_id/);
  assert.match(attendanceAccess.sql, /ct\.school_id=ats\.school_id AND ct\.staff_id=\$staff/);
});

test('academic-period migration adds case-insensitive tenant uniqueness and preflights duplicates', async () => {
  const migration = await readFile(resolve(process.cwd(),'migrations','004_academic_setup_name_constraints.sql'),'utf8');
  assert.match(migration,/GROUP BY school_id, lower\(btrim\(name\)\) HAVING count\(\*\) > 1/);
  assert.match(migration,/terms_school_year_name_ci_uidx[\s\S]*school_id, academic_year_id, lower\(btrim\(name\)\)/);
  assert.match(migration,/academic_years_school_name_ci_uidx/);
  assert.match(migration,/subjects_school_name_ci_uidx/);
});

test('attendance and assignment queries constrain current date, active term, year and enrolled students', async () => {
  const database = new FakeDatabase();
  const repository = new PortalRepository(database);
  await repository.dashboard('school-id');
  await repository.attendance('school-id');
  const studentAttendance = await repository.studentAttendance('school-id','student-id');
  assert.deepEqual(studentAttendance,{records:[],termAttendanceRate:0});
  await repository.teachers('school-id');
  await repository.classes('school-id');
  await repository.studentOverview('school-id', 'student-id');
  await repository.students('school-id');
  const attendance = database.calls.find(({ sql }) => sql.includes('FROM classes c JOIN schools s'))!.sql;
  assert.match(attendance, /now\(\) AT TIME ZONE s\.timezone/);
  assert.match(attendance, /ats\.status='submitted'/);
  assert.match(attendance, /ats\.held_on=/);
  assert.match(attendance, /NULLIF\(count\(ar\.id\) FILTER\(WHERE ar\.status IN\('present','absent','late'\)\),0\)/);
  assert.match(attendance,/ar\.status IN\('present','late'\)/);
  assert.match(attendance,/count\(ar\.id\) FILTER\(WHERE ar\.status='excused'\) AS excused/);
  assert.match(attendance, /e\.status='active'/);
  const dashboardAttendance=database.calls.find(({sql})=>sql.includes('AS attendance_rate'))!.sql;
  assert.match(dashboardAttendance,/ats\.held_on<=\(now\(\) AT TIME ZONE s\.timezone\)::date/);
  assert.match(dashboardAttendance,/tr\.academic_year_id=ay\.id/);
  assert.match(dashboardAttendance,/ats\.status='submitted'/);
  const studentWeek=database.calls.find(({sql})=>sql.includes('AS today')&&sql.includes('a\.held_on BETWEEN'))!.sql;
  assert.match(studentWeek,/tr\.academic_year_id=ay\.id/);
  assert.match(studentWeek,/a\.status='submitted'/);
  assert.match(studentWeek,/a\.held_on BETWEEN d\.today-/);
  const studentTerm=database.calls.find(({sql})=>sql.includes('AS term_attendance_rate'))!.sql;
  assert.match(studentTerm,/tr\.academic_year_id=ay\.id/);
  assert.match(studentTerm,/a\.held_on<=d\.today/);
  assert.match(studentTerm,/a\.status='submitted'/);
  assert.match(studentTerm,/FILTER\(WHERE ar\.status IN\('present','absent','late'\)\)/);
  assert.match(studentTerm,/ar\.school_id=\$school AND ar\.student_id=\$student/);
  const teachers = database.calls.find(({ sql }) => sql.includes('FROM staff sf'))!.sql;
  assert.match(teachers, /ay\.status='active'/);
  assert.match(teachers, /ct\.academic_year_id=ay\.id/);
  const classes = database.calls.find(({ sql }) => sql.includes('FROM classes c LEFT JOIN academic_years ay'))!.sql;
  assert.match(classes, /e\.academic_year_id=ay\.id/);
  assert.match(classes, /ct\.academic_year_id=ay\.id/);
  const overview = database.calls.find(({ sql }) => sql.includes('FROM students st LEFT JOIN academic_years y'))!.sql;
  assert.match(overview, /e\.academic_year_id=y\.id/);
  assert.match(overview, /st\.school_id=\$school AND st\.id=\$student/);
  const students = database.calls.find(({ sql }) => sql.includes('AS invoice_count'))!.sql;
  assert.match(students, /ay\.status='active'/);
  assert.match(students, /e\.academic_year_id=ay\.id/);
});

test('timetable reads are tenant-scoped, current-period filtered, correctly mapped and ordered', async () => {
  const database = new FakeDatabase();
  const repository = new PortalRepository(database);
  const studentEntries = await repository.studentTimetable('school-id','student-id');
  assert.deepEqual(studentEntries,[]);
  await repository.timetable('school-id');
  const adminSql=database.calls.find(({sql})=>sql.includes('FROM timetable_entries t')&&sql.includes('weekday_name')&&sql.includes('c.name AS class')&&!sql.includes('e.student_id=$student'))!.sql;
  const adminBinds=database.calls.find(({sql})=>sql===adminSql)!.options.bind;
  assert.match(adminSql,/t\.school_id=\$school/);
  assert.match(adminSql,/ay\.status='active'/);
  assert.match(adminSql,/tr\.academic_year_id=t\.academic_year_id AND tr\.status='active'/);
  assert.match(adminSql,/t\.term_id IS NULL OR EXISTS/);
  assert.match(adminSql,/cs\.academic_year_id=t\.academic_year_id/);
  assert.match(adminSql,/LEFT JOIN staff/);
  assert.match(adminSql,/WHEN 1 THEN 'Monday'.*WHEN 5 THEN 'Friday'/);
  assert.match(adminSql,/ORDER BY c\.name,t\.weekday,t\.starts_at,t\.ends_at,t\.id/);
  assert.equal(adminBinds.school,'school-id');
  const studentSql=database.calls.find(({sql})=>sql.includes('e\.student_id=\$student')&&sql.includes('weekday_name'))!.sql;
  assert.match(studentSql,/t\.school_id=\$school/);
  assert.match(studentSql,/e\.student_id=\$student/);
  assert.match(studentSql,/e\.status='active'/);
  assert.match(studentSql,/e\.academic_year_id/);
  assert.match(studentSql,/y\.status='active'/);
  assert.match(studentSql,/tr\.academic_year_id=t\.academic_year_id AND tr\.status='active'/);
  assert.match(studentSql,/t\.term_id IS NULL OR tr\.id IS NOT NULL/);
  assert.match(studentSql,/LEFT JOIN staff/);
  assert.match(studentSql,/ORDER BY t\.weekday,t\.starts_at,t\.ends_at,t\.id/);
  const studentCall=database.calls.find(({sql})=>sql===studentSql)!;
  assert.deepEqual(studentCall.options.bind,{school:'school-id',student:'student-id'});
});

test('student result and exam queries remain published, active-year and tenant scoped without answer keys', async () => {
  const database = new FakeDatabase();
  const repository = new PortalRepository(database);
  await repository.studentResults('school-id', 'student-id');
  await repository.studentExams('school-id', 'student-id');
  const results = database.calls[0]!.sql;
  assert.match(results, /r\.status='published'/);
  assert.match(results, /r\.school_id=\$school AND r\.student_id=\$student/);
  assert.match(results, /en\.status='active'/);
  assert.doesNotMatch(results, /is_correct|password_hash/);
  const exams = database.calls[1]!.sql;
  assert.match(exams, /e\.status='open'/);
  assert.match(exams, /cs\.academic_year_id/);
  assert.match(exams, /tr\.status='active'/);
  assert.doesNotMatch(exams, /is_correct|password_hash/);
});

test('student fees query returns allocated confirmed payments and only own tenant records', async () => {
  const database = new FakeDatabase();
  const response = await new PortalRepository(database).studentFees('school-id', 'student-id');
  assert.deepEqual(response.summary,{invoice_count:0,invoiced:'0.00',paid:'0.00',balance:'0.00',fee_status:'not_invoiced'});
  const scopedCalls=database.calls.filter(({sql})=>sql.startsWith('SELECT'));
  assert.ok(scopedCalls.every(({ options }) => options.bind.school === 'school-id' && options.bind.student === 'student-id'));
  assert.ok(scopedCalls.every(({ options })=>options.transaction));
  const invoice = scopedCalls.find(({sql})=>sql.includes('AS fee_status FROM invoices'))!.sql;
  assert.match(invoice,/AS invoiced/);
  assert.match(invoice,/AS paid/);
  assert.match(invoice,/AS balance/);
  assert.match(invoice,/p\.currency=i\.currency/);
  assert.match(invoice,/ay\.status='active'/);
  assert.match(invoice,/tr\.status='active'/);
  const totals = database.calls.find(({ sql }) => sql.includes('WITH invoice_totals'))!.sql;
  assert.match(totals, /p\.status='confirmed'/);
  assert.match(totals, /p\.currency=i\.currency/);
  assert.match(totals,/AS fee_status/);
  assert.match(totals, /greatest\(invoiced-paid,0\)/);
  const lines = database.calls.find(({ sql }) => sql.includes('FROM invoice_lines il JOIN invoices i'))!.sql;
  assert.match(lines, /il\.description,il\.amount/);
  const payments = scopedCalls.find(({sql})=>sql.includes('string_agg'))!.sql;
  assert.match(payments,/p\.school_id=\$school AND p\.student_id=\$student/);
  assert.match(payments,/provider_reference/);
});

test('admin fee summaries use active-year invoices and confirmed same-student allocations', async () => {
  const database = new FakeDatabase();
  const fees = await new PortalRepository(database).fees('school-id');
  assert.deepEqual(fees.summary, { expected: 0, collected: 0, outstanding: 0, collection_rate: 0 });
  assert.deepEqual(fees.recentPayments, []);
  assert.deepEqual(fees.outstandingStudents,[]);
  assert.ok(database.calls.filter(({sql})=>sql.startsWith('SELECT')).every(({options})=>options.transaction));
  const summary = database.calls.find(({ sql }) => sql.includes('WITH active_invoices'))!.sql;
  assert.match(summary, /ay\.status='active'/);
  assert.match(summary, /p\.status='confirmed'/);
  assert.match(summary, /p\.student_id=ai\.student_id/);
  assert.match(summary,/p\.currency=ai\.currency/);
  const recent = database.calls.find(({ sql }) => sql.includes('AS payer'))!.sql;
  assert.match(recent, /p\.school_id=\$school/);
  assert.match(recent, /p\.method/);
  const outstanding = database.calls.find(({sql})=>sql.includes('AS paid_percent'))!.sql;
  assert.match(outstanding,/ay\.status='active'/);
  assert.match(outstanding,/p\.status='confirmed'/);
  assert.match(outstanding,/p\.student_id=i\.student_id/);
  assert.match(outstanding,/p\.currency=i\.currency/);
  assert.match(outstanding,/totals\.balance>0/);
  assert.match(outstanding,/LIMIT 5/);
});

test('billing schema prevents duplicate allocations and tenant-crossing invoice/payment references', async () => {
  const schema = await readFile(resolve(process.cwd(),'migrations','001_initial_schema.sql'),'utf8');
  assert.match(schema,/UNIQUE\(school_id,payment_id,invoice_id\)/);
  assert.match(schema,/FOREIGN KEY\(school_id,payment_id\) REFERENCES payments\(school_id,id\)/);
  assert.match(schema,/FOREIGN KEY\(school_id,invoice_id\) REFERENCES invoices\(school_id,id\)/);
});

test('admin results derive active-term aggregates and expose grades only from unanimous source grades', async () => {
  const database = new FakeDatabase();
  await new PortalRepository(database).results('school-id');
  const sql = database.calls[0]!.sql;
  assert.match(sql, /r\.status='published'/);
  assert.match(sql, /r\.score IS NOT NULL/);
  assert.match(sql, /ay\.status='active'/);
  assert.match(sql, /count\(DISTINCT r\.grade\)=1/);
  assert.match(sql, /AS top_student/);
  assert.equal(database.calls[0]!.options.bind.school, 'school-id');
});

test('assessment score workflow is tenant-bound, transactional, roster-complete and accepts zero scores', async () => {
  const calls: Array<{ sql: string; bind: Record<string, unknown>; transaction?: Transaction }> = [];
  const tx = { id: 'score-transaction' } as unknown as Transaction;
  const database: PortalDatabase = {
    async query<T>(sql: string, options: PortalQueryOptions): Promise<T[]> {
      assertNamedBinds(sql, options.bind);
      calls.push({ sql, bind: options.bind, transaction: options.transaction });
      if (sql.includes('SELECT cs.id FROM class_subjects cs JOIN terms t')) return [{ id: 'class-subject' }] as T[];
      if (sql.includes('SELECT student_id FROM enrollments')) return [{ student_id: 'student-1' }, { student_id: 'student-2' }] as T[];
      if (sql.includes('INSERT INTO assessments')) return [{ id: options.bind.id, name: options.bind.name, status: 'draft' }] as T[];
      if (sql.includes('SELECT id,maximum_score FROM assessments')) return [{ id: 'assessment-1', maximum_score: 20 }] as T[];
      if (sql.includes('INSERT INTO results(id,school_id,assessment_id,student_id,score,status) SELECT')) return [{ id: 'result-row' }] as T[];
      if (sql.includes('SELECT a.id,cs.class_id,cs.academic_year_id,a.maximum_score')) return [{ id: 'assessment-1', class_id: 'class-1', academic_year_id: 'year-1', maximum_score: 20 }] as T[];
      if (sql.includes('count(DISTINCT en.student_id) AS roster')) return [{ roster: '2', ready: '2' }] as T[];
      return [];
    },
    async transaction<T>(callback: (transaction: Transaction) => Promise<T>): Promise<T> { return callback(tx); },
  };
  const repository = new PortalRepository(database);
  const context = { academicYearId: 'year-1', termId: 'term-1', classId: 'class-1', classSubjectId: 'class-subject' };
  await repository.createResultAssessment('school-1', { ...context, name: 'CA 1', component: 'ca', maximumScore: 20 });
  await repository.saveResultScores('school-1', 'assessment-1', [{ studentId: 'student-1', score: 0 }, { studentId: 'student-2', score: 18 }]);
  await repository.finalizeResultAssessment('school-1', 'assessment-1');
  assert.ok(calls.every(({ bind, transaction }) => bind.school === 'school-1' && transaction === tx));
  const scoreInsert = calls.find(({ sql }) => sql.includes('INSERT INTO results(id,school_id,assessment_id,student_id,score,status) SELECT'))!;
  assert.equal(scoreInsert.bind.score, 0);
  assert.match(scoreInsert.sql, /en\.status='active'/);
  assert.ok(calls.some(({ sql }) => sql.includes("UPDATE assessments SET status='final'")));
});

test('attendance session reads, creates and updates use the school roster and upsert the unique student mark', async () => {
  const calls: Array<{ sql: string; bind: Record<string, unknown>; transaction?: Transaction }> = [];
  const tx = { id: 'attendance-tx' } as unknown as Transaction;
  const database: PortalDatabase = {
    async query<T>(sql: string, options: PortalQueryOptions): Promise<T[]> {
      assertNamedBinds(sql, options.bind); calls.push({ sql, bind: options.bind, transaction: options.transaction });
      if (sql.includes('SELECT c.id AS class_id FROM classes')) return [{ class_id: 'class-1' }] as T[];
      if (sql.includes('SELECT id,status,academic_year_id,term_id FROM attendance_sessions')) return [] as T[];
      if (sql.includes('SELECT st.id AS student_id')) return [{ student_id: 'student-1', admission_number: 'S1', name: 'Student One', status: null }] as T[];
      if (sql.includes('SELECT en.student_id AS id FROM enrollments')) return [{ id: 'student-1' }] as T[];
      if (sql.includes('INSERT INTO attendance_sessions')) return [{ id: options.bind.id, status: 'open' }] as T[];
      if (sql.includes('SELECT id,class_id,academic_year_id FROM attendance_sessions')) return [{ id: 'session-1', class_id: 'class-1', academic_year_id: 'year-1' }] as T[];
      if (sql.includes('SELECT en.student_id FROM enrollments')) return [{ student_id: 'student-1' }] as T[];
      return [];
    },
    async transaction<T>(callback: (transaction: Transaction) => Promise<T>): Promise<T> { return callback(tx); },
  };
  const repository = new PortalRepository(database);
  const context = { classId: 'class-1', academicYearId: 'year-1', termId: 'term-1', heldOn: '2026-10-12' };
  const existing = await repository.attendanceSession('school-1', context);
  assert.equal(existing.session, null); assert.equal(existing.students[0]?.student_id, 'student-1');
  await repository.openAttendanceSession('school-1', 'membership-1', context);
  await repository.saveAttendanceRecords('school-1', 'session-1', [{ studentId: 'student-1', status: 'present' }]);
  const markWrite = calls.find(({ sql }) => sql.includes('INSERT INTO attendance_records'))!;
  assert.match(markWrite.sql, /ON CONFLICT\(school_id,attendance_session_id,student_id\) DO UPDATE/);
  assert.ok(calls.every(({ bind, transaction }) => bind.school === 'school-1' && transaction === tx));
  assert.ok(calls.some(({ sql }) => sql.includes("UPDATE attendance_sessions SET status='submitted'")));
});

test('timetable writes validate references and reject overlapping class or staff slots', async () => {
  const calls: Array<{ sql: string; bind: Record<string, unknown> }> = [];
  let conflict = false;
  const database: PortalDatabase = {
    async query<T>(sql: string, options: PortalQueryOptions): Promise<T[]> {
      assertNamedBinds(sql, options.bind); calls.push({ sql, bind: options.bind });
      if (sql.includes('SELECT c.id FROM classes c JOIN academic_years ay')) return [{ id: 'class-1' }] as T[];
      if (sql.includes('SELECT id FROM terms WHERE')) return [{ id: 'term-1' }] as T[];
      if (sql.includes('SELECT cs.id FROM class_subjects cs JOIN subjects')) return [{ id: 'class-subject-1' }] as T[];
      if (sql.includes('SELECT sf.id FROM staff sf WHERE')) return [{ id: 'staff-1' }] as T[];
      if (sql.includes('SELECT t.id FROM timetable_entries t')) return (conflict ? [{ id: 'conflict-entry' }] : []) as T[];
      if (sql.includes('SELECT id FROM timetable_entries WHERE school_id')) return [{ id: options.bind.entry }] as T[];
      if (sql.includes('INSERT INTO timetable_entries')) return [{ id: options.bind.id }] as T[];
      if (sql.includes('UPDATE timetable_entries SET')) return [{ id: options.bind.entry }] as T[];
      return [];
    },
    async transaction<T>(callback: (transaction: Transaction) => Promise<T>): Promise<T> { return callback({ id: 'timetable-tx' } as unknown as Transaction); },
  };
  const repository = new PortalRepository(database);
  const entry = { classId: 'class-1', academicYearId: 'year-1', termId: 'term-1', classSubjectId: 'class-subject-1', staffId: 'staff-1', weekday: 1, startsAt: '09:00', endsAt: '10:00', label: 'Maths' };
  await repository.createTimetableEntry('school-1', entry);
  await repository.updateTimetableEntry('school-1', 'entry-1', entry);
  assert.ok(calls.every(({ bind }) => bind.school === 'school-1'));
  const conflictQuery = calls.find(({ sql }) => sql.includes('SELECT t.id FROM timetable_entries t'))!;
  assert.match(conflictQuery.sql, /t\.starts_at<\$endsAt::time AND t\.ends_at>\$startsAt::time/);
  assert.match(conflictQuery.sql, /t\.class_id=\$class OR .*t\.staff_id=\$staff/);
  conflict = true;
  await assert.rejects(repository.createTimetableEntry('school-1', entry), /TIMETABLE_CONFLICT/);
});
