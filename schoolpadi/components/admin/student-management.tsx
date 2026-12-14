'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle2, Pencil, X } from 'lucide-react'
import { createAdminStudent, getAdminStudent, loadStudentAdmissionOptions, resendStudentActivation, updateAdminStudent, type AdminAcademicYear, type AdminClass, type AdminStudentInput, type AdminStudentProfile, type AdminStudentUpdate } from '@/lib/admin-portal-api'

type StudentMode = 'create' | 'edit' | 'view'
const inputClass = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-500'
const today = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
const blankForm = (): AdminStudentInput => ({
  admissionNumber: '', firstName: '', lastName: '', gender: null, dateOfBirth: '',
  guardian: { fullName: '', relationship: '', email: null, phone: null },
  enrollment: { classId: '', academicYearId: '', enrolledOn: today() },
})

export function StudentManagementDialog({ open, mode, schoolId, studentId, onClose, onEdit, onSaved }: {
  open: boolean
  mode: StudentMode
  schoolId: string
  studentId: string | null
  onClose: () => void
  onEdit: (studentId: string) => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<AdminStudentInput>(blankForm)
  const [profile, setProfile] = useState<AdminStudentProfile | null>(null)
  const [classes, setClasses] = useState<AdminClass[]>([])
  const [years, setYears] = useState<AdminAcademicYear[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [resending, setResending] = useState(false)
  const [resendError, setResendError] = useState<string | null>(null)
  const editable = mode !== 'view'
  const availableYears = useMemo(() => years.filter((year) => year.status !== 'closed'), [years])

  useEffect(() => {
    if (!open) return
    let current = true
    setError(null)
    setLoading(true)
    const requests: [Promise<{ classes: AdminClass[]; academicYears: AdminAcademicYear[] }>, Promise<AdminStudentProfile | null>] = [
      loadStudentAdmissionOptions(),
      mode === 'create' || !studentId ? Promise.resolve(null) : getAdminStudent(studentId),
    ]
    void Promise.all(requests).then(([options, student]) => {
      if (!current) return
      const validClasses = options.classes.filter((item) => item.active)
      const validYears = options.academicYears.filter((year) => year.status !== 'closed')
      setClasses(validClasses)
      setYears(options.academicYears)
      setProfile(student)
      if (mode === 'create') {
        const year = validYears.find((item) => item.status === 'active') ?? validYears[0]
        const classId = validClasses[0]?.id ?? ''
        setForm({ ...blankForm(), enrollment: { classId, academicYearId: year?.id ?? '', enrolledOn: year ? [today(), year.starts_on].sort().at(-1)! > year.ends_on ? year.ends_on : [today(), year.starts_on].sort().at(-1)! : today() } })
      } else if (student) {
        const enrollment = student.enrollments.find((item) => item.status === 'active') ?? student.enrollments[0]
        const guardian = student.guardians.find((item) => item.is_primary) ?? student.guardians[0]
        setForm({
          ...blankForm(), admissionNumber: student.admission_number, firstName: student.first_name, lastName: student.last_name,
          gender: student.gender === 'female' || student.gender === 'male' || student.gender === 'other' ? student.gender : null,
          dateOfBirth: student.date_of_birth ?? '',
          guardian: { fullName: guardian?.full_name ?? '', relationship: guardian?.relationship ?? '', email: guardian?.email ?? null, phone: guardian?.phone ?? null },
          enrollment: enrollment ? { classId: enrollment.class_id, academicYearId: enrollment.academic_year_id, enrolledOn: enrollment.enrolled_on } : { classId: validClasses[0]?.id ?? '', academicYearId: validYears.find((year) => year.status === 'active')?.id ?? validYears[0]?.id ?? '', enrolledOn: today() },
        })
      } else setError('Student record was not found.')
      setLoading(false)
    }).catch((cause: unknown) => {
      if (!current) return
      setError(cause instanceof Error ? cause.message : 'Unable to load student admission data.')
      setLoading(false)
    })
    return () => { current = false }
  }, [open, mode, studentId, reload])

  if (!open) return null
  const setField = <K extends keyof AdminStudentInput>(key: K, value: AdminStudentInput[K]) => setForm((current) => ({ ...current, [key]: value }))
  const setGuardian = (key: keyof AdminStudentInput['guardian'], value: string | null) => setForm((current) => ({ ...current, guardian: { ...current.guardian, [key]: value } }))
  const setEnrollment = (key: keyof AdminStudentInput['enrollment'], value: string) => setForm((current) => ({ ...current, enrollment: { ...current.enrollment, [key]: value } }))
  const currentYear = availableYears.find((year) => year.id === form.enrollment.academicYearId)

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!schoolId || !form.enrollment.classId || !form.enrollment.academicYearId) { setError('Select a class and academic year before saving.'); return }
    if (mode === 'create' && !form.guardian.email) { setError('A valid parent or guardian email is required to send the Student Portal activation link.'); return }
    if (!form.guardian.email && !form.guardian.phone) { setError('Provide at least one guardian contact method.'); return }
    setSaving(true); setError(null)
    try {
      let activationEmailStatus: 'provider_accepted' | 'queued' | 'failed' | null = null
      if (mode === 'create') activationEmailStatus = (await createAdminStudent(schoolId, form)).activation_email_status
      else if (studentId) {
        await updateAdminStudent(schoolId, studentId, form as AdminStudentUpdate)
      }
      toast.success(mode === 'create' ? activationEmailStatus === 'provider_accepted' ? 'Student admitted. Email accepted by provider.' : 'Student admitted. Invitation queued.' : 'Student details updated')
      setForm(blankForm())
      onSaved(); onClose()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save student details.') }
    finally { setSaving(false) }
  }

  const resendInvitation = async () => {
    if (!studentId || !profile || !['pending','expired'].includes(profile.activation.activation_status)) return
    setResending(true); setResendError(null)
    try {
      const result=await resendStudentActivation(schoolId,studentId)
      setProfile((current)=>current?{...current,activation:{activation_status:'pending',activation_email_status:result.emailStatus,activation_expires_at:result.expiresAt,activation_email_accepted_at:result.emailAcceptedAt}}:current)
      toast.success(result.emailStatus==='provider_accepted'?'Email accepted by provider':'Invitation queued')
      onSaved()
    } catch(cause) { setResendError(cause instanceof Error?cause.message:'Unable to resend activation invitation.') }
    finally { setResending(false) }
  }

  const activationLabel=(status:string)=>({not_linked:'Not linked',pending:'Pending activation',expired:'Invitation expired',activated:'Account activated',unavailable:'Unavailable'}[status]??'Unavailable')
  const emailLabel=(status:string|null)=>status==='provider_accepted'?'Email accepted by provider':status==='queued'?'Invitation queued':status==='failed'?'Email failed / invitation not usable':'No invitation email'

  const title = mode === 'create' ? 'Admit Student' : mode === 'edit' ? 'Edit Student' : 'Student Profile'
  const primaryGuardian = profile?.guardians.find((item) => item.is_primary) ?? profile?.guardians[0]
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="student-dialog-title" className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-xl">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-6 py-4"><h3 id="student-dialog-title" className="font-display font-extrabold text-slate-900">{title}</h3><button type="button" aria-label="Close" disabled={saving} onClick={onClose} className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button></header>
      {loading ? <p className="p-10 text-center text-sm text-slate-500">Loading student and class information…</p> : mode === 'view' && profile ? <div className="space-y-5 p-6">
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex flex-wrap items-start gap-3"><div className="flex h-12 w-12 items-center justify-center rounded-full bg-green-100 font-bold text-green-700">{profile.first_name[0]}{profile.last_name[0]}</div><div><h4 className="font-display text-lg font-bold text-slate-900">{profile.first_name} {profile.last_name}</h4><p className="text-sm text-slate-500">Admission No. {profile.admission_number} · {profile.status}</p></div><span className={`ml-auto rounded-full px-3 py-1 text-xs font-semibold ${profile.activation.activation_status==='activated'?'bg-green-50 text-green-700':profile.activation.activation_status==='unavailable'?'bg-slate-100 text-slate-600':'bg-amber-50 text-amber-700'}`}>{activationLabel(profile.activation.activation_status)}</span></div>
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-4 text-sm"><span className="text-slate-600">Invitation email: <strong>{emailLabel(profile.activation.activation_email_status)}</strong></span>{profile.activation.activation_expires_at && profile.activation.activation_status!=='activated' && <span className="text-slate-500">Expires {new Date(profile.activation.activation_expires_at).toLocaleString()}</span>}{['pending','expired'].includes(profile.activation.activation_status)&&<button type="button" disabled={resending} onClick={()=>void resendInvitation()} className="ml-auto rounded-full bg-green-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{resending?'Queueing…':'Resend invitation'}</button>}</div>
        {resendError && <p role="alert" className="text-sm text-rose-600">{resendError}</p>}
        <dl className="grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2"><div><dt className="text-slate-500">Gender</dt><dd className="font-medium capitalize text-slate-800">{profile.gender || 'Not provided'}</dd></div><div><dt className="text-slate-500">Date of birth</dt><dd className="font-medium text-slate-800">{profile.date_of_birth || 'Not provided'}</dd></div><div><dt className="text-slate-500">Primary guardian</dt><dd className="font-medium text-slate-800">{primaryGuardian?.full_name || 'Not provided'}{primaryGuardian?.relationship ? ` · ${primaryGuardian.relationship}` : ''}</dd></div><div><dt className="text-slate-500">Guardian contact</dt><dd className="font-medium text-slate-800">{[primaryGuardian?.email, primaryGuardian?.phone].filter(Boolean).join(' · ') || 'Not provided'}</dd></div></dl>
        <section><h4 className="mb-2 font-semibold text-slate-900">Enrollments</h4>{profile.enrollments.length === 0 ? <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No enrollment records.</p> : <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">{profile.enrollments.map((enrollment) => <div key={enrollment.id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm"><span className="flex-1 font-medium text-slate-800">{enrollment.class_name} · {enrollment.academic_year}</span><span className="text-slate-500">{enrollment.status} · {enrollment.enrolled_on}</span></div>)}</div>}</section>
        <div className="flex justify-end gap-2"><button type="button" onClick={() => onEdit(profile.id)} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white"><Pencil className="h-4 w-4" />Edit details</button><button type="button" onClick={onClose} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Close</button></div>
      </div> : <form onSubmit={(event) => void submit(event)} className="space-y-5 p-6">
        {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}<button type="button" onClick={() => setReload((key) => key + 1)} className="ml-2 font-semibold underline">Retry</button></div>}
        <fieldset disabled={!editable || saving} className="space-y-4"><legend className="mb-2 font-semibold text-slate-900">Student information</legend>
          <div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-medium text-slate-700">First name<input required maxLength={100} autoFocus value={form.firstName} onChange={(event) => setField('firstName', event.target.value)} className={`${inputClass} mt-1`} /></label><label className="text-sm font-medium text-slate-700">Last name<input required maxLength={100} value={form.lastName} onChange={(event) => setField('lastName', event.target.value)} className={`${inputClass} mt-1`} /></label><label className="text-sm font-medium text-slate-700">Admission number<input required maxLength={64} value={form.admissionNumber} onChange={(event) => setField('admissionNumber', event.target.value)} className={`${inputClass} mt-1`} /></label><label className="text-sm font-medium text-slate-700">Gender<select value={form.gender ?? ''} onChange={(event) => setField('gender', (event.target.value || null) as AdminStudentInput['gender'])} className={`${inputClass} mt-1`}><option value="">Not specified</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select></label><label className="text-sm font-medium text-slate-700">Date of birth<input required type="date" max={today()} value={form.dateOfBirth} onChange={(event) => setField('dateOfBirth', event.target.value)} className={`${inputClass} mt-1`} /></label>
          {mode === 'create' && <p className="text-sm text-slate-600 sm:col-span-2">The student and parent/guardian share one Student Portal account. The parent/guardian will receive a one-time link to set its password.</p>}</div>
        </fieldset>
        <fieldset disabled={!editable || saving} className="space-y-4"><legend className="mb-2 font-semibold text-slate-900">Parent / guardian</legend><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-medium text-slate-700">Full name<input required maxLength={200} value={form.guardian.fullName} onChange={(event) => setGuardian('fullName', event.target.value)} className={`${inputClass} mt-1`} /></label><label className="text-sm font-medium text-slate-700">Relationship<input required maxLength={40} value={form.guardian.relationship} onChange={(event) => setGuardian('relationship', event.target.value)} className={`${inputClass} mt-1`} placeholder="e.g. Mother, Father, Guardian" /></label><label className="text-sm font-medium text-slate-700">Email{mode === 'create' ? ' (activation link sent here)' : ''}<input type="email" required={mode === 'create' || !form.guardian.phone} maxLength={320} value={form.guardian.email ?? ''} onChange={(event) => setGuardian('email', event.target.value || null)} className={`${inputClass} mt-1`} /></label><label className="text-sm font-medium text-slate-700">Phone<input type="tel" required={!form.guardian.email} maxLength={32} value={form.guardian.phone ?? ''} onChange={(event) => setGuardian('phone', event.target.value || null)} className={`${inputClass} mt-1`} /></label></div><p className="text-xs text-slate-500">A valid email is required when admitting a student so the shared Student Portal account can be activated. Guardian information is school contact data; no separate guardian account is created.</p></fieldset>
        <fieldset disabled={!editable || saving} className="space-y-4"><legend className="mb-2 font-semibold text-slate-900">Class enrollment</legend><div className="grid gap-4 sm:grid-cols-3"><label className="text-sm font-medium text-slate-700">Academic year<select required value={form.enrollment.academicYearId} onChange={(event) => { const year = availableYears.find((item) => item.id === event.target.value); setEnrollment('academicYearId', event.target.value); if (year) setEnrollment('enrolledOn', today() < year.starts_on ? year.starts_on : today() > year.ends_on ? year.ends_on : today()) }} className={`${inputClass} mt-1`}><option value="">Select year</option>{availableYears.map((year) => <option key={year.id} value={year.id}>{year.name}{year.status === 'active' ? ' · Active' : ''}</option>)}</select></label><label className="text-sm font-medium text-slate-700">Class<select required value={form.enrollment.classId} onChange={(event) => setEnrollment('classId', event.target.value)} className={`${inputClass} mt-1`}><option value="">Select class</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="text-sm font-medium text-slate-700">Enrollment date<input required type="date" min={currentYear?.starts_on} max={currentYear?.ends_on} value={form.enrollment.enrolledOn} onChange={(event) => setEnrollment('enrolledOn', event.target.value)} className={`${inputClass} mt-1`} /></label></div>{availableYears.length === 0 && <p className="text-sm text-amber-700">Set up an academic year in Settings before admitting students.</p>}{classes.length === 0 && <p className="text-sm text-amber-700">Create an active class before admitting students.</p>}</fieldset>
        <div className="flex justify-end gap-2"><button type="button" disabled={saving} onClick={onClose} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button><button type="submit" disabled={saving || loading || !classes.length || !availableYears.length} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"><CheckCircle2 className="h-4 w-4" />{saving ? 'Saving…' : mode === 'create' ? 'Admit Student' : 'Save changes'}</button></div>
      </form>}
    </section>
  </div>
}
