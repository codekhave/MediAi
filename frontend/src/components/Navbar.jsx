import React from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/useAuthStore'
import { Activity, LogOut } from 'lucide-react'

// The Bright Capital house bar: paper, a hairline, the serif wordmark and a mono "by Bright Capital".
const LINKS = {
  patient: [['/ai-assessment', 'Symptom check'], ['/doctors', 'Doctors'], ['/appointments', 'Appointments'], ['/chat', 'Messages'], ['/community', 'Community']],
  doctor: [['/doctor-dashboard', 'Dashboard'], ['/appointments', 'Consultations'], ['/chat', 'Messages'], ['/community', 'Community']],
  admin: [['/admin-dashboard', 'Overview'], ['/doctors', 'Doctor checks'], ['/community', 'Community']],
  guest: [['/ai-assessment', 'Symptom check'], ['/doctors', 'Doctors'], ['/community', 'Community']],
}

const linkClass = ({ isActive }) =>
  `text-[14px] py-1 border-b whitespace-nowrap transition-colors ${isActive ? 'text-slate-900 border-rose-600' : 'text-slate-700 border-transparent hover:text-rose-600'}`

export default function Navbar() {
  const { user, logout } = useAuthStore()
  const navigate = useNavigate()
  const links = LINKS[user?.role] || LINKS.guest

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <header className="sticky top-0 z-50 bg-slate-50 border-b border-[color:var(--line)]">
      <div className="bc-wrap h-16 flex items-center justify-between gap-6">
        <Link to="/" className="flex items-center gap-3 no-underline" aria-label="Vigil home">
          <span className="w-9 h-9 rounded-md border border-slate-900 flex items-center justify-center text-slate-900">
            <Activity className="w-5 h-5" aria-hidden="true" />
          </span>
          <span>
            <b className="block font-serif text-[1.55rem] leading-none font-semibold text-slate-900">Vigil</b>
            <small className="bc-label block mt-1 !text-[9.5px] whitespace-nowrap">by Bright Capital</small>
          </span>
        </Link>

        <nav className="hidden md:flex items-center gap-7" aria-label="Main">
          {links.map(([to, label]) => <NavLink key={to} to={to} className={linkClass}>{label}</NavLink>)}
        </nav>

        <div className="flex items-center gap-3">
          {(!user || user.role === 'patient') && (
            <Link to="/emergency" className="hidden sm:inline-flex items-center gap-2 text-[13px] font-semibold text-rose-600 border border-rose-600 rounded-md px-3 py-2 hover:bg-rose-600 hover:text-white transition-colors">
              Emergency · 112
            </Link>
          )}
          {user ? (
            <div className="flex items-center gap-3 pl-3 border-l border-[color:var(--line)]">
              <span className="w-8 h-8 rounded-full bg-slate-100 text-slate-900 flex items-center justify-center font-serif font-semibold" aria-hidden="true">
                {(user.first_name || 'U')[0]}
              </span>
              <span className="hidden lg:block leading-tight">
                <span className="block text-[13px] font-semibold text-slate-900">{user.first_name} {user.last_name}</span>
                <span className="bc-label !text-[9.5px]">{user.role}{user.is_email_verified ? ' · verified' : ''}</span>
              </span>
              <button onClick={handleLogout} title="Sign out" aria-label="Sign out" className="p-2 rounded-md text-slate-600 hover:text-rose-600">
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link to="/login" className="px-3 py-2 text-[14px] text-slate-700 hover:text-rose-600 whitespace-nowrap">Sign in</Link>
              <Link to="/register" className="hidden sm:inline-flex bc-btn bc-btn-ink !py-2.5 !px-4 !text-[13.5px] whitespace-nowrap">Create account</Link>
            </div>
          )}
        </div>
      </div>
      {/* Small screens: the same links in a scrolling row */}
      <nav className="md:hidden bc-wrap flex gap-5 overflow-x-auto pb-2 -mt-1" aria-label="Main, small screens">
        {links.map(([to, label]) => <NavLink key={to} to={to} className={linkClass}>{label}</NavLink>)}
      </nav>
    </header>
  )
}
