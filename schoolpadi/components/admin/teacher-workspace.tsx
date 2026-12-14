'use client'

import { useCallback, useEffect, useState } from 'react'
import { PortalGuard } from '@/components/auth/portal-guard'
import { usePortalAuth } from '@/lib/portal-auth'
import { apiRequest } from '@/lib/schoolpadi-auth-api'
import { loadTeacherAssignments, loadTeacherStudents, loadTeacherTimetable, getTeacherAttendanceSession, openTeacherAttendanceSession, saveTeacherAttendanceRecords, type TeacherAssignmentSelf, type TeacherRosterStudent, type AttendanceMark, type AdminAttendanceSession } from '@/lib/admin-portal-api'

type Assessment = { id: string; name: string; component: 'ca'|'exam'|'other'; maximum_score: number|string; status: string; students: { studentId: string; admissionNumber: string; name: string; score: number|string|null }[] }
type AssessmentInput = { academicYearId: string; termId: string; classId: string; classSubjectId: string; name: string; component: 'ca'|'exam'|'other'; maximumScore: number }
type TeacherTimetableEntry = { id: string; class_id: string; class: string; academic_year_id: string; academic_year: string; term_id: string | null; term: string | null; weekday: number; starts_at: string; ends_at: string; label: string; subject: string | null }
const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'

export function TeacherWorkspace() {
  const { user, signOut } = usePortalAuth()
  const [assignments, setAssignments] = useState<TeacherAssignmentSelf[]>([])
  const [timetable, setTimetable] = useState<TeacherTimetableEntry[]>([])
  const [selectedId, setSelectedId] = useState('')
  const selected = assignments.find((item) => item.id === selectedId) ?? assignments[0]
  const [roster, setRoster] = useState<TeacherRosterStudent[]>([])
  const [attendanceDate, setAttendanceDate] = useState(new Date().toISOString().slice(0, 10))
  const [attendance, setAttendance] = useState<AdminAttendanceSession | null>(null)
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [assessmentName, setAssessmentName] = useState('')
  const [maximum, setMaximum] = useState('100')
  const [scores, setScores] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [tab, setTab] = useState<'classes'|'attendance'|'results'|'timetable'>('classes')
  const current = selected ?? null
  const assignedClassId = current?.class_id
  const assignedYearId = current?.academic_year_id
  const assignedTermId = current?.term_id
  const assignedSubjectId = current?.class_subject_id
  const canManageAttendance = current?.class_subject_id === null
  const canRecord = canManageAttendance && !!current?.term_id

  const load = useCallback(async () => {
    setBusy(true); setError('')
    try {
      const [assignmentRows, timetableRows] = await Promise.all([loadTeacherAssignments(), loadTeacherTimetable()])
      setAssignments(assignmentRows); setTimetable(timetableRows)
      setSelectedId((old) => assignmentRows.some((item) => item.id === old) ? old : assignmentRows[0]?.id ?? '')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load your assigned school data.') }
    finally { setBusy(false) }
  }, [])
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer) }, [load])

  useEffect(() => {
    const classId = current?.class_id
    const yearId = current?.academic_year_id
    setRoster([])
    if (!classId || !yearId || !current) return
    let live = true
    void loadTeacherStudents(classId, yearId, current.class_subject_id).then((rows) => { if (live) setRoster(rows) }).catch((cause: unknown) => { if (live) { setRoster([]); setError(cause instanceof Error ? cause.message : 'Unable to load the class roster.') } })
    return () => { live = false }
  }, [current?.id, current?.class_id, current?.academic_year_id, current?.class_subject_id])

  const refreshAttendance = useCallback(async () => {
    if (!canManageAttendance || !assignedClassId || !assignedYearId || !assignedTermId) { setAttendance(null); return }
    setBusy(true); setError('')
    try { setAttendance(await getTeacherAttendanceSession({ classId: assignedClassId, academicYearId: assignedYearId, termId: assignedTermId, heldOn: attendanceDate })) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load attendance.') }
    finally { setBusy(false) }
  }, [canManageAttendance, assignedClassId, assignedYearId, assignedTermId, attendanceDate])
  useEffect(() => {
    if (!canManageAttendance && tab === 'attendance') { setTab('classes'); setAttendance(null); return }
    if (tab !== 'attendance') return
    const timer = window.setTimeout(() => void refreshAttendance(), 0)
    return () => window.clearTimeout(timer)
  }, [tab, current?.id, canManageAttendance, attendanceDate, refreshAttendance])

  const refreshAssessments = useCallback(async () => {
    if (!assignedTermId || !assignedSubjectId || !assignedYearId || !assignedClassId) { setAssessments([]); return }
    setBusy(true); setError('')
    try {
      const query = new URLSearchParams({ academicYearId: assignedYearId, termId: assignedTermId, classId: assignedClassId, classSubjectId: assignedSubjectId })
      setAssessments(await apiRequest<Assessment[]>(`/portal/admin/teacher/results/assessments?${query}`))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load results.') }
    finally { setBusy(false) }
  }, [assignedTermId, assignedSubjectId, assignedYearId, assignedClassId])
  useEffect(() => { if (tab !== 'results') return; const timer = window.setTimeout(() => void refreshAssessments(), 0); return () => window.clearTimeout(timer) }, [tab, current?.id, refreshAssessments])

  const startAttendance = async () => {
    if (!canManageAttendance || !current?.term_id) return
    setBusy(true); setError('')
    try { setAttendance(await openTeacherAttendanceSession({ classId: current.class_id, academicYearId: current.academic_year_id, termId: current.term_id, heldOn: attendanceDate })); setNotice('Attendance session opened.') }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to open attendance.') }
    finally { setBusy(false) }
  }
  const saveAttendance = async () => {
    if (!canManageAttendance || !attendance?.session) return
    setBusy(true); setError('')
    try {
      const records = attendance.students.map((student) => ({ studentId: student.student_id, status: student.status ?? 'present' as AttendanceMark }))
      await saveTeacherAttendanceRecords(attendance.session.id, records); setNotice('Attendance saved.'); await refreshAttendance()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save attendance.') }
    finally { setBusy(false) }
  }
  const createAssessment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!current?.term_id || !current.class_subject_id || !assessmentName.trim()) return
    const input: AssessmentInput = { academicYearId: current.academic_year_id, termId: current.term_id, classId: current.class_id, classSubjectId: current.class_subject_id, name: assessmentName.trim(), component: 'ca', maximumScore: Number(maximum) }
    setBusy(true); setError('')
    try { await apiRequest('/portal/admin/teacher/results/assessments', { method: 'POST', body: JSON.stringify(input) }); setAssessmentName(''); setNotice('Assessment created.'); await refreshAssessments() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to create assessment.') }
    finally { setBusy(false) }
  }
  const saveScores = async (assessment: Assessment) => {
    setBusy(true); setError('')
    try {
      const values = assessment.students.map((student) => ({ studentId: student.studentId, score: scores[`${assessment.id}:${student.studentId}`] === undefined ? student.score === null ? null : Number(student.score) : scores[`${assessment.id}:${student.studentId}`] === '' ? null : Number(scores[`${assessment.id}:${student.studentId}`]) }))
      await apiRequest(`/portal/admin/teacher/results/assessments/${encodeURIComponent(assessment.id)}/scores`, { method: 'PUT', body: JSON.stringify({ scores: values }) }); setNotice('Scores saved.'); await refreshAssessments()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save scores.') }
    finally { setBusy(false) }
  }
  const finalize = async (assessment: Assessment) => {
    setBusy(true); setError('')
    try { await apiRequest(`/portal/admin/teacher/results/assessments/${encodeURIComponent(assessment.id)}/finalize`, { method: 'POST', body: '{}' }); setNotice('Assessment finalized.'); await refreshAssessments() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to finalize results.') }
    finally { setBusy(false) }
  }

  return <PortalGuard portal="admin"><main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-8"><div className="mx-auto max-w-6xl">
    <header className="flex flex-wrap items-center gap-4"><div><p className="text-sm font-semibold text-green-700">{user?.school.name ?? 'School'}</p><h1 className="text-2xl font-bold text-slate-900">School Admin Portal</h1><p className="text-sm text-slate-600">Teacher access · {user?.staff?.name ?? user?.email}</p></div><button onClick={() => void signOut()} className="ml-auto rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold">Sign out</button></header>
    <nav className="mt-6 flex flex-wrap gap-2">{(['classes', ...(canManageAttendance ? ['attendance' as const] : []), 'results','timetable'] as const).map((item) => <button key={item} onClick={() => setTab(item)} className={`rounded-full px-4 py-2 text-sm font-semibold capitalize ${tab === item ? 'bg-green-700 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200'}`}>{item === 'classes' ? 'My Classes & Students' : item}</button>)}</nav>
    {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}{notice && <p role="status" className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
    {tab !== 'timetable' && <label className="mt-5 block max-w-xl text-sm font-medium text-slate-700">Assigned class<select className={field} value={current?.id ?? ''} onChange={(event) => setSelectedId(event.target.value)}><option value="">Select an assignment</option>{assignments.map((item) => <option key={item.id} value={item.id}>{item.class_name} · {item.subject_name ?? 'Class'} · {item.academic_year}</option>)}</select></label>}
    {busy && <p className="mt-4 text-sm text-slate-500">Loading…</p>}
    {tab === 'classes' && <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white"><div className="border-b border-slate-100 p-5"><h2 className="font-bold">Assigned students</h2><p className="text-sm text-slate-500">{current?.class_name ?? 'Choose an assigned class'} · {current?.academic_year ?? ''}</p></div><div className="divide-y divide-slate-100">{roster.map((student) => <div key={student.id} className="grid grid-cols-2 gap-2 px-5 py-3 text-sm"><span>{student.name}</span><span className="text-right text-slate-500">{student.admission_number}</span></div>)}{current && !roster.length && <p className="p-5 text-sm text-slate-500">No students are currently enrolled in this class.</p>}</div></section>}
    {tab === 'attendance' && canManageAttendance && <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-end gap-3"><label className="text-sm">Date<input className={field} type="date" value={attendanceDate} onChange={(event) => setAttendanceDate(event.target.value)} /></label><button onClick={() => void refreshAttendance()} className="rounded-full border px-4 py-2 text-sm">Load</button>{!attendance?.session && <button disabled={!canRecord || busy} onClick={() => void startAttendance()} className="rounded-full bg-green-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Open attendance</button>}</div>{!canRecord && <p className="mt-3 text-sm text-amber-700">No active term is configured for this assignment.</p>}<div className="mt-4 divide-y divide-slate-100">{attendance?.students.map((student) => <label key={student.student_id} className="flex items-center gap-3 py-3 text-sm"><span className="flex-1">{student.name ?? student.admission_number ?? student.student_id}</span><select className="rounded-lg border px-3 py-2" disabled={!attendance.session || attendance.session.status === 'submitted'} value={student.status ?? ''} onChange={(event) => setAttendance((old) => old ? { ...old, students: old.students.map((row) => row.student_id === student.student_id ? { ...row, status: (event.target.value || null) as AttendanceMark | null } : row) } : old)}><option value="">Select status</option>{(['present','absent','late','excused'] as const).map((status) => <option key={status} value={status}>{status}</option>)}</select></label>)}</div>{attendance?.session?.status === 'open' && <button disabled={busy || attendance.students.some((student) => !student.status)} onClick={() => void saveAttendance()} className="mt-4 rounded-full bg-green-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save attendance</button>}{attendance?.session?.status === 'submitted' && <p className="mt-3 text-sm text-green-700">Attendance is submitted.</p>}</section>}
    {tab === 'results' && <section className="mt-5 space-y-4"><form onSubmit={(event) => void createAssessment(event)} className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-5"><label className="min-w-52 flex-1 text-sm">Assessment name<input className={field} value={assessmentName} onChange={(event) => setAssessmentName(event.target.value)} required /></label><label className="w-32 text-sm">Maximum score<input className={field} type="number" min="1" max="99999" value={maximum} onChange={(event) => setMaximum(event.target.value)} required /></label><button disabled={busy || !current?.class_subject_id || !current.term_id} className="rounded-full bg-green-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Create CA assessment</button></form>{!current?.class_subject_id && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Results are available only for subject assignments.</p>}{assessments.map((assessment) => <article key={assessment.id} className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-3"><h2 className="font-bold">{assessment.name}</h2><span className="text-xs capitalize text-slate-500">{assessment.status}</span>{assessment.status === 'draft' && <button disabled={busy} onClick={() => void finalize(assessment)} className="ml-auto rounded-full border px-3 py-1.5 text-xs">Finalize</button>}</div><div className="mt-3 divide-y divide-slate-100">{assessment.students.map((student) => <label key={student.studentId} className="flex items-center gap-3 py-2 text-sm"><span className="flex-1">{student.name} <span className="text-slate-400">{student.admissionNumber}</span></span><input aria-label={`Score for ${student.name}`} disabled={assessment.status !== 'draft'} type="number" min="0" max={Number(assessment.maximum_score)} value={scores[`${assessment.id}:${student.studentId}`] ?? student.score ?? ''} onChange={(event) => setScores((old) => ({ ...old, [`${assessment.id}:${student.studentId}`]: event.target.value }))} className="w-28 rounded-lg border px-3 py-2" /></label>)}</div>{assessment.status === 'draft' && <button disabled={busy} onClick={() => void saveScores(assessment)} className="mt-3 rounded-full bg-green-700 px-4 py-2 text-sm font-semibold text-white">Save scores</button>}</article>)}{current?.class_subject_id && !assessments.length && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">No assessments yet for this subject.</p>}</section>}
    {tab === 'timetable' && <section className="mt-5 grid gap-3 sm:grid-cols-2">{timetable.map((entry) => <article key={entry.id} className="rounded-2xl border border-slate-200 bg-white p-5"><p className="font-bold">{entry.class} · {entry.subject ?? entry.label}</p><p className="mt-1 text-sm text-slate-600">{['','Monday','Tuesday','Wednesday','Thursday','Friday'][entry.weekday]} · {entry.starts_at.slice(0,5)}–{entry.ends_at.slice(0,5)}</p><p className="text-xs text-slate-500">{entry.academic_year}</p></article>)}{!timetable.length && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">No timetable entries are assigned to you.</p>}</section>}
  </div></main></PortalGuard>
}
