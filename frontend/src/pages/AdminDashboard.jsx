import { naira } from '../utils/money'
import React, { useState, useEffect } from 'react'
import api from '../services/api'
import { X, Loader2 } from 'lucide-react'
import { Page, PageHead, Panel, Empty } from '../components/House'

const DOC_TYPES = { licence: 'MDCN licence', degree: 'Medical degree', id_card: 'Government ID', other: 'Specialist certificate' }

function Figure({ n, label }) {
  return (
    <div className="border-t border-[color:var(--line)] pt-3">
      <div className="bc-serif text-[2.4rem] leading-none">{n}</div>
      <div className="text-[13px] text-slate-500 mt-1">{label}</div>
    </div>
  )
}

export default function AdminDashboard() {
  const [doctors, setDoctors] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [reviewing, setReviewing] = useState(null)
  const [doctorDocs, setDoctorDocs] = useState([])
  const [loadingDocs, setLoadingDocs] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { fetchAdminData() }, [])

  const fetchAdminData = async () => {
    setLoading(true)
    try {
      const [docRes, userRes] = await Promise.all([api.get('/auth/admin/doctors/'), api.get('/auth/admin/users/')])
      setDoctors(docRes.data)
      setUsers(userRes.data)
    } catch {
      setError('Could not load the admin lists. Please refresh.')
    } finally {
      setLoading(false)
    }
  }

  const setApproval = async (doc, approve) => {
    const name = `Dr. ${doc.user?.first_name} ${doc.user?.last_name}`
    const ask = approve
      ? `Approve ${name}? Only do this after checking MDCN number ${doc.licence_number} on the MDCN register and the documents. Patients will then be able to book them.`
      : `Remove approval for ${name}? Patients will no longer be able to find or book them.`
    if (!window.confirm(ask)) return
    try {
      await api.patch(`/auth/doctors/${doc.id}/verify/`, { is_approved: approve })
      fetchAdminData()
      if (reviewing?.id === doc.id) setReviewing({ ...reviewing, is_approved: approve })
    } catch {
      setError('That change didn’t save. Please try again.')
    }
  }

  const openReview = async (doc) => {
    setReviewing(doc)
    setLoadingDocs(true)
    setDoctorDocs([])
    try {
      const res = await api.get(`/auth/doctor/documents/?doctor_id=${doc.id}`)
      setDoctorDocs(res.data)
    } finally {
      setLoadingDocs(false)
    }
  }

  const pending = doctors.filter((d) => !d.is_approved)
  const approved = doctors.filter((d) => d.is_approved)

  const DoctorRow = ({ doc }) => (
    <li className="py-4 grid gap-3 lg:grid-cols-[1fr_auto] lg:items-center">
      <div className="space-y-1 min-w-0">
        <p className="font-semibold">Dr. {doc.user?.first_name} {doc.user?.last_name} <span className="bc-num !text-[11px] ml-2">MDCN {doc.licence_number}</span></p>
        <p className="text-[13px] text-slate-500">
          {doc.specialization_detail?.name || 'General practice'} · {doc.years_of_experience} yrs · {doc.hospital_affiliation || 'Independent'} · {naira(doc.consultation_fee)}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => openReview(doc)} className="bc-btn bc-btn-line !py-2 !text-[13.5px]">Documents</button>
        {doc.is_approved
          ? <button onClick={() => setApproval(doc, false)} className="bc-btn bc-btn-line !py-2 !text-[13.5px] !text-[#9E2B25]">Remove approval</button>
          : <button onClick={() => setApproval(doc, true)} className="bc-btn bc-btn-ink !py-2 !text-[13.5px]">Approve</button>}
      </div>
    </li>
  )

  return (
    <Page>
      <PageHead label="Staff" title="Checks and people."
        lede="Approve a doctor only after checking their MDCN number on the MDCN register and their documents. Every approval is yours to stand behind." />

      {error && <p role="alert" className="text-[14px] bg-rose-50 border border-rose-200 text-rose-800 rounded-md px-3 py-2">{error}</p>}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
        <Figure n={pending.length} label="Doctors waiting for checks" />
        <Figure n={approved.length} label="Doctors approved" />
        <Figure n={users.filter((u) => u.role === 'patient').length} label="Patients" />
        <Figure n={users.length} label="Accounts in all" />
      </div>

      <Panel label="Waiting for checks" title={pending.length ? `${pending.length} doctor${pending.length === 1 ? '' : 's'}` : 'Nobody waiting'}>
        {loading ? <Empty>Loading…</Empty> : pending.length === 0 ? <Empty>Every registered doctor has been checked.</Empty> : (
          <ul className="divide-y divide-[color:var(--line)] list-none p-0">{pending.map((d) => <DoctorRow key={d.id} doc={d} />)}</ul>
        )}
      </Panel>

      <Panel label="Approved doctors" title={`${approved.length}`}>
        {approved.length === 0 ? <Empty>No approved doctors yet.</Empty> : (
          <ul className="divide-y divide-[color:var(--line)] list-none p-0">{approved.map((d) => <DoctorRow key={d.id} doc={d} />)}</ul>
        )}
      </Panel>

      <Panel label="Accounts" title={`${users.length} people`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[14px]">
            <thead className="text-[12px] text-slate-500 border-b border-[color:var(--line)]">
              <tr><th className="py-2 pr-4 font-semibold">Name</th><th className="py-2 pr-4 font-semibold">Email</th><th className="py-2 pr-4 font-semibold">Role</th><th className="py-2 pr-4 font-semibold">Email checked</th><th className="py-2 font-semibold">Joined</th></tr>
            </thead>
            <tbody className="divide-y divide-[color:var(--line)]">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-4 font-semibold">{u.first_name} {u.last_name}</td>
                  <td className="py-2.5 pr-4 font-mono text-[12.5px] text-slate-600">{u.email}</td>
                  <td className="py-2.5 pr-4 capitalize">{u.role}</td>
                  <td className="py-2.5 pr-4">{u.is_email_verified ? 'Yes' : <span className="text-slate-500">Not yet</span>}</td>
                  <td className="py-2.5 text-slate-500">{new Date(u.created_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {reviewing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="review-title">
          <div className="bc-card max-w-xl w-full p-6 space-y-5 relative max-h-[90vh] overflow-y-auto">
            <button onClick={() => setReviewing(null)} aria-label="Close" className="absolute right-3 top-3 p-1.5 rounded-md text-slate-500 hover:text-slate-900"><X className="w-5 h-5" /></button>
            <div className="space-y-1">
              <p className="bc-label">Documents</p>
              <h2 id="review-title" className="bc-serif text-[1.7rem]">Dr. {reviewing.user?.first_name} {reviewing.user?.last_name}</h2>
              <p className="bc-num !text-[11px]">MDCN {reviewing.licence_number} · {reviewing.specialization_detail?.name || 'General practice'}</p>
            </div>
            {loadingDocs ? <Empty><Loader2 className="w-4 h-4 animate-spin inline" /> Loading…</Empty>
              : doctorDocs.length === 0 ? <Empty>No documents uploaded yet. Don’t approve without them.</Empty> : (
              <ul className="divide-y divide-[color:var(--line)] list-none p-0 border-y border-[color:var(--line)]">
                {doctorDocs.map((d) => (
                  <li key={d.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{d.title}</p>
                      <p className="text-[13px] text-slate-500">{DOC_TYPES[d.document_type] || d.document_type} · {new Date(d.uploaded_at).toLocaleDateString()}</p>
                    </div>
                    <a href={d.file_url} target="_blank" rel="noreferrer" className="text-[13.5px] font-semibold underline underline-offset-4 shrink-0">Open</a>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex justify-between gap-2">
              <button onClick={() => setReviewing(null)} className="bc-btn bc-btn-line">Close</button>
              {reviewing.is_approved
                ? <button onClick={() => setApproval(reviewing, false)} className="bc-btn bc-btn-line !text-[#9E2B25]">Remove approval</button>
                : <button onClick={() => setApproval(reviewing, true)} disabled={doctorDocs.length === 0} className="bc-btn bc-btn-ink disabled:opacity-40">Approve</button>}
            </div>
          </div>
        </div>
      )}
    </Page>
  )
}
