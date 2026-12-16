import { naira } from '../utils/money'
import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/useAuthStore'
import api from '../services/api'
import { Video, X } from 'lucide-react'
import { Page, PageHead, Empty, inputClass } from '../components/House'

export default function AppointmentsPage() {
  const [appointments, setAppointments] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeNoteModal, setActiveNoteModal] = useState(null) // appointment obj
  const [noteForm, setNoteForm] = useState({
    diagnosis: '',
    subjective: '',
    objective: '',
    assessment_plan: '',
    prescription: '',
  })
  const [submittingNote, setSubmittingNote] = useState(false)

  const { user } = useAuthStore()
  const navigate = useNavigate()

  useEffect(() => {
    fetchAppointments()
  }, [])

  const fetchAppointments = async () => {
    setLoading(true)
    try {
      const res = await api.get('/appointments/')
      setAppointments(res.data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const handleDoctorConfirm = async (appointmentId) => {
    try {
      await api.patch(`/appointments/${appointmentId}/`, { status: 'confirmed' })
      fetchAppointments()
    } catch (err) {
      alert('Failed to confirm appointment.')
    }
  }

  const handleSaveNotes = async (e) => {
    e.preventDefault()
    setSubmittingNote(true)
    try {
      await api.post(`/appointments/${activeNoteModal.id}/notes/`, noteForm)
      setActiveNoteModal(null)
      fetchAppointments()
    } catch (err) {
      alert('Failed to save consultation notes.')
    } finally {
      setSubmittingNote(false)
    }
  }

  const STATUS = {
    confirmed: ['Confirmed', 'bg-purple-50 text-purple-800 border-purple-200'],
    completed: ['Completed', 'bg-slate-100 text-slate-800 border-slate-300'],
    cancelled: ['Cancelled', 'bg-white text-slate-500 border-slate-300'],
    pending: ['Waiting for the doctor', 'bg-[#F6EBD6] text-[#6B4E16] border-[#B98E3E]'],
  }
  const getStatusBadge = (st) => {
    const [text, cls] = STATUS[st] || STATUS.pending
    return <span className={`inline-flex px-2.5 py-1 rounded-md border text-[12px] font-semibold ${cls}`}>{text}</span>
  }

  const isPatient = user?.role === 'patient'
  const isDoctor = user?.role === 'doctor'

  return (
    <Page>
      <PageHead label="Appointments" title={isDoctor ? 'Your consultations' : 'Your appointments'}
        lede={isDoctor ? 'Confirm requests, join video calls and write your notes.' : 'Your video appointments, and the notes your doctor shares afterwards.'}>
        {isPatient && <button onClick={() => navigate('/doctors')} className="bc-btn bc-btn-ink">Book an appointment <span className="a" aria-hidden="true">→</span></button>}
      </PageHead>

      {loading ? (
        <Empty>Loading appointments…</Empty>
      ) : appointments.length === 0 ? (
        <div className="bc-card"><Empty>No appointments yet.</Empty></div>
      ) : (
        <ul className="border-t border-[color:var(--line)] list-none p-0">
          {appointments.map((app) => (
            <li key={app.id} className="py-6 border-b border-[color:var(--line)] grid gap-4 md:grid-cols-[1fr_auto] md:items-center">
              <div className="space-y-2">
                <div className="flex items-center gap-3">{getStatusBadge(app.status)}<span className="bc-num !text-[11px]">{app.date} · {String(app.start_time).slice(0, 5)}–{String(app.end_time).slice(0, 5)}</span></div>
                <h2 className="bc-serif text-[1.5rem]">{isPatient ? `Dr. ${app.doctor_name}` : app.patient_name}</h2>
                <p className="text-[14px] text-slate-700 max-w-[70ch]"><span className="text-slate-500">About: </span>{app.reason}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isPatient && app.payment?.status === 'pending' && (
                  <span className="text-[13px] text-slate-600 border border-slate-300 rounded-md px-3 py-2">Fee {naira(app.payment.amount)} · online payment opens soon</span>
                )}
                {isDoctor && app.status === 'pending' && (
                  <button onClick={() => handleDoctorConfirm(app.id)} className="bc-btn bc-btn-ink !py-2.5 !text-[13.5px]">Confirm</button>
                )}
                {(app.status === 'confirmed' || app.status === 'completed') && (
                  <button onClick={() => navigate(`/room/${app.id}`)} className="bc-btn bc-btn-ink !py-2.5 !text-[13.5px]"><Video className="w-4 h-4" /> Join video</button>
                )}
                {isDoctor && (
                  <button onClick={() => { setActiveNoteModal(app); setNoteForm({
                      diagnosis: app.consultation_note?.diagnosis || '', subjective: app.consultation_note?.subjective || '',
                      objective: app.consultation_note?.objective || '', assessment_plan: app.consultation_note?.assessment_plan || '',
                      prescription: app.consultation_note?.prescription || '' }) }}
                    className="bc-btn bc-btn-line !py-2.5 !text-[13.5px]">{app.consultation_note ? 'Edit notes' : 'Write notes'}</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {activeNoteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="notes-title">
          <div className="bc-card max-w-lg w-full p-6 space-y-4 relative max-h-[90vh] overflow-y-auto">
            <button onClick={() => setActiveNoteModal(null)} aria-label="Close" className="absolute right-3 top-3 p-1.5 rounded-md text-slate-500 hover:text-slate-900"><X className="w-5 h-5" /></button>
            <div className="space-y-1">
              <p className="bc-label">Consultation notes</p>
              <h2 id="notes-title" className="bc-serif text-[1.6rem]">{activeNoteModal.patient_name}</h2>
              <p className="text-[13px] text-slate-500">The patient can read these notes after you save them.</p>
            </div>
            <form onSubmit={handleSaveNotes} className="space-y-3">
              <label className="block space-y-1">
                <span className="text-[13px] font-semibold">Diagnosis</span>
                <input type="text" required value={noteForm.diagnosis} onChange={(e) => setNoteForm({ ...noteForm, diagnosis: e.target.value })} placeholder="e.g. Acute upper respiratory infection" className={`${inputClass}`} />
              </label>
              <label className="block space-y-1">
                <span className="text-[13px] font-semibold">What the patient told you</span>
                <textarea rows={2} value={noteForm.subjective} onChange={(e) => setNoteForm({ ...noteForm, subjective: e.target.value })} className={`${inputClass} resize-none`} />
              </label>
              <label className="block space-y-1">
                <span className="text-[13px] font-semibold">What you observed (signs, vitals)</span>
                <textarea rows={2} value={noteForm.objective} onChange={(e) => setNoteForm({ ...noteForm, objective: e.target.value })} className={`${inputClass} resize-none`} />
              </label>
              <label className="block space-y-1">
                <span className="text-[13px] font-semibold">Assessment and plan</span>
                <textarea rows={2} value={noteForm.assessment_plan} onChange={(e) => setNoteForm({ ...noteForm, assessment_plan: e.target.value })} className={`${inputClass} resize-none`} />
              </label>
              <label className="block space-y-1">
                <span className="text-[13px] font-semibold">Prescription</span>
                <textarea rows={2} value={noteForm.prescription} onChange={(e) => setNoteForm({ ...noteForm, prescription: e.target.value })} placeholder="Medicine, dose and how to take it" className={`${inputClass} resize-none`} />
              </label>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setActiveNoteModal(null)} className="bc-btn bc-btn-line">Cancel</button>
                <button type="submit" disabled={submittingNote} className="bc-btn bc-btn-ink disabled:opacity-50">{submittingNote ? 'Saving…' : 'Save notes'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Page>
  )
}
