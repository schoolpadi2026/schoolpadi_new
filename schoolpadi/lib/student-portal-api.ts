import { apiRequest } from './schoolpadi-auth-api'

export type StudentView = 'Overview' | 'Results' | 'Exams' | 'Fees' | 'Attendance' | 'Timetable' | 'Settings'
export type Numeric = number | string

export interface StudentAssessment {
  assessment: string
  component: 'ca' | 'exam' | 'other'
  maximum_score: Numeric
  score: Numeric | null
  grade: string | null
}

export interface StudentResult {
  subject: string
  ca: Numeric | null
  exam: Numeric | null
  total: Numeric | null
  grade: string | null
  assessments: StudentAssessment[]
}

export interface StudentProfile {
  id: string
  admission_number: string
  first_name: string
  last_name: string
  full_name: string
  status: string
  class: string | null
  academicYear: string | null
  termId: string | null
  term: string | null
}

export interface StudentInvoice {
  id: string
  invoice_number: string
  status: string
  currency: string
  issued_at: string
  due_on: string | null
  invoiced: Numeric
  paid: Numeric
  balance: Numeric
  fee_status: 'paid' | 'part_paid' | 'due'
}

export interface StudentInvoiceLine {
  invoice_id: string
  description: string
  amount: Numeric
}

export interface StudentPayment {
  id: string
  currency: string
  amount: Numeric
  method: string | null
  status: 'pending' | 'confirmed' | 'failed' | 'refunded'
  date: string
  description: string
  provider_reference: string | null
}

export interface StudentFees {
  invoices: StudentInvoice[]
  lines: StudentInvoiceLine[]
  payments: StudentPayment[]
  summary: {
    invoice_count: Numeric
    invoiced: Numeric
    paid: Numeric
    balance: Numeric
    fee_status: 'not_invoiced' | 'paid' | 'part_paid' | 'due'
  }
}

export interface StudentAttendance {
  held_on: string
  status: 'present' | 'absent' | 'late' | 'excused'
}

export interface StudentAttendanceData {
  records: StudentAttendance[]
  termAttendanceRate: Numeric
}

export interface StudentTimetableEntry {
  id: string
  weekday: number
  weekday_name: string
  starts_at: string
  ends_at: string
  label: string
  subject: string | null
  teacher: string | null
  class: string
}

export interface StudentSettings {
  fullName: string
  parentEmail: string | null
  parentPhone: string | null
}

export type StudentSettingsUpdate = StudentSettings

export interface StudentReportCard {
  school: { name: string; code: string }
  student: { id: string; admissionNumber: string; name: string }
  class: string
  academicYear: string
  term: string
  subjects: StudentResult[]
}

export interface StudentExam {
  id: string
  title: string
  duration_minutes: Numeric
  starts_at: string | null
  ends_at: string | null
  subject: string
  questions: Numeric
  active_attempt_id: string | null
}

export interface StudentAttemptQuestionOption {
  id: string
  position: number
  prompt: string
  option_id: string
  option_position: number
  label: string
  selected_option_id: string | null
}

export interface StudentExamAttempt {
  id: string
  exam_id: string
  status: 'in_progress' | 'scored' | 'submitted'
  started_at: string
  deadline_at: string
  remaining_seconds: number
  title: string
  duration_minutes: Numeric
  questions: StudentAttemptQuestionOption[]
}

export interface GroupedStudentAttemptQuestion {
  id: string
  position: number
  prompt: string
  options: { id: string; position: number; label: string }[]
  selectedOptionId: string | null
}

export function groupStudentAttemptQuestions(rows: StudentAttemptQuestionOption[]): GroupedStudentAttemptQuestion[] {
  const questions = new Map<string, GroupedStudentAttemptQuestion>()
  for (const row of rows) {
    const question = questions.get(row.id) ?? {
      id: row.id,
      position: row.position,
      prompt: row.prompt,
      options: [],
      selectedOptionId: row.selected_option_id,
    }
    question.options.push({ id: row.option_id, position: row.option_position, label: row.label })
    if (question.selectedOptionId === null && row.selected_option_id !== null) question.selectedOptionId = row.selected_option_id
    questions.set(row.id, question)
  }
  return [...questions.values()]
    .map((question) => ({ ...question, options: question.options.sort((a, b) => a.position - b.position) }))
    .sort((a, b) => a.position - b.position)
}

export interface StudentExamResult {
  id: string
  exam_id: string
  title: string
  status: 'scored' | 'submitted'
  submitted_at: string
  score: Numeric | null
  released: boolean
  maximum_score: Numeric
}

export interface StudentExamSubmission {
  id: string
  status: 'scored' | 'submitted'
  submitted_at: string
  score: Numeric | null
  released: boolean
}

export interface StudentOverview {
  profile: StudentProfile
  results: StudentResult[]
  fees: StudentFees
  attendance: StudentAttendanceData
  stats: { term_average: Numeric | null; position: Numeric | null; class_size: Numeric | null }
}

export type StudentViewData =
  | { view: 'Overview'; overview: StudentOverview; timetable: StudentTimetableEntry[] }
  | { view: 'Results'; results: StudentResult[] }
  | { view: 'Exams'; exams: StudentExam[] }
  | { view: 'Fees'; fees: StudentFees }
  | { view: 'Attendance'; attendance: StudentAttendanceData }
  | { view: 'Timetable'; timetable: StudentTimetableEntry[] }
  | { view: 'Settings'; settings: StudentSettings | null; profile: StudentProfile | null }

const CACHE_TTL_MS = 20_000
const cache = new Map<string, { promise: Promise<unknown>; expiresAt: number }>()

function scopedKey(studentId: string, path: string): string {
  // The identity is only a client cache partition. Backend access remains session-scoped.
  return `${studentId}:${path}`
}

function getResource<T>(studentId: string, path: string, force = false): Promise<T> {
  const key = scopedKey(studentId, path)
  const current = cache.get(key)
  if (!force && current && current.expiresAt > Date.now()) return current.promise as Promise<T>
  const promise = apiRequest<T>(path).catch((error: unknown) => {
    cache.delete(key)
    throw error
  })
  cache.set(key, { promise, expiresAt: Date.now() + CACHE_TTL_MS })
  return promise
}

const paths: Record<StudentView, string[]> = {
  Overview: ['/portal/student/overview', '/portal/student/timetable'],
  Results: ['/portal/student/results'],
  Exams: ['/portal/student/exams'],
  Fees: ['/portal/student/fees'],
  Attendance: ['/portal/student/attendance'],
  Timetable: ['/portal/student/timetable'],
  Settings: ['/portal/student/settings', '/portal/student/overview'],
}

export function invalidateStudentPortalData(studentId: string, view?: StudentView): void {
  for (const path of view ? paths[view] : Object.values(paths).flat()) cache.delete(scopedKey(studentId, path))
}

export function clearStudentPortalCache(): void {
  cache.clear()
}

export async function loadStudentViewData(view: StudentView, studentId: string, force = false): Promise<StudentViewData> {
  if (force) invalidateStudentPortalData(studentId, view)
  switch (view) {
    case 'Overview': {
      const [overview, timetable] = await Promise.all([
        getResource<StudentOverview>(studentId, '/portal/student/overview', force),
        getResource<StudentTimetableEntry[]>(studentId, '/portal/student/timetable', force),
      ])
      return { view, overview, timetable }
    }
    case 'Results': return { view, results: await getResource(studentId, '/portal/student/results', force) }
    case 'Exams': return { view, exams: await getResource(studentId, '/portal/student/exams', force) }
    case 'Fees': return { view, fees: await getResource(studentId, '/portal/student/fees', force) }
    case 'Attendance': return { view, attendance: await getResource(studentId, '/portal/student/attendance', force) }
    case 'Timetable': return { view, timetable: await getResource(studentId, '/portal/student/timetable', force) }
    case 'Settings': {
      const [settings, overview] = await Promise.all([
        getResource<StudentSettings | null>(studentId, '/portal/student/settings', force),
        getResource<StudentOverview>(studentId, '/portal/student/overview', force),
      ])
      return { view, settings, profile: overview.profile }
    }
  }
}

export function getStudentReportCard(): Promise<StudentReportCard> {
  return apiRequest('/portal/student/report-card')
}

export async function initializeStudentPayment(invoiceId: string, amount: string): Promise<{ authorizationUrl: string; reference: string }> {
  return apiRequest('/portal/student/fees/payments', { method: 'POST', body: JSON.stringify({ invoiceId, amount }) })
}

export async function verifyStudentPayment(reference: string): Promise<{ status: string; reference: string }> {
  return apiRequest('/portal/student/fees/payments/verify', { method: 'POST', body: JSON.stringify({ reference }) })
}

export function listStudentExams(studentId: string, force = false): Promise<StudentExam[]> {
  return getResource(studentId, '/portal/student/exams', force)
}

export function startStudentExam(examId: string): Promise<StudentExamAttempt> {
  return apiRequest(`/portal/student/exams/${encodeURIComponent(examId)}/attempts`, { method: 'POST', body: '{}' })
}

export function resumeStudentExam(attemptId: string): Promise<StudentExamAttempt> {
  return apiRequest(`/portal/student/exam-attempts/${encodeURIComponent(attemptId)}`)
}

export function saveStudentExamAnswer(attemptId: string, questionId: string, optionId: string): Promise<{ saved: boolean }> {
  return apiRequest(`/portal/student/exam-attempts/${encodeURIComponent(attemptId)}/answers`, {
    method: 'PUT',
    body: JSON.stringify({ questionId, optionId }),
  })
}

export function submitStudentExam(attemptId: string): Promise<StudentExamSubmission> {
  return apiRequest(`/portal/student/exam-attempts/${encodeURIComponent(attemptId)}/submit`, { method: 'POST', body: '{}' })
}

export function getStudentExamResult(attemptId: string): Promise<StudentExamResult> {
  return apiRequest(`/portal/student/exam-attempts/${encodeURIComponent(attemptId)}/result`)
}

export async function updateStudentSettings(studentId: string, update: StudentSettingsUpdate): Promise<StudentSettings | null> {
  const result = await apiRequest<StudentSettings | null>('/portal/student/settings', {
    method: 'PUT',
    body: JSON.stringify(update),
  })
  invalidateStudentPortalData(studentId)
  return result
}
