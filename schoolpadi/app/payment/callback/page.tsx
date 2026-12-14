'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { verifyStudentPayment } from '@/lib/student-portal-api'

export default function PaymentCallbackPage() {
  const [state, setState] = useState<'checking' | 'confirmed' | 'pending' | 'review' | 'failed'>('checking')
  const [message, setMessage] = useState('Checking your payment with Paystack…')

  useEffect(() => {
    let active = true
    void Promise.resolve().then(async () => {
      const params = new URLSearchParams(window.location.search)
      const paymentReference = params.get('reference') || params.get('trxref')
      if (!paymentReference) { if (active) { setState('failed'); setMessage('No payment reference was returned. Check your payment history or contact your school.') }; return }
      const result = await verifyStudentPayment(paymentReference)
      if (!active) return
      if (result.status === 'confirmed') { setState('confirmed'); setMessage(`Your payment ${result.reference} has been verified and applied to your invoice.`) }
      else if (result.status === 'review') { setState('review'); setMessage(`Paystack received this payment, but the invoice balance changed before it could be applied. Contact your school with reference ${result.reference}.`) }
      else if (result.status === 'pending' || result.status === 'ongoing') { setState('pending'); setMessage('Paystack has not confirmed this transaction yet. Your balance will update after confirmation.') }
      else { setState('failed'); setMessage('Paystack did not confirm this payment. No payment has been applied to your invoice.') }
    }).catch((error: unknown) => {
      if (!active) return
      setState('failed'); setMessage(error instanceof Error ? error.message : 'We could not verify the payment. Refresh your payment history shortly.')
    })
    return () => { active = false }
  }, [])

  return <main className="min-h-screen bg-slate-50 px-4 py-16">
    <section className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
      <h1 className="font-display text-2xl font-bold text-slate-900">Payment status</h1>
      <p role="status" className={`mt-4 text-sm ${state === 'confirmed' ? 'text-green-700' : state === 'failed' || state === 'review' ? 'text-rose-700' : 'text-slate-600'}`}>{message}</p>
      <Link href="/student/portal" className="mt-6 inline-flex rounded-full bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white">Return to Student Portal</Link>
    </section>
  </main>
}
