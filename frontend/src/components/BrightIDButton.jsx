import React, { useEffect, useState } from 'react'
import api, { API_ORIGIN } from '../services/api'

// "Continue with Bright ID": one Bright Capital account across products. Shown only when the server has
// Bright ID configured. Also explains why a Bright ID sign-in came back unsuccessful (?brightid=reason).
const REASONS = {
  off: 'Bright ID sign-in is not switched on yet.',
  expired: 'That took too long. Please try again.',
  failed: "Bright ID couldn't confirm the sign-in. Please try again.",
  unverified: 'Confirm your email with Bright ID first.',
  staff: 'Staff accounts sign in with their Vigil password.',
  inactive: 'This account is not active.',
  other_brightid: 'This Vigil account is already linked to a different Bright ID.',
  retry: 'Something went wrong. Please try again.',
}

export default function BrightIDButton({ label = 'Continue with Bright ID' }) {
  const [enabled, setEnabled] = useState(false)
  const reason = new URLSearchParams(window.location.search).get('brightid')

  useEffect(() => {
    api.get('/auth/brightid/status/').then((r) => setEnabled(!!r.data.enabled)).catch(() => setEnabled(false))
  }, [])

  if (!enabled && !reason) return null
  return (
    <div className="mt-5">
      {reason && REASONS[reason] && (
        <p role="alert" className="mb-3 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-100 rounded-xl px-3 py-2">
          {REASONS[reason]}
        </p>
      )}
      {enabled && (
        <>
          <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            <span className="flex-1 h-px bg-slate-200" />or<span className="flex-1 h-px bg-slate-200" />
          </div>
          <a
            href={`${API_ORIGIN}/api/auth/brightid/start/`}
            className="mt-3 w-full py-3 px-4 bg-white border border-slate-200 hover:border-purple-600 text-slate-800 font-bold rounded-2xl transition-all text-sm flex items-center justify-center gap-2"
          >
            {label}
          </a>
          <p className="mt-2 text-center text-[11px] text-slate-500">One Bright Capital account for Vigil and every product.</p>
        </>
      )}
    </div>
  )
}
