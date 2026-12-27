import { useState } from 'react'

export interface LocalUser {
  name: string
  email: string
}

interface Props {
  mode: 'signin' | 'signup'
  onClose: () => void
  onAuth: (user: LocalUser) => void
}

export default function AuthModal({ mode, onClose, onAuth }: Props) {
  const [tab, setTab] = useState<'signin' | 'signup'>(mode)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState<string | null>(null)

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
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">{tab === 'signin' ? 'Sign in to Cad-Lab' : 'Create your account'}</h2>
            <p className="text-xs text-[#9aa0a6]">Local workspace session — stays in your browser.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full px-2 py-1 text-sm text-[#9aa0a6] hover:bg-white/[0.06] hover:text-white">
            ✕
          </button>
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
      </div>
    </div>
  )
}
