'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import { GraduationCap, User, ArrowLeft, LogIn } from 'lucide-react'
import { usePortalAuth } from '@/lib/portal-auth'
import { readableAuthError } from '@/lib/schoolpadi-auth-api'

export default function StudentLoginPage() {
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
      await signIn('student', identifier, password)
      toast.success('Welcome! Opening your portal...')
      router.replace('/student/portal')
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
      {/* Form panel (left on desktop) */}
      <div className="flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-12 order-2 lg:order-1 relative">
        <Link href="/login" className="absolute top-6 left-6 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary">
          <ArrowLeft className="w-4 h-4" /> Back
        </Link>
        <div className="max-w-md w-full mx-auto">
          <div className="w-12 h-12 rounded-xl bg-amber-100 flex items-center justify-center mb-5">
            <User className="w-6 h-6 text-amber-600" />
          </div>
          <h1 className="text-3xl font-display font-extrabold text-foreground">Student Login</h1>
          <p className="mt-2 text-muted-foreground">Sign in to see your results, bills and timetable.</p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div className="space-y-2">
              <Label htmlFor="code">Student Code / Admission No.</Label>
              <Input id="code" autoComplete="username" required value={identifier} onChange={(event) => setIdentifier(event.target.value)} placeholder="e.g. BFA/2024/0421" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="••••••••" />
            </div>
            {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
            <Button type="submit" size="lg" disabled={submitting} className="w-full rounded-full bg-amber-500 hover:bg-amber-600 text-white">
              {submitting ? 'Signing in...' : <>Log In <LogIn className="w-4 h-4 ml-2" /></>}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Need help? Ask your school admin for your login code.
          </p>
        </div>
      </div>

      {/* Brand panel (right on desktop) */}
      <div className="relative hidden lg:block order-1 lg:order-2">
        <Image src="https://cdn.abacus.ai/images/da0d7390-eccd-46aa-a836-9282a99617ca.png" alt="Smiling Nigerian secondary school student holding books and a tablet" fill className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-amber-900/85 via-amber-900/40 to-amber-900/55" />
        <div className="absolute inset-0 flex flex-col justify-between p-10 text-white">
          <Link href="/" className="flex items-center gap-2 w-fit ml-auto">
            <div className="w-9 h-9 rounded-lg bg-white/15 backdrop-blur flex items-center justify-center">
              <GraduationCap className="w-5 h-5" />
            </div>
            <span className="text-xl font-display font-bold">School<span className="text-amber-300">Padi</span></span>
          </Link>
          <div>
            <h2 className="text-3xl font-display font-extrabold leading-tight">Your results, timetable<br />and more &mdash; in your pocket.</h2>
          </div>
        </div>
      </div>
    </main>
  )
}
