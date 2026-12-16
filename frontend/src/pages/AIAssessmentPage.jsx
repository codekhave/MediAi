import { naira } from '../utils/money'
import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../services/api'
import { Check, X, Loader2, RefreshCw, PhoneCall, ChevronLeft } from 'lucide-react'
import { Page, PageHead, Panel, LevelBadge, inputClass } from '../components/House'

export default function AIAssessmentPage() {
  const [symptoms, setSymptoms] = useState([])
  const [selectedSymptoms, setSelectedSymptoms] = useState([])
  const [symptomNotes, setSymptomNotes] = useState('')
  const [step, setStep] = useState(1) // 1: Select, 2: Questions, 3: Result
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState({})
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const navigate = useNavigate()

  useEffect(() => {
    fetchSymptoms()
  }, [])

  const fetchSymptoms = async () => {
    try {
      const res = await api.get('/ai/symptoms/')
      setSymptoms(res.data)
    } catch (err) {
      console.error(err)
    }
  }

  const toggleSymptom = (name) => {
    if (selectedSymptoms.includes(name)) {
      setSelectedSymptoms(selectedSymptoms.filter(s => s !== name))
    } else {
      setSelectedSymptoms([...selectedSymptoms, name])
    }
  }

  const handleFetchQuestions = async () => {
    if (selectedSymptoms.length === 0) {
      setError('Please select at least one symptom to proceed.')
      return
    }
    setError('')
    setLoading(true)

    try {
      const res = await api.post('/ai/questions/', { symptoms: selectedSymptoms })
      setQuestions(res.data.questions || [])
      setStep(2)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError('Failed to fetch follow-up questions. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleRunAssessment = async () => {
    setLoading(true)
    setError('')

    try {
      const res = await api.post('/ai/assess/', {
        symptoms: selectedSymptoms,
        symptom_notes: symptomNotes,
        answers: answers
      })
      setResult(res.data)
      setStep(3)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError('Failed to complete AI assessment. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  // Determine Severity Tier and Badge styling
  const getSeverityInfo = (sev) => {
    const s = (sev || '').toUpperCase()
    if (s === 'EMERGENCY' || s === 'RED') {
      return {
        badgeClass: 'bg-rose-50 text-rose-700 border border-rose-200 ring-1 ring-rose-500/20',
        dotClass: 'bg-rose-500 animate-ping',
        solidDot: 'bg-rose-500',
        label: 'Emergency Care (call 112 / go to A&E)',
        isEmergency: true
      }
    }
    if (s === 'URGENT' || s === 'YELLOW') {
      return {
        badgeClass: 'bg-amber-50 text-amber-800 border border-amber-200 ring-1 ring-amber-500/20',
        dotClass: 'bg-amber-500',
        solidDot: 'bg-amber-500',
        label: 'Urgent Care Recommended',
        isEmergency: false
      }
    }
    if (s === 'ROUTINE') {
      return {
        badgeClass: 'bg-indigo-50 text-indigo-700 border border-indigo-200 ring-1 ring-indigo-500/20',
        dotClass: 'bg-indigo-500',
        solidDot: 'bg-indigo-500',
        label: 'Routine Consultation',
        isEmergency: false
      }
    }
    return {
      badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200 ring-1 ring-emerald-500/20',
      dotClass: 'bg-emerald-500',
      solidDot: 'bg-emerald-500',
      label: 'Self-Care & Home Rest',
      isEmergency: false
    }
  }

  // Extract clinical observations
  const getClinicalObservations = () => {
    if (!result) return []
    if (result.clinical_observations && Array.isArray(result.clinical_observations) && result.clinical_observations.length > 0) {
      return result.clinical_observations.slice(0, 3)
    }
    if (result.clinical_reasoning && Array.isArray(result.clinical_reasoning)) {
      return result.clinical_reasoning.slice(0, 3).map(r => r.description || r.title || r)
    }
    if (result.possible_conditions && Array.isArray(result.possible_conditions)) {
      return result.possible_conditions.slice(0, 3).map(c => `Clinical indicator consistent with ${c}`)
    }
    return [result.summary]
  }

  const sevInfo = result ? getSeverityInfo(result.severity) : null
  const observations = result ? getClinicalObservations() : []

  const safeSteps = result?.what_to_do_and_not_do?.safe_supportive_actions || 
                    result?.supportive_actions_while_waiting?.immediate_actions || []

  const avoidSteps = result?.what_to_do_and_not_do?.strictly_avoid || 
                     result?.supportive_actions_while_waiting?.what_to_avoid || []

  const STEPS = ['Your symptoms', 'A few questions', 'Your result']
  const listItem = 'flex items-start gap-2.5 leading-relaxed'

  return (
    <Page>
      <PageHead
        label="Symptom check"
        title="How urgent is it?"
        lede="Tell us how you feel. You'll get a plain answer: home care, see a doctor, or go to A&E now. It is guidance, not a diagnosis."
      />

      <div className="max-w-3xl space-y-8">
        <ol className="flex flex-wrap gap-x-8 gap-y-2 list-none p-0" aria-label="Progress">
          {STEPS.map((name, idx) => {
            const n = idx + 1
            const state = step > n ? 'done' : step === n ? 'now' : 'later'
            return (
              <li key={name} aria-current={state === 'now' ? 'step' : undefined}
                className={`flex items-center gap-2 text-[14px] pb-1 border-b-2 ${state === 'now' ? 'border-rose-600 text-slate-900 font-semibold' : state === 'done' ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500'}`}>
                <span className="bc-num !text-[11px]">0{n}</span> {name}
              </li>
            )
          })}
        </ol>

        {error && <p role="alert" className="text-[14px] text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-4 py-3">{error}</p>}

        {step === 1 && (
          <div className="space-y-6">
            <div className="flex items-end justify-between gap-3">
              <h2 className="bc-serif text-[1.7rem]">What are you feeling?</h2>
              {selectedSymptoms.length > 0 && <span className="bc-label">{selectedSymptoms.length} chosen</span>}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {symptoms.map((s) => {
                const on = selectedSymptoms.includes(s.name)
                return (
                  <button key={s.id} type="button" aria-pressed={on} onClick={() => toggleSymptom(s.name)}
                    className={`px-3.5 py-3 rounded-md text-left border text-[14px] flex items-center justify-between gap-2 cursor-pointer transition-colors ${on ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-300 text-slate-800 hover:border-slate-900'}`}>
                    <span className="truncate">{s.name}</span>
                    {on && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
                  </button>
                )
              })}
            </div>
            <label className="block space-y-2">
              <span className="text-[14px] font-semibold">Anything else? <span className="font-normal text-slate-500">(optional)</span></span>
              <textarea rows={3} value={symptomNotes} onChange={(e) => setSymptomNotes(e.target.value)}
                placeholder="When did it start? How bad is it? Any medicines taken, pregnancy, or the age of a child?"
                className={`${inputClass} resize-none`} />
            </label>
            <button onClick={handleFetchQuestions} disabled={loading || selectedSymptoms.length === 0} className="bc-btn bc-btn-ink disabled:opacity-50 disabled:cursor-not-allowed">
              {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Getting your questions…</> : <>Continue <span className="a" aria-hidden="true">→</span></>}
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <h2 className="bc-serif text-[1.7rem]">A few questions</h2>
            <div className="space-y-4">
              {questions.map((q, idx) => (
                <label key={idx} className="block space-y-2 border-t border-[color:var(--line)] pt-4">
                  <span className="text-[14.5px] font-semibold leading-snug flex gap-2"><span className="bc-num !text-[12px] mt-1">{String(idx + 1).padStart(2, '0')}</span>{q}</span>
                  <input type="text" placeholder="Your answer" value={answers[q] || ''} onChange={(e) => setAnswers({ ...answers, [q]: e.target.value })} className={inputClass} />
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={() => setStep(1)} className="bc-btn bc-btn-line"><ChevronLeft className="w-4 h-4" /> Back</button>
              <button type="button" onClick={handleRunAssessment} disabled={loading} className="bc-btn bc-btn-ink disabled:opacity-50">
                {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Checking…</> : <>See my result <span className="a" aria-hidden="true">→</span></>}
              </button>
            </div>
          </div>
        )}

        {step === 3 && result && (
          <div className="space-y-6">
            {sevInfo?.isEmergency && (
              <section className="bg-rose-600 text-white rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4" role="alert">
                <div className="space-y-1">
                  <p className="bc-label !text-rose-100">Emergency</p>
                  <p className="bc-serif text-[1.8rem]">Call 112 now</p>
                  <p className="text-[14px] text-rose-50">Or go to the nearest hospital emergency department. Don’t drive yourself.</p>
                </div>
                <a href="tel:112" className="bc-btn bg-white text-rose-700 hover:bg-rose-50 shrink-0"><PhoneCall className="w-4 h-4" /> Call 112</a>
              </section>
            )}

            <Panel label="Your result">
              <div className="space-y-3">
                <LevelBadge severity={result.severity} className="!text-[13px] !px-3" />
                <p className="bc-serif text-[1.6rem]">{result.severity_tier || sevInfo?.label}</p>
                <p className="text-[15px] leading-relaxed text-slate-700">{result.summary}</p>
              </div>
            </Panel>

            {result.safety_notes?.length > 0 && (
              <Panel label="Safety checks" className="!border-[#B98E3E] !bg-[#FBF4E6]">
                <ul className="space-y-2 text-[14.5px] list-none p-0" role="alert">
                  {[...new Set(result.safety_notes)].map((note) => <li key={note} className="leading-relaxed">{note}</li>)}
                </ul>
                {result.needs_doctor_follow_up && <p className="text-[14.5px] font-semibold">Please speak to a doctor today. You can book one of the doctors below.</p>}
              </Panel>
            )}

            {(observations.length > 0 || result.possible_conditions?.length > 0) && (
              <Panel label="What we noticed">
                <ul className="space-y-2 text-[14.5px] text-slate-700 list-none p-0">
                  {observations.map((obs, idx) => <li key={idx} className={listItem}><span className="text-slate-400" aria-hidden="true">—</span>{obs}</li>)}
                </ul>
                {result.possible_conditions?.length > 0 && (
                  <div className="pt-3 border-t border-[color:var(--line)] space-y-2">
                    <p className="text-[13px] text-slate-500">Things a doctor may want to rule out (not a diagnosis):</p>
                    <div className="flex flex-wrap gap-1.5">
                      {result.possible_conditions.map((c, idx) => <span key={idx} className="px-2.5 py-1 rounded-md border border-slate-300 text-[13px]">{c}</span>)}
                    </div>
                  </div>
                )}
              </Panel>
            )}

            {(safeSteps.length > 0 || avoidSteps.length > 0) && (
              <div className="grid sm:grid-cols-2 gap-4">
                <Panel label="Do">
                  <ul className="space-y-2 text-[14px] text-slate-700 list-none p-0">
                    {safeSteps.map((x, idx) => <li key={idx} className={listItem}><Check className="w-4 h-4 text-purple-700 shrink-0 mt-0.5" aria-hidden="true" />{x}</li>)}
                  </ul>
                </Panel>
                <Panel label="Don’t">
                  <ul className="space-y-2 text-[14px] text-slate-700 list-none p-0">
                    {avoidSteps.map((x, idx) => <li key={idx} className={listItem}><X className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />{x}</li>)}
                  </ul>
                </Panel>
              </div>
            )}

            {result.medication_recommendations?.length > 0 && (
              <Panel label="Medicines you can buy without a prescription">
                <ul className="divide-y divide-[color:var(--line)] list-none p-0">
                  {result.medication_recommendations.map((med, idx) => (
                    <li key={idx} className="py-3 space-y-1 text-[14px]">
                      <p className="m-0"><b className="font-semibold">{med.name}</b>{med.brand_examples && <span className="text-slate-500"> · e.g. {med.brand_examples}</span>}</p>
                      {med.indication && <p className="text-slate-700">{med.indication}</p>}
                      {med.usage_guidance && <p className="text-slate-700">{med.usage_guidance}</p>}
                      {med.precautions && <p className="text-[#6B4E16]">{med.precautions}</p>}
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

            {result.suggested_doctors?.length > 0 && (
              <Panel label="Doctors you can book" action={<button type="button" onClick={() => navigate('/doctors')} className="text-[13px] font-semibold hover:text-rose-600 cursor-pointer">All doctors →</button>}>
                <ul className="divide-y divide-[color:var(--line)] list-none p-0">
                  {result.suggested_doctors.map((doc) => (
                    <li key={doc.id} className="py-3 flex items-center justify-between gap-3">
                      <span className="flex items-center gap-3 min-w-0">
                        <span className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center font-serif font-semibold shrink-0" aria-hidden="true">{(doc.user?.first_name || 'D')[0]}</span>
                        <span className="min-w-0 text-[14px]">
                          <b className="block font-semibold truncate">Dr. {doc.user?.first_name} {doc.user?.last_name}</b>
                          <span className="text-slate-500 text-[13px]">{doc.specialization_detail?.name || 'Doctor'} · {naira(doc.consultation_fee)}</span>
                        </span>
                      </span>
                      <button type="button" onClick={() => navigate(`/doctors?doctor=${doc.id}`)} className="bc-btn bc-btn-ink !py-2 !px-3.5 !text-[13px] shrink-0">Book</button>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[color:var(--line)] pt-5">
              <p className="text-[13px] text-slate-500 max-w-[60ch]">{result.disclaimer || 'Vigil gives guidance, not a diagnosis. If you are worried, see a doctor.'}</p>
              <button type="button" onClick={() => { setStep(1); setSelectedSymptoms([]); setAnswers({}); setResult(null) }} className="bc-btn bc-btn-line"><RefreshCw className="w-4 h-4" /> New check</button>
            </div>
          </div>
        )}
      </div>
    </Page>
  )
}
