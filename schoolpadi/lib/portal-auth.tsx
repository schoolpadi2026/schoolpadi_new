'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  getAccessToken,
  getCurrentUser,
  hasPortalAccess,
  login as loginRequest,
  logout as logoutRequest,
  restoreSession,
  setAccessToken,
  SchoolPadiApiError,
  type PortalKind,
  type PortalUser,
} from '@/lib/schoolpadi-auth-api'

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

interface PortalAuthContextValue {
  status: AuthStatus
  user: PortalUser | null
  expiresIn: number | null
  signIn: (portal: PortalKind, identifier: string, password: string) => Promise<PortalUser | null>
  signOut: () => Promise<void>
}

const PortalAuthContext = createContext<PortalAuthContextValue | null>(null)

function authorizedUser(user: PortalUser, expectedPortal?: PortalKind): PortalUser {
  const portal = expectedPortal ?? user.portal
  if (!hasPortalAccess(user, portal)) throw new Error('This account is not authorized for that portal.')
  return user
}

function combineUser(me: PortalUser, refreshedUser?: PortalUser): PortalUser {
  return {
    ...me,
    school: { ...me.school, name: me.school.name ?? refreshedUser?.school.name },
    student: me.student ?? refreshedUser?.student ?? null,
  }
}

export function PortalAuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [user, setUser] = useState<PortalUser | null>(null)
  const [expiresIn, setExpiresIn] = useState<number | null>(null)
  const operation = useRef(0)

  const clearSession = useCallback(() => {
    operation.current += 1
    setAccessToken(null)
    setUser(null)
    setExpiresIn(null)
    setStatus('unauthenticated')
  }, [])

  useEffect(() => {
    let active = true
    const currentOperation = ++operation.current
    const restore = async () => {
      try {
        const refreshed = await restoreSession()
        const principal = authorizedUser(await getCurrentUser(refreshed.accessToken))
        if (!active || operation.current !== currentOperation) return
        setUser(combineUser(principal, refreshed.user))
        setExpiresIn(refreshed.expiresIn)
        setStatus('authenticated')
      } catch {
        if (!active || operation.current !== currentOperation) return
        setAccessToken(null)
        setUser(null)
        setExpiresIn(null)
        setStatus('unauthenticated')
      }
    }
    void restore()
    const onExpired = () => clearSession()
    window.addEventListener('schoolpadi:session-expired', onExpired)
    return () => {
      active = false
      window.removeEventListener('schoolpadi:session-expired', onExpired)
    }
  }, [clearSession])

  const signIn = useCallback(async (portal: PortalKind, identifier: string, password: string) => {
    const currentOperation = ++operation.current
    let serverSessionCreated = false
    setStatus('loading')
    try {
      const result = await loginRequest(portal, identifier, password)
      serverSessionCreated = true
      const principal = authorizedUser(await getCurrentUser(result.accessToken), portal)
      if (operation.current !== currentOperation) return null
      setUser(combineUser(principal, result.user))
      setExpiresIn(result.expiresIn)
      setStatus('authenticated')
      return combineUser(principal, result.user)
    } catch (error) {
      if (operation.current === currentOperation) {
        // If login succeeded but /me failed, revoke the newly created server session.
        if (serverSessionCreated && getAccessToken()) {
          try { await logoutRequest() } catch { /* Preserve the original authentication error. */ }
        }
        setAccessToken(null)
        setUser(null)
        setExpiresIn(null)
        setStatus('unauthenticated')
      }
      throw error
    }
  }, [])

  const signOut = useCallback(async () => {
    const currentOperation = ++operation.current
    await logoutRequest()
    if (operation.current !== currentOperation) return
    setAccessToken(null)
    setUser(null)
    setExpiresIn(null)
    setStatus('unauthenticated')
  }, [])

  useEffect(() => {
    if (status !== 'authenticated' || !expiresIn) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const schedule = (seconds: number) => {
      timer = setTimeout(() => { void rotate() }, seconds * 1_000)
    }
    const rotate = async () => {
      try {
        const refreshed = await restoreSession()
        const principal = authorizedUser(await getCurrentUser(refreshed.accessToken))
        if (!active) return
        setUser((previous) => combineUser(principal, previous ?? refreshed.user))
        setExpiresIn(refreshed.expiresIn)
        // Keep renewing an idle session before its access token expires.
        schedule(Math.max(5, refreshed.expiresIn - Math.min(60, refreshed.expiresIn / 5)))
      } catch (error) {
        if (!active) return
        if (error instanceof SchoolPadiApiError && error.status === 401) clearSession()
        else schedule(10)
      }
    }
    // Rotate before the short-lived access token expires. The backend rotates the
    // HttpOnly refresh cookie and caps each token at the session's fixed lifetime.
    schedule(Math.max(5, expiresIn - Math.min(60, expiresIn / 5)))
    return () => { active = false; clearTimeout(timer) }
  }, [clearSession, expiresIn, status])

  const value = useMemo(() => ({ status, user, expiresIn, signIn, signOut }), [status, user, expiresIn, signIn, signOut])
  return <PortalAuthContext.Provider value={value}>{children}</PortalAuthContext.Provider>
}

export function usePortalAuth(): PortalAuthContextValue {
  const context = useContext(PortalAuthContext)
  if (!context) throw new Error('usePortalAuth must be used inside PortalAuthProvider.')
  return context
}
