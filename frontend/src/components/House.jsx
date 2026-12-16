import React from 'react'
import { Link } from 'react-router-dom'

// Bright Capital house building blocks, shared by every signed-in page so they all read as one family:
// a page head (mono label, serif title, plain lede, actions) and a panel (hairline card with a mono label).

export function Page({ children, wide = false }) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20">
      <div className={`bc-wrap ${wide ? '' : 'max-w-[1200px]'} space-y-10`}>{children}</div>
    </div>
  )
}

export function PageHead({ label, title, lede, children, tone = 'seal' }) {
  return (
    <header className="pt-10 sm:pt-14 pb-6 border-b border-[color:var(--line)] flex flex-col lg:flex-row lg:items-end justify-between gap-6">
      <div className="space-y-3 max-w-[70ch]">
        {label && <p className={`bc-label ${tone}`}>{label}</p>}
        <h1 className="bc-serif text-[clamp(2.1rem,4vw,3.2rem)]">{title}</h1>
        {lede && <p className="text-[15.5px] leading-relaxed text-slate-700">{lede}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-3 shrink-0">{children}</div>}
    </header>
  )
}

export function Panel({ label, title, action, children, className = '' }) {
  return (
    <section className={`bc-card p-5 sm:p-6 space-y-4 ${className}`}>
      {(label || title || action) && (
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-[color:var(--line)]">
          <div className="space-y-1">
            {label && <p className="bc-label">{label}</p>}
            {title && <h2 className="bc-serif text-[1.45rem]">{title}</h2>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function PanelLink({ to, children }) {
  return <Link to={to} className="text-[13px] font-semibold text-slate-900 hover:text-rose-600 whitespace-nowrap">{children} →</Link>
}

export function Empty({ children }) {
  return <p className="py-6 text-center text-[13.5px] text-slate-500">{children}</p>
}

// One level ladder for the whole app, in the house colours: seal for emergency, lamp for urgent, ink, jade.
const LEVELS = {
  EMERGENCY: ['Emergency', 'bg-rose-600 text-white border-rose-600'],
  URGENT: ['Urgent', 'bg-[#F6EBD6] text-[#6B4E16] border-[#B98E3E]'],
  ROUTINE: ['See a doctor', 'bg-slate-100 text-slate-800 border-slate-300'],
  SELF_CARE: ['Home care', 'bg-purple-50 text-purple-800 border-purple-200'],
}
const LEGACY = { red: 'EMERGENCY', yellow: 'URGENT', green: 'SELF_CARE' }

export function LevelBadge({ severity, className = '' }) {
  const key = LEGACY[severity] || (severity || 'ROUTINE').toUpperCase()
  const [text, cls] = LEVELS[key] || LEVELS.ROUTINE
  return <span className={`inline-flex items-center px-2.5 py-1 rounded-md border text-[11.5px] font-semibold ${cls} ${className}`}>{text}</span>
}

export const inputClass =
  'w-full px-3 py-2.5 bg-white border border-slate-300 rounded-md text-[14px] focus:outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900'
