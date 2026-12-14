'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { createAdminTeacher, createAdminTeacherAssignment, getAdminTeacher, loadAdminSettings, loadAdminViewData, loadClassSubjectOptions, loadAdminTeacherAssignments, removeAdminTeacherAssignment, resendTeacherActivation, updateAdminTeacher, updateAdminTeacherAssignment, type AdminClass, type AdminClassSubjectOptions, type AdminSettings, type AdminTeacher, type AdminTeacherAssignment } from '@/lib/admin-portal-api'

const field = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-500'

function DialogFrame({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4">
    <section role="dialog" aria-modal="true" aria-labelledby="teacher-dialog-title" className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-xl">
      <header className="flex items-center justify-between border-b border-slate-100 px-6 py-4"><h3 id="teacher-dialog-title" className="font-display font-extrabold text-slate-900">{title}</h3><button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button></header>
      {children}
    </section>
  </div>
}

export function TeacherProfileDialog({ open, schoolId, teacher, onClose, onSaved }: { open: boolean; schoolId: string; teacher: AdminTeacher | null; onClose: () => void; onSaved: () => void }) {
  const [fullName, setFullName] = useState(teacher?.name ?? '')
  const [email, setEmail] = useState(teacher?.email ?? '')
  const [phone, setPhone] = useState(teacher?.phone ?? '')
  const [status, setStatus] = useState<'active' | 'inactive'>(teacher?.status === 'inactive' ? 'inactive' : 'active')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!open) return null

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!fullName.trim()) return
    setSaving(true); setError(null)
    try {
      const profile = { fullName: fullName.trim(), email: email.trim() || null, phone: phone.trim() || null }
      if (teacher) await updateAdminTeacher(schoolId, teacher.id, { ...profile, status })
      else {
        const created = await createAdminTeacher(schoolId, { ...profile, email: email.trim() })
        toast.success(created.activation_email_status === 'provider_accepted' ? 'Teacher added. Email accepted by provider.' : 'Teacher added. Invitation queued.')
      }
      if (teacher) toast.success('Teacher details updated')
      onSaved(); onClose()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save teacher details.') }
    finally { setSaving(false) }
  }

  return <DialogFrame title={teacher ? 'Edit Teacher' : 'Add Teacher'} onClose={onClose}>
    <form onSubmit={(event) => void submit(event)} className="space-y-4 p-6">
      <label className="block text-sm font-medium text-slate-700">Full name<input autoFocus required maxLength={200} value={fullName} onChange={(event) => setFullName(event.target.value)} className={`${field} mt-1`} /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">Email {!teacher && <span className="font-normal text-slate-400">(activation link sent here)</span>}<input required={!teacher} type="email" maxLength={320} value={email} readOnly={!!teacher?.has_portal_account} onChange={(event) => setEmail(event.target.value)} className={`${field} mt-1 ${teacher?.has_portal_account ? 'bg-slate-50 text-slate-500' : ''}`} /></label>
        <label className="block text-sm font-medium text-slate-700">Phone <span className="font-normal text-slate-400">(optional)</span><input maxLength={32} value={phone} onChange={(event) => setPhone(event.target.value)} className={`${field} mt-1`} /></label>
      </div>
      {teacher && <label className="block text-sm font-medium text-slate-700">Status<select value={status} onChange={(event) => setStatus(event.target.value as 'active' | 'inactive')} className={`${field} mt-1`}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" disabled={saving} onClick={onClose} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button><button type="submit" disabled={saving || !fullName.trim()} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"><CheckCircle2 className="h-4 w-4" />{saving ? 'Saving…' : teacher ? 'Save changes' : 'Add Teacher'}</button></div>
    </form>
  </DialogFrame>
}

export function TeacherDetailsDialog({ open, schoolId, staffId, onClose, onEdit, onAssignments }: { open: boolean; schoolId:string; staffId: string | null; onClose: () => void; onEdit: (teacher: AdminTeacher) => void; onAssignments: (teacher: AdminTeacher) => void }) {
  const [teacher, setTeacher] = useState<AdminTeacher | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [resending,setResending]=useState(false)
  useEffect(() => {
    if (!open || !staffId) return
    let current = true
    void getAdminTeacher(staffId).then((result) => { if (current) setTeacher(result) }).catch((cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : 'Unable to load teacher details.') })
    return () => { current = false }
  }, [open, staffId])
  const resend=async()=>{
    if(!teacher||!['pending','expired'].includes(teacher.activation.activation_status))return
    setResending(true);setError(null)
    try { const result=await resendTeacherActivation(schoolId,teacher.id);setTeacher({...teacher,activation:{activation_status:'pending',activation_email_status:result.emailStatus,activation_expires_at:result.expiresAt,activation_email_accepted_at:result.emailAcceptedAt}});toast.success(result.emailStatus==='provider_accepted'?'Email accepted by provider':'Invitation queued') }
    catch(cause){setError(cause instanceof Error?cause.message:'Unable to resend activation invitation.')}
    finally{setResending(false)}
  }
  const activationLabel=(status:string)=>({not_linked:'Not linked',pending:'Pending activation',expired:'Invitation expired',activated:'Account activated',unavailable:'Unavailable'}[status]??'Unavailable')
  const emailLabel=(status:string|null)=>status==='provider_accepted'?'Email accepted by provider':status==='queued'?'Invitation queued':status==='failed'?'Email failed / invitation not usable':'No invitation email'
  if (!open) return null
  return <DialogFrame title="Teacher Details" onClose={onClose}>
    {!teacher && !error ? <p className="p-8 text-center text-sm text-slate-500">Loading teacher details…</p> : error ? <p role="alert" className="p-6 text-sm text-red-600">{error}</p> : teacher && <div className="space-y-5 p-6">
      <div className="flex items-center gap-3"><div className="flex h-12 w-12 items-center justify-center rounded-full bg-green-100 font-bold text-green-700">{teacher.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</div><div><h4 className="font-display text-lg font-bold text-slate-900">{teacher.name}</h4><span className={`text-xs font-semibold ${teacher.status === 'active' ? 'text-green-700' : 'text-slate-500'}`}>{teacher.status}</span></div></div>
      <dl className="grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2"><div><dt className="text-slate-500">Email</dt><dd className="font-medium text-slate-800">{teacher.email || 'Not provided'}</dd></div><div><dt className="text-slate-500">Phone</dt><dd className="font-medium text-slate-800">{teacher.phone || 'Not provided'}</dd></div><div><dt className="text-slate-500">Classes</dt><dd className="font-medium text-slate-800">{teacher.classes.join(', ') || 'No assignments'}</dd></div><div><dt className="text-slate-500">Subjects</dt><dd className="font-medium text-slate-800">{teacher.subjects.join(', ') || 'No subject assignments'}</dd></div><div><dt className="text-slate-500">Portal account</dt><dd className="font-medium text-slate-800">{activationLabel(teacher.activation.activation_status)}</dd></div><div><dt className="text-slate-500">Invitation email</dt><dd className="font-medium text-slate-800">{emailLabel(teacher.activation.activation_email_status)}</dd></div>{teacher.activation.activation_expires_at&&teacher.activation.activation_status!=='activated'&&<div className="sm:col-span-2"><dt className="text-slate-500">Invitation expires</dt><dd className="font-medium text-slate-800">{new Date(teacher.activation.activation_expires_at).toLocaleString()}</dd></div>}</dl>
      {['pending','expired'].includes(teacher.activation.activation_status)&&<button type="button" disabled={resending} onClick={()=>void resend()} className="rounded-full bg-green-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{resending?'Queueing…':'Resend invitation'}</button>}
      <div className="flex flex-wrap justify-end gap-2"><button type="button" onClick={() => onAssignments(teacher)} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Manage assignments</button><button type="button" onClick={() => onEdit(teacher)} className="rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white">Edit details</button></div>
    </div>}
  </DialogFrame>
}

export function TeacherAssignmentsDialog({ open, schoolId, teacher, onClose, onChanged }: { open: boolean; schoolId: string; teacher: AdminTeacher | null; onClose: () => void; onChanged: () => void }) {
  const [settings, setSettings] = useState<AdminSettings | null>(null)
  const [classes, setClasses] = useState<AdminClass[]>([])
  const [yearId, setYearId] = useState('')
  const [classId, setClassId] = useState('')
  const [classSubjectId, setClassSubjectId] = useState('')
  const [assignments, setAssignments] = useState<AdminTeacherAssignment[] | null>(null)
  const [assignmentYear, setAssignmentYear] = useState('')
  const [options, setOptions] = useState<AdminClassSubjectOptions | null>(null)
  const [editing, setEditing] = useState<AdminTeacherAssignment | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const years = useMemo(() => (settings?.academicYears ?? []).filter((year) => year.status !== 'closed'), [settings?.academicYears])
  const teacherId = teacher?.id

  useEffect(() => {
    if (!open || !teacherId) return
    let current = true
    void Promise.all([loadAdminSettings(schoolId, true), loadAdminViewData('Classes', schoolId, true)]).then(([periodData, classData]) => {
      if (!current) return
      setSettings(periodData)
      setClasses(classData.view === 'Classes' ? classData.classes : [])
      setYearId(periodData?.academicYearId ?? periodData?.academicYears.find((year) => year.status !== 'closed')?.id ?? '')
      setClassId(classData.view === 'Classes' ? classData.classes[0]?.id ?? '' : '')
      setError(null)
    }).catch((cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : 'Unable to load classes and academic years.') })
    return () => { current = false }
  }, [open, schoolId, teacherId])

  useEffect(() => {
    if (!open || !teacherId || !yearId) return
    let current = true
    void loadAdminTeacherAssignments(teacherId, yearId).then((result) => { if (current) { setAssignments(result); setAssignmentYear(yearId); setError(null) } }).catch((cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : 'Unable to load teacher assignments.') })
    return () => { current = false }
  }, [open, teacherId, yearId, reload])

  useEffect(() => {
    if (!open || !classId || !yearId) return
    let current = true
    void loadClassSubjectOptions(classId, yearId).then((result) => { if (current) { setOptions(result); setError(null) } }).catch((cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : 'Unable to load class subjects.') })
    return () => { current = false }
  }, [open, classId, yearId, reload])

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!teacher || !classId || !yearId) return
    setSaving(true); setError(null)
    const value = { classId, academicYearId: yearId, classSubjectId: classSubjectId || null }
    try {
      if (editing) await updateAdminTeacherAssignment(schoolId, teacher.id, editing.id, value)
      else await createAdminTeacherAssignment(schoolId, teacher.id, value)
      toast.success(editing ? 'Teacher assignment updated' : 'Teacher assigned')
      setEditing(null); setClassSubjectId(''); setReload((key) => key + 1); onChanged()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save assignment.') }
    finally { setSaving(false) }
  }
  const editAssignment = (assignment: AdminTeacherAssignment) => {
    setEditing(assignment); setYearId(assignment.academic_year_id); setClassId(assignment.class_id); setClassSubjectId(assignment.class_subject_id ?? '')
  }
  const remove = async (assignment: AdminTeacherAssignment) => {
    if (!teacher) return
    setSaving(true); setError(null)
    try { await removeAdminTeacherAssignment(schoolId, teacher.id, assignment.id); toast.success('Assignment removed'); setReload((key) => key + 1); onChanged() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to remove assignment.') }
    finally { setSaving(false) }
  }

  if (!open || !teacher) return null
  return <DialogFrame title={`Assignments · ${teacher.name}`} onClose={onClose}>
    <div className="space-y-5 p-6">
      {error && <p role="alert" className="text-sm text-red-600">{error} <button type="button" onClick={() => setReload((key) => key + 1)} className="font-semibold underline">Retry</button></p>}
      {teacher.status !== 'active' && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Activate this staff record before adding assignments.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">Academic year<select value={yearId} onChange={(event) => { setEditing(null); setYearId(event.target.value); setClassSubjectId('') }} className={`${field} mt-1`}><option value="">Select year</option>{years.map((year) => <option key={year.id} value={year.id}>{year.name}{year.status === 'active' ? ' · Active' : ''}</option>)}</select></label>
        <label className="block text-sm font-medium text-slate-700">Class<select value={classId} onChange={(event) => { setEditing(null); setClassId(event.target.value); setClassSubjectId('') }} className={`${field} mt-1`}><option value="">Select class</option>{classes.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      </div>
      {years.length === 0 && <p className="text-sm text-slate-500">Create an academic year in Settings before assigning teachers.</p>}
      {classes.length === 0 && <p className="text-sm text-slate-500">No classes are available in this school.</p>}
      <form onSubmit={(event) => void save(event)} className="space-y-3 rounded-xl border border-slate-200 p-4">
        <div><label className="block text-sm font-medium text-slate-700">Subject scope<select value={classSubjectId} disabled={!classId || !yearId} onChange={(event) => setClassSubjectId(event.target.value)} className={`${field} mt-1`}><option value="">Entire class</option>{options?.assigned.filter((item) => item.subject_active).map((item) => <option key={item.id} value={item.id}>{item.subject_name}</option>)}</select></label><p className="mt-1 text-xs text-slate-500">Only active subjects already assigned to this class and year can be selected.</p></div>
        <div className="flex justify-end gap-2">{editing && <button type="button" disabled={saving} onClick={() => { setEditing(null); setClassSubjectId('') }} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel edit</button>}<button type="submit" disabled={saving || teacher.status !== 'active' || !classId || !yearId || !options || options.academicYearId !== yearId || options.classId !== classId} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"><Plus className="h-4 w-4" />{saving ? 'Saving…' : editing ? 'Update assignment' : 'Add assignment'}</button></div>
      </form>
      <section><h4 className="mb-2 font-semibold text-slate-900">Current assignments{settings?.academicYears.find((year) => year.id === yearId) ? ` · ${settings.academicYears.find((year) => year.id === yearId)?.name}` : ''}</h4>{assignmentYear !== yearId || assignments === null ? <p className="py-5 text-center text-sm text-slate-500">Loading assignments…</p> : assignments.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">No assignments for this academic year.</p> : <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">{assignments.map((assignment) => <div key={assignment.id} className="flex flex-wrap items-center gap-2 px-4 py-3"><div className="min-w-0 flex-1"><p className="font-semibold text-slate-800">{assignment.class_name}</p><p className="text-xs text-slate-500">{assignment.subject_name ?? 'Entire class'}</p></div><button type="button" disabled={saving} onClick={() => editAssignment(assignment)} aria-label={`Edit ${assignment.class_name} assignment`} className="rounded-full p-2 text-slate-500 hover:bg-slate-50 hover:text-green-700"><Pencil className="h-4 w-4" /></button><button type="button" disabled={saving} onClick={() => void remove(assignment)} aria-label={`Remove ${assignment.class_name} assignment`} className="rounded-full p-2 text-slate-500 hover:bg-red-50 hover:text-red-700"><Trash2 className="h-4 w-4" /></button></div>)}</div>}</section>
      <div className="flex justify-end"><button type="button" onClick={onClose} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Close</button></div>
    </div>
  </DialogFrame>
}
