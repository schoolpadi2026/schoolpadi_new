'use client'

import { usePathname } from 'next/navigation'
import { useEffect } from 'react'

export function ExternalChatScript() {
  const pathname = usePathname()
  useEffect(() => {
    if (pathname === '/student/activate' || pathname === '/admin/activate') return
    const script = document.createElement('script')
    script.src = 'https://apps.abacus.ai/chatllm/appllm-lib.js'
    script.async = true
    document.head.appendChild(script)
    return () => script.remove()
  }, [pathname])
  return null
}
