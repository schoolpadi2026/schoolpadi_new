import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import type { Transaction } from 'sequelize';
import { createAccessToken, type AccessClaims } from '../auth/tokens.js';
import type { AuthPrincipal, AuthRepository } from '../auth/repository.js';
import type { PortalDatabase } from '../portals/repository.js';

process.env.NODE_ENV = 'test';
process.env.ACCESS_TOKEN_SECRET = 'portal-test-access-secret-at-least-thirty-two-characters';
process.env.AUTH_ALLOWED_ORIGINS = 'http://localhost:3000';
process.env.FRONTEND_BASE_URL = 'http://localhost:3000';

const secret = process.env.ACCESS_TOKEN_SECRET;
const { PortalRepository } = await import('../portals/repository.js');
const { TeacherProvisioningService } = await import('../portals/teacher-provisioning-service.js');
const adminId = '11111111-1111-4111-8111-111111111111';
const schoolId = '22222222-2222-4222-8222-222222222222';
const studentId = '33333333-3333-4333-8333-333333333333';
const db: PortalDatabase = {
  async query<T>() { return [] as T[]; },
  async transaction<T>(callback: (transaction: Transaction) => Promise<T>) { return callback({} as Transaction); },
};

class StubPortalRepository extends PortalRepository {
  receivedSchool: string | null = null;
  receivedStudent: string | null = null;
  receivedTeacherSelf: string | null = null;
  receivedMembership: string | null = null;
  receivedClassName: string | null = null;
  duplicateClass = false;
  receivedSetup: unknown[] = [];
  duplicateAcademicYear = false;
  duplicateTerm = false;
  duplicateSubject = false;
  duplicateAssignment = false;
  duplicateStaff = false;
  duplicateTeacherAssignment = false;
  receivedStaff: unknown = null;
  receivedTeacherAssignment: unknown = null;
  receivedAttendance: unknown = null;
  duplicateAttendanceSession = false;
  receivedTimetableEntry: unknown = null;
  receivedFeeOperation: unknown = null;
  teacherHasClassWideAssignment = false;
  teacherClassWideYearId: string | null = null;
  teacherSubjectAssignments = new Set<string>();
  receivedTeacherAccess: unknown = null;
  constructor() { super(db); }
  override async dashboard(school: string) { this.receivedSchool = school; return [{ school }]; }
  override async teacherCanTeach(school: string, staffId: string, classId: string, yearId: string, classSubjectId?: string | null) {
    this.receivedSchool = school;
    this.receivedTeacherAccess = { school, staffId, classId, yearId, classSubjectId };
    if (school !== schoolId || staffId !== 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      || classId !== 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' || yearId !== 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') return false;
    return this.teacherHasClassWideAssignment || (classSubjectId === undefined
      ? this.teacherSubjectAssignments.size > 0
      : classSubjectId === null ? false : this.teacherSubjectAssignments.has(classSubjectId));
  }
  override async teacherCanManageAttendance(school: string, staffId: string, classId: string, yearId: string) {
    this.receivedSchool = school;
    this.receivedTeacherAccess = { school, staffId, classId, yearId, permission: 'attendance' };
    return school === schoolId && staffId === 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      && classId === 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
      && yearId === (this.teacherClassWideYearId ?? 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
      && this.teacherHasClassWideAssignment;
  }
  override async teacherStudents(school: string, staffId: string, classId: string, yearId: string, classSubjectId: string | null) {
    return await this.teacherCanTeach(school, staffId, classId, yearId, classSubjectId) ? [] : null;
  }
  override async studentResults(school: string, student: string) { this.receivedSchool = school; this.receivedStudent = student; return []; }
  override async resultAssessments(school: string, context: { classId: string; academicYearId: string; termId: string; classSubjectId: string }) { this.receivedSchool = school; this.receivedAttendance = context; return []; }
  override async publishResults(school: string, membership: string) { this.receivedSchool = school; this.receivedMembership = membership; return { publishedResults: 1, publishedAssessments: 1, alreadyPublished: false }; }
  override async studentReportCard(school: string, student: string) { this.receivedSchool = school; this.receivedStudent = student; return { school: { name: 'School', code: 'SCH' }, student: { id: student, admissionNumber: 'A1', name: 'Student' }, class: 'Class', academicYear: '2026/27', term: 'Term', subjects: [] }; }
  override async studentFees(school: string, student: string) { this.receivedSchool = school; this.receivedStudent = student; return { invoices: [], lines: [], payments: [], summary: { fee_status: 'not_invoiced' } }; }
  override async studentAttendance(school: string, student: string) { this.receivedSchool = school; this.receivedStudent = student; return { records: [], termAttendanceRate: 0 }; }
  override async attendanceSession(school: string, value: { classId: string; academicYearId: string; termId: string; heldOn: string }) { this.receivedSchool = school; this.receivedAttendance = value; return { session: null, students: [] }; }
  override async openAttendanceSession(school: string, membership: string, value: { classId: string; academicYearId: string; termId: string; heldOn: string }) { this.receivedSchool = school; this.receivedMembership = membership; this.receivedAttendance = value; if (this.duplicateAttendanceSession) throw Object.assign(new Error('duplicate'), { code: '23505' }); return { session: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', status: 'open' }, students: [] }; }
  override async teacherAttendanceSessionContext(school: string, staffId: string, sessionId: string) { this.receivedSchool = school; return this.teacherHasClassWideAssignment && school === schoolId && staffId === 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' && sessionId === '11111111-1111-4111-8111-111111111111' ? { class_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', academic_year_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' } : undefined as never; }
  override async saveAttendanceRecords(school: string, sessionId: string, records: Array<{ studentId: string; status: 'present'|'absent'|'late'|'excused' }>) { this.receivedSchool = school; this.receivedAttendance = { sessionId, records }; return { sessionId, status: 'submitted', updated: records.length }; }
  override async createTimetableEntry(school: string, value: { classId: string; academicYearId: string; termId: string|null; classSubjectId: string|null; staffId: string|null; weekday: number; startsAt: string; endsAt: string; label: string }) { this.receivedSchool = school; this.receivedTimetableEntry = value; return { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', ...value }; }
  override async updateTimetableEntry(school: string, id: string, value: { classId: string; academicYearId: string; termId: string|null; classSubjectId: string|null; staffId: string|null; weekday: number; startsAt: string; endsAt: string; label: string }) { this.receivedSchool = school; this.receivedTimetableEntry = { id, ...value }; return { id, ...value }; }
  override async timetable(school: string) { this.receivedSchool = school; return []; }
  override async createClass(school: string, name: string) { this.receivedSchool = school; this.receivedClassName = name; if (this.duplicateClass) throw Object.assign(new Error('duplicate'), { code: '23505' }); return { id: '66666666-6666-4666-8666-666666666666', name, active: true }; }
  override async academicYears(school: string) { this.receivedSchool = school; return []; }
  override async createAcademicYear(school: string, value: { name: string; startsOn: string; endsOn: string }) { this.receivedSchool = school; this.receivedSetup.push(value); if (this.duplicateAcademicYear) throw Object.assign(new Error('duplicate'), { code: '23505' }); return { id: '77777777-7777-4777-8777-777777777777', ...value, status: 'planned' }; }
  override async updateAcademicYear(school: string, id: string, value: { name: string; startsOn: string; endsOn: string; status: 'planned' | 'active' | 'closed' }) { this.receivedSchool = school; this.receivedSetup.push({ id, ...value }); return { id, ...value }; }
  override async createTerm(school: string, yearId: string, value: { name: string; sequence: number; startsOn: string; endsOn: string }) { this.receivedSchool = school; this.receivedSetup.push({ yearId, ...value }); if (this.duplicateTerm) throw Object.assign(new Error('duplicate'), { code: '23505' }); return { id: '88888888-8888-4888-8888-888888888888', academic_year_id: yearId, ...value, status: 'planned' }; }
  override async updateTerm(school: string, yearId: string, termId: string, value: { name: string; sequence: number; startsOn: string; endsOn: string }) { this.receivedSchool = school; this.receivedSetup.push({ yearId, termId, ...value }); return { id: termId, academic_year_id: yearId, ...value, status: 'planned' }; }
  override async subjects(school: string) { this.receivedSchool = school; return []; }
  override async createSubject(school: string, name: string) { this.receivedSchool = school; this.receivedSetup.push({ name }); if (this.duplicateSubject) throw Object.assign(new Error('duplicate'), { code: '23505' }); return { id: '99999999-9999-4999-8999-999999999999', name, active: true }; }
  override async updateSubject(school: string, id: string, value: { name: string; active: boolean }) { this.receivedSchool = school; this.receivedSetup.push({ id, ...value }); return { id, ...value }; }
  override async classSubjectOptions(school: string, classId: string, yearId: string) { this.receivedSchool = school; this.receivedSetup.push({ classId, yearId }); return { classId, academicYearId: yearId, assigned: [], available: [] }; }
  override async assignClassSubject(school: string, classId: string, value: { subjectId: string; academicYearId: string }) { this.receivedSchool = school; this.receivedSetup.push({ classId, ...value }); if (this.duplicateAssignment) throw Object.assign(new Error('duplicate'), { code: '23505' }); return { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', class_id: classId, subject_id: value.subjectId, academic_year_id: value.academicYearId }; }
  override async removeClassSubject(school: string, classId: string, assignmentId: string) { this.receivedSchool = school; this.receivedSetup.push({ classId, assignmentId }); return true; }
  override async teachers(school: string) { this.receivedSchool = school; return [{ id: 'staff-id', name: 'Ada Teacher', status: 'active' }]; }
  override async teacher(school: string, staffId: string) { this.receivedSchool = school; this.receivedStaff = { staffId }; return staffId === 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' ? { id: staffId, name: 'Ada Teacher' } : null; }
  override async createTeacher(school: string, value: { fullName: string; email: string | null; phone: string | null }) { this.receivedSchool = school; this.receivedStaff = value; if (this.duplicateStaff) throw Object.assign(new Error('duplicate'), { code: '23505' }); return { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: value.fullName, email: value.email, phone: value.phone, status: 'active' }; }
  override async teacherAccountEmailExists() { return false; }
  override async schoolDisplayName(school: string) { this.receivedSchool = school; return 'School'; }
  override async createTeacherAccount(school: string, value: { fullName: string; email: string; phone: string | null }) { this.receivedSchool = school; this.receivedStaff = value; if (this.duplicateStaff) throw Object.assign(new Error('duplicate'), { code: '23505' }); return { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: value.fullName, email: value.email, phone: value.phone, status: 'active', has_portal_account: true, activation_email_status: 'pending' as const }; }
  override async updateTeacher(school: string, staffId: string, value: { fullName: string; email: string | null; phone: string | null; status: 'active' | 'inactive' }) { this.receivedSchool = school; this.receivedStaff = { staffId, ...value }; return staffId === 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' ? { id: staffId, name: value.fullName, email: value.email, phone: value.phone, status: value.status } : null; }
  override async teacherAssignments(school: string, staffId: string, yearId: string) { this.receivedSchool = school; this.receivedTeacherAssignment = { staffId, yearId }; return []; }
  override async teacherAssignmentsForSelf(school: string, staffId: string) { this.receivedSchool = school; this.receivedTeacherSelf = staffId; return []; }
  override async createTeacherAssignment(school: string, staffId: string, value: { classId: string; academicYearId: string; classSubjectId: string | null }) { this.receivedSchool = school; this.receivedTeacherAssignment = { staffId, ...value }; if (this.duplicateTeacherAssignment) throw Object.assign(new Error('duplicate'), { code: '23505' }); return { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', staff_id: staffId, ...value }; }
  override async updateTeacherAssignment(school: string, staffId: string, assignmentId: string, value: { classId: string; academicYearId: string; classSubjectId: string | null }) { this.receivedSchool = school; this.receivedTeacherAssignment = { staffId, assignmentId, ...value }; return { id: assignmentId, staff_id: staffId, ...value }; }
  override async removeTeacherAssignment(school: string, staffId: string, assignmentId: string) { this.receivedSchool = school; this.receivedTeacherAssignment = { staffId, assignmentId }; return true; }
  override async studentTimetable(school: string, student: string) { this.receivedSchool = school; this.receivedStudent = student; return []; }
  override async feeItems(school: string, yearId: string) { this.receivedSchool = school; this.receivedFeeOperation = { yearId }; return []; }
  override async createFeeItem(school: string, value: { academicYearId:string; termId:string|null; name:string; amount:string; currency:string }) { this.receivedSchool = school; this.receivedFeeOperation = value; return { id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',...value,active:true }; }
  override async adminInvoices(school: string, yearId: string) { this.receivedSchool = school; this.receivedFeeOperation = { yearId }; return []; }
  override async generateInvoices(school: string, value: { academicYearId:string; termId:string|null; classId:string|null; studentIds:string[]; feeItemIds:string[]; dueOn:string|null }) { this.receivedSchool = school; this.receivedFeeOperation = value; return {invoicesCreated:1,studentsBilled:1,duplicateFeeAssignments:0}; }
  override async recordManualPayment(school:string, invoiceId:string, value:{amount:string;method:string;providerReference:string|null}) { this.receivedSchool = school; this.receivedFeeOperation = {invoiceId,...value}; return {id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',status:'confirmed'}; }
}

function principal(portal: 'admin' | 'student', roles: string[], identity: { studentId?: string | null; staffId?: string | null } = {}): AuthPrincipal {
  return {
    userId: adminId, email: 'user@example.test', membershipId: adminId, schoolId, schoolCode: 'SCH', schoolName: 'School',
    portal, roles, studentId: identity.studentId ?? (portal === 'student' ? studentId : null), studentName: null,
    staffId: identity.staffId ?? (roles.includes('teacher') ? 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' : null), staffName: roles.includes('teacher') ? 'Ada Teacher' : null, mustChangePassword: false,
  };
}

function bearer(portal: 'admin' | 'student', roles: string[], identity?: { studentId?: string | null; staffId?: string | null }): string {
  const claims: Omit<AccessClaims, 'iat' | 'exp' | 'iss' | 'typ'> = { sub: adminId, sid: portal === 'admin' ? '44444444-4444-4444-8444-444444444444' : '55555555-5555-4555-8555-555555555555', mid: adminId, school: schoolId, portal };
  tokens.set(claims.sid, principal(portal, roles, identity));
  return createAccessToken(claims, secret, 300, Date.now());
}

const tokens = new Map<string, AuthPrincipal>();
const authRepository = {
  async resolveAccess(claims: AccessClaims) { return tokens.get(claims.sid) ?? null; },
} as unknown as AuthRepository;
const { createPortalRouter } = await import('../routes/portal.routes.js');

async function withServer(run: (url: string, repository: StubPortalRepository) => Promise<void>) {
  const repository = new StubPortalRepository();
  const express = (await import('express')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/v1/portal', createPortalRouter(authRepository, repository, new TeacherProvisioningService(repository, async () => true)));
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try { await run(`http://127.0.0.1:${address.port}`, repository); }
  finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
  return repository;
}

test('portal routes reject unauthenticated and wrong-role requests', async () => {
  await withServer(async (url) => {
    const missing = await fetch(`${url}/api/v1/portal/admin/dashboard`);
    assert.equal(missing.status, 401);
    const wrongPortal = await fetch(`${url}/api/v1/portal/admin/dashboard`, { headers: { authorization: `Bearer ${bearer('student', ['student'])}` } });
    assert.equal(wrongPortal.status, 401);
    const wrongRole = await fetch(`${url}/api/v1/portal/admin/dashboard`, { headers: { authorization: `Bearer ${bearer('admin', ['teacher'])}` } });
    assert.equal(wrongRole.status, 403);
  });
});

test('activation resend routes require School Admin and apply the mounted per-target limiter', async () => {
  await withServer(async (url) => {
    const endpoint = `${url}/api/v1/portal/admin/students/44444444-4444-4444-8444-444444444444/activation/resend`;
    const unauthenticated = await fetch(endpoint, { method: 'POST' });
    assert.equal(unauthenticated.status, 401);
    const teacher = await fetch(endpoint, { method: 'POST', headers: { authorization: `Bearer ${bearer('admin', ['teacher'])}` } });
    assert.equal(teacher.status, 403);
    const adminHeaders = { authorization: `Bearer ${bearer('admin', ['school_admin'])}` };
    for (let count = 0; count < 3; count++) {
      const response = await fetch(endpoint, { method: 'POST', headers: adminHeaders });
      assert.equal(response.status, 404, 'authorized request reaches the school-scoped target lookup');
    }
    const limited = await fetch(endpoint, { method: 'POST', headers: adminHeaders });
    assert.equal(limited.status, 429);
  });
});

test('teacher accounts use the shared Admin Portal but only their teacher routes', async () => {
  await withServer(async (url, repository) => {
    const headers = { authorization: `Bearer ${bearer('admin', ['teacher'])}` };
    const assignments = await fetch(`${url}/api/v1/portal/admin/teacher/assignments`, { headers });
    assert.equal(assignments.status, 200);
    assert.equal(repository.receivedSchool, schoolId);
    assert.equal(repository.receivedTeacherSelf, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const finance = await fetch(`${url}/api/v1/portal/admin/fees`, { headers });
    assert.equal(finance.status, 403);
    const teacherManagement = await fetch(`${url}/api/v1/portal/admin/teachers`, { headers });
    assert.equal(teacherManagement.status, 403);
  });
});

test('teacher attendance requires a class-wide assignment scoped to school, class and academic year', async () => {
  const classId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const yearId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const termId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const classSubjectId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  await withServer(async (url, repository) => {
    const headers = { authorization: `Bearer ${bearer('admin', ['teacher'])}`, 'content-type': 'application/json' };
    const attendanceUrl = `${url}/api/v1/portal/admin/teacher/attendance/session?classId=${classId}&academicYearId=${yearId}&termId=${termId}&heldOn=2026-10-12`;
    const records = [{ studentId: studentId, status: 'present' }];
    assert.equal((await fetch(attendanceUrl, { headers })).status, 403, 'a teacher without an assignment cannot read attendance');
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/sessions`, { method: 'POST', headers, body: JSON.stringify({ classId, academicYearId: yearId, termId, heldOn: '2026-10-12' }) })).status, 403, 'a teacher without an assignment cannot open attendance');
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/sessions/11111111-1111-4111-8111-111111111111/records`, { method: 'PUT', headers, body: JSON.stringify({ records }) })).status, 403, 'a teacher without an assignment cannot save attendance');

    repository.teacherSubjectAssignments.add(classSubjectId);
    const roster = await fetch(`${url}/api/v1/portal/admin/teacher/students?classId=${classId}&academicYearId=${yearId}&classSubjectId=${classSubjectId}`, { headers });
    assert.equal(roster.status, 200);
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/students?classId=${classId}&academicYearId=${yearId}&classSubjectId=ffffffff-ffff-4fff-8fff-ffffffffffff`, { headers })).status, 403);
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/students?classId=ffffffff-ffff-4fff-8fff-ffffffffffff&academicYearId=${yearId}&classSubjectId=${classSubjectId}`, { headers })).status, 403);
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/students?classId=${classId}&academicYearId=${yearId}`, { headers })).status, 400);
    assert.equal((await fetch(attendanceUrl, { headers })).status, 403, 'subject assignments do not grant attendance reads');
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/session?classId=${classId}&academicYearId=${yearId}&termId=${termId}&heldOn=2026-10-12&classSubjectId=${classSubjectId}`, { headers })).status, 400, 'attendance has no subject override');
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/session?classId=${classId}&academicYearId=${yearId}&termId=${termId}&heldOn=2026-10-12&schoolId=ffffffff-ffff-4fff-8fff-ffffffffffff`, { headers })).status, 400, 'attendance school scope cannot be overridden');
    const openAttendance = await fetch(`${url}/api/v1/portal/admin/teacher/attendance/sessions`, { method: 'POST', headers, body: JSON.stringify({ classId, academicYearId: yearId, termId, heldOn: '2026-10-12' }) });
    assert.equal(openAttendance.status, 403, 'subject assignments do not grant attendance creation');
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/sessions`, { method: 'POST', headers, body: JSON.stringify({ classId, academicYearId: yearId, termId, heldOn: '2026-10-12', classSubjectId }) })).status, 400, 'a subject ID cannot override the attendance permission');
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/sessions`, { method: 'POST', headers, body: JSON.stringify({ classId, academicYearId: yearId, termId, heldOn: '2026-10-12', schoolId: 'ffffffff-ffff-4fff-8fff-ffffffffffff' }) })).status, 400, 'attendance school scope cannot be overridden');
    const saveAttendance = await fetch(`${url}/api/v1/portal/admin/teacher/attendance/sessions/11111111-1111-4111-8111-111111111111/records`, { method: 'PUT', headers, body: JSON.stringify({ records }) });
    assert.equal(saveAttendance.status, 403, 'save rechecks the current class-wide assignment');
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/sessions/22222222-2222-4222-8222-222222222222/records`, { method: 'PUT', headers, body: JSON.stringify({ records }) })).status, 403);
    const results = await fetch(`${url}/api/v1/portal/admin/teacher/results/assessments?classId=${classId}&academicYearId=${yearId}&termId=${termId}&classSubjectId=${classSubjectId}`, { headers });
    assert.equal(results.status, 200);
    assert.deepEqual(repository.receivedTeacherAccess, { school: schoolId, staffId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', classId, yearId, classSubjectId });
    const unassignedSubject = await fetch(`${url}/api/v1/portal/admin/teacher/results/assessments?classId=${classId}&academicYearId=${yearId}&termId=${termId}&classSubjectId=ffffffff-ffff-4fff-8fff-ffffffffffff`, { headers });
    assert.equal(unassignedSubject.status, 403);

    // A different year and class are denied even after the teacher gains a class-wide assignment in the assigned year.
    repository.teacherHasClassWideAssignment = true;
    const wrongYear = '99999999-9999-4999-8999-999999999999';
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/session?classId=${classId}&academicYearId=${wrongYear}&termId=${termId}&heldOn=2026-10-12`, { headers })).status, 403);
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/sessions`, { method: 'POST', headers, body: JSON.stringify({ classId, academicYearId: wrongYear, termId, heldOn: '2026-10-12' }) })).status, 403);
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/session?classId=ffffffff-ffff-4fff-8fff-ffffffffffff&academicYearId=${yearId}&termId=${termId}&heldOn=2026-10-12`, { headers })).status, 403);
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/sessions`, { method: 'POST', headers, body: JSON.stringify({ classId: 'ffffffff-ffff-4fff-8fff-ffffffffffff', academicYearId: yearId, termId, heldOn: '2026-10-12' }) })).status, 403);
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/sessions/22222222-2222-4222-8222-222222222222/records`, { method: 'PUT', headers, body: JSON.stringify({ records }) })).status, 403);

    repository.teacherHasClassWideAssignment = true;
    repository.teacherClassWideYearId = wrongYear;
    assert.equal((await fetch(attendanceUrl, { headers })).status, 403, 'an assignment in another academic year does not authorize this year');
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/sessions`, { method: 'POST', headers, body: JSON.stringify({ classId, academicYearId: yearId, termId, heldOn: '2026-10-12' }) })).status, 403);
    repository.teacherHasClassWideAssignment = false;
    repository.teacherClassWideYearId = null;

    repository.teacherHasClassWideAssignment = true;
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/students?classId=${classId}&academicYearId=${yearId}&classSubjectId=null`, { headers })).status, 200);
    assert.equal((await fetch(attendanceUrl, { headers })).status, 200);
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/sessions`, { method: 'POST', headers, body: JSON.stringify({ classId, academicYearId: yearId, termId, heldOn: '2026-10-12' }) })).status, 201);
    repository.teacherHasClassWideAssignment = false;
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/sessions/11111111-1111-4111-8111-111111111111/records`, { method: 'PUT', headers, body: JSON.stringify({ records }) })).status, 403, 'attendance save revalidates assignments after session creation');
    repository.teacherHasClassWideAssignment = true;
    assert.equal((await fetch(`${url}/api/v1/portal/admin/teacher/attendance/sessions/11111111-1111-4111-8111-111111111111/records`, { method: 'PUT', headers, body: JSON.stringify({ records }) })).status, 200);

    const crossSchool = await fetch(`${url}/api/v1/portal/admin/teacher/students?classId=ffffffff-ffff-4fff-8fff-ffffffffffff&academicYearId=${yearId}&classSubjectId=${classSubjectId}`, { headers });
    assert.equal(crossSchool.status, 403);
    assert.equal(repository.receivedSchool, schoolId);
  });
});

test('fee administration routes are school-admin-only, validate inputs and use session tenant scope', async () => {
  const year='11111111-1111-4111-8111-111111111111', klass='22222222-2222-4222-8222-222222222222', fee='33333333-3333-4333-8333-333333333333';
  await withServer(async (url, repo) => {
    const root=`${url}/api/v1/portal/admin/fees`, headers={authorization:`Bearer ${bearer('admin',['school_admin'])}`,'content-type':'application/json'};
    assert.equal((await fetch(`${root}/items?academicYearId=${year}`,{headers})).status,200);
    assert.equal((await fetch(`${root}/items?academicYearId=${year}&schoolId=forged`,{headers})).status,400);
    const invalid=await fetch(`${root}/items`,{method:'POST',headers,body:JSON.stringify({academicYearId:year,termId:null,name:'Tuition',amount:'1.001',currency:'NGN'})});
    assert.equal(invalid.status,400);
    const create=await fetch(`${root}/items?schoolId=forged`,{method:'POST',headers,body:JSON.stringify({academicYearId:year,termId:null,name:'Tuition',amount:'120.50',currency:'NGN'})});
    assert.equal(create.status,201); assert.equal(repo.receivedSchool,schoolId);
    const createInvoice=await fetch(`${root}/invoices`,{method:'POST',headers,body:JSON.stringify({academicYearId:year,termId:null,classId:klass,studentIds:[],feeItemIds:[fee],dueOn:null})});
    assert.equal(createInvoice.status,201); assert.equal((repo.receivedFeeOperation as {classId:string}).classId,klass);
    const wrongRole=await fetch(`${root}/items?academicYearId=${year}`,{headers:{authorization:`Bearer ${bearer('admin',['teacher'])}`}});
    assert.equal(wrongRole.status,403);
  });
});

test('tenant and student identity come from the authenticated principal, not request parameters', async () => {
  const repository = await withServer(async (url) => {
    const admin = await fetch(`${url}/api/v1/portal/admin/dashboard?schoolId=other-school`, { headers: { authorization: `Bearer ${bearer('admin', ['school_admin'])}` } });
    assert.equal(admin.status, 200);
    const student = await fetch(`${url}/api/v1/portal/student/results?studentId=${adminId}&schoolId=other-school`, { headers: { authorization: `Bearer ${bearer('student', ['student'])}` } });
    assert.equal(student.status, 200);
  });
  assert.equal(repository.receivedSchool, schoolId);
  assert.equal(repository.receivedStudent, studentId);
});

test('class creation is admin-only, tenant-scoped, validated and maps duplicate names safely', async () => {
  const repository = await withServer(async (url) => {
    const noAuth = await fetch(`${url}/api/v1/portal/admin/classes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'JSS 1A' }) });
    assert.equal(noAuth.status, 401);
    const wrongRole = await fetch(`${url}/api/v1/portal/admin/classes`, { method: 'POST', headers: { authorization: `Bearer ${bearer('admin', ['teacher'])}`, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'JSS 1A' }) });
    assert.equal(wrongRole.status, 403);
    const invalid = await fetch(`${url}/api/v1/portal/admin/classes`, { method: 'POST', headers: { authorization: `Bearer ${bearer('admin', ['school_admin'])}`, 'content-type': 'application/json' }, body: JSON.stringify({ name: '  ', schoolId: 'forged' }) });
    assert.equal(invalid.status, 400);
    const created = await fetch(`${url}/api/v1/portal/admin/classes?schoolId=forged`, { method: 'POST', headers: { authorization: `Bearer ${bearer('admin', ['school_admin'])}`, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'JSS 1A' }) });
    assert.equal(created.status, 201);
    assert.deepEqual((await created.json()).data, { id: '66666666-6666-4666-8666-666666666666', name: 'JSS 1A', active: true });
  });
  assert.equal(repository.receivedSchool, schoolId);
  assert.equal(repository.receivedClassName, 'JSS 1A');
});

test('duplicate classes return a stable conflict response without database details', async () => {
  await withServer(async (url, repository) => {
    repository.duplicateClass = true;
    const response = await fetch(`${url}/api/v1/portal/admin/classes`, { method: 'POST', headers: { authorization: `Bearer ${bearer('admin', ['school_admin'])}`, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'JSS 1A' }) });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: { code: 'CLASS_ALREADY_EXISTS', message: 'A class with this name already exists.' } });
  });
});

test('academic-year, term and subject setup routes validate and scope writes to the authenticated school', async () => {
  const repository = await withServer(async (url) => {
    const unauthorized = await fetch(`${url}/api/v1/portal/admin/academic-years`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: '2026/2027', startsOn: '2026-08-01', endsOn: '2027-07-31' }) });
    assert.equal(unauthorized.status, 401);
    const adminHeaders = { authorization: `Bearer ${bearer('admin', ['school_admin'])}`, 'content-type': 'application/json' };
    const invalid = await fetch(`${url}/api/v1/portal/admin/academic-years`, { method: 'POST', headers: adminHeaders, body: JSON.stringify({ name: '2026/2027', startsOn: '2027-08-01', endsOn: '2027-07-31', schoolId: 'forged' }) });
    assert.equal(invalid.status, 400);
    const year = await fetch(`${url}/api/v1/portal/admin/academic-years?schoolId=forged`, { method: 'POST', headers: adminHeaders, body: JSON.stringify({ name: '2026/2027', startsOn: '2026-08-01', endsOn: '2027-07-31' }) });
    assert.equal(year.status, 201);
    const yearId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const term = await fetch(`${url}/api/v1/portal/admin/academic-years/${yearId}/terms`, { method: 'POST', headers: adminHeaders, body: JSON.stringify({ name: 'First Term', sequence: 1, startsOn: '2026-09-01', endsOn: '2026-12-15' }) });
    assert.equal(term.status, 201);
    const subject = await fetch(`${url}/api/v1/portal/admin/subjects`, { method: 'POST', headers: adminHeaders, body: JSON.stringify({ name: 'Mathematics' }) });
    assert.equal(subject.status, 201);
  });
  assert.equal(repository.receivedSchool, schoolId);
  assert.deepEqual(repository.receivedSetup.at(-1), { name: 'Mathematics' });
});

test('academic-period and subject duplicates return conflict responses', async () => {
  await withServer(async (url, repository) => {
    repository.duplicateAcademicYear = true;
    repository.duplicateTerm = true;
    repository.duplicateSubject = true;
    const headers = { authorization: `Bearer ${bearer('admin', ['school_admin'])}`, 'content-type': 'application/json' };
    const year = await fetch(`${url}/api/v1/portal/admin/academic-years`, { method: 'POST', headers, body: JSON.stringify({ name: '2026/2027', startsOn: '2026-08-01', endsOn: '2027-07-31' }) });
    assert.equal(year.status, 409);
    assert.equal((await year.json()).error.code, 'ACADEMIC_YEAR_ALREADY_EXISTS');
    const term = await fetch(`${url}/api/v1/portal/admin/academic-years/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/terms`, { method: 'POST', headers, body: JSON.stringify({ name: 'First Term', sequence: 1, startsOn: '2026-09-01', endsOn: '2026-12-15' }) });
    assert.equal(term.status, 409);
    assert.equal((await term.json()).error.code, 'TERM_ALREADY_EXISTS');
    const subject = await fetch(`${url}/api/v1/portal/admin/subjects`, { method: 'POST', headers, body: JSON.stringify({ name: 'Mathematics' }) });
    assert.equal(subject.status, 409);
    assert.equal((await subject.json()).error.code, 'SUBJECT_ALREADY_EXISTS');
  });
});

test('class-subject endpoints validate same-school assignment contract and require Admin role', async () => {
  const repository = await withServer(async (url, repo) => {
    const classId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const yearId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const subjectId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const wrongRole = await fetch(`${url}/api/v1/portal/admin/classes/${classId}/subjects?academicYearId=${yearId}`, { headers: { authorization: `Bearer ${bearer('admin', ['teacher'])}` } });
    assert.equal(wrongRole.status, 403);
    const admin = { authorization: `Bearer ${bearer('admin', ['school_admin'])}`, 'content-type': 'application/json' };
    const forgedTenant = await fetch(`${url}/api/v1/portal/admin/classes/${classId}/subjects?academicYearId=${yearId}&schoolId=forged`, { headers: admin });
    assert.equal(forgedTenant.status, 400);
    const options = await fetch(`${url}/api/v1/portal/admin/classes/${classId}/subjects?academicYearId=${yearId}`, { headers: admin });
    assert.equal(options.status, 200);
    const invalid = await fetch(`${url}/api/v1/portal/admin/classes/${classId}/subjects`, { method: 'POST', headers: admin, body: JSON.stringify({ subjectId, academicYearId: yearId, schoolId: 'forged' }) });
    assert.equal(invalid.status, 400);
    const assigned = await fetch(`${url}/api/v1/portal/admin/classes/${classId}/subjects`, { method: 'POST', headers: admin, body: JSON.stringify({ subjectId, academicYearId: yearId }) });
    assert.equal(assigned.status, 201);
    const removed = await fetch(`${url}/api/v1/portal/admin/classes/${classId}/subjects/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee`, { method: 'DELETE', headers: admin });
    assert.equal(removed.status, 204);
    repo.duplicateAssignment = true;
    const duplicate = await fetch(`${url}/api/v1/portal/admin/classes/${classId}/subjects`, { method: 'POST', headers: admin, body: JSON.stringify({ subjectId, academicYearId: yearId }) });
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).error.code, 'CLASS_SUBJECT_ALREADY_ASSIGNED');
  });
  assert.equal(repository.receivedSchool, schoolId);
});

test('result publishing and report-card routes derive tenant, publisher and student from the session', async () => {
  const repository = await withServer(async (url) => {
    const publish = await fetch(`${url}/api/v1/portal/admin/results/publish`, {
      method: 'POST', headers: { authorization: `Bearer ${bearer('admin', ['school_admin'])}`, 'content-type': 'application/json' },
      body: JSON.stringify({ schoolId: 'other-school', membershipId: 'other-membership' }),
    });
    assert.equal(publish.status, 200);
    const report = await fetch(`${url}/api/v1/portal/student/report-card?studentId=${adminId}&schoolId=other-school`, {
      headers: { authorization: `Bearer ${bearer('student', ['student'])}` },
    });
    assert.equal(report.status, 200);
    const forbidden = await fetch(`${url}/api/v1/portal/admin/results/publish`, {
      method: 'POST', headers: { authorization: `Bearer ${bearer('student', ['student'])}` },
    });
    assert.equal(forbidden.status, 401);
  });
  assert.equal(repository.receivedSchool, schoolId);
  assert.equal(repository.receivedStudent, studentId);
  assert.equal(repository.receivedMembership, adminId);
});

test('student fee route ignores forged student and school query parameters', async () => {
  const repository = await withServer(async (url) => {
    const response = await fetch(`${url}/api/v1/portal/student/fees?studentId=${adminId}&schoolId=other-school`, {
      headers: { authorization: `Bearer ${bearer('student', ['student'])}` },
    });
    assert.equal(response.status,200);
  });
  assert.equal(repository.receivedSchool,schoolId);
  assert.equal(repository.receivedStudent,studentId);
});

test('student attendance route scopes records to the authenticated student and school', async () => {
  const repository = await withServer(async (url) => {
    const response = await fetch(`${url}/api/v1/portal/student/attendance?studentId=${adminId}&schoolId=other-school`, {
      headers: { authorization: `Bearer ${bearer('student', ['student'])}` },
    });
    assert.equal(response.status,200);
  });
  assert.equal(repository.receivedSchool,schoolId);
  assert.equal(repository.receivedStudent,studentId);
});

test('timetable routes use the authenticated school and student context', async () => {
  const repository = await withServer(async (url) => {
    const admin = await fetch(`${url}/api/v1/portal/admin/timetable?schoolId=other-school`, {
      headers: { authorization: `Bearer ${bearer('admin', ['school_admin'])}` },
    });
    assert.equal(admin.status,200);
    const student = await fetch(`${url}/api/v1/portal/student/timetable?schoolId=other-school&studentId=${adminId}`, {
      headers: { authorization: `Bearer ${bearer('student', ['student'])}` },
    });
    assert.equal(student.status,200);
  });
  assert.equal(repository.receivedSchool,schoolId);
  assert.equal(repository.receivedStudent,studentId);
});

test('attendance and timetable mutations require School Admin and bind writes to authenticated school', async () => {
  const classId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const yearId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const termId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const student = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const entryId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const context = { classId, academicYearId: yearId, termId, heldOn: '2026-10-12' };
  const timetable = { classId, academicYearId: yearId, termId, classSubjectId: null, staffId: null, weekday: 1, startsAt: '09:00', endsAt: '10:00', label: 'Assembly' };
  const repository = await withServer(async (url, repo) => {
    const headers = { authorization: `Bearer ${bearer('admin', ['school_admin'])}`, 'content-type': 'application/json' };
    const read = await fetch(`${url}/api/v1/portal/admin/attendance/session?${new URLSearchParams(context)}`, { headers });
    assert.equal(read.status, 200);
    const opened = await fetch(`${url}/api/v1/portal/admin/attendance/sessions?schoolId=forged`, { method: 'POST', headers, body: JSON.stringify(context) });
    assert.equal(opened.status, 201);
    assert.equal((await opened.json()).data.session.status, 'open');
    assert.equal(repo.receivedMembership, adminId);
    assert.equal(repo.receivedSchool, schoolId);
    repo.duplicateAttendanceSession = true;
    const duplicate = await fetch(`${url}/api/v1/portal/admin/attendance/sessions`, { method: 'POST', headers, body: JSON.stringify(context) });
    assert.equal(duplicate.status, 409);
    const saved = await fetch(`${url}/api/v1/portal/admin/attendance/sessions/${entryId}/records`, { method: 'PUT', headers, body: JSON.stringify({ records: [{ studentId: student, status: 'present' }] }) });
    assert.equal(saved.status, 200);
    const created = await fetch(`${url}/api/v1/portal/admin/timetable?schoolId=forged`, { method: 'POST', headers, body: JSON.stringify(timetable) });
    assert.equal(created.status, 201);
    const updated = await fetch(`${url}/api/v1/portal/admin/timetable/${entryId}`, { method: 'PUT', headers, body: JSON.stringify(timetable) });
    assert.equal(updated.status, 200);
    const wrongRole = await fetch(`${url}/api/v1/portal/admin/attendance/sessions`, { method: 'POST', headers: { ...headers, authorization: `Bearer ${bearer('admin', ['teacher'])}` }, body: JSON.stringify(context) });
    assert.equal(wrongRole.status, 403);
    assert.equal(repo.receivedSchool, schoolId);
  });
  assert.deepEqual(repository.receivedAttendance, { sessionId: entryId, records: [{ studentId: student, status: 'present' }] });
  assert.deepEqual(repository.receivedTimetableEntry, { id: entryId, ...timetable });
});

test('teacher management is admin-only, tenant-scoped, validated and reports duplicate conflicts', async () => {
  const staffId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const yearId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const classId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  await withServer(async (url, repository) => {
    const unauthorized = await fetch(`${url}/api/v1/portal/admin/teachers`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fullName: 'Ada Teacher' }) });
    assert.equal(unauthorized.status, 401);
    const student = await fetch(`${url}/api/v1/portal/admin/teachers`, { headers: { authorization: `Bearer ${bearer('student', ['student'])}` } });
    assert.equal(student.status, 401);
    const wrongRole = await fetch(`${url}/api/v1/portal/admin/teachers`, { headers: { authorization: `Bearer ${bearer('admin', ['teacher'])}` } });
    assert.equal(wrongRole.status, 403);

    const headers = { authorization: `Bearer ${bearer('admin', ['school_admin'])}`, 'content-type': 'application/json' };
    const invalid = await fetch(`${url}/api/v1/portal/admin/teachers`, { method: 'POST', headers, body: JSON.stringify({ fullName: 'Ada Teacher', schoolId: 'forged' }) });
    assert.equal(invalid.status, 422);
    const created = await fetch(`${url}/api/v1/portal/admin/teachers?schoolId=forged`, { method: 'POST', headers, body: JSON.stringify({ fullName: ' Ada Teacher ', email: 'ada@example.test', phone: null }) });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).data.status, 'active');
    assert.deepEqual(repository.receivedStaff, { staffId });
    assert.equal(repository.receivedSchool, schoolId);

    repository.duplicateStaff = true;
    const duplicate = await fetch(`${url}/api/v1/portal/admin/teachers`, { method: 'POST', headers, body: JSON.stringify({ fullName: 'Another', email: 'ada@example.test', phone: null }) });
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).error.code, 'STAFF_EMAIL_ALREADY_EXISTS');

    const detail = await fetch(`${url}/api/v1/portal/admin/teachers/${staffId}`, { headers });
    assert.equal(detail.status, 200);
    const missingDetail = await fetch(`${url}/api/v1/portal/admin/teachers/${classId}`, { headers });
    assert.equal(missingDetail.status, 404);
    const update = await fetch(`${url}/api/v1/portal/admin/teachers/${staffId}`, { method: 'PUT', headers, body: JSON.stringify({ fullName: 'Ada Lovelace', email: null, phone: null, status: 'inactive' }) });
    assert.equal(update.status, 200);
    assert.equal((await update.json()).data.status, 'inactive');
    const assignments = await fetch(`${url}/api/v1/portal/admin/teachers/${staffId}/assignments?academicYearId=${yearId}`, { headers });
    assert.equal(assignments.status, 200);
    const assignment = await fetch(`${url}/api/v1/portal/admin/teachers/${staffId}/assignments`, { method: 'POST', headers, body: JSON.stringify({ classId, academicYearId: yearId }) });
    assert.equal(assignment.status, 201);
    assert.equal((repository.receivedTeacherAssignment as { classSubjectId: string | null }).classSubjectId, null);
    repository.duplicateTeacherAssignment = true;
    const duplicateAssignment = await fetch(`${url}/api/v1/portal/admin/teachers/${staffId}/assignments`, { method: 'POST', headers, body: JSON.stringify({ classId, academicYearId: yearId, classSubjectId: null }) });
    assert.equal(duplicateAssignment.status, 409);
    assert.equal((await duplicateAssignment.json()).error.code, 'TEACHER_ASSIGNMENT_ALREADY_EXISTS');
    const remove = await fetch(`${url}/api/v1/portal/admin/teachers/${staffId}/assignments/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb`, { method: 'DELETE', headers });
    assert.equal(remove.status, 204);
    assert.equal(repository.receivedSchool, schoolId);
  });
});
