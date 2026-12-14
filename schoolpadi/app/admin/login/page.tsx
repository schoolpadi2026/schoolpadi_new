'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { toast } from 'sonner'
import { GraduationCap, Shield, ArrowLeft, LayoutDashboard } from 'lucide-react'
import { usePortalAuth } from '@/lib/portal-auth'
import { readableAuthError } from '@/lib/schoolpadi-auth-api'

export default function AdminLoginPage() {
  const router = useRouter()
  const { signIn } = usePortalAuth()
  const [submitting, setSubmitting] = useState(false)
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const user = await signIn('admin', identifier, password)
      if (user?.mustChangePassword) {
        toast.success('Set a new password to finish activating your account.')
        router.replace('/admin/change-password')
      } else {
        toast.success('Welcome back! Opening your dashboard...')
        router.replace('/admin/portal')
      }
    } catch (cause) {
      const message = readableAuthError(cause)
      setError(message)
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="min-h-screen grid lg:grid-cols-2 bg-background">
      {/* Brand panel */}
      <div className="relative hidden lg:block">
        <Image src="https://cdn.abacus.ai/images/a54abb6b-8e47-463f-ac56-aae5426950bb.png" alt="Nigerian school proprietor with a tablet in her office" fill className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-green-900/90 via-green-900/40 to-green-900/20" />
        <div className="absolute inset-0 flex flex-col justify-between p-10 text-white">
          <Link href="/" className="flex items-center gap-2 w-fit">
            <div className="w-9 h-9 rounded-lg bg-white/15 backdrop-blur flex items-center justify-center">
              <GraduationCap className="w-5 h-5" />
            </div>
            <span className="text-xl font-display font-bold">School<span className="text-amber-400">Padi</span></span>
          </Link>
          <div>
            <h2 className="text-3xl font-display font-extrabold leading-tight">Run your whole school<br />from one dashboard.</h2>
            <p className="mt-4 text-white/80 max-w-md">Students, results, fees, attendance and parent communication &mdash; all in a single, simple place built for Nigerian schools.</p>
          </div>
        </div>
      </div>

      {/* Form panel */}
      <div className="flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-12 relative">
        <Link href="/login" className="absolute top-6 left-6 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary">
          <ArrowLeft className="w-4 h-4" /> Back
        </Link>
        <div className="max-w-md w-full mx-auto">
          <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-5">
            <Shield className="w-6 h-6 text-primary" />
          </div>
          <h1 className="text-3xl font-display font-extrabold text-foreground">School Admin Login</h1>
          <p className="mt-2 text-muted-foreground">Sign in to manage your school.</p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email">Email or School Code</Label>
              <Input id="email" type="text" autoComplete="username" required value={identifier} onChange={(event) => setIdentifier(event.target.value)} placeholder="admin@yourschool.ng" />
              <p className="text-xs text-muted-foreground">Teachers sign in with the email address used for their account activation.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="••••••••" />
            </div>
            {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
                <Checkbox defaultChecked /> Remember me
              </label>
              <button type="button" onClick={() => toast('Password reset link would be emailed to you.')} className="text-sm text-primary font-medium hover:underline">Forgot password?</button>
            </div>
            <Button type="submit" size="lg" disabled={submitting} className="w-full rounded-full bg-primary hover:bg-primary/90">
              {submitting ? 'Signing in...' : <>Log In <LayoutDashboard className="w-4 h-4 ml-2" /></>}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            New here? <Link href="/enquiry" className="text-primary font-semibold hover:underline">Start an enquiry</Link>
          </p>
        </div>
      </div>
    </main>
  )
}
