import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test, { afterEach } from 'node:test'
import ts from 'typescript'

const authSource = await readFile(new URL('../lib/schoolpadi-auth-api.ts', import.meta.url), 'utf8')
const authCompiled = ts.transpile(authSource, { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 })
const auth = await import(`data:text/javascript;base64,${Buffer.from(authCompiled).toString('base64')}`)
const authUrl = `data:text/javascript;base64,${Buffer.from(authCompiled).toString('base64')}`
const adminSource = await readFile(new URL('../lib/admin-portal-api.ts', import.meta.url), 'utf8')
const adminCompiled = ts.transpile(adminSource.replace("'./schoolpadi-auth-api'", `'${authUrl}'`), { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 })
const admin = await import(`data:text/javascript;base64,${Buffer.from(adminCompiled).toString('base64')}`)

const originalFetch = globalThis.fetch
const originalApiUrl = process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalApiUrl === undefined) delete process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL
  else process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = originalApiUrl
  auth.setAccessToken(null)
  admin.clearAdminPageDataCache()
})

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify({ data }), { status, headers: { 'content-type': 'application/json' } })
}

test('Dashboard loads authenticated school summaries and avoids duplicate requests while cached', async () => {
  process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = 'https://api.schoolpadi.test/api/v1'
  auth.setAccessToken('in-memory-token')
  const calls = []
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init })
    const path = String(input)
    if (path.endsWith('/portal/admin/dashboard')) return jsonResponse({ students: 22, teachers: 4, classes: 3, attendance_rate: '91.5' })
    if (path.endsWith('/portal/admin/fees')) return jsonResponse({ summary: { expected: '1000', collected: '750', outstanding: '250', collection_rate: 75 }, recentPayments: [], outstandingStudents: [] })
    if (path.endsWith('/portal/admin/settings')) return jsonResponse({ id: 'school-1', name: 'School One', code: 'S1', email: null, phone: null, address: null, academicYearId: 'year-1', academicYear: '2025/2026', termId: 'term-1', currentTerm: 'First Term', academicYears: [], terms: [] })
    throw new Error(`Unexpected endpoint ${path}`)
  }

  const [dashboard, cachedDashboard] = await Promise.all([
    admin.loadAdminViewData('Dashboard', 'school-1'),
    admin.loadAdminViewData('Dashboard', 'school-1'),
  ])
  assert.deepEqual(dashboard, cachedDashboard)
  assert.equal(dashboard.dashboard.students, 22)
  assert.equal(dashboard.fees.summary.outstanding, '250')
  assert.equal(dashboard.settings.currentTerm, 'First Term')
  assert.equal(calls.length, 3)
  assert.ok(calls.every(({ url }) => url.startsWith('https://api.schoolpadi.test/api/v1/portal/admin/')))
  assert.ok(calls.every(({ init }) => init.credentials === 'include'))
  assert.ok(calls.every(({ init }) => new Headers(init.headers).get('authorization') === 'Bearer in-memory-token'))
  assert.ok(calls.every(({ url }) => !url.includes('school-1')))
})

test('each Admin data view uses its verified API endpoint', async () => {
  const endpointByView = {
    Students: '/students', Teachers: '/teachers', Classes: '/classes', Results: '/results',
    Fees: '/fees', Attendance: '/attendance', Timetable: '/timetable', Settings: '/settings',
  }
  const called = []
  globalThis.fetch = async (input) => {
    const url = String(input)
    called.push(url)
    const view = Object.keys(endpointByView).find((candidate) => url.endsWith(`/portal/admin${endpointByView[candidate]}`))
    if (view === 'Students' || view === 'Teachers' || view === 'Classes' || view === 'Results' || view === 'Attendance' || view === 'Timetable') return jsonResponse([])
    if (view === 'Fees') return jsonResponse({ summary: { expected: 0, collected: 0, outstanding: 0, collection_rate: 0 }, recentPayments: [], outstandingStudents: [] })
    return jsonResponse(null)
  }
  for (const [view, endpoint] of Object.entries(endpointByView)) {
    await admin.loadAdminViewData(view, `school-${view}`)
    assert.ok(called.some((url) => url.endsWith(`/portal/admin${endpoint}`)), `${view} endpoint called`)
  }
})

test('failed Admin API requests reject and are not retained as cached data', async () => {
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    if (calls === 1) return new Response(JSON.stringify({ error: { message: 'Unavailable' } }), { status: 503, headers: { 'content-type': 'application/json' } })
    return jsonResponse([])
  }
  await assert.rejects(admin.loadAdminViewData('Students', 'school-fail'), /Unavailable/)
  const result = await admin.loadAdminViewData('Students', 'school-fail')
  assert.deepEqual(result.students, [])
  assert.equal(calls, 2)
})

test('cached Admin responses remain isolated by authenticated school scope', async () => {
  let calls = 0
  globalThis.fetch = async () => jsonResponse([{ id: `record-${++calls}` }])
  const [first, second] = await Promise.all([
    admin.loadAdminViewData('Students', 'school-one'),
    admin.loadAdminViewData('Students', 'school-two'),
  ])
  assert.equal(calls, 2)
  assert.notEqual(first.students[0].id, second.students[0].id)
})

test('results publication posts to the existing workflow and settings updates use the validated contract', async () => {
  const calls = []
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init })
    if (String(input).endsWith('/results/publish')) return jsonResponse({ publishedResults: 7, publishedAssessments: 2, alreadyPublished: false })
    return jsonResponse({ id: 'school-1', name: 'Updated School', code: 'S1', email: 'office@example.test', phone: '0800000000', address: 'Address', academicYearId: 'year-1', academicYear: '2025/2026', termId: 'term-1', currentTerm: 'First Term', academicYears: [], terms: [] })
  }
  const published = await admin.publishAdminResults()
  const updated = await admin.updateAdminSettings('school-1', { name: 'Updated School', email: 'office@example.test', phone: '0800000000', address: 'Address', academicYearId: 'year-1', termId: 'term-1' })
  assert.equal(published.publishedResults, 7)
  assert.equal(updated.name, 'Updated School')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.body, undefined)
  assert.equal(calls[1].init.method, 'PUT')
  assert.deepEqual(JSON.parse(calls[1].init.body), { name: 'Updated School', email: 'office@example.test', phone: '0800000000', address: 'Address', academicYearId: 'year-1', termId: 'term-1' })
})

test('class creation posts only the class name and invalidates cached Admin data', async () => {
  const calls = []
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init })
    if (init.method === 'POST') return jsonResponse({ id: 'class-1', name: 'JSS 1A', active: true, students: 0, teachers: [] }, 201)
    return jsonResponse([])
  }
  await admin.loadAdminViewData('Classes', 'school-class')
  const created = await admin.createAdminClass('school-class', 'JSS 1A')
  await admin.loadAdminViewData('Classes', 'school-class')
  assert.equal(created.id, 'class-1')
  assert.equal(calls[1].url.endsWith('/portal/admin/classes'), true)
  assert.equal(calls[1].init.method, 'POST')
  assert.deepEqual(JSON.parse(calls[1].init.body), { name: 'JSS 1A' })
  assert.equal(calls.length, 3)
})

test('student admission, profile reads and updates use the existing tenant-scoped API contracts', async () => {
  process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = 'https://api.schoolpadi.test/api/v1'
  auth.setAccessToken('admin-token')
  const calls = []
  globalThis.fetch = async (input, init = {}) => {
    calls.push({ url: String(input), init })
    if (String(input).endsWith('/classes')) return jsonResponse([{ id: 'class-1', name: 'JSS 1A', active: true, students: 0, teachers: [] }])
    if (String(input).endsWith('/academic-years')) return jsonResponse([{ id: 'year-1', name: '2026/2027', starts_on: '2026-08-01', ends_on: '2027-07-31', status: 'active' }])
    if (init.method === 'POST') return jsonResponse({ id: 'student-1', admission_number: 'ADM-1', activation_email_status: 'queued' }, 201)
    if (init.method === 'PUT') return jsonResponse({ id: 'student-1', admission_number: 'ADM-1' })
    if (String(input).endsWith('/students/student-1')) return jsonResponse({ id: 'student-1', admission_number: 'ADM-1', guardians: [], enrollments: [] })
    if (String(input).endsWith('/students')) return jsonResponse([{ id: 'student-1' }])
    throw new Error(`Unexpected student endpoint ${init.method} ${input}`)
  }
  const value = {
    admissionNumber: 'ADM-1', firstName: 'Ada', lastName: 'Student', gender: null,
    dateOfBirth: '2015-04-03',
    guardian: { fullName: 'Parent Student', relationship: 'Parent', email: 'parent@example.test', phone: null },
    enrollment: { classId: 'class-1', academicYearId: 'year-1', enrolledOn: '2026-08-15' },
  }
  const options = await admin.loadStudentAdmissionOptions()
  const created = await admin.createAdminStudent('school-1', value)
  const profile = await admin.getAdminStudent('student-1')
  await admin.updateAdminStudent('school-1', 'student-1', value)
  await admin.loadAdminViewData('Students', 'school-1')
  assert.equal(options.classes[0].id, 'class-1')
  assert.equal(options.academicYears[0].id, 'year-1')
  assert.equal(created.id, 'student-1')
  assert.equal(created.activation_email_status, 'queued')
  assert.equal(profile.id, 'student-1')
  assert.deepEqual(calls.map(({ url }) => url.replace('https://api.schoolpadi.test/api/v1', '')), [
    '/portal/admin/classes', '/portal/admin/academic-years', '/portal/admin/students',
    '/portal/admin/students/student-1', '/portal/admin/students/student-1', '/portal/admin/students',
  ])
  assert.deepEqual(JSON.parse(calls[2].init.body), value)
  assert.equal(JSON.parse(calls[4].init.body).initialPassword, undefined)
  assert.ok(calls.every(({ url }) => !url.includes('school-1')))
  assert.ok(calls.every(({ init }) => new Headers(init.headers).get('authorization') === 'Bearer admin-token'))
})

test('student and teacher resend helpers call their activation endpoints and invalidate cached Admin data', async () => {
  auth.setAccessToken('admin-token')
  const calls = []
  globalThis.fetch = async (input, init = {}) => {
    calls.push({ url: String(input), init })
    return jsonResponse({ activationStatus: 'pending', emailStatus: 'queued', expiresAt: '2026-12-11T12:00:00.000Z', emailAcceptedAt: null })
  }
  await admin.loadAdminViewData('Students', 'activation-school')
  await admin.resendStudentActivation('activation-school', 'student-1')
  await admin.resendTeacherActivation('activation-school', 'staff-1')
  assert.equal(calls[1].init.method, 'POST')
  assert.deepEqual(JSON.parse(calls[1].init.body), {})
  assert.ok(calls[1].url.endsWith('/portal/admin/students/student-1/activation/resend'))
  assert.ok(calls[2].url.endsWith('/portal/admin/teachers/staff-1/activation/resend'))
  assert.ok(calls.every(({ init }) => new Headers(init.headers).get('authorization') === 'Bearer admin-token'))
  await admin.loadAdminViewData('Students', 'activation-school')
  assert.equal(calls.length, 4)
})

test('teacher roster requests carry the selected class-subject assignment including class-wide assignments', async () => {
  const calls = []
  globalThis.fetch = async (input) => { calls.push(String(input)); return jsonResponse([]) }
  await admin.loadTeacherStudents('class-a', 'year-a', 'subject-math')
  await admin.loadTeacherStudents('class-a', 'year-a', null)
  const rosterQueries = calls.map((url) => new URL(url).searchParams)
  assert.equal(rosterQueries[0].get('classId'), 'class-a')
  assert.equal(rosterQueries[0].get('academicYearId'), 'year-a')
  assert.equal(rosterQueries[0].get('classSubjectId'), 'subject-math')
  assert.equal(rosterQueries[1].get('classSubjectId'), 'null')
})

test('Admin CBT helpers cover exam drafts, lifecycle actions and school-scoped attempts', async () => {
  process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = 'https://api.schoolpadi.test/api/v1'
  auth.setAccessToken('admin-token')
  const calls = []
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input)
    calls.push({ url, init })
    if (url.endsWith('/exams?status=draft')) return jsonResponse([{ id: 'exam-1', title: 'Mathematics First Term', status: 'draft', duration_minutes: 20, attempts: 0 }])
    if (url.endsWith('/exams/exam-1/attempts')) return jsonResponse([{ id: 'attempt-1', student: 'Ada Student', admission_number: 'ADM-1', status: 'scored', published_at: null, score: 8 }])
    if (init.method === 'POST' && url.endsWith('/exams')) return jsonResponse({ id: 'exam-1', title: 'Mathematics First Term', status: 'draft', questionCount: 1 }, 201)
    if (init.method === 'PUT') return jsonResponse({ id: 'exam-1', updated: true })
    if (url.endsWith('/publish')) return jsonResponse({ id: 'exam-1', status: 'scheduled' })
    if (url.endsWith('/close')) return jsonResponse({ id: 'exam-1', status: 'closed' })
    if (url.endsWith('/release-results')) return jsonResponse({ id: 'exam-1', status: 'published' })
    return jsonResponse({ id: 'exam-1', title: 'Mathematics First Term', status: 'draft', duration_minutes: 20, class: 'JSS 1A', subject: 'Mathematics', starts_at: null, ends_at: null, questions: [] })
  }
  const payload = { title: 'Mathematics First Term', className: 'JSS 1A', subject: 'Mathematics', questions: [{ q: '2 + 2?', options: ['1', '2', '3', '4'], answer: 3 }] }
  assert.equal((await admin.listAdminCbtExams('draft'))[0].id, 'exam-1')
  assert.equal((await admin.createAdminCbtExam(payload)).id, 'exam-1')
  assert.equal((await admin.getAdminCbtExam('exam-1')).class, 'JSS 1A')
  assert.equal((await admin.updateAdminCbtExam('exam-1', payload)).updated, true)
  assert.equal((await admin.publishAdminCbtExam('exam-1', { startsAt: '2026-08-01T09:00:00Z', endsAt: '2026-08-01T10:00:00Z' })).status, 'scheduled')
  assert.equal((await admin.closeAdminCbtExam('exam-1')).status, 'closed')
  assert.equal((await admin.releaseAdminCbtResults('exam-1')).status, 'published')
  assert.equal((await admin.listAdminCbtAttempts('exam-1'))[0].student, 'Ada Student')
  assert.deepEqual(calls.map(({ url, init }) => [url.replace('https://api.schoolpadi.test/api/v1', ''), init.method ?? 'GET']), [
    ['/portal/admin/exams?status=draft', 'GET'], ['/portal/admin/exams', 'POST'],
    ['/portal/admin/exams/exam-1', 'GET'], ['/portal/admin/exams/exam-1', 'PUT'],
    ['/portal/admin/exams/exam-1/publish', 'POST'], ['/portal/admin/exams/exam-1/close', 'POST'],
    ['/portal/admin/exams/exam-1/release-results', 'POST'], ['/portal/admin/exams/exam-1/attempts', 'GET'],
  ])
  assert.deepEqual(JSON.parse(calls[1].init.body), payload)
  assert.deepEqual(JSON.parse(calls[4].init.body), { startsAt: '2026-08-01T09:00:00Z', endsAt: '2026-08-01T10:00:00Z' })
  assert.ok(calls.every(({ init }) => new Headers(init.headers).get('authorization') === 'Bearer admin-token'))
  assert.ok(calls.every(({ url }) => !url.includes('school-1')))
})

test('academic period, subject and class-subject API helpers use the school-scoped contracts', async () => {
  auth.setAccessToken('admin-token')
  const calls = []
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init })
    if (init.method === 'DELETE') return new Response(null, { status: 204 })
    const url = String(input)
    if (url.endsWith('/subjects') && (init.method ?? 'GET') === 'GET') return jsonResponse([{ id: 'subject-1', name: 'Mathematics', active: true }])
    if (url.includes('/classes/class-1/subjects?')) return jsonResponse({ classId: 'class-1', academicYearId: 'year-1', assigned: [], available: [] })
    if (url.endsWith('/subjects') && init.method === 'POST') return jsonResponse({ id: 'subject-1', name: 'Mathematics', active: true }, 201)
    if (url.endsWith('/subjects/subject-1')) return jsonResponse({ id: 'subject-1', name: 'Mathematics', active: false })
    if (url.endsWith('/classes/class-1/subjects')) return jsonResponse({ id: 'assignment-1', class_id: 'class-1', subject_id: 'subject-1', academic_year_id: 'year-1' }, 201)
    if (url.includes('/terms')) return jsonResponse({ id: 'term-1', academic_year_id: 'year-1', name: 'First Term', sequence: 1, starts_on: '2026-09-01', ends_on: '2026-12-15', status: 'planned' }, init.method === 'POST' ? 201 : 200)
    if (url.endsWith('/academic-years/year-1')) return jsonResponse({ id: 'year-1', name: '2026/2027', starts_on: '2026-08-01', ends_on: '2027-07-31', status: 'planned' })
    if (url.endsWith('/academic-years')) return jsonResponse({ id: 'year-1', name: '2026/2027', starts_on: '2026-08-01', ends_on: '2027-07-31', status: 'planned' }, 201)
    throw new Error(`Unexpected endpoint: ${init.method} ${url}`)
  }
  const period = { name: '2026/2027', startsOn: '2026-08-01', endsOn: '2027-07-31' }
  await admin.createAcademicYear('school-1', period)
  await admin.updateAcademicYear('school-1', 'year-1', { ...period, status: 'planned' })
  const term = { name: 'First Term', sequence: 1, startsOn: '2026-09-01', endsOn: '2026-12-15' }
  await admin.createAcademicTerm('school-1', 'year-1', term)
  await admin.updateAcademicTerm('school-1', 'year-1', 'term-1', term)
  await admin.createAdminSubject('school-1', 'Mathematics')
  await admin.loadAdminSubjects()
  await admin.updateAdminSubject('school-1', 'subject-1', { name: 'Mathematics', active: false })
  const options = await admin.loadClassSubjectOptions('class-1', 'year-1')
  assert.equal(options.classId, 'class-1')
  await admin.assignSubjectToClass('school-1', 'class-1', 'subject-1', 'year-1')
  await admin.removeSubjectFromClass('school-1', 'class-1', 'assignment-1')
  assert.equal(calls.length, 10)
  assert.ok(calls.every(({ init }) => init.credentials === 'include'))
  assert.ok(calls.every(({ init }) => new Headers(init.headers).get('authorization') === 'Bearer admin-token'))
  assert.deepEqual(JSON.parse(calls[0].init.body), period)
  assert.deepEqual(JSON.parse(calls[4].init.body), { name: 'Mathematics' })
  assert.equal(calls[7].url.endsWith('/classes/class-1/subjects?academicYearId=year-1'), true)
  assert.deepEqual(JSON.parse(calls[8].init.body), { subjectId: 'subject-1', academicYearId: 'year-1' })
  assert.equal(calls[9].init.method, 'DELETE')
})

test('teacher profile and assignment helpers use school-scoped API routes and supported payload fields', async () => {
  auth.setAccessToken('admin-token')
  const calls = []
  globalThis.fetch = async (input, init = {}) => {
    calls.push({ url: String(input), init })
    if (init.method === 'DELETE') return new Response(null, { status: 204 })
    if (String(input).includes('/assignments?')) return jsonResponse([])
    if (init.method === 'POST' && String(input).endsWith('/teachers')) return jsonResponse({ id: 'staff-1', name: 'Ada Teacher', status: 'active' }, 201)
    if (init.method === 'PUT' && String(input).endsWith('/staff-1')) return jsonResponse({ id: 'staff-1', name: 'Ada Lovelace', status: 'inactive' })
    if (init.method === 'POST' && String(input).endsWith('/assignments')) return jsonResponse({ id: 'assignment-1', class_id: 'class-1', class_subject_id: null })
    if (init.method === 'PUT') return jsonResponse({ id: 'assignment-1', class_id: 'class-1', class_subject_id: 'class-subject-1' })
    if (String(input).endsWith('/teachers/staff-1')) return jsonResponse({ id: 'staff-1', name: 'Ada Teacher', classes: [], subjects: [] })
    throw new Error(`Unexpected teacher endpoint ${String(input)}`)
  }
  const created = await admin.createAdminTeacher('cache-school', { fullName: 'Ada Teacher', email: 'ada@example.test', phone: null })
  await admin.getAdminTeacher('staff-1')
  await admin.updateAdminTeacher('cache-school', 'staff-1', { fullName: 'Ada Lovelace', email: null, phone: null, status: 'inactive' })
  await admin.loadAdminTeacherAssignments('staff-1', 'year-1')
  await admin.createAdminTeacherAssignment('cache-school', 'staff-1', { classId: 'class-1', academicYearId: 'year-1', classSubjectId: null })
  await admin.updateAdminTeacherAssignment('cache-school', 'staff-1', 'assignment-1', { classId: 'class-1', academicYearId: 'year-1', classSubjectId: 'class-subject-1' })
  await admin.removeAdminTeacherAssignment('cache-school', 'staff-1', 'assignment-1')
  assert.equal(created.name, 'Ada Teacher')
  assert.deepEqual(JSON.parse(calls[0].init.body), { fullName: 'Ada Teacher', email: 'ada@example.test', phone: null })
  assert.ok(calls.every(({ url }) => url.includes('/portal/admin/teachers')))
  assert.ok(calls.every(({ url }) => !url.includes('cache-school')))
  assert.equal(calls[3].url.endsWith('/teachers/staff-1/assignments?academicYearId=year-1'), true)
  assert.equal(calls.at(-1).init.method, 'DELETE')
  assert.ok(calls.every(({ init }) => new Headers(init.headers).get('authorization') === 'Bearer admin-token'))
})

test('result assessment helpers use the authenticated score-entry contracts', async () => {
  process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = 'https://api.schoolpadi.test/api/v1'
  auth.setAccessToken('admin-token')
  const calls = []
  globalThis.fetch = async (input, init = {}) => {
    calls.push({ url: String(input), init })
    if (init.method === 'POST' && String(input).endsWith('/results/assessments')) return jsonResponse({ id: 'assessment-1', status: 'draft' }, 201)
    if (init.method === 'PUT') return jsonResponse({ updated: 1 })
    if (String(input).endsWith('/finalize')) return jsonResponse({ id: 'assessment-1', status: 'final' })
    return jsonResponse([])
  }
  const context = { academicYearId: 'year-1', termId: 'term-1', classId: 'class-1', classSubjectId: 'subject-link-1' }
  await admin.loadResultAssessments(context)
  await admin.createResultAssessment({ ...context, name: 'CA 1', component: 'ca', maximumScore: 20, heldOn: null })
  await admin.saveResultScores('assessment-1', [{ studentId: 'student-1', score: 0 }])
  await admin.finalizeResultAssessment('assessment-1')
  assert.equal(calls[0].url, `https://api.schoolpadi.test/api/v1/portal/admin/results/assessments?${new URLSearchParams(context)}`)
  assert.deepEqual(JSON.parse(calls[1].init.body), { ...context, name: 'CA 1', component: 'ca', maximumScore: 20, heldOn: null })
  assert.deepEqual(JSON.parse(calls[2].init.body), { scores: [{ studentId: 'student-1', score: 0 }] })
  assert.ok(calls.every(({ init }) => new Headers(init.headers).get('authorization') === 'Bearer admin-token'))
})

test('attendance and timetable helpers persist through authenticated school-admin endpoints', async () => {
  process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = 'https://api.schoolpadi.test/api/v1'
  auth.setAccessToken('admin-token')
  const calls = []
  globalThis.fetch = async (input, init = {}) => {
    calls.push({ url: String(input), init })
    if (String(input).endsWith('/attendance/session?classId=class-1&academicYearId=year-1&termId=term-1&heldOn=2026-10-12')) return jsonResponse({ session: null, students: [{ student_id: 'student-1', status: null }] })
    if (String(input).endsWith('/attendance/sessions')) return jsonResponse({ session: { id: 'session-1', status: 'open' }, students: [] }, 201)
    if (String(input).endsWith('/records')) return jsonResponse({ sessionId: 'session-1', status: 'submitted', updated: 1 })
    if (init.method === 'POST' && String(input).endsWith('/timetable')) return jsonResponse({ id: 'entry-1', label: 'Mathematics' }, 201)
    if (init.method === 'PUT' && String(input).endsWith('/entry-1')) return jsonResponse({ id: 'entry-1', label: 'Mathematics' })
    throw new Error(`Unexpected attendance/timetable endpoint ${String(input)}`)
  }
  const context = { classId: 'class-1', academicYearId: 'year-1', termId: 'term-1', heldOn: '2026-10-12' }
  await admin.getAdminAttendanceSession(context)
  await admin.openAdminAttendanceSession('school-1', context)
  await admin.saveAdminAttendanceRecords('school-1', 'session-1', [{ studentId: 'student-1', status: 'present' }])
  const entry = { classId: 'class-1', academicYearId: 'year-1', termId: null, classSubjectId: 'cs-1', staffId: 'staff-1', weekday: 1, startsAt: '09:00', endsAt: '10:00', label: 'Mathematics' }
  await admin.createAdminTimetableEntry('school-1', entry)
  await admin.updateAdminTimetableEntry('school-1', 'entry-1', entry)
  assert.equal(calls.length, 5)
  assert.deepEqual(JSON.parse(calls[1].init.body), context)
  assert.deepEqual(JSON.parse(calls[2].init.body), { records: [{ studentId: 'student-1', status: 'present' }] })
  assert.deepEqual(JSON.parse(calls[3].init.body), entry)
  assert.equal(calls[4].url.endsWith('/portal/admin/timetable/entry-1'), true)
  assert.ok(calls.every(({ init }) => new Headers(init.headers).get('authorization') === 'Bearer admin-token'))
})

test('fee item, invoice and manual payment helpers use authenticated admin endpoints', async () => {
  process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = 'https://api.schoolpadi.test/api/v1'
  auth.setAccessToken('admin-token')
  const calls=[]
  globalThis.fetch=async(input,init={})=>{calls.push({url:String(input),init});if(String(input).includes('/fees/items?'))return jsonResponse([]);if(String(input).includes('/fees/invoices?'))return jsonResponse([]);if(init.method==='POST'&&String(input).endsWith('/fees/items'))return jsonResponse({id:'fee-1',name:'Tuition'},201);if(init.method==='PUT'&&String(input).endsWith('/fees/items/fee-1'))return jsonResponse({id:'fee-1',active:false});if(init.method==='POST'&&String(input).endsWith('/fees/invoices'))return jsonResponse({invoicesCreated:1,studentsBilled:1,duplicateFeeAssignments:0},201);if(init.method==='POST'&&String(input).endsWith('/invoices/invoice-1/payments'))return jsonResponse({id:'payment-1',status:'confirmed'},201);throw new Error(`Unexpected fee endpoint ${String(input)}`)}
  await admin.loadAdminFeeItems('year-1')
  await admin.loadAdminInvoices('year-1')
  const fee={academicYearId:'year-1',termId:null,name:'Tuition',amount:'125.50',currency:'NGN'}
  await admin.saveAdminFeeItem(fee)
  await admin.updateAdminFeeItem({...fee,active:false},'fee-1')
  await admin.generateAdminInvoices({academicYearId:'year-1',termId:null,classId:'class-1',studentIds:[],feeItemIds:['fee-1'],dueOn:null})
  await admin.recordAdminPayment('invoice-1',{amount:'25.50',method:'Cash',providerReference:null})
  assert.ok(calls.every(({url})=>url.includes('/portal/admin/fees')))
  assert.deepEqual(JSON.parse(calls[2].init.body),fee)
  assert.deepEqual(JSON.parse(calls[3].init.body),{...fee,active:false})
  assert.equal(JSON.parse(calls[4].init.body).classId,'class-1')
  assert.deepEqual(JSON.parse(calls[5].init.body),{amount:'25.50',method:'Cash',providerReference:null})
  assert.ok(calls.every(({init})=>new Headers(init.headers).get('authorization')==='Bearer admin-token'))
})
