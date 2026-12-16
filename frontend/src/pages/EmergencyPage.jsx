import React, { useState } from 'react'
import api from '../services/api'
import { PhoneCall, Loader2 } from 'lucide-react'
import { Page, PageHead, Panel, inputClass } from '../components/House'

// Emergency: 112 first, always. The message to a Vigil doctor is offered second and is never called a dispatch:
// it reaches only a doctor who has said they're on emergency duty, and the page says plainly when nobody is.
// First-aid steps are DRAFT, for the reviewing doctor to sign off with the triage rules.
const WHILE_YOU_WAIT = [
  ['Call 112', 'Say where you are, with a landmark, and what happened. Stay on the line: they can guide you.'],
  ['Make it easy to find you', 'Unlock the door, turn on a light, and send someone to meet the ambulance.'],
  ['Not breathing?', 'If you have been trained, start CPR. The 112 operator can talk you through it.'],
  ['Heavy bleeding', 'Press firmly on the wound with a clean cloth, and keep pressing.'],
  ['A seizure', 'Move hard objects away. Put nothing in their mouth. Afterwards, turn them on their side.'],
  ['Don’t', 'Don’t give food or drink. Don’t give medicine that wasn’t prescribed. Don’t leave them alone.'],
]

const KINDS = [
  { id: 'cardiac', title: 'Chest pain' },
  { id: 'breathing', title: 'Trouble breathing' },
  { id: 'trauma', title: 'Injury or bleeding' },
  { id: 'general', title: 'Something else' },
]

export default function EmergencyPage() {
  const [emergencyType, setEmergencyType] = useState('cardiac')
  const [address, setAddress] = useState('')
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(null)
  const [error, setError] = useState('')

  const send = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const res = await api.post('/emergency/', { emergency_type: emergencyType, location_address: address, notes })
      setSent(res.data)
    } catch {
      setError('Your message could not be sent. Please call 112 now.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Page>
      <PageHead label="Emergency" title="In danger? Call 112 now." tone="seal"
        lede="112 is Nigeria’s free emergency number, from any phone. Vigil is not an ambulance service.">
        <a href="tel:112" className="bc-btn bc-btn-seal !text-[16px] !px-7 !py-4"><PhoneCall className="w-5 h-5" /> Call 112</a>
      </PageHead>

      <div className="grid gap-10 lg:grid-cols-[1.1fr_.9fr] items-start">
        <section className="space-y-4">
          <h2 className="bc-serif text-[1.8rem]">While you wait</h2>
          <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-5">
            {WHILE_YOU_WAIT.map(([t, d]) => (
              <div key={t} className="border-t border-[color:var(--line)] pt-3 space-y-1">
                <dt className={`font-semibold text-[15px] ${t === 'Don’t' ? 'text-rose-600' : ''}`}>{t}</dt>
                <dd className="text-[14.5px] text-slate-700 leading-relaxed">{d}</dd>
              </div>
            ))}
          </dl>
        </section>

        <Panel label="Also tell a Vigil doctor" title={sent ? 'Message sent' : 'Send a message'}>
          {error && <p role="alert" className="text-[14px] text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-3 py-2">{error}</p>}
          {!sent ? (
            <form onSubmit={send} className="space-y-4">
              <p className="text-[13.5px] text-slate-600">
                This goes to a Vigil doctor who is on emergency duty, if one is. It does not send an ambulance.
              </p>
              <fieldset className="grid grid-cols-2 gap-2">
                <legend className="text-[13px] font-semibold mb-2">What is happening?</legend>
                {KINDS.map((k) => (
                  <button key={k.id} type="button" aria-pressed={emergencyType === k.id} onClick={() => setEmergencyType(k.id)}
                    className={`px-3 py-2.5 rounded-md border text-[14px] text-left cursor-pointer ${emergencyType === k.id ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-300 hover:border-slate-900'}`}>
                    {k.title}
                  </button>
                ))}
              </fieldset>
              <label className="block space-y-1">
                <span className="text-[13px] font-semibold">Where are you?</span>
                <input type="text" required value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, area and a landmark" className={inputClass} />
              </label>
              <label className="block space-y-1">
                <span className="text-[13px] font-semibold">Anything the doctor should know? <span className="font-normal text-slate-500">(optional)</span></span>
                <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Awake or not, allergies, medicines, when it started" className={`${inputClass} resize-none`} />
              </label>
              <button type="submit" disabled={loading} className="bc-btn bc-btn-ink w-full justify-center disabled:opacity-50">
                {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending…</> : 'Send to a Vigil doctor'}
              </button>
            </form>
          ) : sent.assigned_doctor ? (
            <div className="space-y-3 text-[14.5px]">
              <p>Dr. {sent.assigned_doctor_name}, on emergency duty, has been sent your message and will see it on their Vigil dashboard.</p>
              <p className="font-semibold text-rose-600">If you have not already, call 112 now. Don’t wait for a reply.</p>
              <a href="tel:112" className="bc-btn bc-btn-seal"><PhoneCall className="w-4 h-4" /> Call 112</a>
            </div>
          ) : (
            <div className="space-y-3 text-[14.5px]">
              <p>No Vigil doctor is on emergency duty right now. Your message is saved, but <b>nobody has been alerted</b>.</p>
              <p className="font-semibold text-rose-600">Call 112 now, or go to the nearest hospital emergency department.</p>
              <a href="tel:112" className="bc-btn bc-btn-seal"><PhoneCall className="w-4 h-4" /> Call 112</a>
            </div>
          )}
        </Panel>
      </div>
    </Page>
  )
}
