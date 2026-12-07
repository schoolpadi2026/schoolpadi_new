'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle2, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import { assignSubjectToClass, createAdminSubject, loadAdminSettings, loadAdminSubjects, loadClassSubjectOptions, removeSubjectFromClass, updateAdminSubject, type AdminClass, type AdminClassSubjectOptions, type AdminSettings, type AdminSubject } from '@/lib/admin-portal-api'

const inputClass = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-500'
const errorText = 'text-sm text-red-600'

export function SubjectManagementDialog({ open, schoolId, onClose }: { open: boolean; schoolId: string; onClose: () => void }) {
  const [subjects, setSubjects] = useState<AdminSubject[] | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [saving, setSaving] = useState(false)
  const [name, setName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!open) return
    let current = true
    void loadAdminSubjects().then((loaded) => { if (current) { setSubjects(loaded); setError(null) } }).catch((cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : 'Unable to load subjects.') })
    return () => { current = false }
  }, [open, refreshKey])

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!name.trim()) return
    setSaving(true); setError(null)
    try {
      if (editingId) {
        const subject = (subjects ?? []).find((item) => item.id === editingId)
        if (!subject) return
        const updated = await updateAdminSubject(schoolId, editingId, { name: name.trim(), active: subject.active })
        setSubjects((items) => (items ?? []).map((item) => item.id === updated.id ? updated : item))
        toast.success('Subject updated')
      } else {
        const created = await createAdminSubject(schoolId, name.trim())
        setSubjects((items) => [...(items ?? []), created].sort((a, b) => a.name.localeCompare(b.name)))
        toast.success('Subject created')
      }
      setName(''); setEditingId(null)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save subject.') }
    finally { setSaving(false) }
  }
  const toggle = async (subject: AdminSubject) => {
    setSaving(true); setError(null)
    try {
      const updated = await updateAdminSubject(schoolId, subject.id, { name: subject.name, active: !subject.active })
      setSubjects((items) => (items ?? []).map((item) => item.id === updated.id ? updated : item))
      toast.success(updated.active ? 'Subject activated' : 'Subject deactivated')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to update subject.') }
    finally { setSaving(false) }
  }

  const close = () => { setSubjects(null); onClose() }
  if (!open) return null
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4">
    <section role="dialog" aria-modal="true" aria-labelledby="subjects-dialog-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-xl">
      <header className="sticky top-0 flex items-center justify-between border-b border-slate-100 bg-white px-6 py-4"><div><h3 id="subjects-dialog-title" className="font-display font-extrabold text-slate-900">Manage Subjects</h3><p className="text-sm text-slate-500">Subjects are private to this school.</p></div><button type="button" aria-label="Close" onClick={close} className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button></header>
      <div className="space-y-5 p-6">
        <form onSubmit={(event) => void save(event)} className="flex flex-col gap-2 sm:flex-row">
          <input aria-label="Subject name" required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className={inputClass} placeholder="Subject name" />
          <button type="submit" disabled={saving || !name.trim()} className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{editingId ? <CheckCircle2 className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{saving ? 'Saving…' : editingId ? 'Save subject' : 'Add subject'}</button>
          {editingId && <button type="button" disabled={saving} onClick={() => { setEditingId(null); setName('') }} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>}
        </form>
        {error && <p role="alert" className={errorText}>{error}</p>}
        {subjects === null && !error ? <p className="py-6 text-center text-sm text-slate-500">Loading subjects…</p> : subjects === null ? <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">Subjects could not be loaded.</p> : subjects.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">No subjects configured yet.</p> : <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {(subjects ?? []).map((subject) => <div key={subject.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1"><p className="truncate font-semibold text-slate-800">{subject.name}</p><span className={`text-xs font-medium ${subject.active ? 'text-green-700' : 'text-slate-500'}`}>{subject.active ? 'Active' : 'Inactive'}</span></div>
            <button type="button" disabled={saving} onClick={() => { setEditingId(subject.id); setName(subject.name); setError(null) }} className="rounded-full p-2 text-slate-500 hover:bg-slate-50 hover:text-green-700" aria-label={`Edit ${subject.name}`}><Pencil className="h-4 w-4" /></button>
            <button type="button" disabled={saving} onClick={() => void toggle(subject)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${subject.active ? 'border-slate-300 text-slate-600' : 'border-green-300 text-green-700'}`}>{subject.active ? 'Deactivate' : 'Activate'}</button>
          </div>)}
        </div>}
        {error && <button type="button" onClick={() => { setError(null); setSubjects(null); setRefreshKey((key) => key + 1) }} className="inline-flex items-center gap-1.5 text-sm font-semibold text-green-700"><RefreshCw className="h-3.5 w-3.5" /> Retry loading</button>}
      </div>
    </section>
  </div>
}

export function ClassSubjectDialog({ open, schoolId, schoolClass, onClose, onChanged }: { open: boolean; schoolId: string; schoolClass: AdminClass | null; onClose: () => void; onChanged: () => void }) {
  const [settings, setSettings] = useState<AdminSettings | null>(null)
  const allowedYears = useMemo(() => (settings?.academicYears ?? []).filter((year) => year.status !== 'closed'), [settings?.academicYears])
  const [yearId, setYearId] = useState('')
  const [data, setData] = useState<AdminClassSubjectOptions | null>(null)
  const [selectedSubject, setSelectedSubject] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [settingsRefreshKey, setSettingsRefreshKey] = useState(0)
  const classId = schoolClass?.id

  useEffect(() => {
    if (!open) return
    let current = true
    void loadAdminSettings(schoolId, true).then((loaded) => {
      if (!current) return
      setSettings(loaded)
      const availableYears = (loaded?.academicYears ?? []).filter((year) => year.status !== 'closed')
      setYearId(loaded?.academicYearId && availableYears.some((year) => year.id === loaded.academicYearId) ? loaded.academicYearId : availableYears[0]?.id ?? '')
    }).catch((cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : 'Unable to load academic years.') })
    return () => { current = false }
  }, [open, schoolId, settingsRefreshKey])

  const [refreshKey, setRefreshKey] = useState(0)
  useEffect(() => {
    if (!open || !classId || !yearId) return
    let current = true
    void loadClassSubjectOptions(classId, yearId).then((loaded) => { if (current) { setData(loaded); setSelectedSubject(''); setError(null) } }).catch((cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : 'Unable to load class subjects.') })
    return () => { current = false }
  }, [open, classId, yearId, refreshKey])

  const assign = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!schoolClass || !selectedSubject || !yearId) return
    setSaving(true); setError(null)
    try { await assignSubjectToClass(schoolId, schoolClass.id, selectedSubject, yearId); toast.success('Subject assigned to class'); onChanged(); setRefreshKey((key) => key + 1) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to assign subject.') }
    finally { setSaving(false) }
  }
  const remove = async (assignmentId: string) => {
    if (!schoolClass) return
    setSaving(true); setError(null)
    try { await removeSubjectFromClass(schoolId, schoolClass.id, assignmentId); toast.success('Subject assignment removed'); onChanged(); setRefreshKey((key) => key + 1) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to remove assignment.') }
    finally { setSaving(false) }
  }

  if (!open || !schoolClass) return null
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4">
    <section role="dialog" aria-modal="true" aria-labelledby="class-subject-dialog-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-xl">
      <header className="flex items-center justify-between border-b border-slate-100 px-6 py-4"><div><h3 id="class-subject-dialog-title" className="font-display font-extrabold text-slate-900">{schoolClass.name} Subjects</h3><p className="text-sm text-slate-500">Assignments are configured per academic year.</p></div><button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button></header>
      <div className="space-y-5 p-6">
        <label className="block text-sm font-medium text-slate-700">Academic year<select value={yearId} onChange={(event) => setYearId(event.target.value)} className={`${inputClass} mt-1`}><option value="">Select a year</option>{allowedYears.map((year) => <option key={year.id} value={year.id}>{year.name}{year.status === 'active' ? ' · Active' : ''}</option>)}</select></label>
        {!settings && !error && <p className="text-sm text-slate-500">Loading academic years…</p>}
        {allowedYears.length === 0 && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Create an academic year in Settings before assigning subjects.</p>}
        {error && <p role="alert" className={errorText}>{error}</p>}
        {error && <button type="button" onClick={() => settings ? setRefreshKey((key) => key + 1) : setSettingsRefreshKey((key) => key + 1)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-green-700"><RefreshCw className="h-3.5 w-3.5" /> Retry</button>}
        {yearId && <>
          <form onSubmit={(event) => void assign(event)} className="flex flex-col gap-2 sm:flex-row">
            <select aria-label="Available subject" required value={selectedSubject} onChange={(event) => setSelectedSubject(event.target.value)} className={inputClass}><option value="">Choose a subject to assign</option>{data?.available.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select>
            <button type="submit" disabled={saving || !data || data.academicYearId !== yearId || !selectedSubject} className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"><Plus className="h-4 w-4" />Assign</button>
          </form>
          <div><h4 className="mb-2 font-semibold text-slate-900">Assigned subjects</h4>{!data || data.academicYearId !== yearId ? <p className="py-6 text-center text-sm text-slate-500">Loading assignments…</p> : !data.assigned.length ? <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">No subjects assigned for this year.</p> : <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">{data.assigned.map((assignment) => <div key={assignment.id} className="flex items-center gap-3 px-4 py-3"><div className="min-w-0 flex-1"><p className="font-semibold text-slate-800">{assignment.subject_name}</p>{!assignment.subject_active && <span className="text-xs text-slate-500">Inactive subject</span>}</div><button type="button" disabled={saving} onClick={() => void remove(assignment.id)} className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-red-200 hover:text-red-700 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" />Remove</button></div>)}</div>}</div>
        </>}
        <div className="flex justify-end"><button type="button" onClick={onClose} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Close</button></div>
      </div>
    </section>
  </div>
}
