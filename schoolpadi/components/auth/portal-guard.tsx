'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { LoaderCircle } from 'lucide-react'
import { usePortalAuth } from '@/lib/portal-auth'
import { hasPortalAccess, type PortalKind } from '@/lib/schoolpadi-auth-api'

export function PortalGuard({ portal, allowPasswordChange = false, children }: { portal: PortalKind; allowPasswordChange?: boolean; children: React.ReactNode }) {
  const router = useRouter()
  const { status, user } = usePortalAuth()
  const authorized = status === 'authenticated' && hasPortalAccess(user, portal) && (allowPasswordChange || portal !== 'admin' || !user?.mustChangePassword)

  useEffect(() => {
    if (status === 'unauthenticated') router.replace(`/${portal}/login`)
    else if (status === 'authenticated' && portal === 'admin' && user?.portal === 'admin' && user.mustChangePassword && !allowPasswordChange) {
      router.replace('/admin/change-password')
    }
    else if (status === 'authenticated' && user && user.portal !== portal) {
      router.replace(user.portal === 'admin' ? '/admin/portal' : '/student/portal')
    }
  }, [allowPasswordChange, portal, router, status, user])

  if (!authorized) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center" aria-live="polite">
        <LoaderCircle className="h-6 w-6 animate-spin text-green-700" aria-label="Checking your session" />
      </main>
    )
  }
  return children
}
