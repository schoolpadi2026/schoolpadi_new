import { apiRequest } from './schoolpadi-auth-api'

export type AdminDataView = 'Dashboard' | 'Students' | 'Teachers' | 'Classes' | 'Results' | 'Fees' | 'Attendance' | 'Timetable' | 'Settings'

type Numeric = number | string

export interface AdminDashboardStats {
  students: Numeric
  teachers: Numeric
  classes: Numeric
  invoiced: Numeric
  collected: Numeric
  attendance_rate: Numeric
}

export interface AdminOutstandingStudent {
  id: string
  student: string
  class: string | null
  admission_number: string
  invoiced: Numeric
  paid: Numeric
  balance: Numeric
  paid_percent: Numeric | null
  fee_status: 'paid' | 'part_paid' | 'due'
}

export interface AdminRecentPayment {
  id: string
  payer: string
  class: string | null
  amount: Numeric
  currency: string
  method: string | null
  provider_reference: string | null
  date: string
  status: 'pending' | 'confirmed' | 'failed' | 'refunded'
}

export interface AdminFeesData {
  summary: { expected: Numeric; collected: Numeric; outstanding: Numeric; collection_rate: Numeric }
  recentPayments: AdminRecentPayment[]
  outstandingStudents: AdminOutstandingStudent[]
}
export interface AdminFeeItem { id:string; academic_year_id:string; term_id:string|null; name:string; amount:Numeric; currency:string; active:boolean; academic_year?:string; term?:string|null }
export interface AdminInvoice { id:string; invoice_number:string; student_id:string; admission_number:string; student:string; class:string|null; academic_year_id:string; academic_year:string; term_id:string|null; term:string|null; status:'issued'|'part_paid'|'paid'|'void'; currency:string; issued_at:string; due_on:string|null; invoiced:Numeric; paid:Numeric; balance:Numeric; items:Array<{description:string;amount:Numeric;fee_item_id:string|null}> }
export interface AdminFeeItemInput { academicYearId:string; termId:string|null; name:string; amount:string; currency:string }
export interface AdminInvoiceInput { academicYearId:string; termId:string|null; classId:string|null; studentIds:string[]; feeItemIds:string[]; dueOn:string|null }
export interface AdminManualPaymentInput { amount:string; method:string; providerReference:string|null }

export interface AdminStudent {
  id: string
  admission_number: string
  first_name: string
  last_name: string
  gender: string | null
  status: string
  class: string | null
  invoice_count: Numeric
  invoiced: Numeric
  allocated_confirmed: Numeric
  fee_status: 'paid' | 'due' | 'part_paid' | 'not_invoiced'
  activation: AccountActivationStatus
}

export type AccountActivationState = 'not_linked'|'pending'|'expired'|'activated'|'unavailable'
export type ActivationEmailState = 'queued'|'provider_accepted'|'failed'|null
export interface AccountActivationStatus { activation_status:AccountActivationState; activation_email_status:ActivationEmailState; activation_expires_at:string|null; activation_email_accepted_at:string|null }
export type ActivationResendResult = { activationStatus:'pending'; emailStatus:'queued'|'provider_accepted'|'failed'; expiresAt:string; emailAcceptedAt:string|null }

export interface AdminStudentGuardian { id: string; full_name: string | null; email: string | null; phone: string | null; relationship: string | null; is_primary: boolean }
export interface AdminStudentEnrollment { id: string; class_id: string; class_name: string; academic_year_id: string; academic_year: string; status: 'active' | 'completed' | 'withdrawn'; enrolled_on: string; left_on: string | null }
export interface AdminStudentProfile {
  id: string
  admission_number: string
  first_name: string
  last_name: string
  gender: string | null
  status: string
  date_of_birth: string | null
  has_portal_account: boolean
  activation: AccountActivationStatus
  guardians: AdminStudentGuardian[]
  enrollments: AdminStudentEnrollment[]
}
export interface AdminStudentInput {
  admissionNumber: string
  firstName: string
  lastName: string
  gender: 'female' | 'male' | 'other' | null
  dateOfBirth: string
  guardian: { fullName: string; relationship: string; email: string | null; phone: string | null }
  enrollment: { classId: string; academicYearId: string; enrolledOn: string }
}
export type AdminStudentUpdate = AdminStudentInput
export interface AdminStudentCreated extends AdminStudentProfile { activation_email_status: 'queued'|'provider_accepted'|'failed' }

export interface AdminTeacher {
  id: string
  name: string
  email: string | null
  phone: string | null
  status: string
  has_portal_account?: boolean
  activation: AccountActivationStatus
  subjects: string[]
  classes: string[]
}

export interface AdminTeacherInput { fullName: string; email: string | null; phone: string | null }
export interface AdminTeacherCreateResult { id: string; name: string; email: string; phone: string | null; status: string; activation_email_status: 'queued'|'provider_accepted'|'failed' }
export interface AdminTeacherUpdate extends AdminTeacherInput { status: 'active' | 'inactive' }
export interface AdminTeacherAssignment {
  id: string
  staff_id: string
  class_id: string
  class_name: string
  class_subject_id: string | null
  subject_id: string | null
  subject_name: string | null
  academic_year_id: string
  academic_year: string
  is_primary: boolean
}
export interface AdminTeacherAssignmentInput { classId: string; academicYearId: string; classSubjectId: string | null }

export interface AdminClass {
  id: string
  name: string
  active: boolean
  students: Numeric
  teachers: string[]
}

export interface AdminResultSummary {
  class: string
  subject: string
  average: Numeric
  top_student: string | null
  grade: string | null
}
export interface ResultAssessmentStudent { studentId: string; admissionNumber: string; name: string; score: Numeric | null }
export interface ResultAssessment { id: string; name: string; component: 'ca'|'exam'|'other'; maximum_score: Numeric; held_on: string|null; status: 'draft'|'final'|'published'; students: ResultAssessmentStudent[] }

export type AdminCbtExamStatus = 'draft' | 'scheduled' | 'open' | 'closed' | 'published'
export interface AdminCbtExam {
  id: string
  title: string
  status: AdminCbtExamStatus
  duration_minutes: Numeric
  starts_at: string | null
  ends_at: string | null
  subject: string
  class: string
  attempts: Numeric
}
export interface AdminCbtExamQuestion { id: string; position: number; prompt: string; points: Numeric; option_id: string; option_position: number; label: string; is_correct: boolean }
export interface AdminCbtExamDetail extends Omit<AdminCbtExam, 'attempts'> { questions: AdminCbtExamQuestion[] }
export interface AdminCbtExamCreated { id: string; title: string; className: string; subject: string | null; status: AdminCbtExamStatus; durationMinutes: Numeric; questionCount: number }
export interface AdminCbtAttempt {
  id: string
  student_id: string
  admission_number: string
  student: string
  status: 'in_progress' | 'scored' | 'submitted' | 'void'
  started_at: string
  submitted_at: string | null
  score: Numeric | null
  published_at: string | null
}
export interface AdminCbtExamInput {
  title: string
  className: string
  subject: string
  questions: { q: string; options: string[]; answer: number }[]
}

export interface AdminAttendanceSummary {
  id: string
  name: string
  marked: Numeric
  present: Numeric
  absent: Numeric
  late: Numeric
  excused: Numeric
  rate: Numeric
}
export type AttendanceMark = 'present'|'absent'|'late'|'excused'
export interface AdminAttendanceSession { session: { id: string; status: 'open'|'submitted'; academic_year_id: string; term_id: string } | null; students: { student_id: string; admission_number?: string; name?: string; status: AttendanceMark|null }[] }

export interface AdminTimetableEntry {
  id: string
  class_id: string
  class_subject_id: string|null
  staff_id: string|null
  academic_year_id: string
  term_id: string|null
  weekday: number
  weekday_name: string
  starts_at: string
  ends_at: string
  label: string
  class: string
  subject: string | null
  teacher: string | null
}
export interface AdminTimetableInput { classId: string; academicYearId: string; termId: string|null; classSubjectId: string|null; staffId: string|null; weekday: number; startsAt: string; endsAt: string; label: string }

export interface AdminSettings {
  id: string
  name: string
  code: string
  email: string | null
  phone: string | null
  address: string | null
  academicYearId: string | null
  academicYear: string | null
  termId: string | null
  currentTerm: string | null
  academicYears: AdminAcademicYear[]
  terms: AdminTerm[]
}

export interface AdminAcademicYear { id: string; name: string; starts_on: string; ends_on: string; status: 'planned' | 'active' | 'closed' }
export interface AdminTerm { id: string; academic_year_id: string; name: string; sequence: number; starts_on: string; ends_on: string; status: 'planned' | 'active' | 'closed' }
export interface AdminSubject { id: string; name: string; active: boolean }
export interface AdminClassSubject { id: string; class_id: string; subject_id: string; academic_year_id: string; subject_name: string; subject_active: boolean }
export interface AdminClassSubjectOptions { classId: string; academicYearId: string; assigned: AdminClassSubject[]; available: AdminSubject[] }
export interface PeriodInput { name: string; startsOn: string; endsOn: string }
export interface TermInput extends PeriodInput { sequence: number }

export interface AdminSettingsUpdate {
  name: string
  email: string
  phone: string
  address: string
  academicYearId?: string
  termId?: string
}

export type AdminViewData =
  | { view: 'Dashboard'; dashboard: AdminDashboardStats; fees: AdminFeesData; settings: AdminSettings | null }
  | { view: 'Students'; students: AdminStudent[] }
  | { view: 'Teachers'; teachers: AdminTeacher[] }
  | { view: 'Classes'; classes: AdminClass[] }
  | { view: 'Results'; results: AdminResultSummary[] }
  | { view: 'Fees'; fees: AdminFeesData }
  | { view: 'Attendance'; attendance: AdminAttendanceSummary[] }
  | { view: 'Timetable'; timetable: AdminTimetableEntry[] }
  | { view: 'Settings'; settings: AdminSettings | null }

const CACHE_TTL_MS = 20_000
const responseCache = new Map<string, { promise: Promise<unknown>; expiresAt: number }>()

function cacheKey(schoolId: string, path: string): string {
  return `${schoolId}:${path}`
}

function getSchoolResource<T>(schoolId: string, path: string, force = false): Promise<T> {
  const key = cacheKey(schoolId, path)
  const cached = responseCache.get(key)
  if (!force && cached && cached.expiresAt > Date.now()) return cached.promise as Promise<T>

  const promise = apiRequest<T>(path).catch((error: unknown) => {
    responseCache.delete(key)
    throw error
  })
  responseCache.set(key, { promise, expiresAt: Date.now() + CACHE_TTL_MS })
  return promise
}

export function invalidateAdminPageData(schoolId: string, view?: AdminDataView): void {
  const paths: Record<AdminDataView, string[]> = {
    Dashboard: ['/portal/admin/dashboard', '/portal/admin/fees', '/portal/admin/settings'],
    Students: ['/portal/admin/students'],
    Teachers: ['/portal/admin/teachers'],
    Classes: ['/portal/admin/classes'],
    Results: ['/portal/admin/results'],
    Fees: ['/portal/admin/fees'],
    Attendance: ['/portal/admin/attendance'],
    Timetable: ['/portal/admin/timetable'],
    Settings: ['/portal/admin/settings'],
  }
  const targets = view ? paths[view] : Object.values(paths).flat()
  for (const path of targets) responseCache.delete(cacheKey(schoolId, path))
}

export function clearAdminPageDataCache(): void {
  responseCache.clear()
}

export function loadAdminSettings(schoolId: string, force = false): Promise<AdminSettings | null> {
  return getSchoolResource<AdminSettings | null>(schoolId, '/portal/admin/settings', force)
}

export async function loadStudentAdmissionOptions(): Promise<{ classes: AdminClass[]; academicYears: AdminAcademicYear[] }> {
  const [classes, academicYears] = await Promise.all([
    apiRequest<AdminClass[]>('/portal/admin/classes'),
    apiRequest<AdminAcademicYear[]>('/portal/admin/academic-years'),
  ])
  return { classes, academicYears }
}

export function getAdminStudent(studentId: string): Promise<AdminStudentProfile> {
  return apiRequest(`/portal/admin/students/${encodeURIComponent(studentId)}`)
}

export async function resendStudentActivation(schoolId:string,studentId:string):Promise<ActivationResendResult> {
  const result=await apiRequest<ActivationResendResult>(`/portal/admin/students/${encodeURIComponent(studentId)}/activation/resend`,{method:'POST',body:'{}'});
  invalidateAdminPageData(schoolId); return result;
}

export async function createAdminStudent(schoolId: string, value: AdminStudentInput): Promise<AdminStudentCreated> {
  const created = await apiRequest<AdminStudentCreated>('/portal/admin/students', { method: 'POST', body: JSON.stringify(value) })
  invalidateAdminPageData(schoolId)
  return created
}

export async function updateAdminStudent(schoolId: string, studentId: string, value: AdminStudentUpdate): Promise<AdminStudentProfile> {
  const updated = await apiRequest<AdminStudentProfile>(`/portal/admin/students/${encodeURIComponent(studentId)}`, { method: 'PUT', body: JSON.stringify(value) })
  invalidateAdminPageData(schoolId)
  return updated
}

export async function loadAdminViewData(view: AdminDataView, schoolId: string, force = false): Promise<AdminViewData> {
  if (force) invalidateAdminPageData(schoolId, view)
  switch (view) {
    case 'Dashboard': {
      const [dashboard, fees, settings] = await Promise.all([
        getSchoolResource<AdminDashboardStats>(schoolId, '/portal/admin/dashboard', force),
        getSchoolResource<AdminFeesData>(schoolId, '/portal/admin/fees', force),
        getSchoolResource<AdminSettings | null>(schoolId, '/portal/admin/settings', force),
      ])
      return { view, dashboard, fees, settings }
    }
    case 'Students': return { view, students: await getSchoolResource(schoolId, '/portal/admin/students', force) }
    case 'Teachers': return { view, teachers: await getSchoolResource(schoolId, '/portal/admin/teachers', force) }
    case 'Classes': return { view, classes: await getSchoolResource(schoolId, '/portal/admin/classes', force) }
    case 'Results': return { view, results: await getSchoolResource(schoolId, '/portal/admin/results', force) }
    case 'Fees': return { view, fees: await getSchoolResource(schoolId, '/portal/admin/fees', force) }
    case 'Attendance': return { view, attendance: await getSchoolResource(schoolId, '/portal/admin/attendance', force) }
    case 'Timetable': return { view, timetable: await getSchoolResource(schoolId, '/portal/admin/timetable', force) }
    case 'Settings': return { view, settings: await getSchoolResource(schoolId, '/portal/admin/settings', force) }
  }
}

export function publishAdminResults(): Promise<{ publishedResults: number; publishedAssessments: number; alreadyPublished: boolean }> {
  return apiRequest('/portal/admin/results/publish', { method: 'POST' })
}
export function loadResultAssessments(context: { academicYearId: string; termId: string; classId: string; classSubjectId: string }): Promise<ResultAssessment[]> {
  return apiRequest(`/portal/admin/results/assessments?${new URLSearchParams(context)}`)
}
export function createResultAssessment(value: { academicYearId: string; termId: string; classId: string; classSubjectId: string; name: string; component: 'ca'|'exam'|'other'; maximumScore: number; heldOn: string|null }): Promise<ResultAssessment> {
  return apiRequest('/portal/admin/results/assessments', { method: 'POST', body: JSON.stringify(value) })
}
export function saveResultScores(assessmentId: string, scores: Array<{ studentId: string; score: number|null }>): Promise<{ updated: number }> {
  return apiRequest(`/portal/admin/results/assessments/${encodeURIComponent(assessmentId)}/scores`, { method: 'PUT', body: JSON.stringify({ scores }) })
}
export function finalizeResultAssessment(assessmentId: string): Promise<{ id: string; status: 'final' }> {
  return apiRequest(`/portal/admin/results/assessments/${encodeURIComponent(assessmentId)}/finalize`, { method: 'POST', body: '{}' })
}
export function loadAdminFeeItems(yearId:string):Promise<AdminFeeItem[]> { return apiRequest(`/portal/admin/fees/items?academicYearId=${encodeURIComponent(yearId)}`) }
export function saveAdminFeeItem(value:AdminFeeItemInput, feeItemId?:string):Promise<AdminFeeItem> { return apiRequest(`/portal/admin/fees/items${feeItemId ? `/${encodeURIComponent(feeItemId)}` : ''}`, { method:feeItemId ? 'PUT' : 'POST', body:JSON.stringify(feeItemId ? {...value,active:true} : value) }) }
export function updateAdminFeeItem(value:AdminFeeItemInput & {active:boolean}, feeItemId:string):Promise<AdminFeeItem> { return apiRequest(`/portal/admin/fees/items/${encodeURIComponent(feeItemId)}`, { method:'PUT', body:JSON.stringify(value) }) }
export function loadAdminInvoices(yearId:string):Promise<AdminInvoice[]> { return apiRequest(`/portal/admin/fees/invoices?academicYearId=${encodeURIComponent(yearId)}`) }
export function generateAdminInvoices(value:AdminInvoiceInput):Promise<{invoicesCreated:number;studentsBilled:number;duplicateFeeAssignments:number}> { return apiRequest('/portal/admin/fees/invoices', {method:'POST',body:JSON.stringify(value)}) }
export function recordAdminPayment(invoiceId:string,value:AdminManualPaymentInput):Promise<{id:string;amount:Numeric;status:string}> { return apiRequest(`/portal/admin/fees/invoices/${encodeURIComponent(invoiceId)}/payments`, {method:'POST',body:JSON.stringify(value)}) }
export function getAdminAttendanceSession(context: { classId: string; academicYearId: string; termId: string; heldOn: string }): Promise<AdminAttendanceSession> {
  return apiRequest(`/portal/admin/attendance/session?${new URLSearchParams(context)}`)
}
export async function openAdminAttendanceSession(schoolId: string, context: { classId: string; academicYearId: string; termId: string; heldOn: string }): Promise<AdminAttendanceSession> {
  const result = await apiRequest<AdminAttendanceSession>('/portal/admin/attendance/sessions', { method: 'POST', body: JSON.stringify(context) })
  invalidateAdminPageData(schoolId)
  return result
}
export async function saveAdminAttendanceRecords(schoolId: string, sessionId: string, records: Array<{ studentId: string; status: AttendanceMark }>): Promise<{ sessionId: string; status: 'submitted'; updated: number }> {
  const result = await apiRequest<{ sessionId: string; status: 'submitted'; updated: number }>(`/portal/admin/attendance/sessions/${encodeURIComponent(sessionId)}/records`, { method: 'PUT', body: JSON.stringify({ records }) })
  invalidateAdminPageData(schoolId)
  return result
}
export async function createAdminTimetableEntry(schoolId: string, value: AdminTimetableInput): Promise<AdminTimetableEntry> {
  const result = await apiRequest<AdminTimetableEntry>('/portal/admin/timetable', { method: 'POST', body: JSON.stringify(value) })
  invalidateAdminPageData(schoolId, 'Timetable')
  return result
}
export async function updateAdminTimetableEntry(schoolId: string, entryId: string, value: AdminTimetableInput): Promise<AdminTimetableEntry> {
  const result = await apiRequest<AdminTimetableEntry>(`/portal/admin/timetable/${encodeURIComponent(entryId)}`, { method: 'PUT', body: JSON.stringify(value) })
  invalidateAdminPageData(schoolId, 'Timetable')
  return result
}

export function listAdminCbtExams(status?: AdminCbtExamStatus): Promise<AdminCbtExam[]> {
  const query = status ? `?${new URLSearchParams({ status })}` : ''
  return apiRequest(`/portal/admin/exams${query}`)
}

export function getAdminCbtExam(examId: string): Promise<AdminCbtExamDetail> {
  return apiRequest(`/portal/admin/exams/${encodeURIComponent(examId)}`)
}

export function createAdminCbtExam(value: AdminCbtExamInput): Promise<AdminCbtExamCreated> {
  return apiRequest('/portal/admin/exams', { method: 'POST', body: JSON.stringify(value) })
}

export function updateAdminCbtExam(examId: string, value: AdminCbtExamInput): Promise<{ id: string; updated: boolean }> {
  return apiRequest(`/portal/admin/exams/${encodeURIComponent(examId)}`, { method: 'PUT', body: JSON.stringify(value) })
}

export function publishAdminCbtExam(examId: string, schedule?: { startsAt: string | null; endsAt: string | null }): Promise<{ id: string; status: 'open' | 'scheduled' }> {
  return apiRequest(`/portal/admin/exams/${encodeURIComponent(examId)}/publish`, {
    method: 'POST', body: JSON.stringify(schedule ?? {}),
  })
}

export function closeAdminCbtExam(examId: string): Promise<{ id: string; status: 'closed' }> {
  return apiRequest(`/portal/admin/exams/${encodeURIComponent(examId)}/close`, { method: 'POST', body: '{}' })
}

export function releaseAdminCbtResults(examId: string): Promise<{ id: string; status: 'published' }> {
  return apiRequest(`/portal/admin/exams/${encodeURIComponent(examId)}/release-results`, { method: 'POST', body: '{}' })
}

export function listAdminCbtAttempts(examId: string): Promise<AdminCbtAttempt[]> {
  return apiRequest(`/portal/admin/exams/${encodeURIComponent(examId)}/attempts`)
}

export async function updateAdminSettings(schoolId: string, settings: AdminSettingsUpdate): Promise<AdminSettings | null> {
  const updated = await apiRequest<AdminSettings | null>('/portal/admin/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  })
  invalidateAdminPageData(schoolId)
  return updated
}

export async function createAdminClass(schoolId: string, name: string): Promise<AdminClass> {
  const created = await apiRequest<AdminClass>('/portal/admin/classes', {
    method: 'POST',
    body: JSON.stringify({ name }),
  })
  invalidateAdminPageData(schoolId)
  return created
}

export async function createAcademicYear(schoolId: string, value: PeriodInput): Promise<AdminAcademicYear> {
  const created = await apiRequest<AdminAcademicYear>('/portal/admin/academic-years', { method: 'POST', body: JSON.stringify(value) })
  invalidateAdminPageData(schoolId)
  return created
}

export async function updateAcademicYear(schoolId: string, yearId: string, value: PeriodInput & { status: AdminAcademicYear['status'] }): Promise<AdminAcademicYear> {
  const updated = await apiRequest<AdminAcademicYear>(`/portal/admin/academic-years/${encodeURIComponent(yearId)}`, { method: 'PUT', body: JSON.stringify(value) })
  invalidateAdminPageData(schoolId)
  return updated
}

export async function createAcademicTerm(schoolId: string, yearId: string, value: TermInput): Promise<AdminTerm> {
  const created = await apiRequest<AdminTerm>(`/portal/admin/academic-years/${encodeURIComponent(yearId)}/terms`, { method: 'POST', body: JSON.stringify(value) })
  invalidateAdminPageData(schoolId)
  return created
}

export async function updateAcademicTerm(schoolId: string, yearId: string, termId: string, value: TermInput): Promise<AdminTerm> {
  const updated = await apiRequest<AdminTerm>(`/portal/admin/academic-years/${encodeURIComponent(yearId)}/terms/${encodeURIComponent(termId)}`, { method: 'PUT', body: JSON.stringify(value) })
  invalidateAdminPageData(schoolId)
  return updated
}

export function loadAdminSubjects(): Promise<AdminSubject[]> {
  return apiRequest('/portal/admin/subjects')
}

export async function createAdminSubject(schoolId: string, name: string): Promise<AdminSubject> {
  const created = await apiRequest<AdminSubject>('/portal/admin/subjects', { method: 'POST', body: JSON.stringify({ name }) })
  invalidateAdminPageData(schoolId)
  return created
}

export async function updateAdminSubject(schoolId: string, subjectId: string, value: { name: string; active: boolean }): Promise<AdminSubject> {
  const updated = await apiRequest<AdminSubject>(`/portal/admin/subjects/${encodeURIComponent(subjectId)}`, { method: 'PUT', body: JSON.stringify(value) })
  invalidateAdminPageData(schoolId)
  return updated
}

export function loadClassSubjectOptions(classId: string, academicYearId: string): Promise<AdminClassSubjectOptions> {
  const query = new URLSearchParams({ academicYearId })
  return apiRequest(`/portal/admin/classes/${encodeURIComponent(classId)}/subjects?${query}`)
}

export async function assignSubjectToClass(schoolId: string, classId: string, subjectId: string, academicYearId: string): Promise<AdminClassSubject> {
  const assignment = await apiRequest<AdminClassSubject>(`/portal/admin/classes/${encodeURIComponent(classId)}/subjects`, { method: 'POST', body: JSON.stringify({ subjectId, academicYearId }) })
  invalidateAdminPageData(schoolId)
  return assignment
}

export async function removeSubjectFromClass(schoolId: string, classId: string, assignmentId: string): Promise<void> {
  await apiRequest(`/portal/admin/classes/${encodeURIComponent(classId)}/subjects/${encodeURIComponent(assignmentId)}`, { method: 'DELETE' })
  invalidateAdminPageData(schoolId)
}

export async function createAdminTeacher(schoolId: string, value: AdminTeacherInput): Promise<AdminTeacherCreateResult> {
  const teacher = await apiRequest<AdminTeacherCreateResult>('/portal/admin/teachers', { method: 'POST', body: JSON.stringify(value) })
  invalidateAdminPageData(schoolId, 'Teachers')
  return teacher
}
export async function resendTeacherActivation(schoolId:string,staffId:string):Promise<ActivationResendResult> {
  const result=await apiRequest<ActivationResendResult>(`/portal/admin/teachers/${encodeURIComponent(staffId)}/activation/resend`,{method:'POST',body:'{}'});
  invalidateAdminPageData(schoolId); return result;
}

export interface TeacherAssignmentSelf { id: string; class_id: string; class_name: string; academic_year_id: string; academic_year: string; class_subject_id: string | null; subject_name: string | null; term_id: string | null; term_name: string | null }
export interface TeacherRosterStudent { id: string; admission_number: string; name: string; status: string }
export async function loadTeacherAssignments(): Promise<TeacherAssignmentSelf[]> { return apiRequest('/portal/admin/teacher/assignments') }
export async function loadTeacherStudents(classId: string, academicYearId: string, classSubjectId: string | null): Promise<TeacherRosterStudent[]> {
  const query = new URLSearchParams({ classId, academicYearId, classSubjectId: classSubjectId ?? 'null' })
  return apiRequest(`/portal/admin/teacher/students?${query}`)
}
export async function loadTeacherTimetable(): Promise<{ id: string; class_id: string; class: string; academic_year_id: string; academic_year: string; term_id: string | null; term: string | null; weekday: number; starts_at: string; ends_at: string; label: string; subject: string | null }[]> { return apiRequest('/portal/admin/teacher/timetable') }
export async function getTeacherAttendanceSession(value: { classId: string; academicYearId: string; termId: string; heldOn: string }): Promise<AdminAttendanceSession> { return apiRequest(`/portal/admin/teacher/attendance/session?${new URLSearchParams(value)}`) }
export async function openTeacherAttendanceSession(value: { classId: string; academicYearId: string; termId: string; heldOn: string }): Promise<AdminAttendanceSession> { return apiRequest('/portal/admin/teacher/attendance/sessions', { method: 'POST', body: JSON.stringify(value) }) }
export async function saveTeacherAttendanceRecords(sessionId: string, records: { studentId: string; status: AttendanceMark }[]): Promise<{ sessionId: string; status: string; updated: number }> { return apiRequest(`/portal/admin/teacher/attendance/sessions/${encodeURIComponent(sessionId)}/records`, { method: 'PUT', body: JSON.stringify({ records }) }) }

export async function getAdminTeacher(staffId: string): Promise<AdminTeacher> {
  return apiRequest(`/portal/admin/teachers/${encodeURIComponent(staffId)}`)
}

export async function updateAdminTeacher(schoolId: string, staffId: string, value: AdminTeacherUpdate): Promise<Pick<AdminTeacher, 'id' | 'name' | 'email' | 'phone' | 'status'>> {
  const teacher = await apiRequest<Pick<AdminTeacher, 'id' | 'name' | 'email' | 'phone' | 'status'>>(`/portal/admin/teachers/${encodeURIComponent(staffId)}`, { method: 'PUT', body: JSON.stringify(value) })
  invalidateAdminPageData(schoolId, 'Teachers')
  return teacher
}

export async function loadAdminTeacherAssignments(staffId: string, academicYearId: string): Promise<AdminTeacherAssignment[]> {
  const query = new URLSearchParams({ academicYearId })
  return apiRequest(`/portal/admin/teachers/${encodeURIComponent(staffId)}/assignments?${query}`)
}

export async function createAdminTeacherAssignment(schoolId: string, staffId: string, value: AdminTeacherAssignmentInput): Promise<AdminTeacherAssignment> {
  const assignment = await apiRequest<AdminTeacherAssignment>(`/portal/admin/teachers/${encodeURIComponent(staffId)}/assignments`, { method: 'POST', body: JSON.stringify(value) })
  invalidateAdminPageData(schoolId, 'Teachers')
  return assignment
}

export async function updateAdminTeacherAssignment(schoolId: string, staffId: string, assignmentId: string, value: AdminTeacherAssignmentInput): Promise<AdminTeacherAssignment> {
  const assignment = await apiRequest<AdminTeacherAssignment>(`/portal/admin/teachers/${encodeURIComponent(staffId)}/assignments/${encodeURIComponent(assignmentId)}`, { method: 'PUT', body: JSON.stringify(value) })
  invalidateAdminPageData(schoolId, 'Teachers')
  return assignment
}

export async function removeAdminTeacherAssignment(schoolId: string, staffId: string, assignmentId: string): Promise<void> {
  await apiRequest(`/portal/admin/teachers/${encodeURIComponent(staffId)}/assignments/${encodeURIComponent(assignmentId)}`, { method: 'DELETE' })
  invalidateAdminPageData(schoolId, 'Teachers')
}
