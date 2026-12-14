'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { activateStaffAccount } from '@/lib/schoolpadi-auth-api'

export default function StaffActivationPage() {
  const router = useRouter()
  const [token, setToken] = useState('')
  const [ready, setReady] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [complete, setComplete] = useState(false)
  const submitting = useRef(false)
  const capturedToken = useRef<string | null>(null)

  useEffect(() => {
    if (capturedToken.current === null) {
      capturedToken.current = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? ''
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    }
    const frame = window.requestAnimationFrame(() => {
      const received = capturedToken.current ?? ''
      setToken(received); setReady(true)
      if (!received) setError('This activation link is incomplete. Contact your school administrator for a new link.')
    })
    return () => window.cancelAnimationFrame(frame)
  }, [])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting.current || saving || !ready) return
    if (!token) { setError('This activation link is incomplete. Contact your school administrator for a new link.'); return }
    if (password !== confirmation) { setError('The passwords do not match.'); return }
    submitting.current = true; setSaving(true); setError(null)
    try { await activateStaffAccount(token, password); setComplete(true); setToken('') }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to activate this account. Contact your school administrator.') }
    finally { submitting.current = false; setSaving(false) }
  }

  return <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12"><section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
    <h1 className="text-2xl font-bold text-slate-900">Activate School Admin Portal</h1>
    {complete ? <><p className="mt-3 text-sm text-slate-600">Your teacher account is ready. Sign in with your registered email and the password you set.</p><button onClick={() => router.replace('/admin/login')} className="mt-6 w-full rounded-full bg-green-600 px-4 py-3 font-semibold text-white">Go to School Admin Login</button></> : <>
      <p className="mt-2 text-sm text-slate-600">Choose a password for your teacher account.</p>
      <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4">
        <fieldset disabled={!ready || !token || saving} className="space-y-4 disabled:opacity-70">
          <label className="block text-sm font-medium text-slate-700">New password<input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /><span className="mt-1 block text-xs font-normal text-slate-500">At least 12 characters, with uppercase, lowercase and a number.</span></label>
          <label className="block text-sm font-medium text-slate-700">Confirm password<input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          <button type="submit" disabled={!ready || !token || saving} className="w-full rounded-full bg-green-600 px-4 py-3 font-semibold text-white disabled:opacity-60">{saving ? 'Activating…' : 'Set password and activate'}</button>
        </fieldset>
        {!ready && <p className="text-sm text-slate-600">Reading activation link…</p>}
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      </form>
    </>}
    <p className="mt-5 text-center text-sm text-slate-500"><Link href="/admin/login" className="text-green-700 hover:underline">School Admin Login</Link></p>
  </section></main>
}
