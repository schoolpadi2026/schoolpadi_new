'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { PortalGuard } from '@/components/auth/portal-guard'
import { usePortalAuth } from '@/lib/portal-auth'
import { closeAdminCbtExam, createAdminCbtExam, createAdminClass, createAdminTimetableEntry, createResultAssessment, finalizeResultAssessment, getAdminAttendanceSession, getAdminCbtExam, listAdminCbtAttempts, listAdminCbtExams, loadAdminSettings, loadAdminViewData, loadClassSubjectOptions, loadResultAssessments, openAdminAttendanceSession, publishAdminCbtExam, publishAdminResults, releaseAdminCbtResults, saveAdminAttendanceRecords, saveResultScores, updateAdminCbtExam, updateAdminTimetableEntry, updateAdminSettings, loadAdminFeeItems, loadAdminInvoices, generateAdminInvoices, saveAdminFeeItem, updateAdminFeeItem, recordAdminPayment, type AdminAttendanceSession, type AdminCbtAttempt, type AdminCbtExam, type AdminCbtExamDetail, type AdminCbtExamInput, type AdminClass, type AdminDataView, type AdminSettings, type AdminSettingsUpdate, type AdminTimetableEntry, type AdminTimetableInput, type AdminTeacher, type AdminViewData, type AdminClassSubject, type AttendanceMark, type ResultAssessment, type AdminFeeItem, type AdminInvoice, type AdminStudent } from '@/lib/admin-portal-api'
import { AcademicSetup } from '@/components/admin/academic-setup'
import { StudentManagementDialog } from '@/components/admin/student-management'
import { ClassSubjectDialog, SubjectManagementDialog } from '@/components/admin/class-subject-setup'
import { TeacherAssignmentsDialog, TeacherDetailsDialog, TeacherProfileDialog } from '@/components/admin/teacher-management'
import { TeacherWorkspace } from '@/components/admin/teacher-workspace'
import {
  GraduationCap, LayoutDashboard, Users, UserCog, School, ClipboardList,
  Wallet, CalendarCheck, CalendarRange, Settings, LogOut, Menu, X, Bell,
  Search, TrendingUp, Plus, Download,
  CheckCircle2, CreditCard, Phone, Send, PenSquare, Award, Trash2,
} from 'lucide-react'

const NAV = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'Students', icon: Users },
  { label: 'Teachers', icon: UserCog },
  { label: 'Classes', icon: School },
  { label: 'Results', icon: ClipboardList },
  { label: 'Exams', icon: PenSquare },
  { label: 'Fees', icon: Wallet },
  { label: 'Attendance', icon: CalendarCheck },
  { label: 'Timetable', icon: CalendarRange },
  { label: 'Settings', icon: Settings },
]

const ADMIN_DATA_VIEWS: AdminDataView[] = ['Dashboard', 'Students', 'Teachers', 'Classes', 'Results', 'Fees', 'Attendance', 'Timetable', 'Settings']
const KPI_STYLE = [
  { icon: Users, tint: 'bg-green-50 text-green-700' },
  { icon: UserCog, tint: 'bg-blue-50 text-blue-700' },
  { icon: School, tint: 'bg-purple-50 text-purple-700' },
  { icon: Wallet, tint: 'bg-amber-50 text-amber-700' },
  { icon: CreditCard, tint: 'bg-rose-50 text-rose-700' },
  { icon: CalendarCheck, tint: 'bg-teal-50 text-teal-700' },
]

const numberValue = (value: number | string | null | undefined) => Number(value ?? 0)
const countValue = (value: number | string | null | undefined) => numberValue(value).toLocaleString()
const moneyValue = (value: number | string | null | undefined, currency = 'NGN') => new Intl.NumberFormat('en-NG', { style: 'currency', currency, maximumFractionDigits: 0 }).format(numberValue(value))
const feeMoneyValue = (value: number | string | null | undefined, currency = 'NGN') => new Intl.NumberFormat('en-NG', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(numberValue(value))
const percentValue = (value: number | string | null | undefined) => `${numberValue(value).toFixed(0)}%`
const periodLabel = (settings: { currentTerm: string | null; academicYear: string | null } | null) => [settings?.currentTerm, settings?.academicYear].filter(Boolean).join(', ') || 'Current academic period'

const STATUS_TINT: Record<string, string> = {
  Paid: 'bg-green-50 text-green-700',
  Owing: 'bg-rose-50 text-rose-600',
  Part: 'bg-amber-50 text-amber-700',
}


function SectionHeader({ title, subtitle, action }: { title: string; subtitle: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div>
        <h2 className="text-xl font-display font-extrabold text-slate-900">{title}</h2>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {action && <div className="ml-auto flex gap-2">{action}</div>}
    </div>
  )
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`bg-white rounded-2xl border border-slate-200 p-5 shadow-sm ${className}`}>{children}</div>
}

function SchoolAdminPortalPage() {
  const { user, signOut } = usePortalAuth()
  const [open, setOpen] = useState(false)
  const [view, setView] = useState('Dashboard')
  const dataView = ADMIN_DATA_VIEWS.includes(view as AdminDataView) ? view as AdminDataView : null
  const schoolId = user?.school?.id ?? ''
  const [viewData, setViewData] = useState<AdminViewData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadNumber, setReloadNumber] = useState(0)
  const [publishing, setPublishing] = useState(false)
  const [resultsSettings, setResultsSettings] = useState<AdminSettings | null>(null)
  const [resultsClasses, setResultsClasses] = useState<AdminClass[]>([])
  const [resultsYearId, setResultsYearId] = useState('')
  const [resultsTermId, setResultsTermId] = useState('')
  const [resultsClassId, setResultsClassId] = useState('')
  const [resultsClassSubjects, setResultsClassSubjects] = useState<AdminClassSubject[]>([])
  const [resultsSubjectId, setResultsSubjectId] = useState('')
  const [resultAssessments, setResultAssessments] = useState<ResultAssessment[]>([])
  const [resultsBusy, setResultsBusy] = useState(false)
  const [resultsError, setResultsError] = useState<string | null>(null)
  const [assessmentName, setAssessmentName] = useState('')
  const [assessmentMaximum, setAssessmentMaximum] = useState('')
  const [assessmentComponent, setAssessmentComponent] = useState<'ca'|'exam'|'other'>('ca')
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, Record<string, string>>>({})
  const [attendanceSettings, setAttendanceSettings] = useState<AdminSettings|null>(null)
  const [attendanceClasses, setAttendanceClasses] = useState<AdminClass[]>([])
  const [attendanceYearId, setAttendanceYearId] = useState('')
  const [attendanceTermId, setAttendanceTermId] = useState('')
  const [attendanceClassId, setAttendanceClassId] = useState('')
  const [attendanceDate, setAttendanceDate] = useState('')
  const [attendanceSession, setAttendanceSession] = useState<AdminAttendanceSession|null>(null)
  const [attendanceLoading, setAttendanceLoading] = useState(false)
  const [attendanceSaving, setAttendanceSaving] = useState(false)
  const [attendanceError, setAttendanceError] = useState<string|null>(null)
  const [attendanceReload, setAttendanceReload] = useState(0)
  const [timetableEditorOpen, setTimetableEditorOpen] = useState(false)
  const [timetableSettings, setTimetableSettings] = useState<AdminSettings|null>(null)
  const [timetableClasses, setTimetableClasses] = useState<AdminClass[]>([])
  const [timetableTeachers, setTimetableTeachers] = useState<AdminTeacher[]>([])
  const [timetableSubjects, setTimetableSubjects] = useState<AdminClassSubject[]>([])
  const [timetableEditingId, setTimetableEditingId] = useState<string|null>(null)
  const [timetableSaving, setTimetableSaving] = useState(false)
  const [timetableError, setTimetableError] = useState<string|null>(null)
  const [timetableForm, setTimetableForm] = useState<AdminTimetableInput>({ classId: '', academicYearId: '', termId: null, classSubjectId: null, staffId: null, weekday: 1, startsAt: '09:00', endsAt: '10:00', label: 'Lesson' })
  const [settingsForm, setSettingsForm] = useState<AdminSettingsUpdate | null>(null)
  const [savingSettings, setSavingSettings] = useState(false)
  const [classDialogOpen, setClassDialogOpen] = useState(false)
  const [className, setClassName] = useState('')
  const [savingClass, setSavingClass] = useState(false)
  const [classError, setClassError] = useState<string | null>(null)
  const [subjectsDialogOpen, setSubjectsDialogOpen] = useState(false)
  const [assignmentClass, setAssignmentClass] = useState<AdminClass | null>(null)
  const [teacherDialog, setTeacherDialog] = useState<{ mode: 'create' | 'edit' | 'view' | 'assignments'; teacher: import('@/lib/admin-portal-api').AdminTeacher | null } | null>(null)
  const [studentDialog, setStudentDialog] = useState<{ mode: 'create' | 'edit' | 'view'; studentId: string | null } | null>(null)
  const forceReloadRef = useRef(false)
  const [exams, setExams] = useState<AdminCbtExam[]>([])
  const [examClasses, setExamClasses] = useState<AdminClass[]>([])
  const [examAcademicYearId, setExamAcademicYearId] = useState<string | null>(null)
  const [examActiveTermId, setExamActiveTermId] = useState<string | null>(null)
  const [examSubjectsData, setExamSubjectsData] = useState<{ key: string; subjects: string[] } | null>(null)
  const [attempts, setAttempts] = useState<(AdminCbtAttempt & { examTitle: string; className: string; subject: string })[]>([])
  const [examsLoadedKey, setExamsLoadedKey] = useState<string | null>(null)
  const [examsError, setExamsError] = useState<{ key: string; message: string } | null>(null)
  const [examActionId, setExamActionId] = useState<string | null>(null)
  const [viewingExam, setViewingExam] = useState<AdminCbtExamDetail | null>(null)
  const [feeSettings, setFeeSettings] = useState<AdminSettings|null>(null)
  const [feeClasses, setFeeClasses] = useState<AdminClass[]>([])
  const [feeStudents, setFeeStudents] = useState<AdminStudent[]>([])
  const [feeItems, setFeeItems] = useState<AdminFeeItem[]>([])
  const [feeInvoices, setFeeInvoices] = useState<AdminInvoice[]>([])
  const [feeYearId, setFeeYearId] = useState('')
  const [feeTermId, setFeeTermId] = useState('')
  const [feeClassId, setFeeClassId] = useState('')
  const [feeStudentId, setFeeStudentId] = useState('')
  const [feeBillingMode, setFeeBillingMode] = useState<'class'|'student'>('class')
  const [feeName, setFeeName] = useState('')
  const [feeAmount, setFeeAmount] = useState('')
  const [feeCurrency, setFeeCurrency] = useState('NGN')
  const [feeEditingId, setFeeEditingId] = useState<string|null>(null)
  const [feeDueOn, setFeeDueOn] = useState('')
  const [selectedFeeItems, setSelectedFeeItems] = useState<string[]>([])
  const [feeError, setFeeError] = useState<string|null>(null)
  const [feeBusy, setFeeBusy] = useState(false)
  const [feeLoading, setFeeLoading] = useState(true)
  const [paymentDraft, setPaymentDraft] = useState<Record<string,{amount:string;method:string;reference:string}>>({})

  const timetableByClass = useMemo(() => {
    if (viewData?.view !== 'Timetable') return []
    const grouped = new Map<string, typeof viewData.timetable>()
    for (const entry of viewData.timetable) {
      const rows = grouped.get(entry.class) ?? []
      rows.push(entry)
      grouped.set(entry.class, rows)
    }
    return [...grouped.entries()].map(([className, entries]) => ({
      className,
      entries: entries.sort((a, b) => a.weekday - b.weekday || a.starts_at.localeCompare(b.starts_at)),
    }))
  }, [viewData])
  const viewingExamQuestions = useMemo(() => {
    if (!viewingExam) return []
    const grouped = new Map<string, { id: string; position: number; prompt: string; options: { position: number; label: string; correct: boolean }[] }>()
    for (const row of viewingExam.questions) {
      const item = grouped.get(row.id) ?? { id: row.id, position: row.position, prompt: row.prompt, options: [] }
      item.options.push({ position: row.option_position, label: row.label, correct: row.is_correct })
      grouped.set(row.id, item)
    }
    return [...grouped.values()].sort((a, b) => a.position - b.position).map((question) => ({ ...question, options: question.options.sort((a, b) => a.position - b.position) }))
  }, [viewingExam])

  useEffect(() => {
    if (view !== 'Fees' || !schoolId) return
    let active = true
    void Promise.all([loadAdminSettings(schoolId), loadAdminViewData('Classes', schoolId), loadAdminViewData('Students', schoolId)]).then(([settings, classes, students]) => {
      if (!active) return
      setFeeSettings(settings)
      setFeeClasses(classes.view === 'Classes' ? classes.classes.filter((item) => item.active) : [])
      setFeeStudents(students.view === 'Students' ? students.students.filter((item) => item.status === 'active') : [])
      setFeeYearId((current) => current || settings?.academicYearId || settings?.academicYears.find((year) => year.status === 'active')?.id || '')
      setFeeTermId((current) => current || settings?.termId || '')
      setFeeClassId((current) => current || (classes.view === 'Classes' ? classes.classes.find((item) => item.active)?.id ?? '' : ''))
    }).catch((error:unknown) => { if (active) setFeeError(error instanceof Error ? error.message : 'Unable to load fee setup.') })
    return () => { active = false }
  }, [view, schoolId])

  useEffect(() => {
    if (view !== 'Fees' || !feeYearId) return
    let active = true
    void Promise.all([loadAdminFeeItems(feeYearId), loadAdminInvoices(feeYearId)]).then(([items, invoices]) => {
      if (!active) return
      setFeeItems(items); setFeeInvoices(invoices)
      setSelectedFeeItems((selected) => selected.filter((id) => items.some((item) => item.id === id && item.active)))
    }).catch((error:unknown) => { if (active) setFeeError(error instanceof Error ? error.message : 'Unable to load fee records.') }).finally(() => { if (active) setFeeLoading(false) })
    return () => { active = false }
  }, [view, feeYearId, reloadNumber])

  const refreshFees = async () => {
    if (!feeYearId) return
    setFeeLoading(true)
    try {
    const [items, invoices] = await Promise.all([loadAdminFeeItems(feeYearId), loadAdminInvoices(feeYearId)])
    setFeeItems(items); setFeeInvoices(invoices)
    forceReloadRef.current = true
    setReloadNumber((number) => number + 1)
    } finally { setFeeLoading(false) }
  }
  const submitFeeItem = async (event:React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!feeYearId || !feeName.trim() || !feeAmount || !/^[A-Z]{3}$/.test(feeCurrency)) { setFeeError('Enter a fee name, positive or zero amount and three-letter currency.'); return }
    setFeeBusy(true); setFeeError(null)
    try {
      const value={ academicYearId:feeYearId,termId:feeTermId || null,name:feeName.trim(),amount:feeAmount,currency:feeCurrency }
      if (feeEditingId) {
        const existing=feeItems.find((item)=>item.id===feeEditingId)
        await updateAdminFeeItem({...value,active:existing?.active ?? true},feeEditingId)
      } else await saveAdminFeeItem(value)
      setFeeName(''); setFeeAmount(''); setFeeCurrency('NGN'); setFeeEditingId(null); toast.success(feeEditingId ? 'Fee item updated.' : 'Fee item saved.'); await refreshFees()
    } catch (error) { setFeeError(error instanceof Error ? error.message : 'Unable to save fee item.') }
    finally { setFeeBusy(false) }
  }
  const createInvoices = async () => {
    if (!feeYearId || !selectedFeeItems.length || (feeBillingMode === 'class' ? !feeClassId : !feeStudentId)) { setFeeError('Choose a class or student and at least one fee item.'); return }
    setFeeBusy(true); setFeeError(null)
    try {
      const result = await generateAdminInvoices({ academicYearId:feeYearId,termId:feeTermId || null,classId:feeBillingMode === 'student' ? null : feeClassId,studentIds:feeBillingMode === 'student' ? [feeStudentId] : [],feeItemIds:selectedFeeItems,dueOn:feeDueOn || null })
      toast.success(`${result.invoicesCreated} invoice${result.invoicesCreated === 1 ? '' : 's'} created.`)
      await refreshFees()
    } catch (error) { setFeeError(error instanceof Error ? error.message : 'Unable to create invoices.') }
    finally { setFeeBusy(false) }
  }
  const submitPayment = async (invoice:AdminInvoice) => {
    const draft = paymentDraft[invoice.id] ?? {amount:'',method:'Cash',reference:''}
    setFeeBusy(true); setFeeError(null)
    try {
      await recordAdminPayment(invoice.id,{amount:draft.amount,method:draft.method,providerReference:draft.reference.trim() || null})
      toast.success('Payment recorded against the invoice.')
      setPaymentDraft((current) => ({...current,[invoice.id]:{...draft,amount:'',reference:''}}))
      await refreshFees()
    } catch (error) { setFeeError(error instanceof Error ? error.message : 'Unable to record payment.') }
    finally { setFeeBusy(false) }
  }

  useEffect(() => {
    if (!dataView || !schoolId) return
    let active = true
    const force = forceReloadRef.current
    forceReloadRef.current = false
    void loadAdminViewData(dataView, schoolId, force).then((result) => {
      if (!active) return
      setViewData(result)
      if ((result.view === 'Settings' || result.view === 'Dashboard') && result.settings) {
        setSettingsForm({
          name: result.settings.name,
          email: result.settings.email ?? '',
          phone: result.settings.phone ?? '',
          address: result.settings.address ?? '',
          ...(result.settings.academicYearId && result.settings.termId ? { academicYearId: result.settings.academicYearId, termId: result.settings.termId } : {}),
        })
      }
    }).catch((error: unknown) => {
      if (!active) return
      setViewData(null)
      setLoadError(error instanceof Error ? error.message : 'Unable to load school data.')
    })
    return () => { active = false }
  }, [dataView, schoolId, reloadNumber])

  useEffect(() => {
    if (view !== 'Exams' || !schoolId) return
    let active = true
    void Promise.all([listAdminCbtExams(), loadAdminViewData('Classes', schoolId), loadAdminSettings(schoolId)]).then(async ([loadedExams, classData, settings]) => {
      if (classData.view !== 'Classes') throw new Error('Unable to load class assignments.')
      const loadedAttempts = await Promise.all(loadedExams.map(async (exam) =>
        (await listAdminCbtAttempts(exam.id)).map((attempt) => ({ ...attempt, examTitle: exam.title, className: exam.class, subject: exam.subject }))))
      if (!active) return
      setExams(loadedExams)
      setExamClasses(classData.classes.filter((item) => item.active))
      setExamAcademicYearId(settings?.academicYearId ?? null)
      setExamActiveTermId(settings?.termId ?? null)
      setAttempts(loadedAttempts.flat())
    }).catch((error: unknown) => {
      if (!active) return
      setExamsError({ key: `${schoolId}:${reloadNumber}`, message: error instanceof Error ? error.message : 'Unable to load CBT exams.' })
    }).finally(() => { if (active) setExamsLoadedKey(`${schoolId}:${reloadNumber}`) })
    return () => { active = false }
  }, [view, schoolId, reloadNumber])

  useEffect(() => {
    if (view !== 'Results' || !schoolId) return
    let active = true
    void Promise.all([loadAdminSettings(schoolId), loadAdminViewData('Classes', schoolId)]).then(([settings, classes]) => {
      if (!active) return
      setResultsSettings(settings)
      if (classes.view === 'Classes') setResultsClasses(classes.classes.filter((item) => item.active))
      setResultsYearId((current) => current || settings?.academicYearId || '')
      setResultsTermId((current) => current || settings?.termId || '')
      setResultsClassId((current) => current || (classes.view === 'Classes' ? classes.classes.find((item) => item.active)?.id ?? '' : ''))
    }).catch((error: unknown) => { if (active) setResultsError(error instanceof Error ? error.message : 'Unable to load academic options.') })
    return () => { active = false }
  }, [view, schoolId])

  useEffect(() => {
    if (view !== 'Results' || !resultsYearId || !resultsClassId) return
    let active = true
    void loadClassSubjectOptions(resultsClassId, resultsYearId).then((options) => {
      if (!active) return
      setResultsClassSubjects(options.assigned.filter((subject) => subject.subject_active))
      setResultsSubjectId((current) => options.assigned.some((subject) => subject.id === current) ? current : options.assigned.find((subject) => subject.subject_active)?.id ?? '')
    }).catch((error: unknown) => { if (active) setResultsError(error instanceof Error ? error.message : 'Unable to load class subjects.') })
    return () => { active = false }
  }, [view, resultsYearId, resultsClassId])

  useEffect(() => {
    if (view !== 'Results' || !resultsYearId || !resultsTermId || !resultsClassId || !resultsSubjectId) return
    let active = true
    void Promise.resolve().then(() => {
      if (!active) return
      setResultsBusy(true); setResultsError(null)
      return loadResultAssessments({ academicYearId: resultsYearId, termId: resultsTermId, classId: resultsClassId, classSubjectId: resultsSubjectId })
    }).then((items) => { if (active && items) setResultAssessments(items) }).catch((error: unknown) => { if (active) setResultsError(error instanceof Error ? error.message : 'Unable to load assessments.') }).finally(() => { if (active) setResultsBusy(false) })
    return () => { active = false }
  }, [view, resultsYearId, resultsTermId, resultsClassId, resultsSubjectId])

  useEffect(() => {
    if (view !== 'Attendance' || !schoolId) return
    let active = true
    void Promise.all([loadAdminSettings(schoolId), loadAdminViewData('Classes', schoolId)]).then(([settings, classes]) => {
      if (!active) return
      setAttendanceSettings(settings)
      setAttendanceClasses(classes.view === 'Classes' ? classes.classes.filter((item) => item.active) : [])
      setAttendanceYearId((current) => current || settings?.academicYearId || '')
      setAttendanceTermId((current) => current || settings?.termId || '')
      setAttendanceClassId((current) => current || (classes.view === 'Classes' ? classes.classes.find((item) => item.active)?.id ?? '' : ''))
      setAttendanceDate((current) => current || new Date().toISOString().slice(0, 10))
    }).catch((error: unknown) => { if (active) setAttendanceError(error instanceof Error ? error.message : 'Unable to load attendance options.') })
    return () => { active = false }
  }, [view, schoolId])

  useEffect(() => {
    if (view !== 'Attendance' || !attendanceClassId || !attendanceYearId || !attendanceTermId || !attendanceDate) return
    let active = true
    void Promise.resolve().then(() => {
      if (!active) return
      setAttendanceLoading(true); setAttendanceError(null)
      return getAdminAttendanceSession({ classId: attendanceClassId, academicYearId: attendanceYearId, termId: attendanceTermId, heldOn: attendanceDate })
    }).then((data) => { if (active && data) setAttendanceSession(data) }).catch((error: unknown) => { if (active) { setAttendanceSession(null); setAttendanceError(error instanceof Error ? error.message : 'Unable to load attendance session.') } }).finally(() => { if (active) setAttendanceLoading(false) })
    return () => { active = false }
  }, [view, attendanceClassId, attendanceYearId, attendanceTermId, attendanceDate, attendanceReload])

  useEffect(() => {
    if (view !== 'Timetable' || !schoolId) return
    let active = true
    void Promise.all([loadAdminSettings(schoolId), loadAdminViewData('Classes', schoolId), loadAdminViewData('Teachers', schoolId)]).then(([settings, classes, teachers]) => {
      if (!active) return
      setTimetableSettings(settings)
      setTimetableClasses(classes.view === 'Classes' ? classes.classes.filter((item) => item.active) : [])
      setTimetableTeachers(teachers.view === 'Teachers' ? teachers.teachers.filter((teacher) => teacher.status === 'active') : [])
      setTimetableForm((form) => ({ ...form, academicYearId: form.academicYearId || settings?.academicYearId || '', termId: form.termId ?? settings?.termId ?? null, classId: form.classId || (classes.view === 'Classes' ? classes.classes.find((item) => item.active)?.id ?? '' : '') }))
    }).catch((error: unknown) => { if (active) setTimetableError(error instanceof Error ? error.message : 'Unable to load timetable options.') })
    return () => { active = false }
  }, [view, schoolId])

  useEffect(() => {
    if (view !== 'Timetable' || !timetableForm.classId || !timetableForm.academicYearId) return
    let active = true
    void loadClassSubjectOptions(timetableForm.classId, timetableForm.academicYearId).then((options) => {
      if (!active) return
      setTimetableSubjects(options.assigned.filter((subject) => subject.subject_active))
      setTimetableForm((form) => ({ ...form, classSubjectId: form.classSubjectId && options.assigned.some((item) => item.id === form.classSubjectId && item.subject_active) ? form.classSubjectId : null }))
    }).catch((error: unknown) => { if (active) setTimetableError(error instanceof Error ? error.message : 'Unable to load timetable subjects.') })
    return () => { active = false }
  }, [view, timetableForm.classId, timetableForm.academicYearId])

  const retryView = () => {
    forceReloadRef.current = true
    setViewData(null)
    setLoadError(null)
    setReloadNumber((number) => number + 1)
  }
  const startAttendanceSession = async () => {
    if (!attendanceClassId || !attendanceYearId || !attendanceTermId || !attendanceDate) { setAttendanceError('Choose a class, academic year, term and date first.'); return }
    setAttendanceSaving(true); setAttendanceError(null)
    try {
      const context = { classId: attendanceClassId, academicYearId: attendanceYearId, termId: attendanceTermId, heldOn: attendanceDate }
      await openAdminAttendanceSession(schoolId, context)
      setAttendanceSession(await getAdminAttendanceSession(context))
      toast.success('Attendance session opened for the enrolled class roster.')
    } catch (error) { setAttendanceError(error instanceof Error ? error.message : 'Unable to open attendance session.') }
    finally { setAttendanceSaving(false) }
  }
  const saveAttendance = async () => {
    const sessionId = attendanceSession?.session?.id
    if (!sessionId || !attendanceSession) return
    if (attendanceSession.students.some((student) => !student.status)) { setAttendanceError('Choose an attendance status for every enrolled student.'); return }
    setAttendanceSaving(true); setAttendanceError(null)
    try {
      await saveAdminAttendanceRecords(schoolId, sessionId, attendanceSession.students.map((student) => ({ studentId: student.student_id, status: student.status as AttendanceMark })))
      toast.success('Attendance saved.')
      setAttendanceReload((count) => count + 1)
      refreshCurrentView()
    } catch (error) { setAttendanceError(error instanceof Error ? error.message : 'Unable to save attendance.') }
    finally { setAttendanceSaving(false) }
  }
  const editTimetableEntry = (entry: AdminTimetableEntry) => {
    setTimetableEditingId(entry.id)
    setTimetableError(null)
    setTimetableForm({ classId: entry.class_id, academicYearId: entry.academic_year_id, termId: entry.term_id, classSubjectId: entry.class_subject_id, staffId: entry.staff_id, weekday: entry.weekday, startsAt: entry.starts_at.slice(0, 5), endsAt: entry.ends_at.slice(0, 5), label: entry.label })
  }
  const saveTimetableEntry = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!timetableForm.classId || !timetableForm.academicYearId) { setTimetableError('Choose a class and academic year.'); return }
    setTimetableSaving(true); setTimetableError(null)
    try {
      if (timetableEditingId) await updateAdminTimetableEntry(schoolId, timetableEditingId, timetableForm)
      else await createAdminTimetableEntry(schoolId, timetableForm)
      toast.success(timetableEditingId ? 'Timetable entry updated.' : 'Timetable entry created.')
      setTimetableEditingId(null)
      refreshCurrentView()
    } catch (error) { setTimetableError(error instanceof Error ? error.message : 'Unable to save timetable entry.') }
    finally { setTimetableSaving(false) }
  }
  const refreshCurrentView = () => {
    if (!dataView || !schoolId) return
    forceReloadRef.current = true
    setReloadNumber((number) => number + 1)
  }
  const loadFailed = Boolean(loadError)
  const loadingCurrentView = Boolean(dataView && viewData?.view !== dataView && !loadError)
  const showEmpty = (message: string) => <p className="py-8 text-center text-sm text-muted-foreground">{message}</p>
  const [builderOpen, setBuilderOpen] = useState(false)
  const [bSubject, setBSubject] = useState('')
  const [bSubjectName, setBSubjectName] = useState('')
  const [bClass, setBClass] = useState('')
  const [bQ, setBQ] = useState('')
  const [bOpts, setBOpts] = useState(['', '', '', ''])
  const [bAns, setBAns] = useState(0)
  const [bQuestions, setBQuestions] = useState<{ q: string; options: string[]; answer: number }[]>([])
  const [bStartsAt, setBStartsAt] = useState('')
  const [bEndsAt, setBEndsAt] = useState('')
  const [editingExamId, setEditingExamId] = useState<string | null>(null)
  const [examSaving, setExamSaving] = useState(false)
  const [examError, setExamError] = useState<string | null>(null)
  const examRequestKey = `${schoolId}:${reloadNumber}`
  const examsLoading = view === 'Exams' && examsLoadedKey !== examRequestKey
  const activeExamsError = examsError?.key === examRequestKey ? examsError.message : null
  const examSubjectKey = `${examAcademicYearId}:${bClass}`
  const examSubjects = examSubjectsData?.key === examSubjectKey ? examSubjectsData.subjects : []
  const examSubjectsLoading = view === 'Exams' && builderOpen && Boolean(bClass && examAcademicYearId && examActiveTermId && examClasses.some((item) => item.name === bClass)) && examSubjectsData?.key !== examSubjectKey

  useEffect(() => {
    if (view !== 'Exams' || !builderOpen || !examAcademicYearId || !examActiveTermId || !bClass) return
    let active = true
    const requestKey = `${examAcademicYearId}:${bClass}`
    const selectedClass = examClasses.find((item) => item.name === bClass)
    if (!selectedClass) return
    void loadClassSubjectOptions(selectedClass.id, examAcademicYearId).then((options) => {
      if (active) setExamSubjectsData({ key: requestKey, subjects: options.assigned.map((item) => item.subject_name) })
    }).catch(() => { if (active) setExamSubjectsData({ key: requestKey, subjects: [] }) })
    return () => { active = false }
  }, [view, builderOpen, bClass, examAcademicYearId, examActiveTermId, examClasses])

  const addQuestion = () => {
    if (!bQ.trim() || bOpts.some((o) => !o.trim())) { toast.error('Enter the question and all four options'); return }
    setBQuestions((qs) => [...qs, { q: bQ.trim(), options: [...bOpts], answer: bAns }])
    setBQ(''); setBOpts(['', '', '', '']); setBAns(0)
    toast.success('Question added')
  }
  const resetBuilder = () => { setBuilderOpen(false); setBSubject(''); setBSubjectName(''); setBClass(''); setBQuestions([]); setBQ(''); setBOpts(['', '', '', '']); setBAns(0); setBStartsAt(''); setBEndsAt(''); setEditingExamId(null); setExamError(null) }
  const openExamBuilder = () => {
    setEditingExamId(null); setExamError(null); setBSubject(''); setBSubjectName(''); setBQuestions([]); setBClass(examClasses[0]?.name ?? '')
    setBStartsAt(''); setBEndsAt(''); setBuilderOpen(true)
  }
  const editExam = async (exam: AdminCbtExam) => {
    setExamActionId(exam.id); setExamError(null)
    try {
      const detail = await getAdminCbtExam(exam.id)
      const grouped = new Map<string, { q: string; options: string[]; answer: number }>()
      for (const row of detail.questions) {
        const item = grouped.get(row.id) ?? { q: row.prompt, options: [], answer: 0 }
        item.options[row.option_position - 1] = row.label
        if (row.is_correct) item.answer = row.option_position - 1
        grouped.set(row.id, item)
      }
      setEditingExamId(exam.id); setBSubject(detail.title); setBSubjectName(detail.subject); setBClass(detail.class); setBQuestions([...grouped.values()])
      setBStartsAt(detail.starts_at ? detail.starts_at.slice(0, 16) : ''); setBEndsAt(detail.ends_at ? detail.ends_at.slice(0, 16) : '')
      setBuilderOpen(true)
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Unable to load exam details.') }
    finally { setExamActionId(null) }
  }
  const viewExam = async (exam: AdminCbtExam) => {
    setExamActionId(exam.id)
    try { setViewingExam(await getAdminCbtExam(exam.id)) }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Unable to load exam details.') }
    finally { setExamActionId(null) }
  }
  const saveExam = async () => {
    if (!examAcademicYearId || !examActiveTermId) { setExamError('Set an active academic year and term before creating or editing exams.'); return }
    if (!bSubject.trim() || !bClass || !bSubjectName || bQuestions.length === 0) { setExamError('Enter an exam title, select a class and subject, and add at least one complete question.'); return }
    if (Boolean(bStartsAt) !== Boolean(bEndsAt)) { setExamError('Enter both schedule dates or leave both empty.'); return }
    const payload: AdminCbtExamInput = { title: bSubject.trim(), className: bClass, subject: bSubjectName, questions: bQuestions }
    setExamSaving(true); setExamError(null)
    try {
      if (editingExamId) await updateAdminCbtExam(editingExamId, payload)
      else {
        const created = await createAdminCbtExam(payload)
        if (bStartsAt && bEndsAt) {
          try { await publishAdminCbtExam(created.id, { startsAt: new Date(bStartsAt).toISOString(), endsAt: new Date(bEndsAt).toISOString() }) }
          catch (error) {
            toast.error(`Draft saved, but scheduling failed: ${error instanceof Error ? error.message : 'Please publish it from the exam list.'}`)
            resetBuilder(); setReloadNumber((n) => n + 1); return
          }
        }
      }
      toast.success(editingExamId ? 'Exam draft updated' : bStartsAt ? 'Exam saved and scheduled' : 'Exam draft saved')
      resetBuilder(); setReloadNumber((n) => n + 1)
    } catch (error) { setExamError(error instanceof Error ? error.message : 'Unable to save exam.') }
    finally { setExamSaving(false) }
  }
  const runExamAction = async (exam: AdminCbtExam, action: 'publish' | 'close' | 'release') => {
    setExamActionId(exam.id)
    try {
      if (action === 'publish') await publishAdminCbtExam(exam.id)
      else if (action === 'close') await closeAdminCbtExam(exam.id)
      else await releaseAdminCbtResults(exam.id)
      toast.success(action === 'release' ? 'Exam results released' : action === 'close' ? 'Exam closed' : 'Exam published')
      setReloadNumber((n) => n + 1)
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Unable to update exam status.') }
    finally { setExamActionId(null) }
  }

  const go = (label: string) => { setView(label); setLoadError(null); setOpen(false) }
  const saveSettings = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!settingsForm || !schoolId) return
    setSavingSettings(true)
    try {
      const settings = await updateAdminSettings(schoolId, settingsForm)
      if (settings) {
        setViewData({ view: 'Settings', settings })
        setSettingsForm({
          name: settings.name,
          email: settings.email ?? '',
          phone: settings.phone ?? '',
          address: settings.address ?? '',
          ...(settings.academicYearId && settings.termId ? { academicYearId: settings.academicYearId, termId: settings.termId } : {}),
        })
      }
      toast.success('School settings saved')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save school settings.')
    } finally {
      setSavingSettings(false)
    }
  }
  const saveClass = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!schoolId || !className.trim()) return
    setSavingClass(true)
    setClassError(null)
    try {
      const created = await createAdminClass(schoolId, className.trim())
      setViewData((current) => current?.view === 'Classes' ? { ...current, classes: [...current.classes, { ...created, students: 0, teachers: [] }].sort((a, b) => a.name.localeCompare(b.name)) } : current)
      setClassDialogOpen(false)
      setClassName('')
      toast.success('Class created')
      forceReloadRef.current = true
      setReloadNumber((number) => number + 1)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to create class.'
      setClassError(message)
    } finally {
      setSavingClass(false)
    }
  }
  const handleLogout = async () => {
    try { await signOut() }
    catch { toast.error('Unable to end your session. Please try again.') }
  }

  return (
    <PortalGuard portal="admin">
    <div className="min-h-screen bg-slate-50 flex">
      {studentDialog && schoolId && (
        <StudentManagementDialog
          open
          mode={studentDialog.mode}
          schoolId={schoolId}
          studentId={studentDialog.studentId}
          onClose={() => setStudentDialog(null)}
          onEdit={(studentId) => setStudentDialog({ mode: 'edit', studentId })}
          onSaved={() => {
            if (view === 'Students') refreshCurrentView()
          }}
        />
      )}
      {viewingExam && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewingExam(null) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="cbt-detail-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-xl">
            <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-6 py-4"><div><h3 id="cbt-detail-title" className="font-display font-extrabold text-slate-900">{viewingExam.title}</h3><p className="text-sm text-slate-500">{viewingExam.class} · {viewingExam.subject} · {viewingExam.status} · {viewingExam.duration_minutes} minutes</p></div><button type="button" onClick={() => setViewingExam(null)} aria-label="Close exam details" className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button></header>
            <div className="space-y-3 p-6">{viewingExamQuestions.map((question) => <div key={question.id} className="rounded-xl border border-slate-200 p-4"><p className="font-semibold text-slate-800">{question.position}. {question.prompt}</p><div className="mt-2 space-y-1">{question.options.map((option) => <p key={option.position} className={`text-sm ${option.correct ? 'font-semibold text-green-700' : 'text-slate-600'}`}>{String.fromCharCode(64 + option.position)}. {option.label}{option.correct ? ' · Correct answer' : ''}</p>)}</div></div>)}</div>
          </section>
        </div>
      )}
      {classDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingClass) setClassDialogOpen(false) }}>
          <div role="dialog" aria-modal="true" aria-labelledby="create-class-title" className="bg-white rounded-2xl shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h3 id="create-class-title" className="font-display font-extrabold text-slate-900">Add Class</h3>
              <button type="button" aria-label="Close" disabled={savingClass} onClick={() => setClassDialogOpen(false)} className="p-2 rounded-full hover:bg-slate-100 text-slate-500"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={(event) => void saveClass(event)} className="p-6 space-y-4">
              <div>
                <label htmlFor="new-class-name" className="block text-sm font-medium text-slate-700 mb-1">Class name</label>
                <input id="new-class-name" autoFocus required maxLength={100} value={className} onChange={(event) => { setClassName(event.target.value); setClassError(null) }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-500" placeholder="e.g. JSS 1A" />
              </div>
              {classError && <p role="alert" className="text-sm text-red-600">{classError}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" disabled={savingClass} onClick={() => setClassDialogOpen(false)} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
                <button type="submit" disabled={savingClass || !className.trim()} className="rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white px-4 py-2 text-sm font-semibold">{savingClass ? 'Saving…' : 'Create Class'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Create-exam builder modal */}
      {builderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 sticky top-0 bg-white z-10">
              <div className="flex items-center gap-2">
                <PenSquare className="w-5 h-5 text-green-600" />
                <h3 className="font-display font-extrabold text-slate-900">{editingExamId ? 'Edit Exam Questions' : 'Create Exam Questions'}</h3>
              </div>
              <button onClick={resetBuilder} className="text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-5">
              {(!examAcademicYearId || !examActiveTermId) && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Set an active academic year and term in School Settings before configuring an exam.</p>}
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-semibold text-slate-700">Exam title</label>
                  <input value={bSubject} onChange={(e) => setBSubject(e.target.value)} placeholder="e.g. Mathematics â€” First Term" className="mt-1 w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-green-500 focus:outline-none" />
                </div>
                <div>
                  <label className="text-sm font-semibold text-slate-700">Class</label>
                  <select value={bClass} onChange={(e) => { setBClass(e.target.value); setBSubjectName('') }} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm focus:border-green-500 focus:outline-none"><option value="">Select class</option>{examClasses.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</select>
                </div>
                <div><label className="text-sm font-semibold text-slate-700">Assigned subject</label><select disabled={!bClass || examSubjectsLoading} value={bSubjectName} onChange={(e) => setBSubjectName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm focus:border-green-500 focus:outline-none disabled:bg-slate-50"><option value="">{examSubjectsLoading ? 'Loading subjects…' : 'Select subject'}</option>{examSubjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}</select>{bClass && !examSubjectsLoading && examSubjects.length === 0 && <p className="mt-1 text-xs text-amber-700">No subject is assigned to this class in the active academic year.</p>}</div>
              </div>
              <div className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-3">
                <div><p className="text-sm font-semibold text-slate-700">Duration</p><p className="mt-1 text-sm text-slate-600">20 minutes (system default)</p></div>
                {!editingExamId && <><label className="text-sm font-semibold text-slate-700">Starts at (optional)<input type="datetime-local" value={bStartsAt} onChange={(e) => setBStartsAt(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label><label className="text-sm font-semibold text-slate-700">Ends at<input type="datetime-local" value={bEndsAt} onChange={(e) => setBEndsAt(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label></>}
                {editingExamId && <p className="self-center text-sm text-slate-500 sm:col-span-2">Exam timing is managed by the existing lifecycle controls.</p>}
              </div>
              {examError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{examError}</p>}

              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <p className="text-sm font-bold text-slate-800">Add a question</p>
                <input value={bQ} onChange={(e) => setBQ(e.target.value)} placeholder="Type the question" className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-green-500 focus:outline-none" />
                <div className="space-y-2">
                  {bOpts.map((opt, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <button type="button" onClick={() => setBAns(i)} title="Mark as correct answer" className={`w-7 h-7 rounded-full text-xs font-bold shrink-0 transition ${bAns === i ? 'bg-green-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>{String.fromCharCode(65 + i)}</button>
                      <input value={opt} onChange={(e) => setBOpts((o) => o.map((v, idx) => (idx === i ? e.target.value : v)))} placeholder={`Option ${String.fromCharCode(65 + i)}`} className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">Tap a letter to mark the correct answer â€” currently <strong>{String.fromCharCode(65 + bAns)}</strong>.</p>
                <button onClick={addQuestion} className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold px-4 py-2"><Plus className="w-4 h-4" /> Add question</button>
              </div>

              {bQuestions.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-bold text-slate-800">{bQuestions.length} question(s) added</p>
                  {bQuestions.map((qq, i) => (
                    <div key={i} className="flex items-start gap-2 rounded-xl border border-slate-100 p-3">
                      <span className="text-xs font-bold text-slate-400 mt-0.5">{i + 1}</span>
                      <div className="flex-1">
                        <p className="text-sm font-medium text-slate-800">{qq.q}</p>
                        <p className="text-xs text-green-700 mt-0.5">Answer: {qq.options[qq.answer]}</p>
                      </div>
                      <button onClick={() => setBQuestions((qs) => qs.filter((_, idx) => idx !== i))} className="text-slate-300 hover:text-rose-500"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="flex gap-3 px-6 py-4 border-t border-slate-100 sticky bottom-0 bg-white">
              <button disabled={examSaving} onClick={() => void saveExam()} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-semibold px-5 py-2.5"><CheckCircle2 className="w-4 h-4" /> {examSaving ? 'Saving…' : editingExamId ? 'Update Draft' : bStartsAt ? 'Save & Schedule' : 'Save Draft'}</button>
              <button onClick={resetBuilder} className="rounded-full border border-slate-300 text-slate-700 text-sm font-semibold px-5 py-2.5 hover:bg-slate-50">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 z-40 h-screen w-64 shrink-0 bg-green-900 text-white flex flex-col transition-transform duration-300 ${
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex items-center justify-between px-5 h-16 border-b border-white/10">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
              <GraduationCap className="w-5 h-5" />
            </div>
            <span className="font-display font-bold">School<span className="text-amber-400">Padi</span></span>
          </Link>
          <button className="lg:hidden" onClick={() => setOpen(false)}><X className="w-5 h-5" /></button>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV.map((n) => (
            <button
              key={n.label}
              onClick={() => go(n.label)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                view === n.label ? 'bg-amber-500 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
              }`}
            >
              <n.icon className="w-[18px] h-[18px]" /> {n.label}
            </button>
          ))}
        </nav>
        <div className="p-3 border-t border-white/10">
          <button onClick={() => void handleLogout()} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-white/70 hover:bg-white/10 hover:text-white">
            <LogOut className="w-[18px] h-[18px]" /> Log out
          </button>
        </div>
      </aside>

      {open && <div className="fixed inset-0 bg-black/40 z-30 lg:hidden" onClick={() => setOpen(false)} />}

      {/* Main */}
      <div className="flex-1 min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 h-16 flex items-center gap-4 px-4 sm:px-6">
          <button className="lg:hidden" onClick={() => setOpen(true)}><Menu className="w-6 h-6 text-slate-700" /></button>
          <div>
            <p className="text-xs text-muted-foreground">Welcome back,</p>
            <h1 className="font-display font-bold text-slate-900 leading-none">{user?.school.name || user?.school.code || 'School'}</h1>
          </div>
          <div className="ml-auto hidden md:flex items-center gap-2 bg-slate-100 rounded-full px-3 py-2 w-64">
            <Search className="w-4 h-4 text-slate-400" />
            <input placeholder="Search students, staff..." className="bg-transparent text-sm outline-none w-full" />
          </div>
          <button onClick={() => toast('3 new notifications')} className="relative w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center">
            <Bell className="w-5 h-5 text-slate-600" />
            <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-rose-500" />
          </button>
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-full bg-green-700 text-white flex items-center justify-center font-bold">{(user?.email?.[0] || 'A').toUpperCase()}</div>
            <div className="hidden sm:block leading-tight">
              <p className="text-sm font-semibold text-slate-900">{user?.email || 'Administrator'}</p>
              <p className="text-xs text-muted-foreground">Administrator</p>
            </div>
          </div>
        </header>

        <main className="p-4 sm:p-6 space-y-6">
          {dataView && loadingCurrentView && <Card><p className="py-8 text-center text-sm text-muted-foreground">Loading {dataView.toLowerCase()}â€¦</p></Card>}
          {dataView && loadFailed && <Card><div className="py-6 text-center"><p className="text-sm text-rose-600">{loadError}</p><button onClick={retryView} className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold">Try again</button></div></Card>}
          {view === 'Dashboard' && !loadingCurrentView && !loadFailed && viewData?.view === 'Dashboard' && (
            <>
              <SectionHeader
                title="Term Overview"
                subtitle={periodLabel(viewData.settings)}
                action={
                  <>
                    <button onClick={() => go('Students')} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 hover:bg-green-700 text-white text-sm font-semibold px-4 py-2">
                      <Plus className="w-4 h-4" /> Add Student
                    </button>
                    <button onClick={() => toast('Exporting term report...')} className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold px-4 py-2">
                      <Download className="w-4 h-4" /> Export
                    </button>
                  </>
                }
              />

              <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                {[
                  { label: 'Total Students', value: countValue(viewData.dashboard.students) },
                  { label: 'Teaching Staff', value: countValue(viewData.dashboard.teachers) },
                  { label: 'Active Classes', value: countValue(viewData.dashboard.classes) },
                  { label: 'Fees Collected', value: moneyValue(viewData.fees.summary.collected) },
                  { label: 'Outstanding', value: moneyValue(viewData.fees.summary.outstanding) },
                  { label: 'Attendance Rate', value: percentValue(viewData.dashboard.attendance_rate) },
                ].map((k, index) => (
                  <div key={k.label} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${KPI_STYLE[index].tint}`}>
                      {(() => { const Icon = KPI_STYLE[index].icon; return <Icon className="w-5 h-5" /> })()}
                    </div>
                    <p className="mt-3 text-2xl font-display font-extrabold text-slate-900">{k.value}</p>
                    <p className="text-xs text-muted-foreground">{k.label}</p>
                  </div>
                ))}
              </div>

              <div className="grid lg:grid-cols-3 gap-6">
                <Card className="lg:col-span-2">
                  <div className="flex items-center gap-2 mb-4">
                    <TrendingUp className="w-5 h-5 text-green-600" />
                    <h3 className="font-display font-bold text-slate-900">Fee Collection (â‚¦ millions)</h3>
                  </div>
                  <div className="h-64 flex items-center justify-center text-sm text-muted-foreground">Monthly collection history is not available from the current API.</div>
                </Card>

                <Card>
                  <h3 className="font-display font-bold text-slate-900 mb-4">To-do this week</h3>
                  <p className="py-8 text-center text-sm text-muted-foreground">No task list is available from the current API.</p>
                </Card>
              </div>

              <div className="grid lg:grid-cols-3 gap-6">
                <Card className="lg:col-span-2">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-display font-bold text-slate-900">Outstanding Fees</h3>
                    <button disabled title="Fee reminders are not connected" className="text-sm font-semibold text-slate-400">Reminders unavailable</button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-muted-foreground border-b border-slate-100">
                          <th className="pb-2 font-medium">Student</th>
                          <th className="pb-2 font-medium">Class</th>
                          <th className="pb-2 font-medium">Balance</th>
                          <th className="pb-2 font-medium w-32">Paid</th>
                        </tr>
                      </thead>
                      <tbody>
                        {viewData.fees.outstandingStudents.map((o) => (
                          <tr key={o.id} className="border-b border-slate-50 last:border-0">
                            <td className="py-3 font-medium text-slate-800">{o.student}</td>
                            <td className="py-3 text-slate-600">{o.class ?? 'â€”'}</td>
                            <td className="py-3 font-semibold text-rose-600">{moneyValue(o.balance)}</td>
                            <td className="py-3">
                              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                                <div className="h-full bg-green-500 rounded-full" style={{ width: `${Math.max(0, Math.min(100, numberValue(o.paid_percent)))}%` }} />
                              </div>
                            </td>
                          </tr>
                        ))}
                        {viewData.fees.outstandingStudents.length === 0 && <tr><td colSpan={4}><p className="py-8 text-center text-sm text-muted-foreground">No outstanding balances.</p></td></tr>}
                      </tbody>
                    </table>
                  </div>
                </Card>

                <Card>
                  <h3 className="font-display font-bold text-slate-900 mb-4">Recent Activity</h3>
                  <p className="py-8 text-center text-sm text-muted-foreground">Recent activity is not available from the current API.</p>
                </Card>
              </div>
            </>
          )}

          {view === 'Students' && !loadingCurrentView && !loadFailed && viewData?.view === 'Students' && (
            <>
              <SectionHeader
                title="Students"
                subtitle={`${viewData.students.length.toLocaleString()} students enrolled`}
                action={
                  <button onClick={() => setStudentDialog({ mode: 'create', studentId: null })} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 hover:bg-green-700 text-white text-sm font-semibold px-4 py-2">
                    <Plus className="w-4 h-4" /> Add Student
                  </button>
                }
              />
              <Card>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[640px]">
                    <thead>
                      <tr className="text-left text-xs text-muted-foreground border-b border-slate-100">
                        <th className="pb-2 font-medium">Name</th>
                        <th className="pb-2 font-medium">Class</th>
                        <th className="pb-2 font-medium">Admission No.</th>
                        <th className="pb-2 font-medium">Portal account</th>
                        <th className="pb-2 font-medium">Gender</th>
                        <th className="pb-2 font-medium">Fee status</th>
                        <th className="pb-2 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewData.students.map((s) => {
                        const status = s.fee_status === 'paid' ? 'Paid' : s.fee_status === 'part_paid' ? 'Part' : s.fee_status === 'not_invoiced' ? 'Not invoiced' : 'Owing'
                        const activationLabel=({not_linked:'Not linked',pending:'Pending activation',expired:'Invitation expired',activated:'Account activated',unavailable:'Unavailable'} as const)[s.activation.activation_status]
                        return <tr key={s.id} className="border-b border-slate-50 last:border-0">
                          <td className="py-3 font-medium text-slate-800">{s.first_name} {s.last_name}</td>
                          <td className="py-3 text-slate-600">{s.class ?? 'â€”'}</td>
                          <td className="py-3 text-slate-600">{s.admission_number}</td>
                          <td className="py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${s.activation.activation_status==='activated'?'bg-green-50 text-green-700':s.activation.activation_status==='unavailable'?'bg-slate-100 text-slate-600':'bg-amber-50 text-amber-700'}`}>{activationLabel}</span></td>
                          <td className="py-3 text-slate-600">{s.gender}</td>
                          <td className="py-3">
                            <span className={`px-2 py-0.5 rounded text-xs font-semibold ${STATUS_TINT[status] ?? 'bg-slate-100 text-slate-600'}`}>{status}</span>
                          </td>
                          <td className="py-3 text-right">
                            <button onClick={() => setStudentDialog({ mode: 'view', studentId: s.id })} className="text-sm font-semibold text-green-700 hover:underline">View</button>
                          </td>
                        </tr>
                      })}
                      {viewData.students.length === 0 && <tr><td colSpan={7}>{showEmpty('No students found.')}</td></tr>}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}

          {view === 'Teachers' && !loadingCurrentView && !loadFailed && viewData?.view === 'Teachers' && (
            <>
              <SectionHeader
                title="Teachers"
                subtitle={`${viewData.teachers.length.toLocaleString()} teaching staff`}
                action={
                  <button onClick={() => setTeacherDialog({ mode: 'create', teacher: null })} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 hover:bg-green-700 text-white text-sm font-semibold px-4 py-2">
                    <Plus className="w-4 h-4" /> Add Teacher
                  </button>
                }
              />
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {viewData.teachers.map((t) => (
                  <Card key={t.id}>
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-full bg-green-100 text-green-700 flex items-center justify-center font-bold">
                        {t.name.split(' ').slice(-1)[0]?.[0] ?? 'T'}{t.name.split(' ')[1]?.[0] ?? ''}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{t.name}</p>
                        <p className="text-xs text-muted-foreground">{t.email ?? 'No email provided'}</p>
                        <p className="text-xs font-semibold text-amber-700">{{not_linked:'Not linked',pending:'Pending activation',expired:'Invitation expired',activated:'Account activated',unavailable:'Unavailable'}[t.activation.activation_status]}</p>
                      </div>
                      <span className={`ml-auto rounded-full px-2.5 py-1 text-xs font-semibold ${t.status === 'active' ? 'bg-green-50 text-green-700' : 'bg-slate-100 text-slate-600'}`}>{t.status}</span>
                    </div>
                    <div className="mt-4 space-y-1.5 text-sm">
                      <p className="flex items-center gap-2 text-slate-600"><School className="w-4 h-4 text-slate-400" /> {t.classes.join(', ') || 'No classes assigned'}</p>
                      <p className="flex items-center gap-2 text-slate-600"><Phone className="w-4 h-4 text-slate-400" /> {t.phone ?? 'â€”'}</p>
                      <p className="text-xs text-slate-500">Subjects: {t.subjects.join(', ') || 'No subjects assigned'}</p>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => setTeacherDialog({ mode: 'view', teacher: t })} className="rounded-full border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">View details</button>
                      <button type="button" onClick={() => setTeacherDialog({ mode: 'edit', teacher: t })} className="rounded-full border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Edit</button>
                      <button type="button" disabled={t.status !== 'active'} onClick={() => setTeacherDialog({ mode: 'assignments', teacher: t })} className="col-span-2 rounded-full bg-green-50 px-3 py-2 text-sm font-semibold text-green-700 hover:bg-green-100 disabled:opacity-50">Manage assignments</button>
                    </div>
                  </Card>
                ))}
                {viewData.teachers.length === 0 && <Card className="sm:col-span-2 lg:col-span-3">{showEmpty('No teaching staff found.')}</Card>}
              </div>
            </>
          )}

          {view === 'Classes' && !loadingCurrentView && !loadFailed && viewData?.view === 'Classes' && (
            <>
              <SectionHeader
                title="Classes"
                subtitle={`${viewData.classes.length.toLocaleString()} classes`}
                action={<>
                  <button onClick={() => setSubjectsDialogOpen(true)} className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"><School className="h-4 w-4" /> Manage Subjects</button>
                  <button onClick={() => { setClassError(null); setClassName(''); setClassDialogOpen(true) }} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 hover:bg-green-700 text-white text-sm font-semibold px-4 py-2">
                    <Plus className="w-4 h-4" /> Add Class
                  </button>
                </>}
              />
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {viewData.classes.map((c) => (
                  <div key={c.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-green-300 hover:shadow transition">
                    <div className="w-10 h-10 rounded-lg bg-green-50 text-green-700 flex items-center justify-center">
                      <School className="w-5 h-5" />
                    </div>
                    <p className="mt-3 font-display font-bold text-slate-900">{c.name}</p>
                    <p className="text-sm text-muted-foreground">{countValue(c.students)} students</p>
                    <p className="mt-2 text-xs text-slate-500">Teacher: {c.teachers.join(', ') || 'Unassigned'}</p>
                    <button type="button" onClick={() => setAssignmentClass(c)} className="mt-4 w-full rounded-full border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:border-green-300 hover:text-green-700">Manage subjects</button>
                  </div>
                ))}
                {viewData.classes.length === 0 && <Card className="sm:col-span-2 lg:col-span-4">{showEmpty('No classes found.')}</Card>}
              </div>
            </>
          )}

          {view === 'Results' && !loadingCurrentView && !loadFailed && viewData?.view === 'Results' && (
            <>
              <SectionHeader
                title="Results"
                subtitle={`Published results Â· ${viewData.results.length.toLocaleString()} class subjects`}
                action={
                  <button disabled={publishing} onClick={() => {
                    setPublishing(true)
                    void publishAdminResults().then((result) => {
                      toast.success(result.alreadyPublished ? 'Results were already published' : `${result.publishedResults} results published`)
                      retryView()
                    }).catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Unable to publish results.')).finally(() => setPublishing(false))
                  }} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-semibold px-4 py-2">
                    <Send className="w-4 h-4" /> {publishing ? 'Publishingâ€¦' : 'Publish Results'}
                  </button>
                }
              />
              <Card>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[620px]">
                    <thead>
                      <tr className="text-left text-xs text-muted-foreground border-b border-slate-100">
                        <th className="pb-2 font-medium">Class</th>
                        <th className="pb-2 font-medium">Subject</th>
                        <th className="pb-2 font-medium w-40">Class average</th>
                        <th className="pb-2 font-medium">Top student</th>
                        <th className="pb-2 font-medium">Grade</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewData.results.map((r, i) => (
                        <tr key={`${r.class}-${r.subject}-${i}`} className="border-b border-slate-50 last:border-0">
                          <td className="py-3 font-medium text-slate-800">{r.class}</td>
                          <td className="py-3 text-slate-600">{r.subject}</td>
                          <td className="py-3">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                                <div className="h-full bg-green-500 rounded-full" style={{ width: `${Math.max(0, Math.min(100, numberValue(r.average)))}%` }} />
                              </div>
                              <span className="text-xs font-semibold text-slate-700 w-8">{numberValue(r.average)}%</span>
                            </div>
                          </td>
                          <td className="py-3 text-slate-600">{r.top_student ?? 'â€”'}</td>
                          <td className="py-3">
                            <span className="px-2 py-0.5 rounded text-xs font-bold bg-green-50 text-green-700">{r.grade ?? 'â€”'}</span>
                          </td>
                        </tr>
                      ))}
                      {viewData.results.length === 0 && <tr><td colSpan={5}>{showEmpty('No published result summaries found.')}</td></tr>}
                    </tbody>
                  </table>
                </div>
              </Card>
              <Card>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="text-xs font-semibold text-slate-600">Academic year<select value={resultsYearId} onChange={(event) => { setResultsYearId(event.target.value); setResultsTermId(''); setResultsClassSubjects([]); setResultsSubjectId('') }} className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm">{resultsSettings?.academicYears.filter((year) => year.status !== 'closed').map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
                  <label className="text-xs font-semibold text-slate-600">Term<select value={resultsTermId} onChange={(event) => setResultsTermId(event.target.value)} className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm">{resultsSettings?.terms.filter((term) => term.academic_year_id === resultsYearId && term.status !== 'closed').map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}</select></label>
                  <label className="text-xs font-semibold text-slate-600">Class<select value={resultsClassId} onChange={(event) => { setResultsClassId(event.target.value); setResultsSubjectId('') }} className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm">{resultsClasses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                  <label className="text-xs font-semibold text-slate-600">Subject<select value={resultsSubjectId} onChange={(event) => setResultsSubjectId(event.target.value)} className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm">{resultsClassSubjects.map((item) => <option key={item.id} value={item.id}>{item.subject_name}</option>)}</select></label>
                </div>
                {resultsError && <p role="alert" className="mt-3 text-sm text-rose-600">{resultsError}</p>}
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <h3 className="font-display font-bold text-slate-900">Assessment scores</h3>
                  <p className="mt-1 text-xs text-muted-foreground">Enter and finalize each assessment before publishing results. Grade boundaries are not configured in this school.</p>
                  <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); if (!resultsYearId || !resultsTermId || !resultsClassId || !resultsSubjectId) { toast.error('Select an academic year, term, class and subject.'); return } const max = Number(assessmentMaximum); if (!Number.isFinite(max) || max <= 0) { toast.error('Maximum score must be greater than zero.'); return } setResultsBusy(true); void createResultAssessment({ academicYearId: resultsYearId, termId: resultsTermId, classId: resultsClassId, classSubjectId: resultsSubjectId, name: assessmentName, component: assessmentComponent, maximumScore: max, heldOn: null }).then(() => { setAssessmentName(''); setAssessmentMaximum(''); toast.success('Assessment created with the current class roster.'); return loadResultAssessments({ academicYearId: resultsYearId, termId: resultsTermId, classId: resultsClassId, classSubjectId: resultsSubjectId }).then(setResultAssessments) }).catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Unable to create assessment.')).finally(() => setResultsBusy(false)) }}>
                    <input required maxLength={160} value={assessmentName} onChange={(event) => setAssessmentName(event.target.value)} placeholder="Assessment name" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                    <select value={assessmentComponent} onChange={(event) => setAssessmentComponent(event.target.value as 'ca'|'exam'|'other')} className="rounded-lg border border-slate-200 px-3 py-2 text-sm"><option value="ca">Continuous assessment</option><option value="exam">Examination</option><option value="other">Other</option></select>
                    <input required type="number" min="0.01" step="0.01" value={assessmentMaximum} onChange={(event) => setAssessmentMaximum(event.target.value)} placeholder="Maximum score" className="w-36 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                    <button disabled={resultsBusy || !resultsSubjectId} className="rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Create assessment</button>
                  </form>
                </div>
                {resultsBusy ? <p className="py-5 text-center text-sm text-slate-500">Loading assessment records…</p> : resultAssessments.length === 0 ? showEmpty('No assessments exist for this class subject and term.') : <div className="mt-4 space-y-4">{resultAssessments.map((assessment) => <div key={assessment.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center gap-2"><div className="mr-auto"><h4 className="font-semibold text-slate-900">{assessment.name}</h4><p className="text-xs text-slate-500">{assessment.component.toUpperCase()} · maximum {assessment.maximum_score} · {assessment.status}</p></div>
                    {assessment.status === 'draft' && <><button disabled={resultsBusy} onClick={() => { setResultsBusy(true); const scores = assessment.students.map((student) => { const raw = scoreDrafts[assessment.id]?.[student.studentId] ?? (student.score === null ? '' : String(student.score)); return { studentId: student.studentId, score: raw.trim() === '' ? null : Number(raw) } }); if (scores.some((item) => item.score !== null && (!Number.isFinite(item.score) || item.score < 0 || item.score > Number(assessment.maximum_score)))) { toast.error('Scores must be between zero and the assessment maximum.'); setResultsBusy(false); return } void saveResultScores(assessment.id, scores).then(() => loadResultAssessments({ academicYearId: resultsYearId, termId: resultsTermId, classId: resultsClassId, classSubjectId: resultsSubjectId })).then(setResultAssessments).then(() => toast.success('Scores saved.')).catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Unable to save scores.')).finally(() => setResultsBusy(false)) }} className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold disabled:opacity-50">Save scores</button><button disabled={resultsBusy} onClick={() => { setResultsBusy(true); void finalizeResultAssessment(assessment.id).then(() => loadResultAssessments({ academicYearId: resultsYearId, termId: resultsTermId, classId: resultsClassId, classSubjectId: resultsSubjectId })).then(setResultAssessments).then(() => toast.success('Assessment finalized.')).catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Unable to finalize assessment.')).finally(() => setResultsBusy(false)) }} className="rounded-full bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Finalize</button></>}
                  </div>
                  <div className="mt-3 divide-y divide-slate-100">{assessment.students.map((student) => <label key={student.studentId} className="flex items-center gap-3 py-2 text-sm"><span className="min-w-0 flex-1 text-slate-700">{student.name} <span className="text-xs text-slate-400">{student.admissionNumber}</span></span>{assessment.status === 'draft' ? <input aria-label={`Score for ${student.name}`} type="number" min="0" max={Number(assessment.maximum_score)} step="0.01" value={scoreDrafts[assessment.id]?.[student.studentId] ?? (student.score === null ? '' : String(student.score))} onChange={(event) => setScoreDrafts((drafts) => ({ ...drafts, [assessment.id]: { ...drafts[assessment.id], [student.studentId]: event.target.value } }))} className="w-28 rounded-lg border border-slate-200 px-2 py-1.5 text-right" /> : <span className="font-semibold text-slate-700">{student.score ?? '—'}</span>}</label>)}</div>
                </div>)}</div>}
              </Card>
            </>
          )}

          {view === 'Exams' && (
            <>
              <SectionHeader title="Online Exams (CBT)" subtitle="Manage exams and view student attempts" action={<button onClick={openExamBuilder} disabled={!examClasses.length} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-semibold px-4 py-2"><Plus className="w-4 h-4" /> Create Exam</button>} />
              {activeExamsError && <Card><p role="alert" className="text-sm text-rose-600">{activeExamsError}</p><button onClick={() => setReloadNumber((n) => n + 1)} className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold">Try again</button></Card>}
              {examsLoading ? <Card><p className="py-6 text-center text-sm text-slate-500">Loading exams and attempts…</p></Card> : !activeExamsError && <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <Card><p className="text-xs text-muted-foreground">Exams</p><p className="mt-1 text-2xl font-display font-extrabold text-slate-900">{exams.length}</p></Card>
                  <Card><p className="text-xs text-muted-foreground">Attempts</p><p className="mt-1 text-2xl font-display font-extrabold text-slate-900">{attempts.length}</p></Card>
                  <Card><p className="text-xs text-muted-foreground">Available / scheduled</p><p className="mt-1 text-2xl font-display font-extrabold text-green-600">{exams.filter((exam) => exam.status === 'open' || exam.status === 'scheduled').length}</p></Card>
                  <Card><p className="text-xs text-muted-foreground">Results released</p><p className="mt-1 text-2xl font-display font-extrabold text-slate-900">{exams.filter((exam) => exam.status === 'published').length}</p></Card>
                </div>
                <Card>
                  <div className="flex items-center gap-2 mb-4"><PenSquare className="w-5 h-5 text-green-600" /><h3 className="font-display font-bold text-slate-900">Exams</h3></div>
                  <div className="overflow-x-auto"><table className="w-full text-sm min-w-[760px]">
                    <thead><tr className="text-left text-xs text-muted-foreground border-b border-slate-100"><th className="pb-2 font-medium">Exam</th><th className="pb-2 font-medium">Class / Subject</th><th className="pb-2 font-medium">Duration</th><th className="pb-2 font-medium">Attempts</th><th className="pb-2 font-medium">Status</th><th className="pb-2 font-medium text-right">Actions</th></tr></thead>
                    <tbody>{exams.map((exam) => <tr key={exam.id} className="border-b border-slate-50 last:border-0">
                      <td className="py-3 font-medium text-slate-800">{exam.title}</td><td className="py-3 text-slate-600">{exam.class} · {exam.subject}</td><td className="py-3 text-slate-600">{exam.duration_minutes} min</td><td className="py-3 text-slate-600">{exam.attempts}</td>
                      <td className="py-3"><span className={`rounded px-2 py-0.5 text-xs font-semibold ${exam.status === 'open' ? 'bg-green-50 text-green-700' : exam.status === 'published' ? 'bg-blue-50 text-blue-700' : exam.status === 'closed' ? 'bg-slate-100 text-slate-600' : 'bg-amber-50 text-amber-700'}`}>{exam.status}</span></td>
                      <td className="py-3 text-right"><div className="flex justify-end gap-2"><button disabled={examActionId === exam.id} onClick={() => void viewExam(exam)} className="text-xs font-semibold text-slate-600 hover:underline">Details</button>{exam.status === 'draft' && Number(exam.attempts) === 0 && <button disabled={examActionId === exam.id} onClick={() => void editExam(exam)} className="text-xs font-semibold text-slate-600 hover:underline">Edit</button>}{exam.status === 'draft' && <button disabled={examActionId === exam.id} onClick={() => void runExamAction(exam, 'publish')} className="text-xs font-semibold text-green-700 hover:underline">Publish now</button>}{(exam.status === 'open' || exam.status === 'scheduled') && <button disabled={examActionId === exam.id} onClick={() => void runExamAction(exam, 'close')} className="text-xs font-semibold text-rose-600 hover:underline">Close</button>}{exam.status === 'closed' && <button disabled={examActionId === exam.id} onClick={() => void runExamAction(exam, 'release')} className="text-xs font-semibold text-green-700 hover:underline">Release results</button>}</div></td>
                    </tr>)}{exams.length === 0 && <tr><td colSpan={6}>{showEmpty('No exams have been created.')}</td></tr>}</tbody>
                  </table></div>
                </Card>
                <Card>
                  <div className="flex items-center gap-2 mb-4"><Award className="w-5 h-5 text-amber-500" /><h3 className="font-display font-bold text-slate-900">Recent Exam Attempts</h3></div>
                  <div className="overflow-x-auto"><table className="w-full text-sm min-w-[700px]">
                    <thead><tr className="text-left text-xs text-muted-foreground border-b border-slate-100"><th className="pb-2 font-medium">Student</th><th className="pb-2 font-medium">Admission No.</th><th className="pb-2 font-medium">Exam</th><th className="pb-2 font-medium">Class / Subject</th><th className="pb-2 font-medium">Score</th><th className="pb-2 font-medium">Submitted</th><th className="pb-2 font-medium">Status</th></tr></thead>
                    <tbody>{attempts.map((attempt) => <tr key={attempt.id} className="border-b border-slate-50 last:border-0"><td className="py-3 font-medium text-slate-800">{attempt.student}</td><td className="py-3 text-slate-600">{attempt.admission_number}</td><td className="py-3 text-slate-600">{attempt.examTitle}</td><td className="py-3 text-slate-600">{attempt.className} · {attempt.subject}</td><td className="py-3 text-slate-600">{attempt.published_at ? attempt.score ?? '—' : 'Withheld'}</td><td className="py-3 text-slate-600">{attempt.submitted_at ? new Date(attempt.submitted_at).toLocaleString() : '—'}</td><td className="py-3"><span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{attempt.published_at ? 'released' : attempt.status}</span></td></tr>)}{attempts.length === 0 && <tr><td colSpan={7}>{showEmpty('No student attempts yet.')}</td></tr>}</tbody>
                  </table></div>
                </Card>
              </>}
            </>
          )}

          {view === 'Fees' && !loadingCurrentView && !loadFailed && viewData?.view === 'Fees' && (
            <>
              <SectionHeader
                title="Fees"
                subtitle="Payments settle straight to the school bank account"
                action={
                  <button disabled title="Fee reminders are not connected" className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 text-slate-500 text-sm font-semibold px-4 py-2 cursor-not-allowed">
                    <Send className="w-4 h-4" /> Reminders unavailable
                  </button>
                }
              />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <Card><p className="text-xs text-muted-foreground">Expected</p><p className="mt-1 text-2xl font-display font-extrabold text-slate-900">{moneyValue(viewData.fees.summary.expected)}</p></Card>
                <Card><p className="text-xs text-muted-foreground">Collected</p><p className="mt-1 text-2xl font-display font-extrabold text-green-600">{moneyValue(viewData.fees.summary.collected)}</p></Card>
                <Card><p className="text-xs text-muted-foreground">Outstanding</p><p className="mt-1 text-2xl font-display font-extrabold text-rose-600">{moneyValue(viewData.fees.summary.outstanding)}</p></Card>
                <Card><p className="text-xs text-muted-foreground">Collection rate</p><p className="mt-1 text-2xl font-display font-extrabold text-slate-900">{percentValue(viewData.fees.summary.collection_rate)}</p></Card>
              </div>
              {feeError && <p role="alert" className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">{feeError}</p>}
              <div className="grid gap-4 xl:grid-cols-2">
                <Card>
                  <h3 className="font-display font-bold text-slate-900 mb-3">Fee items</h3>
                  <div className="mb-3 flex flex-wrap gap-2">
                    <label className="text-xs font-semibold text-slate-600">Academic year<select value={feeYearId} onChange={(event) => {setFeeLoading(true);setFeeError(null);setFeeYearId(event.target.value);setFeeTermId('')}} className="ml-2 rounded-lg border border-slate-200 px-2 py-2 text-sm">{feeSettings?.academicYears.filter((year) => year.status !== 'closed').map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
                    <label className="text-xs font-semibold text-slate-600">Term<select value={feeTermId} onChange={(event) => setFeeTermId(event.target.value)} className="ml-2 rounded-lg border border-slate-200 px-2 py-2 text-sm"><option value="">Annual</option>{feeSettings?.terms.filter((term) => term.academic_year_id === feeYearId && term.status !== 'closed').map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}</select></label>
                  </div>
                  <form onSubmit={(event) => void submitFeeItem(event)} className="grid grid-cols-2 gap-2">
                    <input required maxLength={120} value={feeName} onChange={(event) => setFeeName(event.target.value)} placeholder="Fee name" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                    <input required inputMode="decimal" pattern="(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,2})?" value={feeAmount} onChange={(event) => setFeeAmount(event.target.value)} placeholder="Amount" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                    <input required maxLength={3} value={feeCurrency} onChange={(event) => setFeeCurrency(event.target.value.toUpperCase())} aria-label="Currency" className="rounded-lg border border-slate-200 px-3 py-2 text-sm uppercase" />
                    <button disabled={feeBusy || !feeYearId} className="rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{feeEditingId ? 'Save fee item' : 'Add fee item'}</button>
                    {feeEditingId && <button type="button" onClick={() => {setFeeEditingId(null);setFeeName('');setFeeAmount('');setFeeCurrency('NGN')}} className="rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold">Cancel</button>}
                  </form>
                  <div className="mt-4 divide-y divide-slate-100">{feeLoading ? <p className="py-4 text-center text-sm text-slate-500">Loading fee items…</p> : feeItems.map((item) => <div key={item.id} className="flex items-center gap-3 py-3"><input type="checkbox" checked={selectedFeeItems.includes(item.id)} disabled={!item.active} onChange={(event) => setSelectedFeeItems((ids) => event.target.checked ? [...ids,item.id] : ids.filter((id) => id !== item.id))} aria-label={`Select ${item.name} for invoices`} /><span className="min-w-0 flex-1 text-sm font-medium text-slate-800">{item.name} <span className="text-xs text-slate-500">{item.term ?? 'Annual'} · {item.currency}</span></span><span className="text-sm font-semibold">{feeMoneyValue(item.amount,item.currency)}</span><button disabled={feeBusy} onClick={() => {setFeeEditingId(item.id);setFeeYearId(item.academic_year_id);setFeeTermId(item.term_id ?? '');setFeeName(item.name);setFeeAmount(String(item.amount));setFeeCurrency(item.currency)}} className="text-xs font-semibold text-slate-600">Edit</button><button disabled={feeBusy} onClick={async () => {setFeeBusy(true);setFeeError(null);try {await updateAdminFeeItem({academicYearId:item.academic_year_id,termId:item.term_id,name:item.name,amount:String(item.amount),currency:item.currency,active:!item.active},item.id);await refreshFees()} catch(error) {setFeeError(error instanceof Error?error.message:'Unable to update fee item.')} finally {setFeeBusy(false)}}} className="text-xs font-semibold text-green-700">{item.active?'Deactivate':'Activate'}</button></div>)}{!feeLoading && feeItems.length===0 && showEmpty('No fee items exist for this academic year.')}</div>
                </Card>
                <Card>
                  <h3 className="font-display font-bold text-slate-900 mb-3">Create invoices</h3>
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="text-xs font-semibold text-slate-600">Bill<select value={feeBillingMode} onChange={(event) => setFeeBillingMode(event.target.value as 'class'|'student')} className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm"><option value="class">Whole class</option><option value="student">One student</option></select></label>
                    {feeBillingMode === 'student' ? <label className="text-xs font-semibold text-slate-600">Student<select value={feeStudentId} onChange={(event) => setFeeStudentId(event.target.value)} className="mt-1 block max-w-64 rounded-lg border border-slate-200 px-3 py-2 text-sm"><option value="">Choose student</option>{feeStudents.map((student) => <option key={student.id} value={student.id}>{student.first_name} {student.last_name} · {student.admission_number}</option>)}</select></label> : <label className="text-xs font-semibold text-slate-600">Class<select value={feeClassId} onChange={(event) => setFeeClassId(event.target.value)} className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm"><option value="">Choose class</option>{feeClasses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
                    <label className="text-xs font-semibold text-slate-600">Due date<input type="date" value={feeDueOn} onChange={(event) => setFeeDueOn(event.target.value)} className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                    <button disabled={feeBusy || !selectedFeeItems.length || (feeBillingMode === 'class' ? !feeClassId : !feeStudentId)} onClick={() => void createInvoices()} className="rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Create invoices</button>
                  </div>
                  <p className="mt-3 text-xs text-slate-500">Existing fee items already invoiced to a student in this period are skipped.</p>
                </Card>
              </div>
              <Card>
                <h3 className="font-display font-bold text-slate-900 mb-3">Invoices</h3>
                {feeLoading ? <p className="py-4 text-center text-sm text-slate-500">Loading invoices…</p> : <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-sm"><thead><tr className="border-b border-slate-100 text-left text-xs text-muted-foreground"><th className="pb-2">Student / Invoice</th><th className="pb-2">Class / Period</th><th className="pb-2">Items</th><th className="pb-2">Invoiced</th><th className="pb-2">Paid</th><th className="pb-2">Balance</th><th className="pb-2">Record payment</th></tr></thead><tbody>{feeInvoices.map((invoice) => {const draft=paymentDraft[invoice.id]??{amount:'',method:'Cash',reference:''};return <tr key={invoice.id} className="border-b border-slate-50 align-top"><td className="py-3 font-medium">{invoice.student}<span className="block text-xs text-slate-500">{invoice.admission_number} · {invoice.invoice_number}</span></td><td className="py-3">{invoice.class ?? '—'}<span className="block text-xs text-slate-500">{invoice.academic_year} · {invoice.term ?? 'Annual'}</span></td><td className="py-3">{invoice.items.map((item) => item.description).join(', ')}</td><td className="py-3">{feeMoneyValue(invoice.invoiced,invoice.currency)}</td><td className="py-3">{feeMoneyValue(invoice.paid,invoice.currency)}</td><td className="py-3 font-semibold">{feeMoneyValue(invoice.balance,invoice.currency)}</td><td className="py-2">{Number(invoice.balance)>0 ? <div className="flex flex-wrap gap-1"><input aria-label="Payment amount" inputMode="decimal" placeholder="Amount" value={draft.amount} onChange={(event)=>setPaymentDraft((current)=>({...current,[invoice.id]:{...draft,amount:event.target.value}}))} className="w-24 rounded border px-2 py-1"/><select aria-label="Payment method" value={draft.method} onChange={(event)=>setPaymentDraft((current)=>({...current,[invoice.id]:{...draft,method:event.target.value}}))} className="rounded border px-2 py-1"><option>Cash</option><option>Bank transfer</option><option>POS</option><option>Cheque</option><option>Other</option></select><input aria-label="Payment reference" placeholder="Reference" value={draft.reference} onChange={(event)=>setPaymentDraft((current)=>({...current,[invoice.id]:{...draft,reference:event.target.value}}))} className="w-28 rounded border px-2 py-1"/><button disabled={feeBusy || !draft.amount} onClick={()=>void submitPayment(invoice)} className="rounded bg-green-600 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">Record</button></div> : <span className="text-xs text-slate-500">{invoice.status}</span>}</td></tr>})}{feeInvoices.length===0 && <tr><td colSpan={7}>{showEmpty('No invoices found for this academic year.')}</td></tr>}</tbody></table></div>}
              </Card>
              <Card>
                <h3 className="font-display font-bold text-slate-900 mb-4">Recent Payments</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[640px]">
                    <thead>
                      <tr className="text-left text-xs text-muted-foreground border-b border-slate-100">
                        <th className="pb-2 font-medium">Payer</th>
                        <th className="pb-2 font-medium">Class</th>
                        <th className="pb-2 font-medium">Amount</th>
                        <th className="pb-2 font-medium">Method</th>
                        <th className="pb-2 font-medium">Date</th>
                        <th className="pb-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewData.fees.recentPayments.map((f) => (
                        <tr key={f.id} className="border-b border-slate-50 last:border-0">
                          <td className="py-3 font-medium text-slate-800">{f.payer}</td>
                          <td className="py-3 text-slate-600">{f.class ?? 'â€”'}</td>
                          <td className="py-3 font-semibold text-slate-900">{moneyValue(f.amount, f.currency)}</td>
                          <td className="py-3 text-slate-600">{f.method ?? '—'}{f.provider_reference && <span className="ml-1 block text-xs text-slate-400">{f.provider_reference}</span>}</td>
                          <td className="py-3 text-slate-600">{new Date(f.date).toLocaleDateString()}</td>
                          <td className="py-3">
                            <span className={`px-2 py-0.5 rounded text-xs font-semibold ${f.status === 'confirmed' ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>{f.status}</span>
                          </td>
                        </tr>
                      ))}
                      {viewData.fees.recentPayments.length === 0 && <tr><td colSpan={6}>{showEmpty('No recent payments found.')}</td></tr>}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}

          {view === 'Attendance' && !loadingCurrentView && !loadFailed && viewData?.view === 'Attendance' && (
            <>
              <SectionHeader
                title="Attendance"
                subtitle="Record and review class attendance"
              />
              <Card>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="text-xs font-semibold text-slate-600">Academic year<select value={attendanceYearId} onChange={(event) => { const yearId = event.target.value; setAttendanceYearId(yearId); setAttendanceTermId(attendanceSettings?.terms.find((term) => term.academic_year_id === yearId && term.status === 'active')?.id ?? '') }} className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm">{attendanceSettings?.academicYears.filter((year) => year.status === 'active').map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
                  <label className="text-xs font-semibold text-slate-600">Term<select value={attendanceTermId} onChange={(event) => setAttendanceTermId(event.target.value)} className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm">{attendanceSettings?.terms.filter((term) => term.academic_year_id === attendanceYearId && term.status === 'active').map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}</select></label>
                  <label className="text-xs font-semibold text-slate-600">Class<select value={attendanceClassId} onChange={(event) => setAttendanceClassId(event.target.value)} className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm">{attendanceClasses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                  <label className="text-xs font-semibold text-slate-600">Date<input type="date" value={attendanceDate} onChange={(event) => setAttendanceDate(event.target.value)} className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                  {!attendanceSession?.session && <button disabled={attendanceSaving || attendanceLoading || !attendanceClasses.length} onClick={() => void startAttendanceSession()} className="rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><CheckCircle2 className="mr-1 inline h-4 w-4" />Open session</button>}
                </div>
                {attendanceError && <p role="alert" className="mt-3 text-sm text-rose-600">{attendanceError}</p>}
                {attendanceLoading ? <p className="py-6 text-center text-sm text-slate-500">Loading attendance roster…</p> : attendanceSession?.session ? <>
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3"><p className="text-sm font-semibold text-slate-700">{attendanceSession.students.length} enrolled students · Session {attendanceSession.session.status}</p><button disabled={attendanceSaving || !attendanceSession.students.length} onClick={() => void saveAttendance()} className="rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{attendanceSaving ? 'Saving…' : 'Save attendance'}</button></div>
                  <div className="mt-2 divide-y divide-slate-100">{attendanceSession.students.map((student) => <div key={student.student_id} className="flex items-center gap-3 py-2"><span className="min-w-0 flex-1 text-sm text-slate-700">{student.name ?? student.student_id} {student.admission_number && <span className="text-xs text-slate-400">{student.admission_number}</span>}</span><select aria-label={`Attendance status for ${student.name ?? student.student_id}`} value={student.status ?? ''} onChange={(event) => setAttendanceSession((current) => current ? { ...current, students: current.students.map((item) => item.student_id === student.student_id ? { ...item, status: (event.target.value || null) as AttendanceMark|null } : item) } : current)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm"><option value="">Choose status</option><option value="present">Present</option><option value="absent">Absent</option><option value="late">Late</option><option value="excused">Excused</option></select></div>)}</div>
                </> : <p className="py-5 text-center text-sm text-slate-500">No session for this class and date. Open a session to mark the current roster.</p>}
              </Card>
              <Card>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[560px]">
                    <thead>
                      <tr className="text-left text-xs text-muted-foreground border-b border-slate-100">
                        <th className="pb-2 font-medium">Class</th>
                        <th className="pb-2 font-medium">Present</th>
                        <th className="pb-2 font-medium">Absent</th>
                        <th className="pb-2 font-medium w-40">Attendance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewData.attendance.map((a) => (
                        <tr key={a.id} className="border-b border-slate-50 last:border-0">
                          <td className="py-3 font-medium text-slate-800">{a.name}</td>
                          <td className="py-3 text-green-700 font-semibold">{a.present}</td>
                          <td className="py-3 text-rose-600 font-semibold">{a.absent}</td>
                          <td className="py-3">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                                <div className="h-full bg-teal-500 rounded-full" style={{ width: `${Math.max(0, Math.min(100, numberValue(a.rate)))}%` }} />
                              </div>
                              <span className="text-xs font-semibold text-slate-700 w-8">{numberValue(a.rate)}%</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {viewData.attendance.length === 0 && <tr><td colSpan={4}>{showEmpty('No attendance summaries found for today.')}</td></tr>}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}

          {view === 'Timetable' && !loadingCurrentView && !loadFailed && viewData?.view === 'Timetable' && (
            <>
              <SectionHeader
                title="Timetable"
                subtitle="Weekly schedule"
                action={
                  <button onClick={() => { setTimetableEditorOpen((openEditor) => !openEditor); setTimetableEditingId(null); setTimetableError(null) }} className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold px-4 py-2">
                    <CalendarRange className="w-4 h-4" /> {timetableEditorOpen ? 'Close editor' : 'Manage timetable'}
                  </button>
                }
              />
              {timetableEditorOpen && <Card>
                <h3 className="font-display font-bold text-slate-900">{timetableEditingId ? 'Edit timetable entry' : 'Add timetable entry'}</h3>
                <form onSubmit={(event) => void saveTimetableEntry(event)} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="text-xs font-semibold text-slate-600">Academic year<select required value={timetableForm.academicYearId} onChange={(event) => { const academicYearId = event.target.value; setTimetableForm((form) => ({ ...form, academicYearId, termId: timetableSettings?.termId && timetableSettings.academicYearId === academicYearId ? timetableSettings.termId : null, classSubjectId: null })) }} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">{timetableSettings?.academicYears.filter((year) => year.status === 'active').map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
                  <label className="text-xs font-semibold text-slate-600">Term<select value={timetableForm.termId ?? ''} onChange={(event) => setTimetableForm((form) => ({ ...form, termId: event.target.value || null }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"><option value="">Whole academic year</option>{timetableSettings?.terms.filter((term) => term.academic_year_id === timetableForm.academicYearId && term.status === 'active').map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}</select></label>
                  <label className="text-xs font-semibold text-slate-600">Class<select required value={timetableForm.classId} onChange={(event) => setTimetableForm((form) => ({ ...form, classId: event.target.value, classSubjectId: null, staffId: null }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">{timetableClasses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                  <label className="text-xs font-semibold text-slate-600">Subject<select value={timetableForm.classSubjectId ?? ''} onChange={(event) => setTimetableForm((form) => ({ ...form, classSubjectId: event.target.value || null }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"><option value="">No assigned subject</option>{timetableSubjects.map((item) => <option key={item.id} value={item.id}>{item.subject_name}</option>)}</select></label>
                  <label className="text-xs font-semibold text-slate-600">Staff<select value={timetableForm.staffId ?? ''} onChange={(event) => setTimetableForm((form) => ({ ...form, staffId: event.target.value || null }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"><option value="">No assigned staff</option>{timetableTeachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}</select></label>
                  <label className="text-xs font-semibold text-slate-600">Weekday<select value={timetableForm.weekday} onChange={(event) => setTimetableForm((form) => ({ ...form, weekday: Number(event.target.value) }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">{['Monday','Tuesday','Wednesday','Thursday','Friday'].map((day, index) => <option key={day} value={index + 1}>{day}</option>)}</select></label>
                  <label className="text-xs font-semibold text-slate-600">Starts<input required type="time" value={timetableForm.startsAt} onChange={(event) => setTimetableForm((form) => ({ ...form, startsAt: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                  <label className="text-xs font-semibold text-slate-600">Ends<input required type="time" value={timetableForm.endsAt} onChange={(event) => setTimetableForm((form) => ({ ...form, endsAt: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Entry label<input required maxLength={120} value={timetableForm.label} onChange={(event) => setTimetableForm((form) => ({ ...form, label: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                  {timetableError && <p role="alert" className="text-sm text-rose-600 sm:col-span-2 lg:col-span-4">{timetableError}</p>}
                  <div className="flex gap-2 sm:col-span-2 lg:col-span-4"><button disabled={timetableSaving || !timetableClasses.length || !timetableForm.academicYearId} className="rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{timetableSaving ? 'Saving…' : timetableEditingId ? 'Save changes' : 'Add entry'}</button>{timetableEditingId && <button type="button" onClick={() => setTimetableEditingId(null)} className="rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700">Cancel edit</button>}</div>
                </form>
                <div className="mt-4 border-t border-slate-100 pt-3"><p className="text-xs font-semibold text-slate-600">Existing entries</p>{viewData.timetable.length ? <div className="mt-2 flex flex-wrap gap-2">{viewData.timetable.map((entry) => <button key={entry.id} onClick={() => editTimetableEntry(entry)} className="rounded-full border border-slate-200 px-3 py-1.5 text-xs text-slate-700 hover:border-green-400">{entry.class} · {entry.weekday_name} {entry.starts_at.slice(0,5)} · {entry.subject ?? entry.label} · Edit</button>)}</div> : <p className="mt-2 text-xs text-slate-500">No saved entries to edit yet.</p>}</div>
              </Card>}
              {timetableByClass.length === 0 && <Card>{showEmpty('No timetable entries found for the active academic period.')}</Card>}
              {timetableByClass.map(({ className, entries }) => {
                const slots = [...new Set(entries.map((entry) => `${entry.starts_at}|${entry.ends_at}`))].sort((a, b) => a.localeCompare(b))
                const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
                return <Card key={className}>
                  <h3 className="font-display font-bold text-slate-900 mb-4">{className}</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[560px]">
                      <thead><tr className="text-left text-xs text-muted-foreground"><th className="pb-2 font-medium">Time</th>{days.map((day) => <th key={day} className="pb-2 font-medium">{day.slice(0, 3)}</th>)}</tr></thead>
                      <tbody>{slots.map((slot) => {
                        const [startsAt, endsAt] = slot.split('|')
                        return <tr key={slot} className="border-t border-slate-50">
                          <td className="py-2.5 font-semibold text-slate-700">{startsAt.slice(0, 5)}â€“{endsAt.slice(0, 5)}</td>
                          {days.map((day, dayIndex) => {
                            const entry = entries.find((item) => item.starts_at === startsAt && item.ends_at === endsAt && item.weekday_name.toLowerCase() === day.toLowerCase())
                              ?? entries.find((item) => item.starts_at === startsAt && item.ends_at === endsAt && item.weekday === dayIndex + 1)
                            const label = entry ? entry.subject ?? entry.label : 'â€”'
                            return <td key={day} className="py-2.5"><span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${entry ? 'bg-green-50 text-green-700' : 'text-slate-300'}`}>{label}</span></td>
                          })}
                        </tr>
                      })}</tbody>
                    </table>
                  </div>
                </Card>
              })}
            </>
          )}

          {view === 'Settings' && !loadingCurrentView && !loadFailed && viewData?.view === 'Settings' && (
            <>
              <SectionHeader title="Settings" subtitle="Manage your school profile and session" />
              {!viewData.settings ? <Card className="max-w-2xl">{showEmpty('School settings are not configured.')}</Card> : <Card className="max-w-2xl">
                <h3 className="font-display font-bold text-slate-900 mb-4">School Profile</h3>
                <form
                  onSubmit={(e) => void saveSettings(e)}
                  className="space-y-4"
                >
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">School name</label>
                      <input required value={settingsForm?.name ?? viewData.settings.name} onChange={(e) => setSettingsForm((form) => form ? { ...form, name: e.target.value } : form)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-500" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">School code</label>
                      <input value={viewData.settings.code} readOnly className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
                      <input required type="email" value={settingsForm?.email ?? viewData.settings.email ?? ''} onChange={(e) => setSettingsForm((form) => form ? { ...form, email: e.target.value } : form)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-500" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
                      <input required value={settingsForm?.phone ?? viewData.settings.phone ?? ''} onChange={(e) => setSettingsForm((form) => form ? { ...form, phone: e.target.value } : form)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-500" />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-medium text-slate-700 mb-1">Address</label>
                      <input required value={settingsForm?.address ?? viewData.settings.address ?? ''} onChange={(e) => setSettingsForm((form) => form ? { ...form, address: e.target.value } : form)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-500" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Session</label>
                      <select value={settingsForm?.academicYearId ?? ''} onChange={(e) => setSettingsForm((form) => { if (!form) return form; const profile = { ...form }; delete profile.academicYearId; delete profile.termId; const yearId = e.target.value; return yearId ? { ...profile, academicYearId: yearId } : profile })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-500 bg-white">
                        <option value="">Keep current session</option>
                        {viewData.settings.academicYears.filter((year) => year.status !== 'closed').map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Current term</label>
                      <select value={settingsForm?.termId ?? ''} disabled={!settingsForm?.academicYearId} onChange={(e) => setSettingsForm((form) => form ? { ...form, ...(e.target.value ? { termId: e.target.value } : { termId: undefined }) } : form)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-500 bg-white disabled:bg-slate-50">
                        <option value="">{settingsForm?.academicYearId ? 'Select a term' : 'Keep current term'}</option>
                        {viewData.settings.terms.filter((term) => term.academic_year_id === settingsForm?.academicYearId && term.status !== 'closed').map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}
                      </select>
                    </div>
                  </div>
                  {viewData.settings.academicYears.length === 0 && <p className="text-sm text-slate-500">No academic years are configured yet. You can save school profile details; academic periods must be added before selecting a session.</p>}
                  {settingsForm?.academicYearId && !settingsForm.termId && <p role="alert" className="text-sm text-amber-700">Select a term for this academic year before saving the active session.</p>}
                  <button type="submit" disabled={savingSettings || !settingsForm || Boolean(settingsForm?.academicYearId && !settingsForm.termId)} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-semibold px-5 py-2.5">
                    <CheckCircle2 className="w-4 h-4" /> {savingSettings ? 'Savingâ€¦' : 'Save Changes'}
                  </button>
                </form>
              </Card>}
              {viewData.settings && <Card className="max-w-2xl"><AcademicSetup schoolId={schoolId} settings={viewData.settings} onChanged={refreshCurrentView} /></Card>}
            </>
          )}
        </main>
      </div>
      <SubjectManagementDialog open={subjectsDialogOpen} schoolId={schoolId} onClose={() => setSubjectsDialogOpen(false)} />
      <ClassSubjectDialog open={Boolean(assignmentClass)} schoolId={schoolId} schoolClass={assignmentClass} onClose={() => setAssignmentClass(null)} onChanged={refreshCurrentView} />
      {teacherDialog?.mode === 'create' && <TeacherProfileDialog key="new-teacher" open schoolId={schoolId} teacher={null} onClose={() => setTeacherDialog(null)} onSaved={refreshCurrentView} />}
      {teacherDialog?.mode === 'edit' && teacherDialog.teacher && <TeacherProfileDialog key={`edit-${teacherDialog.teacher.id}`} open schoolId={schoolId} teacher={teacherDialog.teacher} onClose={() => setTeacherDialog(null)} onSaved={refreshCurrentView} />}
      {teacherDialog?.mode === 'view' && teacherDialog.teacher && <TeacherDetailsDialog key={`view-${teacherDialog.teacher.id}`} open schoolId={schoolId} staffId={teacherDialog.teacher.id} onClose={() => setTeacherDialog(null)} onEdit={(teacher) => setTeacherDialog({ mode: 'edit', teacher })} onAssignments={(teacher) => setTeacherDialog({ mode: 'assignments', teacher })} />}
      {teacherDialog?.mode === 'assignments' && teacherDialog.teacher && <TeacherAssignmentsDialog key={`assignments-${teacherDialog.teacher.id}`} open schoolId={schoolId} teacher={teacherDialog.teacher} onClose={() => setTeacherDialog(null)} onChanged={refreshCurrentView} />}
    </div>
    </PortalGuard>
  )
}

export default function AdminPortalPage() {
  const { user } = usePortalAuth()
  if (user?.roles.includes('teacher') && !user.roles.includes('school_admin')) return <TeacherWorkspace />
  return <SchoolAdminPortalPage />
}
