import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../services/api'
import { useAuthStore } from '../store/useAuthStore'

// Bright ID sends people here with a one-time ticket in the #fragment (never sent to any server in a URL).
// The ticket is traded once for Vigil's usual sign-in tokens.
export default function BrightIDReturnPage() {
  const [error, setError] = useState('')
  const { setAuth } = useAuthStore()
  const navigate = useNavigate()
  const done = useRef(false)

  useEffect(() => {
    if (done.current) return
    done.current = true
    const ticket = new URLSearchParams(window.location.hash.slice(1)).get('ticket')
    window.history.replaceState(null, '', '/auth/brightid')        // the ticket leaves the address bar at once
    if (!ticket) { setError('This sign-in link is incomplete. Please try again.'); return }
    api.post('/auth/brightid/exchange/', { ticket })
      .then(({ data }) => {
        setAuth(data.user, data.token, data.refresh_token)
        const role = data.user.role
        navigate(role === 'admin' ? '/admin-dashboard' : role === 'doctor' ? '/doctor-dashboard' : '/patient-dashboard', { replace: true })
      })
      .catch((err) => setError(err.response?.data?.detail || "Couldn't finish signing in. Please try again."))
  }, [navigate, setAuth])

  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <div className="max-w-sm w-full bg-white border border-slate-200 rounded-3xl p-8 text-center shadow-sm">
        <p className="brand-serif text-2xl text-slate-900">Bright ID</p>
        {error ? (
          <>
            <p role="alert" className="mt-4 text-sm text-rose-700">{error}</p>
            <Link to="/login" className="mt-6 inline-block text-sm font-bold text-purple-700">Back to sign in</Link>
          </>
        ) : (
          <p className="mt-4 text-sm text-slate-600" role="status">Signing you in…</p>
        )}
      </div>
    </div>
  )
}
