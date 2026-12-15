import React from 'react'
import { Link } from 'react-router-dom'

// House footer: the Bright Capital signature, plain links, and the limits of the service stated once.
export default function Footer() {
  const year = new Date().getFullYear()
  return (
    <footer className="bg-slate-100 border-t border-[color:var(--line)] text-slate-700">
      <div className="bc-wrap py-12 grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <img src="/bright-capital.png" alt="" width="40" height="40" className="rounded-md" />
            <div>
              <b className="block font-serif text-[1.35rem] leading-none text-slate-900">Vigil</b>
              <span className="bc-label !text-[9.5px]">a Bright Capital company</span>
            </div>
          </div>
          <p className="text-[13.5px] leading-relaxed max-w-[46ch]">
            Vigil gives guidance, not a diagnosis. If you think it’s an emergency, call{' '}
            <a href="tel:112" className="font-semibold text-rose-600">112</a> or go to the nearest hospital emergency department.
          </p>
        </div>

        <nav aria-label="Care" className="space-y-3">
          <p className="bc-label">Care</p>
          <ul className="space-y-2 text-[14px] list-none p-0 m-0">
            <li><Link to="/ai-assessment" className="hover:text-rose-600">Symptom check</Link></li>
            <li><Link to="/doctors" className="hover:text-rose-600">Doctors</Link></li>
            <li><Link to="/appointments" className="hover:text-rose-600">Appointments</Link></li>
            <li><Link to="/emergency" className="text-rose-600 hover:underline">Emergency</Link></li>
          </ul>
        </nav>

        <nav aria-label="Account" className="space-y-3">
          <p className="bc-label">Account</p>
          <ul className="space-y-2 text-[14px] list-none p-0 m-0">
            <li><Link to="/login" className="hover:text-rose-600">Sign in</Link></li>
            <li><Link to="/register" className="hover:text-rose-600">Create an account</Link></li>
            <li><Link to="/register" className="hover:text-rose-600">Doctors: join with your MDCN number</Link></li>
            <li><Link to="/community" className="hover:text-rose-600">Community</Link></li>
          </ul>
        </nav>
      </div>
      <div className="bc-wrap pb-8">
        <hr className="bc-rule" />
        <div className="flex flex-col sm:flex-row justify-between gap-2 pt-5 text-[12.5px] text-slate-500">
          <span>© {year} Bright Capital. Privacy under Nigeria’s Data Protection Act 2023.</span>
          <span className="bc-label !text-[10px]">Care, watched over</span>
        </div>
      </div>
    </footer>
  )
}
