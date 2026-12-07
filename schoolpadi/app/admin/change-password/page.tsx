'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PortalGuard } from '@/components/auth/portal-guard'
import { usePortalAuth } from '@/lib/portal-auth'
import { changeAdminPassword, SchoolPadiApiError } from '@/lib/schoolpadi-auth-api'
import { toast } from 'sonner'

export default function AdminChangePasswordPage() {
  const router = useRouter()
  const { signOut } = usePortalAuth()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    if (newPassword !== confirmation) {
      setError('The new passwords do not match.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await changeAdminPassword(currentPassword, newPassword)
      await signOut()
      toast.success('Password updated. Sign in with your new password.')
      router.replace('/admin/login')
    } catch (cause) {
      const message = cause instanceof SchoolPadiApiError ? cause.message : 'Unable to update the password. Please try again.'
      setError(message)
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <PortalGuard portal="admin" allowPasswordChange>
      <main className="min-h-screen flex items-center justify-center bg-slate-50 px-6 py-12">
        <section className="w-full max-w-md rounded-3xl bg-white border border-primary/10 shadow-lg p-8">
          <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-5"><LockKeyhole className="w-6 h-6 text-primary" /></div>
          <h1 className="text-2xl font-display font-extrabold text-foreground">Set your password</h1>
          <p className="mt-2 text-sm text-muted-foreground">Choose a new password to finish activating your School Admin account.</p>
          <form onSubmit={submit} className="mt-7 space-y-5">
            <div className="space-y-2"><Label htmlFor="currentPassword">Temporary password</Label><Input id="currentPassword" type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="newPassword">New password</Label><Input id="newPassword" type="password" autoComplete="new-password" minLength={12} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /><p className="text-xs text-muted-foreground">Use at least 12 characters with uppercase, lowercase and a number.</p></div>
            <div className="space-y-2"><Label htmlFor="confirmation">Confirm new password</Label><Input id="confirmation" type="password" autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></div>
            {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
            <Button type="submit" disabled={submitting} className="w-full rounded-full">{submitting ? 'Updating...' : 'Update password'}</Button>
          </form>
        </section>
      </main>
    </PortalGuard>
  )
}
