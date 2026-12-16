import { naira } from '../utils/money'
import React, { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../services/api'
import { Search, X } from 'lucide-react'
import { Page, PageHead, Empty, inputClass } from '../components/House'

export default function DoctorDiscoveryPage() {
  const [searchParams] = useSearchParams()
  const preselectedDoctorId = searchParams.get('doctor')

  const [doctors, setDoctors] = useState([])
  const [specializations, setSpecializations] = useState([])
  const [search, setSearch] = useState('')
  const [selectedSpec, setSelectedSpec] = useState('')
  const [loading, setLoading] = useState(true)

  // Booking Modal State
  const [bookingDoctor, setBookingDoctor] = useState(null)
  const [bookingData, setBookingData] = useState({
    date: new Date(Date.now() + 86400000).toISOString().split('T')[0], // tomorrow
    start_time: '10:00:00',
    end_time: '10:30:00',
    reason: '',
    appointment_type: 'video'
  })
  const [bookingSuccess, setBookingSuccess] = useState('')
  const [bookingError, setBookingError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    fetchSpecializations()
    fetchDoctors()
  }, [search, selectedSpec])

  const fetchSpecializations = async () => {
    try {
      const res = await api.get('/auth/specializations/')
      setSpecializations(res.data)
    } catch (err) {
      console.error(err)
    }
  }

  const fetchDoctors = async () => {
    setLoading(true)
    try {
      let url = `/auth/doctors/?search=${search}`
      if (selectedSpec) url += `&specialization=${selectedSpec}`
      const res = await api.get(url)
      setDoctors(res.data)

      // Auto open booking modal if preselected doctor query param is provided
      if (preselectedDoctorId && !bookingDoctor) {
        const found = res.data.find(d => String(d.id) === String(preselectedDoctorId))
        if (found) {
          setBookingDoctor(found)
        }
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }


  const handleBookAppointment = async (e) => {
    e.preventDefault()
    setBookingError('')
    setBookingSuccess('')
    setSubmitting(true)

    try {
      await api.post('/appointments/', {
        doctor: bookingDoctor.id,
        date: bookingData.date,
        start_time: bookingData.start_time,
        end_time: bookingData.end_time,
        reason: bookingData.reason || 'General Telehealth Consultation',
        appointment_type: bookingData.appointment_type,
      })
      setBookingSuccess('Requested. The doctor will confirm it; you’ll see it under Appointments.')
      setTimeout(() => {
        setBookingDoctor(null)
        setBookingSuccess('')
      }, 2000)
    } catch (err) {
      setBookingError(err.response?.data?.date?.[0] || err.response?.data?.doctor?.[0] || 'That booking didn’t go through. Please pick a future date and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const chip = (on) => `px-3 py-1.5 rounded-md border text-[13px] cursor-pointer ${on ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-300 text-slate-700 hover:border-slate-900'}`

  return (
    <Page>
      <PageHead label="Doctors" title="See a doctor we have checked."
        lede="Every doctor here registered with their MDCN number, and we approved them before they could appear." />

      <div className="space-y-4">
        <label className="relative block max-w-xl">
          <span className="sr-only">Search doctors</span>
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-3.5" aria-hidden="true" />
          <input type="text" placeholder="Name, speciality or hospital" value={search} onChange={(e) => setSearch(e.target.value)} className={`${inputClass} pl-9`} />
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Speciality">
          <button onClick={() => setSelectedSpec('')} aria-pressed={selectedSpec === ''} className={chip(selectedSpec === '')}>All</button>
          {specializations.map((spec) => (
            <button key={spec.id} onClick={() => setSelectedSpec(spec.id)} aria-pressed={selectedSpec === spec.id} className={chip(selectedSpec === spec.id)}>{spec.name}</button>
          ))}
        </div>
      </div>

      {loading ? (
        <Empty>Loading doctors…</Empty>
      ) : doctors.length === 0 ? (
        <div className="bc-card"><Empty>No approved doctors match that yet. We list a doctor only after checking their MDCN registration.</Empty></div>
      ) : (
        <div className="grid gap-0 md:grid-cols-2 lg:grid-cols-3 border-t border-[color:var(--line)]">
          {doctors.map((doc) => (
            <article key={doc.id} className="bc-hall !border-b border-[color:var(--line)] flex flex-col">
              <div className="flex items-center gap-3">
                {doc.user?.avatar
                  ? <img src={doc.user.avatar} alt="" className="w-12 h-12 rounded-full object-cover border border-slate-300" />
                  : <span className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center font-serif text-[1.3rem] font-semibold" aria-hidden="true">{(doc.user?.first_name || 'D')[0]}</span>}
                <div>
                  <h2 className="bc-serif text-[1.4rem]">Dr. {doc.user?.first_name} {doc.user?.last_name}</h2>
                  <p className="bc-label !text-[10px]">{doc.specialization_detail?.name || 'General practice'}</p>
                </div>
              </div>
              <p className="text-[14px] text-slate-700 leading-relaxed line-clamp-3">{doc.bio || `${doc.years_of_experience} years in practice.`}</p>
              <p className="text-[13px] text-slate-500">
                {doc.hospital_affiliation || 'Independent practice'} · {doc.total_reviews > 0 ? `${Number(doc.rating).toFixed(1)} from ${doc.total_reviews} reviews` : 'No reviews yet'}
              </p>
              <div className="flex items-center justify-between gap-3 pt-2 mt-auto">
                <span className="text-[15px] font-semibold">{naira(doc.consultation_fee)}</span>
                <button onClick={() => setBookingDoctor(doc)} className="bc-btn bc-btn-ink !py-2.5 !px-4 !text-[13.5px]">Book</button>
              </div>
            </article>
          ))}
        </div>
      )}

      {bookingDoctor && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="book-title">
          <div className="bc-card max-w-md w-full p-6 space-y-5 relative">
            <button onClick={() => setBookingDoctor(null)} aria-label="Close" className="absolute right-3 top-3 p-1.5 rounded-md text-slate-500 hover:text-slate-900"><X className="w-5 h-5" /></button>
            <div className="space-y-1">
              <p className="bc-label">Book an appointment</p>
              <h2 id="book-title" className="bc-serif text-[1.6rem]">Dr. {bookingDoctor.user?.first_name} {bookingDoctor.user?.last_name}</h2>
              <p className="text-[13px] text-slate-500">{bookingDoctor.specialization_detail?.name}</p>
            </div>
            {bookingSuccess && <p role="status" className="text-[14px] bg-purple-50 border border-purple-200 text-purple-900 rounded-md px-3 py-2">{bookingSuccess}</p>}
            {bookingError && <p role="alert" className="text-[14px] bg-rose-50 border border-rose-200 text-rose-800 rounded-md px-3 py-2">{bookingError}</p>}
            <form onSubmit={handleBookAppointment} className="space-y-4">
              <label className="block space-y-1">
                <span className="text-[13px] font-semibold">Day</span>
                <input type="date" required value={bookingData.date} onChange={(e) => setBookingData({ ...bookingData, date: e.target.value })} className={inputClass} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[13px] font-semibold">From</span>
                  <input type="time" required value={bookingData.start_time} onChange={(e) => setBookingData({ ...bookingData, start_time: e.target.value })} className={inputClass} />
                </label>
                <label className="block space-y-1">
                  <span className="text-[13px] font-semibold">To</span>
                  <input type="time" required value={bookingData.end_time} onChange={(e) => setBookingData({ ...bookingData, end_time: e.target.value })} className={inputClass} />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-[13px] font-semibold">What is it about?</span>
                <textarea rows={2} required value={bookingData.reason} onChange={(e) => setBookingData({ ...bookingData, reason: e.target.value })} placeholder="A sentence is enough" className={`${inputClass} resize-none`} />
              </label>
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-[color:var(--line)]">
                <span className="text-[13px] text-slate-500">Fee <b className="block text-[16px] text-slate-900">{naira(bookingDoctor.consultation_fee)}</b></span>
                <button type="submit" disabled={submitting} className="bc-btn bc-btn-ink disabled:opacity-50">{submitting ? 'Sending…' : 'Request appointment'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Page>
  )
}
