export type PortalKind = 'admin' | 'student'

export interface PortalUser {
  id: string
  email: string
  portal: PortalKind
  roles: string[]
  school: { id: string; code: string; name?: string }
  student: { id: string; name: string | null } | null
  staff?: { id: string; name: string | null } | null
  mustChangePassword?: boolean
}

interface AuthResult {
  accessToken: string
  tokenType: 'Bearer'
  expiresIn: number
  user: PortalUser
}

interface ApiEnvelope<T> {
  data?: T
  error?: { code?: string; message?: string; issues?: unknown[] }
}

export interface ApiRequestOptions {
  /** false calls a public endpoint without sending the in-memory access token or refreshing. */
  authenticated?: boolean
  /** Disable refresh/retry for operations that must not be automatically repeated. */
  retryOnUnauthorized?: boolean
  timeoutMs?: number
}

export class SchoolPadiApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly issues?: unknown[]) {
    super(message)
    this.name = 'SchoolPadiApiError'
  }
}

let accessToken: string | null = null
let refreshInFlight: Promise<AuthResult> | null = null
const REQUEST_TIMEOUT_MS = 15_000
const AUTH_EXCHANGE_PATHS = new Set(['/auth/admin/login', '/auth/student/login', '/auth/refresh', '/auth/logout'])

export function setAccessToken(token: string | null): void {
  accessToken = token
}

export function getAccessToken(): string | null {
  return accessToken
}

function apiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SCHOOLPADI_API_URL?.trim()
  const value = configured || (process.env.NODE_ENV !== 'production' ? 'http://localhost:4000/api/v1' : '')
  if (!value) throw new Error('Set NEXT_PUBLIC_SCHOOLPADI_API_URL to the SchoolPadi API base URL.')
  return value.replace(/\/+$/, '')
}

function apiUrl(path: string): string {
  if (!path.startsWith('/') || path.startsWith('//')) {
    throw new SchoolPadiApiError('API paths must be relative to the configured SchoolPadi API.', 0, 'INVALID_API_PATH')
  }
  try {
    return `${apiBaseUrl()}${path}`
  } catch (error) {
    if (error instanceof SchoolPadiApiError) throw error
    throw new SchoolPadiApiError('Set NEXT_PUBLIC_SCHOOLPADI_API_URL to the SchoolPadi API base URL.', 0, 'API_CONFIGURATION')
  }
}

function isFormData(body: BodyInit | null | undefined): body is FormData {
  return typeof FormData !== 'undefined' && body instanceof FormData
}

async function request<T>(path: string, init: RequestInit = {}, token: string | null = accessToken, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  const url = apiUrl(path)
  const controller = new AbortController()
  let timedOut = false
  const timeout = setTimeout(() => { timedOut = true; controller.abort() }, timeoutMs)
  let callerAborted = false
  const onAbort = () => { callerAborted = true; controller.abort(init.signal?.reason) }
  if (init.signal?.aborted) onAbort()
  else init.signal?.addEventListener('abort', onAbort, { once: true })
  const headers = new Headers(init.headers)
  if (isFormData(init.body)) headers.delete('Content-Type')
  else if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)
  else headers.delete('Authorization')

  try {
    const response = await fetch(url, {
      ...init,
      headers,
      credentials: 'include',
      signal: controller.signal,
      cache: 'no-store',
    })
    const responseText = await response.text()
    let payload: ApiEnvelope<T> | null = null
    if (responseText) {
      try {
        const parsed: unknown = JSON.parse(responseText)
        if (!parsed || typeof parsed !== 'object') throw new Error('Invalid response shape.')
        payload = parsed as ApiEnvelope<T>
      }
      catch { throw new SchoolPadiApiError('The server returned an invalid JSON response.', response.status, 'INVALID_RESPONSE') }
    }
    if (!response.ok) {
      throw new SchoolPadiApiError(
        payload?.error?.message || `The request failed (${response.status}).`,
        response.status,
        payload?.error?.code,
        payload?.error?.issues,
      )
    }
    if (response.status === 204 && !responseText) return undefined as T
    if (!payload || !('data' in payload)) throw new SchoolPadiApiError('The server returned an invalid response.', response.status)
    return payload.data as T
  } catch (error) {
    if (error instanceof SchoolPadiApiError) throw error
    if (timedOut) {
      throw new SchoolPadiApiError('The request timed out. Please try again.', 0, 'REQUEST_TIMEOUT')
    }
    if (callerAborted || (error instanceof DOMException && error.name === 'AbortError')) {
      throw new SchoolPadiApiError('The request was cancelled.', 0, 'REQUEST_ABORTED')
    }
    throw new SchoolPadiApiError('Unable to reach SchoolPadi. Check your connection and try again.', 0, 'NETWORK_ERROR')
  } finally {
    clearTimeout(timeout)
    init.signal?.removeEventListener('abort', onAbort)
  }
}

export function hasPortalAccess(user: PortalUser | null, portal: PortalKind): boolean {
  const hasRole = portal === 'admin'
    ? user?.roles?.includes('school_admin') === true || (user?.roles?.includes('teacher') === true && !!user.staff?.id)
    : user?.roles?.includes('student') === true
  return !!user && user.portal === portal && hasRole && (portal !== 'student' || !!user.student?.id)
}

export function validateUser(user: PortalUser, portal: PortalKind): PortalUser {
  const allowed = portal === 'admin'
    ? user.roles?.includes('school_admin') || (user.roles?.includes('teacher') && !!user.staff?.id)
    : user.roles?.includes('student')
  if (user.portal !== portal || !allowed) {
    throw new SchoolPadiApiError('This account is not authorized for that portal.', 403, 'PORTAL_ACCESS_DENIED')
  }
  if (portal === 'student' && !user.student?.id) throw new SchoolPadiApiError('This account does not have an active student profile.', 403, 'STUDENT_PROFILE_REQUIRED')
  if (portal === 'admin' && user.roles?.includes('teacher') && !user.roles.includes('school_admin') && !user.staff?.id) throw new SchoolPadiApiError('This account does not have an active teacher profile.', 403, 'STAFF_PROFILE_REQUIRED')
  return user
}

export async function login(portal: PortalKind, identifier: string, password: string): Promise<AuthResult> {
  const result = await request<AuthResult>(`/auth/${portal}/login`, {
    method: 'POST',
    body: JSON.stringify({ identifier: identifier.trim(), password }),
  }, null)
  if (!result.accessToken || result.tokenType !== 'Bearer' || !Number.isFinite(result.expiresIn)) {
    throw new SchoolPadiApiError('The server returned an invalid login response.', 502)
  }
  validateUser(result.user, portal)
  setAccessToken(result.accessToken)
  return result
}

export async function getCurrentUser(token = accessToken): Promise<PortalUser> {
  if (!token) throw new SchoolPadiApiError('Your session has expired. Please sign in again.', 401, 'UNAUTHENTICATED')
  const response = await request<{ user: PortalUser }>('/auth/me', {}, token)
  if (!response.user || (response.user.portal !== 'admin' && response.user.portal !== 'student')) {
    throw new SchoolPadiApiError('The server returned an invalid user response.', 502)
  }
  return response.user
}

export function changeAdminPassword(currentPassword: string, newPassword: string): Promise<{ changed: boolean }> {
  return apiRequest('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  }, { retryOnUnauthorized: false })
}

export function activateStudentAccount(token: string, newPassword: string): Promise<{ activated: boolean }> {
  return apiRequest('/auth/student/activate', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  }, { authenticated: false, retryOnUnauthorized: false })
}

export function activateStaffAccount(token: string, newPassword: string): Promise<{ activated: boolean }> {
  return apiRequest('/auth/staff/activate', { method: 'POST', body: JSON.stringify({ token, newPassword }) }, { authenticated: false, retryOnUnauthorized: false })
}

async function rotateRefreshToken(): Promise<AuthResult> {
  if (!refreshInFlight) {
    refreshInFlight = request<AuthResult>('/auth/refresh', { method: 'POST', body: '{}' }, null)
      .then((result) => {
        if (!result.accessToken || result.tokenType !== 'Bearer' || !Number.isFinite(result.expiresIn)) {
          throw new SchoolPadiApiError('The server returned an invalid refresh response.', 502)
        }
        setAccessToken(result.accessToken)
        return result
      })
      .catch((error: unknown) => {
        // Only a definitive invalid/expired cookie ends the session. A timeout or
        // network failure must not log out a user who may simply be offline.
        if (error instanceof SchoolPadiApiError && error.status === 401) {
          setAccessToken(null)
          if (typeof window !== 'undefined') window.dispatchEvent(new Event('schoolpadi:session-expired'))
        }
        throw error
      })
      .finally(() => { refreshInFlight = null })
  }
  return refreshInFlight
}

export async function restoreSession(): Promise<AuthResult> {
  return rotateRefreshToken()
}

export async function logout(): Promise<void> {
  await request<{ loggedOut: boolean }>('/auth/logout', { method: 'POST', body: '{}' }, null)
  setAccessToken(null)
}

export function readableAuthError(error: unknown): string {
  if (error instanceof SchoolPadiApiError) {
    if (error.code === 'AUTHENTICATION_FAILED') return 'The email or school/student code and password do not match.'
    if (error.code === 'ORIGIN_NOT_ALLOWED') return 'This website is not allowed to sign in to the SchoolPadi server.'
    if (error.code === 'PORTAL_ACCESS_DENIED' || error.code === 'STUDENT_PROFILE_REQUIRED') return error.message
    return error.message
  }
  return 'Sign in failed. Please try again.'
}

export async function apiRequest<T>(path: string, init: RequestInit = {}, options: ApiRequestOptions = {}): Promise<T> {
  const authenticated = options.authenticated !== false
  const tokenUsed = authenticated ? accessToken : null
  try {
    return await request<T>(path, init, tokenUsed, options.timeoutMs)
  } catch (error) {
    if (!(error instanceof SchoolPadiApiError) || error.status !== 401 || !authenticated
      || options.retryOnUnauthorized === false || AUTH_EXCHANGE_PATHS.has(path)) throw error
    // Another request may already have rotated the refresh cookie. Reuse that token if so;
    // otherwise rotate once and retry exactly once, preventing refresh loops.
    const rotated = accessToken !== tokenUsed ? null : await rotateRefreshToken()
    const retryToken = rotated?.accessToken ?? accessToken
    if (!retryToken) throw error
    return request<T>(path, init, retryToken, options.timeoutMs)
  }
}
