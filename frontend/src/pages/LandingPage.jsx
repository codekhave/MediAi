import React from 'react'
import { Link } from 'react-router-dom'

// The front door, in the Bright Capital house style: parchment, ink, a seal-red accent and three "halls".
// Every claim here is something Vigil really does today.
const HALLS = [
  {
    n: '01', title: 'Check your symptoms', to: '/ai-assessment', cta: 'Start a check',
    body: 'Tell Vigil how you feel. It tells you how urgent it is, in plain words: home care, see a doctor, or go to A&E now.',
    note: 'Fixed safety rules check every answer. One warning sign, such as chest pain, is enough to send you to A&E.',
  },
  {
    n: '02', title: 'See a checked doctor', to: '/doctors', cta: 'Find a doctor',
    body: 'Every doctor registers with their MDCN number, and we approve them before they appear here.',
    note: 'Doctors see only their own patients.',
  },
  {
    n: '03', title: 'Talk by video', to: '/appointments', cta: 'Your appointments',
    body: 'Meet your doctor by video at your booked time, from your phone’s browser. There is no app to install.',
    note: 'Your files open only through private links that expire.',
  },
]

const PROMISES = [
  ['Not a diagnosis', 'Vigil tells you how urgent your symptoms are. Only a doctor can tell you what is wrong.'],
  ['No doses, ever', 'Vigil never prints a medicine dose. A pharmacist or doctor gives the dose that’s right for you.'],
  ['One account', 'Sign in with your Bright ID, the one Bright Capital account, or with your email.'],
  ['Your privacy', 'Your files open only through private links that expire. Chats are open only to you, your doctor and Vigil staff.'],
]

export default function LandingPage() {
  return (
    <div className="bg-slate-50 text-slate-900">
      {/* Hero */}
      <section className="bc-wrap pt-14 sm:pt-20">
        <p className="bc-label seal">Vigil · health, by Bright Capital</p>
        <div className="grid lg:grid-cols-[1.15fr_.85fr] gap-10 lg:gap-20 items-end mt-6">
          <div className="space-y-6">
            <h1 className="bc-serif text-[clamp(2.7rem,5.6vw,4.6rem)]">
              Care, <em className="italic font-medium text-rose-600">watched over</em>.
            </h1>
            <p className="text-[1.1rem] leading-relaxed text-slate-700 max-w-[54ch]">
              Find out how urgent your symptoms are, then see a doctor we have checked, by video, from home.
              Built in Nigeria, for Nigeria.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link to="/ai-assessment" className="bc-btn bc-btn-ink">Check my symptoms <span className="a" aria-hidden="true">→</span></Link>
              <Link to="/doctors" className="bc-btn bc-btn-line">Find a doctor</Link>
            </div>
          </div>

          <aside className="bc-card p-6 sm:p-7 space-y-3" style={{ borderColor: 'rgba(158,43,37,.4)' }}>
            <p className="bc-label seal">In danger right now?</p>
            <p className="bc-serif text-[1.9rem]">Call 112</p>
            <p className="text-[14.5px] text-slate-700">
              Chest pain, trouble breathing, heavy bleeding, a seizure, or thoughts of ending your life: don’t wait for
              an app. Call 112, or go to the nearest hospital emergency department.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <a href="tel:112" className="bc-btn bc-btn-seal">Call 112</a>
              <Link to="/emergency" className="bc-btn bc-btn-line">What to do while you wait</Link>
            </div>
          </aside>
        </div>
      </section>

      {/* The three halls */}
      <section className="bc-wrap mt-16 sm:mt-24">
        <hr className="bc-rule" />
        <div className="grid md:grid-cols-3">
          {HALLS.map((h) => (
            <article key={h.n} className="bc-hall">
              <span className="bc-num">{h.n}</span>
              <h2 className="bc-serif text-[1.7rem]">{h.title}</h2>
              <p className="text-[15px] leading-relaxed text-slate-700">{h.body}</p>
              <p className="text-[13.5px] leading-relaxed text-slate-500">{h.note}</p>
              <Link to={h.to} className="text-[14px] font-semibold text-slate-900 hover:text-rose-600 mt-1">{h.cta} →</Link>
            </article>
          ))}
        </div>
        <hr className="bc-rule" />
      </section>

      {/* Plain promises */}
      <section className="bc-wrap py-16 sm:py-24 grid lg:grid-cols-[.8fr_1.2fr] gap-10">
        <div className="space-y-3">
          <p className="bc-label">How we keep it honest</p>
          <h2 className="bc-serif text-[clamp(1.9rem,3vw,2.6rem)]">Guidance you can trust, with its limits stated plainly.</h2>
        </div>
        <dl className="grid sm:grid-cols-2 gap-x-10 gap-y-8 m-0">
          {PROMISES.map(([t, d]) => (
            <div key={t} className="border-t border-[color:var(--line)] pt-4 space-y-1.5">
              <dt className="font-semibold text-[15px]">{t}</dt>
              <dd className="text-[14.5px] text-slate-700 leading-relaxed m-0">{d}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Closing band in the house night */}
      <section className="bg-indigo-900 text-slate-50">
        <div className="bc-wrap py-14 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <p className="bc-label" style={{ color: 'var(--lamp)' }}>Start in two minutes</p>
            <p className="bc-serif text-[clamp(1.8rem,3vw,2.4rem)]">Something not right? Check it now.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/ai-assessment" className="bc-btn bg-slate-50 text-slate-900 hover:bg-white">Check my symptoms <span className="a" aria-hidden="true">→</span></Link>
            <Link to="/register" className="bc-btn border border-white/30 text-slate-50 hover:border-white">Create an account</Link>
          </div>
        </div>
      </section>
    </div>
  )
}
