'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle2, Pencil, Plus, X } from 'lucide-react'
import { createAcademicTerm, createAcademicYear, updateAcademicTerm, updateAcademicYear, type AdminAcademicYear, type AdminSettings, type PeriodInput, type TermInput } from '@/lib/admin-portal-api'

type YearForm = PeriodInput & { id: string | null; status: AdminAcademicYear['status'] }
type TermForm = TermInput & { id: string | null }

const blankYear = (): YearForm => ({ id: null, name: '', startsOn: '', endsOn: '', status: 'planned' })
const blankTerm = (): TermForm => ({ id: null, name: '', sequence: 1, startsOn: '', endsOn: '' })
const dateValue = (value: string) => value.slice(0, 10)
const fieldClass = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-green-500'

export function AcademicSetup({ schoolId, settings, onChanged }: { schoolId: string; settings: AdminSettings; onChanged: () => void }) {
  const [selectedYearId, setSelectedYearId] = useState(settings.academicYearId ?? settings.academicYears[0]?.id ?? '')
  const [yearForm, setYearForm] = useState<YearForm | null>(null)
  const [termForm, setTermForm] = useState<TermForm | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const selectedYear = settings.academicYears.find((year) => year.id === selectedYearId) ?? null
  const terms = settings.terms.filter((term) => term.academic_year_id === selectedYearId)

  const saveYear = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!yearForm) return
    setSaving(true); setFormError(null)
    try {
      const payload: PeriodInput = { name: yearForm.name.trim(), startsOn: yearForm.startsOn, endsOn: yearForm.endsOn }
      const saved = yearForm.id ? await updateAcademicYear(schoolId, yearForm.id, { ...payload, status: yearForm.status }) : await createAcademicYear(schoolId, payload)
      setSelectedYearId(saved.id)
      setYearForm(null)
      toast.success(yearForm.id ? 'Academic year updated' : 'Academic year created')
      onChanged()
    } catch (error) { setFormError(error instanceof Error ? error.message : 'Unable to save academic year.') }
    finally { setSaving(false) }
  }

  const saveTerm = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!termForm || !selectedYear) return
    setSaving(true); setFormError(null)
    try {
      const payload: TermInput = { name: termForm.name.trim(), sequence: Number(termForm.sequence), startsOn: termForm.startsOn, endsOn: termForm.endsOn }
      if (termForm.id) await updateAcademicTerm(schoolId, selectedYear.id, termForm.id, payload)
      else await createAcademicTerm(schoolId, selectedYear.id, payload)
      setTermForm(null)
      toast.success(termForm.id ? 'Term updated' : 'Term created')
      onChanged()
    } catch (error) { setFormError(error instanceof Error ? error.message : 'Unable to save term.') }
    finally { setSaving(false) }
  }

  return <section className="space-y-5" aria-labelledby="academic-setup-heading">
    <div>
      <h3 id="academic-setup-heading" className="font-display font-bold text-slate-900">Academic Years &amp; Terms</h3>
      <p className="mt-1 text-sm text-slate-500">Set up school periods here. Choose the active year and term in the School Profile above.</p>
    </div>
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-[220px] flex-1">
        <label htmlFor="manage-academic-year" className="mb-1 block text-sm font-medium text-slate-700">Academic year</label>
        <select id="manage-academic-year" value={selectedYearId} onChange={(event) => setSelectedYearId(event.target.value)} className={fieldClass}>
          <option value="">Select an academic year</option>
          {settings.academicYears.map((year) => <option key={year.id} value={year.id}>{year.name}{year.status === 'active' ? ' · Active' : ''}</option>)}
        </select>
      </div>
      <button type="button" onClick={() => { setFormError(null); setYearForm(blankYear()) }} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700"><Plus className="h-4 w-4" /> Add year</button>
    </div>
    {settings.academicYears.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">No academic years yet. Add one to begin setting up terms.</p> : <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
      {settings.academicYears.map((year) => <div key={year.id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${year.id === selectedYearId ? 'bg-green-50/60' : ''}`}>
        <button type="button" onClick={() => setSelectedYearId(year.id)} className="min-w-0 flex-1 text-left">
          <span className="font-semibold text-slate-800">{year.name}</span>
          <span className="ml-2 text-sm text-slate-500">{dateValue(year.starts_on)} – {dateValue(year.ends_on)}</span>
        </button>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${year.status === 'active' ? 'bg-green-100 text-green-700' : year.status === 'closed' ? 'bg-slate-100 text-slate-600' : 'bg-amber-50 text-amber-700'}`}>{year.status}</span>
        <button type="button" aria-label={`Edit ${year.name}`} onClick={() => { setFormError(null); setYearForm({ id: year.id, name: year.name, startsOn: dateValue(year.starts_on), endsOn: dateValue(year.ends_on), status: year.status }) }} className="rounded-full p-2 text-slate-500 hover:bg-white hover:text-green-700"><Pencil className="h-4 w-4" /></button>
      </div>)}
    </div>}

    <div className="border-t border-slate-100 pt-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div><h4 className="font-semibold text-slate-900">Terms{selectedYear ? ` · ${selectedYear.name}` : ''}</h4><p className="text-xs text-slate-500">Each term’s dates must fit within its academic year.</p></div>
        <button type="button" disabled={!selectedYear || selectedYear.status === 'closed'} onClick={() => { setFormError(null); setTermForm(blankTerm()) }} className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Plus className="h-4 w-4" /> Add term</button>
      </div>
      {!selectedYear ? <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">Select an academic year to view its terms.</p> : terms.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">No terms configured for {selectedYear.name}.</p> : <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {terms.map((term) => <div key={term.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0 flex-1"><span className="font-semibold text-slate-800">{term.sequence}. {term.name}</span><span className="ml-2 text-sm text-slate-500">{dateValue(term.starts_on)} – {dateValue(term.ends_on)}</span></div>
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${term.status === 'active' ? 'bg-green-100 text-green-700' : term.status === 'closed' ? 'bg-slate-100 text-slate-600' : 'bg-amber-50 text-amber-700'}`}>{term.status}</span>
          <button type="button" aria-label={`Edit ${term.name}`} onClick={() => { setFormError(null); setTermForm({ id: term.id, name: term.name, sequence: term.sequence, startsOn: dateValue(term.starts_on), endsOn: dateValue(term.ends_on) }) }} className="rounded-full p-2 text-slate-500 hover:bg-slate-50 hover:text-green-700"><Pencil className="h-4 w-4" /></button>
        </div>)}
      </div>}
    </div>

    {(yearForm || termForm) && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="period-dialog-title" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4"><h3 id="period-dialog-title" className="font-display font-extrabold text-slate-900">{yearForm ? `${yearForm.id ? 'Edit' : 'Add'} academic year` : `${termForm?.id ? 'Edit' : 'Add'} term`}</h3><button type="button" disabled={saving} aria-label="Close" onClick={() => { setYearForm(null); setTermForm(null); setFormError(null) }} className="rounded-full p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X className="h-4 w-4" /></button></div>
        {yearForm ? <form onSubmit={(event) => void saveYear(event)} className="space-y-4 p-6">
          <label className="block text-sm font-medium text-slate-700">Name<input required maxLength={40} value={yearForm.name} onChange={(event) => setYearForm({ ...yearForm, name: event.target.value })} className={`${fieldClass} mt-1`} placeholder="2026/2027" /></label>
          <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-medium text-slate-700">Starts on<input required type="date" value={yearForm.startsOn} onChange={(event) => setYearForm({ ...yearForm, startsOn: event.target.value })} className={`${fieldClass} mt-1`} /></label><label className="block text-sm font-medium text-slate-700">Ends on<input required type="date" value={yearForm.endsOn} min={yearForm.startsOn || undefined} onChange={(event) => setYearForm({ ...yearForm, endsOn: event.target.value })} className={`${fieldClass} mt-1`} /></label></div>
          {yearForm.id && <label className="block text-sm font-medium text-slate-700">Status<select disabled={yearForm.status === 'active'} value={yearForm.status} onChange={(event) => setYearForm({ ...yearForm, status: event.target.value as AdminAcademicYear['status'] })} className={`${fieldClass} mt-1 disabled:bg-slate-50`}><option value="planned">Planned</option>{yearForm.status === 'active' && <option value="active">Active</option>}<option value="closed">Closed</option></select><span className="mt-1 block text-xs font-normal text-slate-500">Activate a year together with its term using School Profile above.</span></label>}
          {formError && <p role="alert" className="text-sm text-red-600">{formError}</p>}
          <div className="flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setYearForm(null)} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button><button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"><CheckCircle2 className="h-4 w-4" />{saving ? 'Saving…' : 'Save year'}</button></div>
        </form> : termForm && <form onSubmit={(event) => void saveTerm(event)} className="space-y-4 p-6">
          <label className="block text-sm font-medium text-slate-700">Term name<input required maxLength={40} value={termForm.name} onChange={(event) => setTermForm({ ...termForm, name: event.target.value })} className={`${fieldClass} mt-1`} placeholder="First Term" /></label>
          <label className="block text-sm font-medium text-slate-700">Sequence<input required type="number" min={1} max={32767} value={termForm.sequence} onChange={(event) => setTermForm({ ...termForm, sequence: Number(event.target.value) })} className={`${fieldClass} mt-1`} /></label>
          <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-medium text-slate-700">Starts on<input required type="date" min={selectedYear ? dateValue(selectedYear.starts_on) : undefined} max={selectedYear ? dateValue(selectedYear.ends_on) : undefined} value={termForm.startsOn} onChange={(event) => setTermForm({ ...termForm, startsOn: event.target.value })} className={`${fieldClass} mt-1`} /></label><label className="block text-sm font-medium text-slate-700">Ends on<input required type="date" min={termForm.startsOn || (selectedYear ? dateValue(selectedYear.starts_on) : undefined)} max={selectedYear ? dateValue(selectedYear.ends_on) : undefined} value={termForm.endsOn} onChange={(event) => setTermForm({ ...termForm, endsOn: event.target.value })} className={`${fieldClass} mt-1`} /></label></div>
          {formError && <p role="alert" className="text-sm text-red-600">{formError}</p>}
          <div className="flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setTermForm(null)} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button><button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"><CheckCircle2 className="h-4 w-4" />{saving ? 'Saving…' : 'Save term'}</button></div>
        </form>}
      </div>
    </div>}
  </section>
}
