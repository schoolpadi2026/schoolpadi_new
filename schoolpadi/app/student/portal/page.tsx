'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  GraduationCap, LogOut, Bell, Trophy, CalendarCheck, Wallet, BookOpen,
  Sparkles, TrendingUp, Clock, Download, ArrowRight, Star,
  LayoutDashboard, ClipboardList, CalendarRange, Settings, CheckCircle2, XCircle, PenSquare,
} from 'lucide-react'
import { CbtExam } from '@/components/portal/cbt-exam'
import { PortalGuard } from '@/components/auth/portal-guard'
import { usePortalAuth } from '@/lib/portal-auth'
import {
  getStudentReportCard, loadStudentViewData, updateStudentSettings, initializeStudentPayment,
  type StudentFees, type StudentSettingsUpdate, type StudentTimetableEntry,
  type StudentView, type StudentViewData, type StudentReportCard,
} from '@/lib/student-portal-api'

const RESULT_COLORS = ['bg-green-500', 'bg-blue-500', 'bg-purple-500', 'bg-amber-500', 'bg-teal-500', 'bg-rose-500']
const numberValue = (value: number | string | null | undefined) => value === null || value === undefined ? null : Number(value)
const formatNumber = (value: number | string | null | undefined) => {
  const number = numberValue(value)
  return number === null || !Number.isFinite(number) ? '—' : number.toLocaleString()
}
const formatMoney = (value: number | string | null | undefined, currency = 'NGN') => {
  const number = numberValue(value)
  return number === null || !Number.isFinite(number) ? '—' : new Intl.NumberFormat('en-NG', { style: 'currency', currency, maximumFractionDigits: 2 }).format(number)
}
const formatDate = (value: string) => {
  const parsed = new Date(value.includes('T') ? value : `${value}T12:00:00`)
  return parsed.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}
const formatTime = (value: string) => value.slice(0, 5)
const STUDENT_DATA_VIEWS: StudentView[] = ['Overview', 'Results', 'Fees', 'Attendance', 'Timetable', 'Settings']

const NAV = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'Results', icon: ClipboardList },
  { label: 'Exams', icon: PenSquare },
  { label: 'Fees', icon: Wallet },
  { label: 'Attendance', icon: CalendarCheck },
  { label: 'Timetable', icon: CalendarRange },
  { label: 'Settings', icon: Settings },
]

export default function StudentPortalPage() {
  const { user, signOut } = usePortalAuth()
  const [view, setView] = useState('Overview')
  const studentId = user?.student?.id ?? ''
  const dataView = STUDENT_DATA_VIEWS.includes(view as StudentView) ? view as StudentView : null
  const [viewData, setViewData] = useState<StudentViewData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const forceReloadRef = useRef(false)
  const [settingsForm, setSettingsForm] = useState<StudentSettingsUpdate | null>(null)
  const [savingSettings, setSavingSettings] = useState(false)
  const [reportCard, setReportCard] = useState<StudentReportCard | null>(null)
  const [reportCardLoading, setReportCardLoading] = useState(false)
  const [reportCardError, setReportCardError] = useState<string | null>(null)
  const [paymentAmounts, setPaymentAmounts] = useState<Record<string, string>>({})
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null)
  const [paymentError, setPaymentError] = useState<string | null>(null)

  useEffect(() => {
    if (!dataView || !studentId) return
    let active = true
    const force = forceReloadRef.current
    forceReloadRef.current = false
    void loadStudentViewData(dataView, studentId, force).then((data) => {
      if (!active) return
      setViewData(data)
      setLoadError(null)
      if (data.view === 'Settings') {
        setSettingsForm(data.settings ? { ...data.settings } : null)
      }
    }).catch((error: unknown) => {
      if (!active) return
      setViewData(null)
      setLoadError(error instanceof Error ? error.message : 'Unable to load your information.')
    })
    return () => { active = false }
  }, [dataView, studentId, reloadKey])

  const retryCurrentView = () => {
    if (!dataView) return
    forceReloadRef.current = true
    setLoadError(null)
    setViewData(null)
    setReloadKey((key) => key + 1)
  }

  const overview = viewData?.view === 'Overview' ? viewData.overview : null
  const profileName = overview?.profile.full_name || user?.student?.name || 'Student'
  const results = viewData?.view === 'Results' ? viewData.results : overview?.results ?? []
  const bestGrade = results.map((result) => {
    const assessments = result.assessments
    if (!result.grade || !assessments.length || assessments.some((assessment) => assessment.score === null)) return null
    const maximum = assessments.reduce((sum, assessment) => sum + (numberValue(assessment.maximum_score) ?? 0), 0)
    const score = assessments.reduce((sum, assessment) => sum + (numberValue(assessment.score) ?? 0), 0)
    return maximum > 0 ? { grade: result.grade, percentage: score / maximum } : null
  }).filter((item): item is { grade: string; percentage: number } => item !== null)
    .sort((left, right) => right.percentage - left.percentage)[0]?.grade ?? null
  const feeData: StudentFees | null = viewData?.view === 'Fees' ? viewData.fees : overview?.fees ?? null
  const attendanceData = viewData?.view === 'Attendance' ? viewData.attendance : overview?.attendance ?? null
  const timetableBySlot = useMemo(() => {
    const slots = new Map<string, StudentTimetableEntry[]>()
    const timetableEntries = viewData?.view === 'Timetable' || viewData?.view === 'Overview' ? viewData.timetable : []
    for (const entry of timetableEntries) {
      const key = `${entry.starts_at}|${entry.ends_at}`
      slots.set(key, [...(slots.get(key) ?? []), entry])
    }
    return [...slots.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [viewData])
  const loading = Boolean(dataView && viewData?.view !== dataView && !loadError)
  const emptyMessage = (message: string) => <p className="py-8 text-center text-sm text-muted-foreground">{message}</p>

  const downloadReportCard = async () => {
    setReportCardLoading(true)
    setReportCardError(null)
    try {
      setReportCard(await getStudentReportCard())
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load report-card data.'
      setReportCardError(message)
      toast.error(message)
    } finally {
      setReportCardLoading(false)
    }
  }

  const startCheckout = async (invoiceId: string, amount: string) => {
    setPayingInvoiceId(invoiceId)
    setPaymentError(null)
    try {
      const checkout = await initializeStudentPayment(invoiceId, amount)
      window.location.assign(checkout.authorizationUrl)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to start checkout.'
      setPaymentError(message)
      toast.error(message)
    } finally {
      setPayingInvoiceId(null)
    }
  }

  const printReportCard = () => {
    if (!reportCard) return
    const safe = (value: string | number | null | undefined) => String(value ?? '—').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
    const printWindow = window.open('', '_blank')
    if (!printWindow) { setReportCardError('Allow pop-ups to print or save the report card as PDF.'); return }
    const rows = reportCard.subjects.map((subject) => `<tr><td>${safe(subject.subject)}</td><td>${safe(subject.ca)}</td><td>${safe(subject.exam)}</td><td>${safe(subject.total)}</td><td>${safe(subject.grade)}</td></tr>`).join('')
    printWindow.document.write(`<!doctype html><html><head><title>Report card - ${safe(reportCard.student.name)}</title><meta charset="utf-8"><style>body{font:14px Arial,sans-serif;color:#0f172a;margin:36px}h1{font-size:22px;margin-bottom:4px}.muted{color:#475569}table{border-collapse:collapse;width:100%;margin-top:24px}th,td{border:1px solid #cbd5e1;padding:9px;text-align:left}th{background:#f1f5f9}@media print{body{margin:18mm}}</style></head><body><h1>${safe(reportCard.school.name)} — Academic Report</h1><p class="muted">${safe(reportCard.student.name)} · ${safe(reportCard.student.admissionNumber)}</p><p class="muted">${safe(reportCard.class)} · ${safe(reportCard.term)}, ${safe(reportCard.academicYear)}</p><table><thead><tr><th>Subject</th><th>CA</th><th>Exam</th><th>Total</th><th>Grade</th></tr></thead><tbody>${rows}</tbody></table></body></html>`)
    printWindow.document.close()
    printWindow.focus()
    printWindow.print()
  }

  const saveSettings = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!settingsForm || !studentId) return
    setSavingSettings(true)
    try {
      const settings = await updateStudentSettings(studentId, settingsForm)
      setSettingsForm(settings ? { ...settings } : settingsForm)
      toast.success('Profile updated')
      retryCurrentView()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to update your profile.')
    } finally {
      setSavingSettings(false)
    }
  }
  const handleLogout = async () => {
    try { await signOut() }
    catch { toast.error('Unable to end your session. Please try again.') }
  }

  const ResultsCard = (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-green-600" />
          <h3 className="font-display font-bold text-slate-900">My Results — {overview?.profile.term ?? 'Published Results'}</h3>
        </div>
        <button disabled={reportCardLoading} onClick={() => void downloadReportCard()} className="inline-flex items-center gap-1.5 text-sm font-semibold text-green-700 hover:underline disabled:opacity-60">
          <Download className="w-4 h-4" /> {reportCardLoading ? 'Loading…' : 'Report card'}
        </button>
      </div>
      <div className="space-y-3">
        {results.map((r, index) => {
          const tot = numberValue(r.total)
          return (
            <div key={r.subject} className="flex items-center gap-3">
              <div className="w-32 sm:w-40 shrink-0">
                <p className="text-sm font-medium text-slate-800 truncate">{r.subject}</p>
                <p className="text-xs text-muted-foreground">CA {formatNumber(r.ca)} + Exam {formatNumber(r.exam)}</p>
              </div>
              <div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div className={`h-full rounded-full ${RESULT_COLORS[index % RESULT_COLORS.length]}`} style={{ width: `${tot === null ? 0 : Math.max(0, Math.min(100, tot))}%` }} />
              </div>
              <span className="w-10 text-right text-sm font-bold text-slate-900">{formatNumber(tot)}</span>
              <span className="w-7 text-center text-xs font-bold px-1.5 py-0.5 rounded bg-green-50 text-green-700">{r.grade ?? '—'}</span>
            </div>
          )
        })}
        {results.length === 0 && emptyMessage('No published results are available yet.')}
      </div>
      {reportCardError && <p role="alert" className="mt-3 text-sm text-rose-600">{reportCardError}</p>}
      {reportCard && <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-slate-900">{reportCard.student.name}</p><p className="text-sm text-muted-foreground">{reportCard.class} · {reportCard.term}, {reportCard.academicYear}</p></div><button onClick={() => setReportCard(null)} className="text-sm text-slate-500 hover:text-slate-800">Close</button></div>
        <button onClick={printReportCard} className="mt-3 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700">Print / Save as PDF</button>
        <div className="mt-3 space-y-1">{reportCard.subjects.map((subject) => <p key={subject.subject} className="flex justify-between gap-3 text-sm"><span>{subject.subject}</span><span>{formatNumber(subject.total)} · {subject.grade ?? '—'}</span></p>)}</div>
      </div>}
    </div>
  )

  const BillCard = (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col">
      <div className="flex items-center gap-2 mb-4">
        <Wallet className="w-5 h-5 text-amber-600" />
        <h3 className="font-display font-bold text-slate-900">Current Bill</h3>
      </div>
      {feeData?.invoices.length ? <div className="space-y-4 text-sm">
        {feeData.invoices.map((invoice) => {
          const invoiceLines = feeData.lines.filter((line) => line.invoice_id === invoice.id)
          const invoiced = numberValue(invoice.invoiced) ?? 0
          const paidAmount = numberValue(invoice.paid) ?? 0
          return <div key={invoice.id} className="border-b border-slate-100 pb-3 last:border-0 last:pb-0">
            <div className="flex justify-between gap-3"><span className="font-semibold text-slate-800">{invoice.invoice_number}</span><span className="text-xs text-muted-foreground">{invoice.fee_status.replace('_', ' ')}</span></div>
            {invoiceLines.map((line, index) => <div key={`${invoice.id}-${index}`} className="mt-1 flex justify-between gap-3"><span className="text-slate-600">{line.description}</span><span className="font-medium">{formatMoney(line.amount, invoice.currency)}</span></div>)}
            <div className="mt-2 flex justify-between"><span className="font-semibold text-slate-800">Total</span><span className="font-semibold">{formatMoney(invoice.invoiced, invoice.currency)}</span></div>
            <div className="flex justify-between"><span className="text-slate-600">Paid</span><span>{formatMoney(invoice.paid, invoice.currency)}</span></div>
            <div className="flex justify-between"><span className="text-slate-600">Balance due</span><span className="font-bold text-rose-600">{formatMoney(invoice.balance, invoice.currency)}</span></div>
            <div className="mt-2 h-2 rounded-full bg-slate-200 overflow-hidden"><div className="h-full bg-green-500 rounded-full" style={{ width: `${invoiced > 0 ? Math.max(0, Math.min(100, (paidAmount / invoiced) * 100)) : 0}%` }} /></div>
            {(numberValue(invoice.balance) ?? 0) > 0 && invoice.currency === 'NGN' && <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="flex-1 min-w-32 text-xs text-slate-600">Pay part of the balance
                <input aria-label={`Partial payment for ${invoice.invoice_number}`} inputMode="decimal" placeholder={`Up to ${invoice.balance}`} value={paymentAmounts[invoice.id] ?? ''} onChange={(event) => setPaymentAmounts((values) => ({ ...values, [invoice.id]: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900" />
              </label>
              <button disabled={payingInvoiceId !== null} onClick={() => startCheckout(invoice.id, String(invoice.balance))} className="rounded-full bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{payingInvoiceId === invoice.id ? 'Opening…' : 'Pay full balance'}</button>
              {paymentAmounts[invoice.id] && <button disabled={payingInvoiceId !== null} onClick={() => startCheckout(invoice.id, paymentAmounts[invoice.id]!)} className="rounded-full border border-amber-500 px-4 py-2.5 text-sm font-semibold text-amber-700 disabled:opacity-60">Pay amount</button>}
            </div>}
          </div>
        })}
      </div> : emptyMessage('No current invoices are available.')}
      {paymentError && <p role="alert" className="mt-3 text-sm text-rose-600">{paymentError}</p>}
      <p className="mt-2 text-xs text-muted-foreground">Payments are confirmed by Paystack and reflected here after verification.</p>
    </div>
  )

  const TimetableCard = (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-4">
        <Clock className="w-5 h-5 text-blue-600" />
        <h3 className="font-display font-bold text-slate-900">This Week&apos;s Timetable</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[520px]">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="pb-2 font-medium">Time</th>
              <th className="pb-2 font-medium">Mon</th>
              <th className="pb-2 font-medium">Tue</th>
              <th className="pb-2 font-medium">Wed</th>
              <th className="pb-2 font-medium">Thu</th>
              <th className="pb-2 font-medium">Fri</th>
            </tr>
          </thead>
          <tbody>
            {timetableBySlot.map(([slot, entries]) => {
              const [startsAt, endsAt] = slot.split('|')
              return <tr key={slot} className="border-t border-slate-50">
                <td className="py-2.5 font-semibold text-slate-700">{formatTime(startsAt)}–{formatTime(endsAt)}</td>
                {[1, 2, 3, 4, 5].map((weekday) => {
                  const entry = entries.find((item) => item.weekday === weekday)
                  const label = entry ? entry.subject ?? entry.label : '—'
                  return <td key={weekday} className="py-2.5"><span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${entry ? 'bg-green-50 text-green-700' : 'text-slate-300'}`}>{label}</span></td>
                })}
              </tr>
            })}
            {timetableBySlot.length === 0 && <tr><td colSpan={6}>{emptyMessage('No timetable entries are available for this week.')}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )

  return (
    <PortalGuard portal="student">
    <div className="min-h-screen bg-slate-50">
      {/* Top bar */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 h-16 flex items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-green-600 text-white flex items-center justify-center">
            <GraduationCap className="w-5 h-5" />
          </div>
          <span className="font-display font-bold text-slate-900">School<span className="text-amber-500">Padi</span></span>
        </Link>
        <div className="ml-auto flex items-center gap-3">
          <button onClick={() => toast.info('Messages are not available yet.')} aria-label="Messages unavailable" className="relative w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center">
            <Bell className="w-5 h-5 text-slate-600" />
          </button>
          <button onClick={() => void handleLogout()} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-green-700">
            <LogOut className="w-4 h-4" /> <span className="hidden sm:inline">Log out</span>
          </button>
        </div>
      </header>

      {/* Section nav */}
      <div className="sticky top-16 z-10 bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-2 sm:px-6">
          <div className="flex gap-1 overflow-x-auto">
            {NAV.map((n) => (
              <button
                key={n.label}
                onClick={() => { setView(n.label); setLoadError(null) }}
                className={`inline-flex items-center gap-2 px-3 sm:px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 transition ${
                  view === n.label ? 'border-green-600 text-green-700' : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <n.icon className="w-4 h-4" /> {n.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <main className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
        {dataView && loading && <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-muted-foreground">Loading your {dataView.toLowerCase()}…</div>}
        {dataView && loadError && <div className="rounded-2xl border border-rose-200 bg-white p-6 text-center"><p role="alert" className="text-sm text-rose-600">{loadError}</p><button onClick={retryCurrentView} className="mt-3 rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Try again</button></div>}
        {/* Welcome hero — always visible */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-green-700 via-green-600 to-emerald-500 text-white p-6 sm:p-8">
          <div className="absolute -right-10 -top-10 w-48 h-48 rounded-full bg-white/10" />
          <div className="absolute right-20 bottom-0 w-32 h-32 rounded-full bg-amber-400/20" />
          <div className="relative flex items-center gap-5">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden ring-4 ring-white/30 shrink-0 bg-green-800 flex items-center justify-center text-2xl font-bold" aria-label="Student profile">
              {profileName.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}
            </div>
            <div>
              <p className="text-white/80 text-sm">Good morning,</p>
              <h1 className="text-2xl sm:text-3xl font-display font-extrabold">{profileName}</h1>
              <div className="mt-2 flex flex-wrap gap-2">
                <span className="px-2.5 py-1 rounded-full bg-amber-400 text-green-900 text-xs font-bold">{user?.school.name || user?.school.code || 'School'}</span>
                {overview?.profile.class && <span className="px-2.5 py-1 rounded-full bg-white/15 text-white text-xs font-semibold">{overview.profile.class}</span>}
              </div>
            </div>
          </div>
        </div>

        {view === 'Overview' && !loading && !loadError && overview && (
          <>
            {/* Stat cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                <Trophy className="w-8 h-8 text-amber-500" />
                <p className="mt-2 text-2xl font-display font-extrabold text-slate-900">{formatNumber(overview.stats.position)}</p>
                <p className="text-xs text-muted-foreground">Position (out of {formatNumber(overview.stats.class_size)})</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                <TrendingUp className="w-8 h-8 text-green-600" />
                <p className="mt-2 text-2xl font-display font-extrabold text-slate-900">{overview.stats.term_average === null ? '—' : `${formatNumber(overview.stats.term_average)}%`}</p>
                <p className="text-xs text-muted-foreground">Term Average</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                <CalendarCheck className="w-8 h-8 text-teal-600" />
                <p className="mt-2 text-2xl font-display font-extrabold text-slate-900">{formatNumber(overview.attendance.termAttendanceRate)}%</p>
                <p className="text-xs text-muted-foreground">Attendance</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                <Star className="w-8 h-8 text-purple-500" />
                <p className="mt-2 text-2xl font-display font-extrabold text-slate-900">{bestGrade ?? '—'}</p>
                <p className="text-xs text-muted-foreground">Best Subject Grade</p>
              </div>
            </div>

            <div className="grid lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">{ResultsCard}</div>
              {BillCard}
            </div>

            <div className="grid lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">{TimetableCard}</div>
              <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-600 text-white p-5 shadow-sm flex flex-col">
                <Sparkles className="w-8 h-8 text-amber-300" />
                <h3 className="mt-3 font-display font-bold text-lg">Study Assistant</h3>
                <p className="mt-1 text-sm text-white/80">The Study Assistant is not available yet.</p>
                <button onClick={() => toast.info('Study Assistant is not available yet.')} className="mt-auto inline-flex items-center justify-center gap-1.5 rounded-full bg-white text-purple-700 text-sm font-semibold px-4 py-2.5">
                  Ask a question <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}

        {view === 'Results' && !loading && !loadError && viewData?.view === 'Results' && ResultsCard}

        {view === 'Exams' && <CbtExam studentId={studentId} />}

        {view === 'Fees' && !loading && !loadError && viewData?.view === 'Fees' && feeData && (
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <h3 className="font-display font-bold text-slate-900 mb-4">Payment History</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[460px]">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground border-b border-slate-100">
                      <th className="pb-2 font-medium">Date</th>
                      <th className="pb-2 font-medium">Description</th>
                      <th className="pb-2 font-medium">Amount</th>
                      <th className="pb-2 font-medium">Status / reference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {feeData.payments.map((payment) => <tr key={payment.id} className="border-b border-slate-50 last:border-0">
                      <td className="py-3 text-slate-600">{formatDate(payment.date)}</td>
                      <td className="py-3 font-medium text-slate-800">{payment.description}</td>
                      <td className="py-3 font-semibold text-slate-900">{formatMoney(payment.amount, payment.currency)}</td>
                      <td className="py-3"><span className={`px-2 py-0.5 rounded text-xs font-semibold ${payment.status === 'confirmed' ? 'bg-green-50 text-green-700' : payment.status === 'failed' || payment.status === 'refunded' ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-700'}`}>{payment.status}</span>{payment.provider_reference && <span className="ml-2 text-xs text-slate-500">{payment.provider_reference}</span>}</td>
                    </tr>)}
                    {feeData.payments.length === 0 && <tr><td colSpan={4}>{emptyMessage('No payment records are available yet.')}</td></tr>}
                  </tbody>
                </table>
              </div>
              {[...feeData.invoices.reduce((balances, invoice) => balances.set(invoice.currency, (balances.get(invoice.currency) ?? 0) + (numberValue(invoice.balance) ?? 0)), new Map<string, number>())].map(([currency, balance]) => (
                <p key={currency} className="mt-4 text-sm font-semibold text-slate-700">Outstanding balance ({currency}): {formatMoney(balance, currency)}</p>
              ))}
            </div>
            {BillCard}
          </div>
        )}

        {view === 'Attendance' && !loading && !loadError && viewData?.view === 'Attendance' && attendanceData && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <CalendarCheck className="w-5 h-5 text-teal-600" />
              <h3 className="font-display font-bold text-slate-900">This Week&apos;s Attendance</h3>
            </div>
            <div className="space-y-2">
              {attendanceData.records.map((record) => {
                const day = new Date(`${record.held_on}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long' })
                const present = record.status === 'present' || record.status === 'late'
                return <div key={`${record.held_on}-${record.status}`} className="flex items-center gap-3 p-3 rounded-lg bg-slate-50">
                  {present
                    ? <CheckCircle2 className="w-5 h-5 text-green-600 shrink-0" />
                    : <XCircle className="w-5 h-5 text-rose-500 shrink-0" />}
                  <div className="flex-1">
                    <p className="text-sm font-medium text-slate-800">{day}</p>
                    <p className="text-xs text-muted-foreground">{formatDate(record.held_on)}</p>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${present ? 'bg-green-50 text-green-700' : record.status === 'excused' ? 'bg-slate-100 text-slate-600' : 'bg-rose-50 text-rose-600'}`}>{record.status}</span>
                </div>
              })}
              {attendanceData.records.length === 0 && emptyMessage('No attendance has been recorded this week.')}
            </div>
            <p className="mt-4 text-sm text-muted-foreground">Term attendance rate: <span className="font-bold text-teal-600">{formatNumber(attendanceData.termAttendanceRate)}%</span></p>
          </div>
        )}

        {view === 'Timetable' && !loading && !loadError && viewData?.view === 'Timetable' && TimetableCard}

        {view === 'Settings' && !loading && !loadError && viewData?.view === 'Settings' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm max-w-2xl">
            <h3 className="font-display font-bold text-slate-900 mb-4">My Profile</h3>
            {!viewData.settings ? emptyMessage('Profile settings are not available.') : <form onSubmit={(e) => void saveSettings(e)} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Full name</label>
                  <input required maxLength={200} value={settingsForm?.fullName ?? viewData.settings.fullName} onChange={(e) => setSettingsForm((form) => form ? { ...form, fullName: e.target.value } : form)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Class</label>
                  <input value={viewData.profile?.class ?? '—'} readOnly className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Parent email</label>
                  <input type="email" value={settingsForm?.parentEmail ?? ''} onChange={(e) => setSettingsForm((form) => form ? { ...form, parentEmail: e.target.value || null } : form)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Parent phone</label>
                  <input maxLength={32} value={settingsForm?.parentPhone ?? ''} onChange={(e) => setSettingsForm((form) => form ? { ...form, parentPhone: e.target.value || null } : form)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-500" />
                </div>
              </div>
              <button type="submit" disabled={savingSettings || !settingsForm} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-semibold px-5 py-2.5">
                <CheckCircle2 className="w-4 h-4" /> {savingSettings ? 'Saving…' : 'Save Changes'}
              </button>
            </form>}
          </div>
        )}
      </main>
    </div>
    </PortalGuard>
  )
}
