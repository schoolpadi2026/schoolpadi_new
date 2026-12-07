'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createElement } from 'react'
import { toast } from 'sonner'
import {
  Calculator, BookA, FlaskConical, Landmark, MonitorSmartphone,
  Clock, CheckCircle2, ArrowLeft, ArrowRight,
  Play, ListChecks, AlertTriangle, ShieldCheck,
} from 'lucide-react'
import {
  getStudentExamResult, groupStudentAttemptQuestions, invalidateStudentPortalData,
  listStudentExams, resumeStudentExam, saveStudentExamAnswer, startStudentExam, submitStudentExam,
  type GroupedStudentAttemptQuestion, type StudentExam, type StudentExamResult,
} from '@/lib/student-portal-api'

type Mode = 'list' | 'taking' | 'submitted'

function fmtTime(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${(seconds % 60).toString().padStart(2, '0')}`
}

function examIcon(subject: string) {
  const name = subject.toLowerCase()
  if (name.includes('math')) return Calculator
  if (name.includes('english')) return BookA
  if (name.includes('science')) return FlaskConical
  if (name.includes('civic')) return Landmark
  return MonitorSmartphone
}

function examColor(subject: string) {
  const name = subject.toLowerCase()
  if (name.includes('math')) return 'from-green-500 to-emerald-600'
  if (name.includes('english')) return 'from-blue-500 to-indigo-600'
  if (name.includes('science')) return 'from-purple-500 to-violet-600'
  if (name.includes('civic')) return 'from-amber-500 to-orange-600'
  return 'from-slate-500 to-slate-700'
}

export function CbtExam({ studentId }: { studentId: string }) {
  const [mode, setMode] = useState<Mode>('list')
  const [exams, setExams] = useState<StudentExam[]>([])
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState<string | null>(null)
  const [startingExamId, setStartingExamId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [examTitle, setExamTitle] = useState('')
  const [subject, setSubject] = useState('')
  const [attemptId, setAttemptId] = useState<string | null>(null)
  const [questions, setQuestions] = useState<GroupedStudentAttemptQuestion[]>([])
  const [current, setCurrent] = useState(0)
  const [timeLeft, setTimeLeft] = useState(0)
  const [savingAnswer, setSavingAnswer] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [releasedResult, setReleasedResult] = useState<StudentExamResult | null>(null)
  const submitInFlight = useRef(false)
  const autoSubmitAttempted = useRef(false)
  const answerInFlight = useRef(false)

  const refreshExams = useCallback(async (force = false) => {
    if (!studentId) return
    setListLoading(true)
    setListError(null)
    try {
      setExams(await listStudentExams(studentId, force))
    } catch (error) {
      setExams([])
      setListError(error instanceof Error ? error.message : 'Unable to load available exams.')
    } finally {
      setListLoading(false)
    }
  }, [studentId])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(async () => {
      if (!studentId) return
      setListLoading(true)
      setListError(null)
      try {
        const data = await listStudentExams(studentId)
        if (active) setExams(data)
      } catch (error) {
        if (active) {
          setExams([])
          setListError(error instanceof Error ? error.message : 'Unable to load available exams.')
        }
      } finally {
        if (active) setListLoading(false)
      }
    })
    return () => { active = false }
  }, [studentId])

  const showReleasedResult = useCallback(async (id: string) => {
    try {
      const result = await getStudentExamResult(id)
      if (result.released) setReleasedResult(result)
    } catch (error) {
      // An unpublished result is expected to return 404. The backend only
      // exposes this route after release; no score is inferred client-side.
      if (!(error instanceof Error && 'status' in error && error.status === 404)) {
        setActionError(error instanceof Error ? error.message : 'Unable to retrieve released result.')
      }
    }
  }, [])

  const beginAttempt = async (exam: StudentExam) => {
    setStartingExamId(exam.id)
    setActionError(null)
    setReleasedResult(null)
    autoSubmitAttempted.current = false
    try {
      const attempt = exam.active_attempt_id
        ? await resumeStudentExam(exam.active_attempt_id)
        : await startStudentExam(exam.id)
      invalidateStudentPortalData(studentId, 'Exams')
      setAttemptId(attempt.id)
      setExamTitle(attempt.title)
      setSubject(exam.subject)
      setQuestions(groupStudentAttemptQuestions(attempt.questions))
      setCurrent(0)
      setTimeLeft(Math.max(0, attempt.remaining_seconds))
      if (attempt.status === 'in_progress' && attempt.remaining_seconds > 0) {
        setMode('taking')
      } else {
        setMode('submitted')
        await showReleasedResult(attempt.id)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to start or resume this exam.'
      setActionError(message)
      toast.error(message)
    } finally {
      setStartingExamId(null)
    }
  }

  const submit = useCallback(async (automatic = false) => {
    if (!attemptId || submitInFlight.current) return
    if (automatic && autoSubmitAttempted.current) return
    if (automatic) autoSubmitAttempted.current = true
    submitInFlight.current = true
    setSubmitting(true)
    setActionError(null)
    try {
      const submitted = await submitStudentExam(attemptId)
      setMode('submitted')
      invalidateStudentPortalData(studentId, 'Exams')
      if (automatic) toast.info('Time is up. Your exam was submitted.')
      else toast.success('Exam submitted')
      if (submitted.released) await showReleasedResult(attemptId)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to submit your exam.'
      setActionError(message)
      toast.error(message)
    } finally {
      submitInFlight.current = false
      setSubmitting(false)
    }
  }, [attemptId, showReleasedResult, studentId])

  useEffect(() => {
    if (mode !== 'taking' || submitting) return
    if (timeLeft <= 0) {
      const submitTimer = setTimeout(() => { void submit(true) }, 0)
      return () => clearTimeout(submitTimer)
    }
    const timer = setTimeout(() => setTimeLeft((seconds) => Math.max(0, seconds - 1)), 1_000)
    return () => clearTimeout(timer)
  }, [mode, submitting, timeLeft, submit])

  useEffect(() => {
    if (mode !== 'submitted' || !attemptId || releasedResult) return
    const poll = setInterval(() => { void showReleasedResult(attemptId) }, 60_000)
    return () => clearInterval(poll)
  }, [attemptId, mode, releasedResult, showReleasedResult])

  const pick = async (question: GroupedStudentAttemptQuestion, optionId: string) => {
    if (!attemptId || answerInFlight.current || question.selectedOptionId === optionId) return
    answerInFlight.current = true
    setSavingAnswer(true)
    setQuestions((currentQuestions) => currentQuestions.map((item) => item.id === question.id ? { ...item, selectedOptionId: optionId } : item))
    try {
      await saveStudentExamAnswer(attemptId, question.id, optionId)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to save your answer.'
      setActionError(message)
      toast.error(message)
      try {
        const latest = await resumeStudentExam(attemptId)
        setQuestions(groupStudentAttemptQuestions(latest.questions))
        setTimeLeft(Math.max(0, latest.remaining_seconds))
        if (latest.status !== 'in_progress') {
          setMode('submitted')
          await showReleasedResult(attemptId)
        }
      } catch {
        // Keep the original save error visible and allow retry from the current view.
      }
    } finally {
      answerInFlight.current = false
      setSavingAnswer(false)
    }
  }

  const backToList = async () => {
    setMode('list')
    setAttemptId(null)
    setQuestions([])
    setReleasedResult(null)
    await refreshExams(true)
  }

  if (mode === 'list') {
    return (
      <div className="space-y-5">
        <div className="rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <ListChecks className="w-6 h-6 text-amber-300" />
            <h3 className="font-display font-extrabold text-lg sm:text-xl">Online Exams (CBT)</h3>
          </div>
          <p className="mt-1.5 text-sm text-white/80 max-w-xl">Choose an exam to begin or resume. Your answers are saved securely and your score is shown only after your school releases it.</p>
        </div>

        {listLoading && <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-muted-foreground">Loading available exams…</div>}
        {listError && <div className="rounded-2xl border border-rose-200 bg-white p-6 text-center"><p role="alert" className="text-sm text-rose-600">{listError}</p><button onClick={() => void refreshExams(true)} className="mt-3 rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold">Try again</button></div>}
        {actionError && <p role="alert" className="text-sm text-rose-600">{actionError}</p>}
        {!listLoading && !listError && exams.length === 0 && <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-muted-foreground">There are no available exams right now.</div>}
        {!listLoading && !listError && exams.length > 0 && <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {exams.map((exam) => {
            const Icon = examIcon(exam.subject)
            const busy = startingExamId === exam.id
            return <div key={exam.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col">
              <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${examColor(exam.subject)} flex items-center justify-center shadow`}><Icon className="w-6 h-6 text-white" /></div>
              <h4 className="mt-3 font-display font-bold text-slate-900">{exam.subject}</h4>
              <p className="text-xs text-muted-foreground">{exam.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{formatCount(exam.questions)} questions · {formatCount(exam.duration_minutes)} min</p>
              <button disabled={busy || startingExamId !== null} onClick={() => void beginAttempt(exam)} className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-semibold px-4 py-2.5">
                <Play className="w-4 h-4" /> {busy ? 'Opening…' : exam.active_attempt_id ? 'Resume Test' : 'Start Test'}
              </button>
            </div>
          })}
        </div>}
      </div>
    )
  }

  if (mode === 'submitted') {
    return <div className="space-y-5">
      <div className="rounded-2xl p-6 sm:p-8 text-white bg-gradient-to-br from-green-600 to-emerald-600 text-center">
        <div className="w-20 h-20 rounded-full bg-white/15 border-4 border-white/30 flex items-center justify-center mx-auto"><CheckCircle2 className="w-10 h-10" /></div>
        <h3 className="mt-4 font-display font-extrabold text-xl sm:text-2xl">Exam submitted successfully</h3>
        <p className="mt-2 text-white/85 text-sm max-w-md mx-auto">Your answers for <strong>{subject || examTitle}</strong> have been recorded.</p>
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
        <div className="flex items-start gap-3"><ShieldCheck className="w-6 h-6 text-green-600 shrink-0 mt-0.5" /><div>
          <h4 className="font-display font-bold text-slate-900">{releasedResult ? 'Your result has been released' : 'Results will be released by your school'}</h4>
          <p className="text-sm text-muted-foreground mt-1">{releasedResult ? 'Your score is now available.' : 'For exam integrity, scores remain hidden until your school releases the result.'}</p>
        </div></div>
        {releasedResult && <div className="mt-4 rounded-xl border border-slate-100 p-3"><p className="text-xs text-muted-foreground">Score</p><p className="mt-0.5 text-lg font-display font-extrabold text-slate-900">{formatCount(releasedResult.score)} / {formatCount(releasedResult.maximum_score)}</p></div>}
        {actionError && <p role="alert" className="mt-3 text-sm text-rose-600">{actionError}</p>}
        <button onClick={() => void backToList()} className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold px-4 py-2.5"><ArrowLeft className="w-4 h-4" /> Back to exams</button>
      </div>
    </div>
  }

  const question = questions[current]
  const answeredCount = questions.filter((item) => item.selectedOptionId !== null).length
  const low = timeLeft <= 30

  return <div className="space-y-5">
    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center gap-3">
      <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${examColor(subject)} flex items-center justify-center shrink-0`}>{createElement(examIcon(subject), { className: 'w-5 h-5 text-white' })}</div>
      <div><h3 className="font-display font-bold text-slate-900 leading-none">{subject || examTitle}</h3><p className="text-xs text-muted-foreground mt-1">Question {current + 1} of {questions.length} · {answeredCount} answered</p></div>
      <div className={`ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold ${low ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-700'}`}><Clock className="w-4 h-4" /> {fmtTime(timeLeft)}</div>
    </div>

    {actionError && <p role="alert" className="text-sm text-rose-600">{actionError}</p>}
    {!question ? <div className="rounded-2xl border border-rose-200 bg-white p-6 text-sm text-rose-600">This attempt did not return any questions.</div> : <div className="grid lg:grid-cols-3 gap-5">
      <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
        <p className="text-base sm:text-lg font-semibold text-slate-900">{current + 1}. {question.prompt}</p>
        <div className="mt-4 space-y-2.5">{question.options.map((option, optionIndex) => {
          const selected = question.selectedOptionId === option.id
          return <button key={option.id} disabled={savingAnswer || submitting} onClick={() => void pick(question, option.id)} className={`w-full flex items-center gap-3 text-left rounded-xl border px-4 py-3 transition disabled:opacity-70 ${selected ? 'border-green-500 bg-green-50' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'}`}>
            <span className={`w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${selected ? 'bg-green-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{String.fromCharCode(65 + optionIndex)}</span><span className="text-sm text-slate-800">{option.label}</span>
          </button>
        })}</div>
        <div className="mt-6 flex items-center justify-between">
          <button onClick={() => setCurrent((value) => Math.max(0, value - 1))} disabled={current === 0 || savingAnswer || submitting} className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 text-sm font-semibold px-4 py-2"><ArrowLeft className="w-4 h-4" /> Previous</button>
          {current < questions.length - 1 ? <button onClick={() => setCurrent((value) => Math.min(questions.length - 1, value + 1))} disabled={savingAnswer || submitting} className="inline-flex items-center gap-1.5 rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-semibold px-4 py-2">Next <ArrowRight className="w-4 h-4" /></button> : <button onClick={() => void submit(false)} disabled={savingAnswer || submitting} className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-sm font-semibold px-4 py-2">{submitting ? 'Submitting…' : <><CheckCircle2 className="w-4 h-4" /> Submit Exam</>}</button>}
        </div>
        {savingAnswer && <p className="mt-3 text-xs text-muted-foreground">Saving your answer…</p>}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h4 className="font-display font-bold text-slate-900 mb-3">Questions</h4>
        <div className="grid grid-cols-5 gap-2">{questions.map((item, index) => {
          const done = item.selectedOptionId !== null
          const here = index === current
          return <button key={item.id} onClick={() => setCurrent(index)} disabled={savingAnswer || submitting} className={`aspect-square rounded-lg text-sm font-bold flex items-center justify-center transition disabled:opacity-70 ${here ? 'bg-green-600 text-white ring-2 ring-green-300' : done ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>{index + 1}</button>
        })}</div>
        <div className="mt-4 space-y-1.5 text-xs text-muted-foreground"><p className="flex items-center gap-2"><span className="w-3 h-3 rounded bg-green-100 inline-block" /> Answered</p><p className="flex items-center gap-2"><span className="w-3 h-3 rounded bg-slate-100 inline-block" /> Not answered</p></div>
        {answeredCount < questions.length && <p className="mt-4 flex items-start gap-1.5 text-xs text-amber-600"><AlertTriangle className="w-4 h-4 shrink-0" /> {questions.length - answeredCount} question(s) left unanswered.</p>}
        <button onClick={() => void submit(false)} disabled={savingAnswer || submitting} className="mt-4 w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-sm font-semibold px-4 py-2.5"><CheckCircle2 className="w-4 h-4" /> {submitting ? 'Submitting…' : 'Submit Exam'}</button>
      </div>
    </div>}
  </div>
}

function formatCount(value: number | string | null | undefined) {
  const number = value === null || value === undefined ? null : Number(value)
  return number === null || !Number.isFinite(number) ? '—' : number.toLocaleString()
}
