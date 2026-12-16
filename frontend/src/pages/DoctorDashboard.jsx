import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuthStore } from '../store/useAuthStore'
import api from '../services/api'
import { PhoneCall, Loader2 } from 'lucide-react'
import { Page, PageHead, Panel, PanelLink, Empty, inputClass } from '../components/House'

const DOC_TYPES = {
  licence: 'MDCN practising licence',
  degree: 'Medical degree (MBBS or MD)',
  id_card: 'Government ID or passport',
  other: 'Specialist certificate or fellowship',
}
const KIND = { cardiac: 'Chest pain', breathing: 'Trouble breathing', trauma: 'Injury or bleeding', general: 'Something else' }

export default function DoctorDashboard() {
  const { user } = useAuthStore()
  const [appointments, setAppointments] = useState([])
  const [emergencies, setEmergencies] = useState([])
  const [documents, setDocuments] = useState([])
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [savingDuty, setSavingDuty] = useState(false)

  const [uploading, setUploading] = useState(false)
  const [uploadSuccess, setUploadSuccess] = useState('')
  const [uploadError, setUploadError] = useState('')
  const [docFile, setDocFile] = useState(null)
  const [docForm, setDocForm] = useState({ document_type: 'licence', title: '' })

  useEffect(() => { fetchDoctorData() }, [])

  const fetchDoctorData = async () => {
    setLoading(true)
    const [appRes, emRes, docsRes, meRes] = await Promise.all([
      api.get('/appointments/').catch(() => ({ data: [] })),
      api.get('/emergency/').catch(() => ({ data: [] })),
      api.get('/auth/doctor/documents/').catch(() => ({ data: [] })),
      api.get('/auth/me/').catch(() => ({ data: {} })),
    ])
    setAppointments(appRes.data || [])
    setEmergencies(emRes.data || [])
    setDocuments(docsRes.data || [])
    setProfile(meRes.data?.profile || null)      // the API sends "profile" (it was read as "doctor_profile": never approved)
    setLoading(false)
  }

  const toggleDuty = async () => {
    setSavingDuty(true)
    try {
      const res = await api.patch('/auth/me/', { doctor_profile: { is_available_for_emergency: !profile?.is_available_for_emergency } })
      setProfile(res.data?.profile || profile)
    } finally {
      setSavingDuty(false)
    }
  }

  const resolve = async (id) => {
    try {
      const res = await api.post(`/emergency/${id}/resolve/`)
      setEmergencies((prev) => prev.map((e) => (e.id === id ? res.data : e)))
    } catch {
      window.alert('That didn’t save. Please try again.')
    }
  }

  const handleDocumentUpload = async (e) => {
    e.preventDefault()
    if (!docFile) { setUploadError('Please choose a file.'); return }
    const form = e.currentTarget
    setUploading(true)
    setUploadError('')
    setUploadSuccess('')
    try {
      const formData = new FormData()
      formData.append('document_type', docForm.document_type)
      formData.append('title', docForm.title || DOC_TYPES[docForm.document_type])
      formData.append('file', docFile)
      const res = await api.post('/auth/doctor/documents/', formData, { headers: { 'Content-Type': 'multipart/form-data' } })
      setDocuments((prev) => [res.data, ...prev])
      setDocForm({ document_type: 'licence', title: '' })
      setDocFile(null)
      form.reset()
      setUploadSuccess('Uploaded. Our team will check it before approving you.')
    } catch (err) {
      setUploadError(err.response?.data?.error || 'That upload didn’t go through. Please try again.')
    } finally {
      setUploading(false)
    }
  }

  const isApproved = profile?.is_approved ?? false
  const onDuty = profile?.is_available_for_emergency ?? false
  const openEmergencies = emergencies.filter((e) => e.status !== 'resolved')
  const upcoming = appointments.filter((a) => a.status === 'pending' || a.status === 'confirmed')

  return (
    <Page>
      <PageHead label={isApproved ? 'Doctor · approved' : 'Doctor · waiting for approval'} tone={isApproved ? 'jade' : 'seal'}
        title={`Good to see you, Dr. ${user?.last_name || user?.first_name || ''}.`}
        lede={isApproved ? 'Your consultations, emergency messages and documents, in one place.' : 'Patients can’t find you until we have checked your MDCN registration. Upload your documents below.'}>
        <Link to="/chat" className="bc-btn bc-btn-line">Messages</Link>
        <Link to="/community" className="bc-btn bc-btn-ink">Write a health guide</Link>
      </PageHead>

      {isApproved && (
        <section className={`bc-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${onDuty ? '!border-[#2F6B5A]' : ''}`}>
          <div className="space-y-1">
            <p className={`bc-label ${onDuty ? 'jade' : ''}`}>{onDuty ? 'On emergency duty' : 'Off emergency duty'}</p>
            <p className="text-[14.5px] text-slate-700 max-w-[60ch]">
              {onDuty
                ? 'Patients’ emergency messages can come to you, with a notification each time. Turn this off when you can’t answer.'
                : 'Emergency messages only go to doctors on duty. If nobody is, the patient is told to call 112.'}
            </p>
          </div>
          <button onClick={toggleDuty} disabled={savingDuty} aria-pressed={onDuty} className={`bc-btn shrink-0 ${onDuty ? 'bc-btn-line' : 'bc-btn-ink'} disabled:opacity-50`}>
            {savingDuty ? <Loader2 className="w-4 h-4 animate-spin" /> : onDuty ? 'Go off duty' : 'Go on duty'}
          </button>
        </section>
      )}

      {openEmergencies.length > 0 && (
        <Panel label="Emergency messages" title={`${openEmergencies.length} waiting`} className="!border-[#9E2B25]">
          <ul className="divide-y divide-[color:var(--line)] list-none p-0">
            {openEmergencies.map((em) => (
              <li key={em.id} className="py-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <div className="space-y-1">
                  <p className="font-semibold">{em.patient_name} · <span className="text-rose-600">{KIND[em.emergency_type] || em.emergency_type}</span></p>
                  <p className="text-[14px] text-slate-700">{em.location_address}</p>
                  {em.notes && <p className="text-[14px] text-slate-600">“{em.notes}”</p>}
                  <p className="bc-num !text-[11px]">{new Date(em.created_at).toLocaleString()}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {em.patient_phone
                    ? <a href={`tel:${em.patient_phone}`} className="bc-btn bc-btn-seal !py-2.5"><PhoneCall className="w-4 h-4" /> Call {em.patient_phone}</a>
                    : <span className="text-[13px] text-slate-500">No phone number given</span>}
                  <button onClick={() => resolve(em.id)} className="bc-btn bc-btn-line !py-2.5 !text-[13.5px]">Mark handled</button>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid gap-6 lg:grid-cols-2 items-start">
        <Panel label="Consultations" title={`${upcoming.length} coming up`} action={<PanelLink to="/appointments">All</PanelLink>}>
          {loading ? <Empty>Loading…</Empty> : upcoming.length === 0 ? <Empty>No consultations booked yet.</Empty> : (
            <ul className="divide-y divide-[color:var(--line)] list-none p-0">
              {upcoming.slice(0, 6).map((app) => (
                <li key={app.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{app.patient_name}</p>
                    <p className="text-[13px] text-slate-500 truncate">{app.date} · {String(app.start_time).slice(0, 5)} · {app.reason}</p>
                  </div>
                  <span className={`text-[12px] font-semibold shrink-0 ${app.status === 'pending' ? 'text-[#8A6420]' : 'text-purple-700'}`}>{app.status === 'pending' ? 'To confirm' : 'Confirmed'}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel label="Your documents" title={isApproved ? 'Checked and approved' : 'For our checks'}>
          {uploadSuccess && <p role="status" className="text-[14px] bg-purple-50 border border-purple-200 text-purple-900 rounded-md px-3 py-2">{uploadSuccess}</p>}
          {uploadError && <p role="alert" className="text-[14px] bg-rose-50 border border-rose-200 text-rose-800 rounded-md px-3 py-2">{uploadError}</p>}
          <form onSubmit={handleDocumentUpload} className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-[13px] font-semibold">Type</span>
                <select value={docForm.document_type} onChange={(e) => setDocForm({ ...docForm, document_type: e.target.value })} className={inputClass}>
                  {Object.entries(DOC_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[13px] font-semibold">Name <span className="font-normal text-slate-500">(optional)</span></span>
                <input type="text" value={docForm.title} onChange={(e) => setDocForm({ ...docForm, title: e.target.value })} placeholder="e.g. MDCN licence 2027" className={inputClass} />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-[13px] font-semibold">File (PDF or photo)</span>
              <input type="file" accept=".pdf,image/*" onChange={(e) => setDocFile(e.target.files[0])} className={`${inputClass} file:mr-3 file:px-3 file:py-1 file:rounded file:border-0 file:bg-slate-100 file:text-[13px]`} />
            </label>
            <button type="submit" disabled={uploading} className="bc-btn bc-btn-ink disabled:opacity-50">
              {uploading ? <><Loader2 className="w-4 h-4 animate-spin" /> Uploading…</> : 'Upload'}
            </button>
          </form>
          {documents.length > 0 && (
            <ul className="divide-y divide-[color:var(--line)] list-none p-0 border-t border-[color:var(--line)]">
              {documents.map((doc) => (
                <li key={doc.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{doc.title}</p>
                    <p className="text-[13px] text-slate-500">{DOC_TYPES[doc.document_type] || doc.document_type} · {new Date(doc.uploaded_at).toLocaleDateString()}</p>
                  </div>
                  {doc.file_url && <a href={doc.file_url} target="_blank" rel="noreferrer" className="text-[13.5px] font-semibold underline underline-offset-4 shrink-0">Open</a>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </Page>
  )
}
