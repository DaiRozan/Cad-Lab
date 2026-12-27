import { useState } from 'react'

import type { LegalDoc } from './LegalPage'

export interface LocalUser {
  name: string
  email: string
  picture?: string
  provider?: 'local' | 'google'
}

interface Props {
  mode: 'signin' | 'signup'
  googleConfigured?: boolean
  notice?: string | null
  initialError?: string | null
  onClose: () => void
  onAuth: (user: LocalUser) => void
  onGoogleStart?: () => void
  onOpenLegal?: (doc: LegalDoc) => void
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}

export default function AuthModal({
  mode,
  googleConfigured = false,
  notice = null,
  initialError = null,
  onClose,
  onAuth,
  onGoogleStart,
  onOpenLegal,
}: Props) {
  const [tab, setTab] = useState<'signin' | 'signup'>(mode)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState<string | null>(initialError)
  const [googleBusy, setGoogleBusy] = useState(false)

  const handleGoogle = () => {
    setErr(null)
    if (!googleConfigured) {
      setErr('Google login is wired — add GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in Vercel to activate it.')
      return
    }
    setGoogleBusy(true)
    onGoogleStart?.()
    window.location.assign('/api/auth/google')
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.includes('@')) {
      setErr('Please enter a valid email address.')
      return
    }
    if (password.length < 4) {
      setErr('Password must be at least 4 characters.')
      return
    }
    const user: LocalUser = {
      name: tab === 'signup' && name.trim() ? name.trim() : email.split('@')[0],
      email: email.trim(),
      provider: 'local',
    }
    try {
      window.localStorage.setItem('cadlab_user', JSON.stringify(user))
    } catch {
      // session still lives in memory
    }
    onAuth(user)
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tab === 'signin' ? 'Sign In' : 'Sign Up'}
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#18191e]/95 p-6 text-[#f1f3f4] shadow-2xl backdrop-blur-xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">{tab === 'signin' ? 'Sign in to Cad-Lab' : 'Create your account'}</h2>
            <p className="text-xs text-[#9aa0a6]">
              {notice || 'Continue to generate CAD designs & open Studio.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-2 py-1 text-sm text-[#9aa0a6] hover:bg-white/[0.06] hover:text-white"
          >
            ✕
          </button>
        </div>

        {/* Continue with Google (real server-side OAuth 2.0) */}
        <button
          type="button"
          onClick={handleGoogle}
          disabled={googleBusy}
          className="flex w-full items-center justify-center gap-2.5 rounded-full border border-white/15 bg-white px-4 py-2.5 text-sm font-medium text-[#191a1f] transition hover:bg-[#f1f3f4] disabled:opacity-60"
        >
          <GoogleIcon />
          <span>{googleBusy ? 'Redirecting to Google…' : 'Continue with Google'}</span>
        </button>

        <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-wider text-[#70757a]">
          <span className="h-px flex-1 bg-white/10" />
          <span>or</span>
          <span className="h-px flex-1 bg-white/10" />
        </div>

        <div className="mb-4 grid grid-cols-2 rounded-full border border-white/[0.08] bg-[#111216] p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => { setTab('signin'); setErr(null) }}
            className={`rounded-full py-1.5 transition ${tab === 'signin' ? 'bg-white/[0.1] text-white' : 'text-[#9aa0a6]'}`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => { setTab('signup'); setErr(null) }}
            className={`rounded-full py-1.5 transition ${tab === 'signup' ? 'bg-white/[0.1] text-white' : 'text-[#9aa0a6]'}`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-3">
          {tab === 'signup' && (
            <label className="flex flex-col gap-1 text-xs text-[#cbd5e1]">
              Full Name
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. niss"
                className="rounded-xl border border-white/10 bg-[#111216] px-3 py-2 text-sm text-white outline-none focus:border-[#8ab4f8]"
              />
            </label>
          )}
          <label className="flex flex-col gap-1 text-xs text-[#cbd5e1]">
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@studio.com"
              className="rounded-xl border border-white/10 bg-[#111216] px-3 py-2 text-sm text-white outline-none focus:border-[#8ab4f8]"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-[#cbd5e1]">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="rounded-xl border border-white/10 bg-[#111216] px-3 py-2 text-sm text-white outline-none focus:border-[#8ab4f8]"
            />
          </label>
          {err && <p className="text-xs text-[#f28b82]">{err}</p>}
          <button
            type="submit"
            className="mt-2 rounded-full bg-[#f1f3f4] py-2.5 text-sm font-semibold text-[#111216] transition hover:bg-white"
          >
            {tab === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <p className="mt-4 text-center text-[11px] leading-relaxed text-[#70757a]">
          By continuing, you agree to Cad-Lab&rsquo;s{' '}
          <button
            type="button"
            onClick={() => { onClose(); onOpenLegal?.('terms') }}
            className="text-[#9aa0a6] underline underline-offset-2 hover:text-white"
          >
            Terms
          </button>
          ,{' '}
          <button
            type="button"
            onClick={() => { onClose(); onOpenLegal?.('privacy') }}
            className="text-[#9aa0a6] underline underline-offset-2 hover:text-white"
          >
            Privacy Policy
          </button>{' '}
          &amp;{' '}
          <button
            type="button"
            onClick={() => { onClose(); onOpenLegal?.('acceptable-use') }}
            className="text-[#9aa0a6] underline underline-offset-2 hover:text-white"
          >
            Acceptable Use
          </button>
          .
        </p>
      </div>
    </div>
  )
}
