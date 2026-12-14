import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test, { afterEach } from 'node:test'
import ts from 'typescript'

const authSource = await readFile(new URL('../lib/schoolpadi-auth-api.ts', import.meta.url), 'utf8')
const authCompiled = ts.transpile(authSource, { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 })
const authUrl = `data:text/javascript;base64,${Buffer.from(authCompiled).toString('base64')}`
const auth = await import(authUrl)
const studentApiSource = await readFile(new URL('../lib/student-portal-api.ts', import.meta.url), 'utf8')
const studentApiCompiled = ts.transpile(studentApiSource.replace("'./schoolpadi-auth-api'", `'${authUrl}'`), { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 })
const studentApi = await import(`data:text/javascript;base64,${Buffer.from(studentApiCompiled).toString('base64')}`)

const originalFetch = globalThis.fetch
const originalApiUrl = process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalApiUrl === undefined) delete process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL
  else process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = originalApiUrl
  auth.setAccessToken(null)
  studentApi.clearStudentPortalCache()
})

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify({ data }), { status, headers: { 'content-type': 'application/json' } })
}

test('Student overview requests use authenticated API, cookies, and no browser authority IDs', async () => {
  process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = 'https://api.schoolpadi.test/api/v1'
  auth.setAccessToken('student-access-token')
  const calls = []
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init })
    if (String(input).endsWith('/portal/student/overview')) return jsonResponse({ profile: { id: 's1' }, results: [], fees: { invoices: [], lines: [], payments: [], summary: {} }, attendance: { records: [], termAttendanceRate: 0 }, stats: {} })
    if (String(input).endsWith('/portal/student/timetable')) return jsonResponse([])
    throw new Error(`Unexpected endpoint ${String(input)}`)
  }
  const [first, duplicate] = await Promise.all([
    studentApi.loadStudentViewData('Overview', 'student-a'),
    studentApi.loadStudentViewData('Overview', 'student-a'),
  ])
  assert.deepEqual(first, duplicate)
  assert.equal(calls.length, 2)
  assert.ok(calls.every(({ url }) => url.startsWith('https://api.schoolpadi.test/api/v1/portal/student/')))
  assert.ok(calls.every(({ url }) => {
    const parsed = new URL(url)
    return !parsed.pathname.includes('student-a') && parsed.search === ''
  }))
  assert.ok(calls.every(({ init }) => init.credentials === 'include'))
  assert.ok(calls.every(({ init }) => new Headers(init.headers).get('authorization') === 'Bearer student-access-token'))
})

test('all Student views call their existing backend contracts and tolerate empty records', async () => {
  const expected = {
    Results: '/results', Exams: '/exams', Fees: '/fees', Attendance: '/attendance',
    Timetable: '/timetable', Settings: '/settings',
  }
  const called = []
  globalThis.fetch = async (input) => {
    const url = String(input)
    called.push(url)
    if (url.endsWith('/settings')) return jsonResponse({ fullName: 'Student', parentEmail: null, parentPhone: null })
    if (url.endsWith('/fees')) return jsonResponse({ invoices: [], lines: [], payments: [], summary: { fee_status: 'not_invoiced' } })
    if (url.endsWith('/attendance')) return jsonResponse({ records: [], termAttendanceRate: 0 })
    return jsonResponse([])
  }
  for (const [view, endpoint] of Object.entries(expected)) {
    const result = await studentApi.loadStudentViewData(view, `student-for-${view}`)
    assert.ok(called.some((url) => url.endsWith(`/portal/student${endpoint}`)), `${view} calls its backend route`)
    if (view === 'Results') assert.deepEqual(result.results, [])
    if (view === 'Exams') assert.deepEqual(result.exams, [])
    if (view === 'Timetable') assert.deepEqual(result.timetable, [])
    if (view === 'Attendance') assert.deepEqual(result.attendance.records, [])
    if (view === 'Fees') assert.deepEqual(result.fees.invoices, [])
  }
})

test('Student cached responses are isolated by authenticated student identity', async () => {
  let calls = 0
  globalThis.fetch = async () => jsonResponse([{ subject: `subject-${++calls}` }])
  const [first, second] = await Promise.all([
    studentApi.loadStudentViewData('Results', 'student-one'),
    studentApi.loadStudentViewData('Results', 'student-two'),
  ])
  assert.equal(calls, 2)
  assert.notEqual(first.results[0].subject, second.results[0].subject)
})

test('Student API failures retain backend messages and failed requests are not cached', async () => {
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    if (calls === 1) return new Response(JSON.stringify({ error: { code: 'TEMPORARY', message: 'Try again later.' } }), { status: 503, headers: { 'content-type': 'application/json' } })
    return jsonResponse([])
  }
  await assert.rejects(studentApi.loadStudentViewData('Results', 'student-error'), /Try again later/)
  assert.deepEqual((await studentApi.loadStudentViewData('Results', 'student-error')).results, [])
  assert.equal(calls, 2)
})

test('Student API requests share the existing refresh flow after an authenticated 401', async () => {
  auth.setAccessToken('expired-access-token')
  const calls = []
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    calls.push({ url, init })
    if (url.endsWith('/portal/student/attendance')) {
      if (new Headers(init.headers).get('authorization') === 'Bearer expired-access-token') {
        return new Response(JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Expired.' } }), { status: 401, headers: { 'content-type': 'application/json' } })
      }
      return jsonResponse({ records: [], termAttendanceRate: 0 })
    }
    if (url.endsWith('/auth/refresh')) {
      return jsonResponse({ accessToken: 'refreshed-student-token', tokenType: 'Bearer', expiresIn: 900, user: { portal: 'student' } })
    }
    throw new Error(`Unexpected endpoint ${url}`)
  }

  const attendance = await studentApi.loadStudentViewData('Attendance', 'student-cache-scope')
  assert.deepEqual(attendance.attendance.records, [])
  assert.equal(calls.filter(({ url }) => url.endsWith('/auth/refresh')).length, 1)
  assert.equal(calls.filter(({ url }) => url.endsWith('/portal/student/attendance')).length, 2)
  assert.equal(new Headers(calls[2].init.headers).get('authorization'), 'Bearer refreshed-student-token')
  assert.ok(calls.every(({ init }) => init.credentials === 'include'))
})

test('Student settings update sends only supported profile fields and invalidates cached settings', async () => {
  const calls = []
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init })
    if (String(input).endsWith('/settings')) return jsonResponse({ fullName: 'New Name', parentEmail: null, parentPhone: '0800000000' })
    if (String(input).endsWith('/overview')) return jsonResponse({ profile: { class: 'JSS 2A' }, results: [], fees: {}, attendance: {}, stats: {} })
    throw new Error(`Unexpected endpoint ${String(input)}`)
  }
  const updated = await studentApi.updateStudentSettings('student-a', { fullName: 'New Name', parentEmail: null, parentPhone: '0800000000' })
  assert.deepEqual(updated, { fullName: 'New Name', parentEmail: null, parentPhone: '0800000000' })
  assert.deepEqual(JSON.parse(calls[0].init.body), { fullName: 'New Name', parentEmail: null, parentPhone: '0800000000' })
  assert.equal(calls[0].url.includes('student-a'), false)
  assert.equal(calls[0].url.includes('schoolId'), false)
})

test('CBT create/resume, answer save, submit and released-result requests match the existing contract', async () => {
  const calls = []
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init })
    if (String(input).endsWith('/exams/exam-1/attempts')) return jsonResponse({ id: 'attempt-1', exam_id: 'exam-1', status: 'in_progress', remaining_seconds: 600, questions: [] })
    if (String(input).endsWith('/exam-attempts/attempt-1') && !String(input).endsWith('/result')) return jsonResponse({ id: 'attempt-1', exam_id: 'exam-1', status: 'in_progress', remaining_seconds: 500, questions: [] })
    if (String(input).endsWith('/answers')) return jsonResponse({ saved: true })
    if (String(input).endsWith('/submit')) return jsonResponse({ id: 'attempt-1', status: 'scored', submitted_at: '2026-01-01T10:00:00Z', score: null, released: false })
    if (String(input).endsWith('/result')) return jsonResponse({ id: 'attempt-1', exam_id: 'exam-1', title: 'Maths', status: 'scored', submitted_at: '2026-01-01T10:00:00Z', score: 8, released: true, maximum_score: 10 })
    throw new Error(`Unexpected endpoint ${String(input)}`)
  }
  await studentApi.startStudentExam('exam-1')
  await studentApi.resumeStudentExam('attempt-1')
  assert.deepEqual(await studentApi.saveStudentExamAnswer('attempt-1', 'question-1', 'option-2'), { saved: true })
  const submitted = await studentApi.submitStudentExam('attempt-1')
  const result = await studentApi.getStudentExamResult('attempt-1')
  assert.equal(submitted.released, false)
  assert.equal(submitted.score, null)
  assert.equal(result.released, true)
  assert.equal(calls[0].init.method, 'POST')
  assert.deepEqual(JSON.parse(calls[0].init.body), {})
  assert.equal(calls[1].init.method ?? 'GET', 'GET')
  assert.equal(calls[2].init.method, 'PUT')
  assert.deepEqual(JSON.parse(calls[2].init.body), { questionId: 'question-1', optionId: 'option-2' })
  assert.equal(calls[3].init.method, 'POST')
  assert.deepEqual(JSON.parse(calls[3].init.body), {})
  assert.ok(calls.every(({ url }) => !url.includes('studentId') && !url.includes('schoolId')))
})

test('attempt rows group options by question without exposing answer keys', async () => {
  const questions = studentApi.groupStudentAttemptQuestions([
    { id: 'q2', position: 2, prompt: 'Second?', option_id: 'o2b', option_position: 2, label: 'B', selected_option_id: null },
    { id: 'q1', position: 1, prompt: 'First?', option_id: 'o1b', option_position: 2, label: 'B', selected_option_id: 'o1b' },
    { id: 'q1', position: 1, prompt: 'First?', option_id: 'o1a', option_position: 1, label: 'A', selected_option_id: 'o1b' },
  ])
  assert.deepEqual(questions.map(({ id }) => id), ['q1', 'q2'])
  assert.deepEqual(questions[0].options.map(({ id }) => id), ['o1a', 'o1b'])
  assert.equal(questions[0].selectedOptionId, 'o1b')
  assert.equal(Object.hasOwn(questions[0], 'answer'), false)
  assert.equal(Object.hasOwn(questions[0], 'correctOptionIndex'), false)
  const componentSource = await readFile(new URL('../components/portal/cbt-exam.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(componentSource, /correctOptionIndex|\banswer\s*:/)
})

test('report-card endpoint returns data, without pretending to download a PDF', async () => {
  let url
  globalThis.fetch = async (input) => {
    url = String(input)
    return jsonResponse({ school: { name: 'School', code: 'SCH' }, student: { id: 's1', admissionNumber: 'A1', name: 'Student' }, class: 'Class', academicYear: '2025/26', term: 'First Term', subjects: [] })
  }
  const report = await studentApi.getStudentReportCard()
  assert.equal(report.term, 'First Term')
  assert.ok(url.endsWith('/portal/student/report-card'))
})

test('Paystack checkout and callback use the authenticated student fee endpoints', async () => {
  process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = 'https://api.schoolpadi.test/api/v1'
  auth.setAccessToken('student-access-token')
  const calls = []
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init })
    return jsonResponse(calls.length === 1
      ? { authorizationUrl: 'https://checkout.paystack.com/access', reference: 'SP-ref' }
      : { status: 'confirmed', reference: 'SP-ref' })
  }
  const checkout = await studentApi.initializeStudentPayment('invoice-id', '125.50')
  const verified = await studentApi.verifyStudentPayment(checkout.reference)
  assert.equal(checkout.authorizationUrl, 'https://checkout.paystack.com/access')
  assert.equal(verified.status, 'confirmed')
  assert.equal(calls[0].url, 'https://api.schoolpadi.test/api/v1/portal/student/fees/payments')
  assert.deepEqual(JSON.parse(calls[0].init.body), { invoiceId: 'invoice-id', amount: '125.50' })
  assert.equal(calls[1].url, 'https://api.schoolpadi.test/api/v1/portal/student/fees/payments/verify')
  assert.deepEqual(JSON.parse(calls[1].init.body), { reference: 'SP-ref' })
  assert.ok(calls.every(({ init }) => new Headers(init.headers).get('Authorization') === 'Bearer student-access-token'))
})
