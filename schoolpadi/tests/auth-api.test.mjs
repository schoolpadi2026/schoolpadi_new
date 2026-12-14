import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test, { afterEach } from 'node:test'
import ts from 'typescript'

// Transpile the production TypeScript module to an in-memory ESM module so these
// tests use Node's built-in runner without adding a frontend test framework.
const source = await readFile(new URL('../lib/schoolpadi-auth-api.ts', import.meta.url), 'utf8')
const compiled = ts.transpile(source, { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 })
const api = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
const { activateStudentAccount, activateStaffAccount, apiRequest, getAccessToken, getCurrentUser, hasPortalAccess, login, logout, restoreSession, SchoolPadiApiError, setAccessToken, validateUser } = api

const originalFetch = globalThis.fetch
const originalApiUrl = process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL
const originalWindow = globalThis.window
const student = {
  id: 'user-1', email: 'student@example.test', portal: 'student', roles: ['student'],
  school: { id: 'school-1', code: 'SCH' }, student: { id: 'student-1', name: 'Student One' },
}

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalApiUrl === undefined) delete process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL
  else process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = originalApiUrl
  if (originalWindow === undefined) delete globalThis.window
  else globalThis.window = originalWindow
  setAccessToken(null)
})

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
}

test('student login sends only credentials, includes the refresh cookie and keeps access token in memory', async () => {
  let request
  globalThis.fetch = async (_input, init) => {
    request = init
    return jsonResponse({ data: { accessToken: 'access-token', tokenType: 'Bearer', expiresIn: 600, user: student } })
  }

  const result = await login('student', '  BFA/2024/0421  ', 'private-password')
  assert.equal(result.accessToken, 'access-token')
  assert.equal(getAccessToken(), 'access-token')
  assert.equal(request?.credentials, 'include')
  assert.deepEqual(JSON.parse(String(request?.body)), { identifier: 'BFA/2024/0421', password: 'private-password' })
})

test('student activation submits the fragment token only in the API request body', async () => {
  let url
  let request
  globalThis.fetch = async (input, init) => {
    url = String(input)
    request = init
    return jsonResponse({ data: { activated: true } })
  }
  const result = await activateStudentAccount('single-use-activation-token', 'ChosenStudentPassword123')
  assert.deepEqual(result, { activated: true })
  assert.ok(url.endsWith('/auth/student/activate'))
  assert.equal(new URL(url).search, '')
  assert.equal(new URL(url).hash, '')
  assert.equal(request?.method, 'POST')
  assert.deepEqual(JSON.parse(String(request?.body)), { token: 'single-use-activation-token', newPassword: 'ChosenStudentPassword123' })
})

test('staff activation submits the fragment token only in the API request body', async () => {
  let url
  let request
  globalThis.fetch = async (input, init) => {
    url = String(input)
    request = init
    return jsonResponse({ data: { activated: true } })
  }
  const result = await activateStaffAccount('single-use-staff-token', 'ChosenStaffPassword123')
  assert.deepEqual(result, { activated: true })
  assert.ok(url.endsWith('/auth/staff/activate'))
  assert.equal(new URL(url).search, '')
  assert.equal(new URL(url).hash, '')
  assert.equal(request?.method, 'POST')
  assert.deepEqual(JSON.parse(String(request?.body)), { token: 'single-use-staff-token', newPassword: 'ChosenStaffPassword123' })
})

test('admin login uses the existing admin endpoint and requires the school_admin role', async () => {
  let url
  globalThis.fetch = async (input) => {
    url = String(input)
    return jsonResponse({ data: { accessToken: 'admin-token', tokenType: 'Bearer', expiresIn: 600, user: {
      ...student, email: 'admin@example.test', portal: 'admin', roles: ['school_admin'], student: null,
    } } })
  }
  await login('admin', 'admin@example.test', 'secret')
  assert.ok(url.endsWith('/auth/admin/login'))
})

test('teacher can use the existing admin login through email and receives no admin role elevation', async () => {
  let url
  globalThis.fetch = async (input) => {
    url = String(input)
    return jsonResponse({ data: { accessToken: 'teacher-token', tokenType: 'Bearer', expiresIn: 600, user: {
      ...student, email: 'teacher@example.test', portal: 'admin', roles: ['teacher'], student: null,
      staff: { id: 'staff-1', name: 'Teacher One' },
    } } })
  }
  const result = await login('admin', 'teacher@example.test', 'secret')
  assert.ok(url.endsWith('/auth/admin/login'))
  assert.deepEqual(result.user.roles, ['teacher'])
  assert.equal(hasPortalAccess(result.user, 'admin'), true)
  assert.equal(hasPortalAccess({ ...result.user, staff: null }, 'admin'), false)
})

test('staff activation submits the fragment token only in the request body', async () => {
  let url
  let request
  globalThis.fetch = async (input, init) => { url = String(input); request = init; return jsonResponse({ data: { activated: true } }) }
  const result = await activateStaffAccount('single-use-staff-token', 'ChosenTeacherPassword123')
  assert.deepEqual(result, { activated: true })
  assert.ok(url.endsWith('/auth/staff/activate'))
  assert.equal(new URL(url).search, '')
  assert.equal(new URL(url).hash, '')
  assert.deepEqual(JSON.parse(String(request?.body)), { token: 'single-use-staff-token', newPassword: 'ChosenTeacherPassword123' })
})

test('login rejects a principal that has the wrong portal role', () => {
  assert.throws(() => validateUser(student, 'admin'), (error) =>
    error instanceof SchoolPadiApiError && error.status === 403,
  )
})

test('portal access checks require the matching portal role and an active student identity', () => {
  const admin = { ...student, portal: 'admin', roles: ['school_admin'], student: null }
  assert.equal(hasPortalAccess(admin, 'admin'), true)
  assert.equal(hasPortalAccess(admin, 'student'), false)
  assert.equal(hasPortalAccess(student, 'student'), true)
  assert.equal(hasPortalAccess({ ...student, student: null }, 'student'), false)
})

test('session restoration rotates the HttpOnly cookie and retrieves no credential fields', async () => {
  const calls = []
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init })
    if (String(input).endsWith('/auth/refresh')) {
      return jsonResponse({ data: { accessToken: 'restored-token', tokenType: 'Bearer', expiresIn: 600, user: student } })
    }
    return jsonResponse({ data: { user: student } })
  }
  const refreshed = await restoreSession()
  const principal = await getCurrentUser(refreshed.accessToken)
  assert.equal(calls.length, 2)
  assert.ok(calls[0].url.endsWith('/auth/refresh'))
  assert.equal(calls[0].init.credentials, 'include')
  assert.ok(calls[1].url.endsWith('/auth/me'))
  assert.equal(principal.email, 'student@example.test')
})

test('/auth/me uses the in-memory bearer token', async () => {
  let headers
  setAccessToken('current-access-token')
  globalThis.fetch = async (_input, init) => {
    headers = new Headers(init?.headers)
    return jsonResponse({ data: { user: student } })
  }

  const user = await getCurrentUser()
  assert.equal(user.student?.id, 'student-1')
  assert.equal(headers?.get('authorization'), 'Bearer current-access-token')
})

test('public requests use the configured base URL, cookies and no Authorization header', async () => {
  let requestUrl
  let requestInit
  process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = 'https://api.schoolpadi.test/api/v1/'
  setAccessToken('must-not-be-sent')
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input)
    requestInit = init
    return jsonResponse({ data: { status: 'ok' } })
  }

  const data = await apiRequest('/health', { method: 'GET' }, { authenticated: false })
  assert.deepEqual(data, { status: 'ok' })
  assert.equal(requestUrl, 'https://api.schoolpadi.test/api/v1/health')
  assert.equal(requestInit.credentials, 'include')
  assert.equal(new Headers(requestInit.headers).has('authorization'), false)
})

test('a public 401 does not trigger refresh', async () => {
  const calls = []
  setAccessToken('current-token')
  globalThis.fetch = async (input) => {
    calls.push(String(input))
    return jsonResponse({ error: { code: 'NOT_FOUND', message: 'missing' } }, 401)
  }
  await assert.rejects(apiRequest('/public/resource', {}, { authenticated: false }), /missing/)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].endsWith('/public/resource'), true)
})

test('authenticated JSON requests attach the current bearer token and parse the data envelope', async () => {
  let requestUrl
  let requestInit
  process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL = 'https://api.schoolpadi.test/api/v1'
  setAccessToken('current-token')
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input)
    requestInit = init
    return jsonResponse({ data: { saved: true } })
  }

  const data = await apiRequest('/portal/admin/settings', { method: 'PUT', body: JSON.stringify({ name: 'School' }) })
  assert.equal(requestUrl, 'https://api.schoolpadi.test/api/v1/portal/admin/settings')
  assert.equal(new Headers(requestInit.headers).get('authorization'), 'Bearer current-token')
  assert.equal(new Headers(requestInit.headers).get('content-type'), 'application/json')
  assert.deepEqual(data, { saved: true })
})

test('FormData is sent without an incorrect JSON Content-Type header', async () => {
  let requestInit
  globalThis.fetch = async (_input, init) => {
    requestInit = init
    return jsonResponse({ data: { uploaded: true } })
  }
  const form = new FormData()
  form.set('document', new Blob(['school document']), 'document.txt')

  await apiRequest('/portal/admin/documents', { method: 'POST', body: form })
  assert.equal(requestInit.body, form)
  assert.equal(new Headers(requestInit.headers).has('content-type'), false)
})

test('backend validation errors preserve status, code, message and field issues', async () => {
  globalThis.fetch = async () => jsonResponse({ error: {
    code: 'VALIDATION_ERROR', message: 'Request body validation failed.', issues: [{ path: ['name'], code: 'too_small' }],
  } }, 400)

  await assert.rejects(apiRequest('/portal/admin/settings', { method: 'PUT', body: '{}' }), (error) => {
    assert.equal(error.status, 400)
    assert.equal(error.code, 'VALIDATION_ERROR')
    assert.equal(error.message, 'Request body validation failed.')
    assert.deepEqual(error.issues, [{ path: ['name'], code: 'too_small' }])
    return true
  })
})

test('network failures return a consistent API error', async () => {
  globalThis.fetch = async () => { throw new TypeError('socket unavailable') }
  await assert.rejects(apiRequest('/health', {}, { authenticated: false }), (error) => {
    assert.equal(error.code, 'NETWORK_ERROR')
    assert.match(error.message, /Unable to reach SchoolPadi/)
    return true
  })
})

test('request timeouts abort the fetch and return a timeout error', async () => {
  globalThis.fetch = async (_input, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
  })
  await assert.rejects(apiRequest('/health', {}, { authenticated: false, timeoutMs: 5 }), (error) => {
    assert.equal(error.code, 'REQUEST_TIMEOUT')
    return true
  })
})

test('a 401 rotates the refresh cookie once and retries a protected request once', async () => {
  const calls = []
  setAccessToken('expired-token')
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    calls.push(url)
    assert.equal(init?.credentials, 'include')
    if (url.endsWith('/portal/admin/dashboard')) {
      return calls.filter((item) => item.endsWith('/portal/admin/dashboard')).length === 1
        ? jsonResponse({ error: { code: 'UNAUTHENTICATED', message: 'expired' } }, 401)
        : jsonResponse({ data: { ok: true } })
    }
    return jsonResponse({ data: { accessToken: 'fresh-token', tokenType: 'Bearer', expiresIn: 600, user: { ...student, portal: 'admin', roles: ['school_admin'], student: null } } })
  }

  const result = await apiRequest('/portal/admin/dashboard')
  assert.deepEqual(result, { ok: true })
  assert.equal(calls.filter((item) => item.endsWith('/auth/refresh')).length, 1)
  assert.equal(calls.filter((item) => item.endsWith('/portal/admin/dashboard')).length, 2)
  assert.equal(getAccessToken(), 'fresh-token')
})

test('a failed refresh clears the access token without retrying indefinitely', async () => {
  const calls = []
  let expiredEvents = 0
  const testWindow = new EventTarget()
  testWindow.addEventListener('schoolpadi:session-expired', () => { expiredEvents += 1 })
  globalThis.window = testWindow
  setAccessToken('expired-token')
  globalThis.fetch = async (input) => {
    const url = String(input)
    calls.push(url)
    return url.endsWith('/auth/refresh')
      ? jsonResponse({ error: { code: 'SESSION_INVALID', message: 'expired' } }, 401)
      : jsonResponse({ error: { code: 'UNAUTHENTICATED', message: 'expired' } }, 401)
  }

  await assert.rejects(apiRequest('/portal/student/overview'), /expired/)
  assert.equal(calls.filter((item) => item.endsWith('/auth/refresh')).length, 1)
  assert.equal(calls.filter((item) => item.endsWith('/portal/student/overview')).length, 1)
  assert.equal(getAccessToken(), null)
  assert.equal(expiredEvents, 1)
})

test('concurrent 401 responses share one refresh and each retry only once', async () => {
  let refreshCalls = 0
  const requestCounts = new Map()
  setAccessToken('expired-token')
  globalThis.fetch = async (input) => {
    const url = String(input)
    if (url.endsWith('/auth/refresh')) {
      refreshCalls += 1
      await new Promise((resolve) => setTimeout(resolve, 10))
      return jsonResponse({ data: { accessToken: 'shared-fresh-token', tokenType: 'Bearer', expiresIn: 600, user: student } })
    }
    const count = (requestCounts.get(url) ?? 0) + 1
    requestCounts.set(url, count)
    return count === 1
      ? jsonResponse({ error: { code: 'UNAUTHENTICATED', message: 'expired' } }, 401)
      : jsonResponse({ data: { url } })
  }

  const [first, second] = await Promise.all([
    apiRequest('/portal/admin/dashboard'),
    apiRequest('/portal/student/overview'),
  ])
  assert.equal(first.url.endsWith('/portal/admin/dashboard'), true)
  assert.equal(second.url.endsWith('/portal/student/overview'), true)
  assert.equal(refreshCalls, 1)
  assert.deepEqual([...requestCounts.values()], [2, 2])
})

test('a retried request that still returns 401 is not refreshed or retried again', async () => {
  let refreshCalls = 0
  let protectedCalls = 0
  setAccessToken('expired-token')
  globalThis.fetch = async (input) => {
    const url = String(input)
    if (url.endsWith('/auth/refresh')) {
      refreshCalls += 1
      return jsonResponse({ data: { accessToken: 'fresh-token', tokenType: 'Bearer', expiresIn: 600, user: student } })
    }
    protectedCalls += 1
    return jsonResponse({ error: { code: 'UNAUTHENTICATED', message: 'still unauthorized' } }, 401)
  }

  await assert.rejects(apiRequest('/portal/admin/dashboard'), /still unauthorized/)
  assert.equal(refreshCalls, 1)
  assert.equal(protectedCalls, 2)
})

test('transient refresh failure does not falsely mark a session expired', async () => {
  let expiredEvents = 0
  const testWindow = new EventTarget()
  testWindow.addEventListener('schoolpadi:session-expired', () => { expiredEvents += 1 })
  globalThis.window = testWindow
  setAccessToken('expired-token')
  globalThis.fetch = async (input) => String(input).endsWith('/auth/refresh')
    ? jsonResponse({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'temporary failure' } }, 500)
    : jsonResponse({ error: { code: 'UNAUTHENTICATED', message: 'expired' } }, 401)

  await assert.rejects(apiRequest('/portal/admin/dashboard'), /temporary failure/)
  assert.equal(getAccessToken(), 'expired-token')
  assert.equal(expiredEvents, 0)
})

test('logout sends the cookie-backed request and clears the in-memory token after success', async () => {
  let request
  setAccessToken('current-access-token')
  globalThis.fetch = async (_input, init) => {
    request = init
    return jsonResponse({ data: { loggedOut: true } })
  }

  await logout()
  assert.equal(request?.method, 'POST')
  assert.equal(request?.credentials, 'include')
  assert.equal(getAccessToken(), null)
})
