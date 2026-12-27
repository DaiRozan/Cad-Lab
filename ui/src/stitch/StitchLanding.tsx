import { useMemo, useState } from 'react'
import { IconLogo } from '../components/icons'
import type { LocalUser } from './AuthModal'
import CadHero3D from './CadHero3D'
import type { LegalDoc } from './LegalPage'
import { parseDesignPrompt } from './floorplanEngine'

interface Props {
  user: LocalUser | null
  onOpenAuth: (mode: 'signin' | 'signup') => void
  onSignOut: () => void
  onSubmitPrompt: (prompt: string) => void
  onEnterStudio: () => void
  onOpenLegal: (doc: LegalDoc) => void
}

const STARTER_CHIPS = [
  { label: '3BHK · 15×11m', prompt: 'Design a 3BHK house 15m x 11m with modern kitchen and balcony' },
  { label: '2BHK · 12×9m', prompt: 'Create a 2BHK apartment floor plan 12m x 9m' },
  { label: 'Mechanical Stand', prompt: 'Design a desk stand for the ZenScreen MB169CK' },
]

export default function StitchLanding({ user, onOpenAuth, onSignOut, onSubmitPrompt, onEnterStudio, onOpenLegal }: Props) {
  const [prompt, setPrompt] = useState('')
  const preview = useMemo(() => (prompt.trim() ? parseDesignPrompt(prompt) : null), [prompt])

  const submit = (text: string) => {
    const clean = text.trim()
    if (!clean) {
      onEnterStudio()
      return
    }
    onSubmitPrompt(clean)
  }

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#111216] text-[#f1f3f4]">
      {/* Live interactive 3D CAD blueprint sculpture */}
      <CadHero3D bhk={preview?.bhk ?? 3} isMechanical={preview?.isMechanical ?? false} />

      {/* Soft vignette scrim so foreground stays effortlessly readable without hiding the 3D depth */}
      <div
        className="pointer-events-none fixed inset-0 z-[1]"
        style={{
          background:
            'radial-gradient(62% 56% at 50% 48%, rgba(17,18,22,0.52) 0%, rgba(17,18,22,0.22) 55%, rgba(17,18,22,0.72) 100%)',
        }}
      />

      {/* Minimal Top Bar */}
      <header className="relative z-10 flex h-16 shrink-0 items-center justify-between px-6 sm:px-10">
        <div className="flex items-center gap-2.5">
          <IconLogo size={22} className="text-[#8ab4f8]" />
          <span className="text-[15px] font-semibold tracking-tight text-[#f1f3f4]">Cad-Lab</span>
        </div>

        <nav className="flex items-center gap-2">
          <button
            type="button"
            onClick={onEnterStudio}
            className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[#d4d8df] transition hover:bg-white/[0.06] hover:text-white"
          >
            Studio
          </button>
          {user ? (
            <div className="flex items-center gap-1.5">
              <span className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs text-[#e8eaed] backdrop-blur-md">
                {user.picture && (
                  <img src={user.picture} alt="" className="size-4 rounded-full object-cover" referrerPolicy="no-referrer" />
                )}
                <span>{user.name}</span>
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="rounded-full px-3 py-1.5 text-xs text-[#9aa0a6] transition hover:text-white"
              >
                Sign out
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onOpenAuth('signin')}
                className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[#d4d8df] transition hover:bg-white/[0.06] hover:text-white"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                className="rounded-full bg-[#f1f3f4] px-4 py-1.5 text-xs font-semibold text-[#111216] transition hover:bg-white"
              >
                Sign up
              </button>
            </>
          )}
        </nav>
      </header>

      {/* Calm, Minimal Hero floating over the 3D canvas */}
      <main className="relative z-10 mx-auto flex w-full max-w-[640px] flex-1 flex-col items-center justify-center px-6 pb-16 text-center">
        <h1 className="text-[clamp(2.25rem,5vw,3.5rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-[#f1f3f4]">
          Design in 3D, by prompt.
        </h1>
        <p className="mt-3 text-sm text-[#9aa0a6] sm:text-[15px]">
          Floor plans &amp; CAD parts. Double-click any element to edit.
        </p>

        {/* Single Frosted-Glass Prompt Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit(prompt)
          }}
          className="mt-8 w-full rounded-[22px] border border-white/[0.11] bg-[#16171d]/72 p-3 shadow-[0_24px_80px_rgba(0,0,0,0.6)] backdrop-blur-xl transition focus-within:border-[#8ab4f8]/55 focus-within:bg-[#16171d]/84"
        >
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                submit(prompt)
              }
            }}
            rows={2}
            placeholder="Describe a 3BHK house, studio, or 3D part…"
            className="w-full resize-none bg-transparent px-2.5 py-1.5 text-left text-[15px] text-[#f1f3f4] placeholder-[#787e89] outline-none"
          />
          <div className="mt-1.5 flex items-center justify-between gap-3 px-1 pt-1.5">
            <div className="min-w-0 truncate text-left text-xs text-[#8d94a0]">
              {preview ? (
                preview.isMechanical ? (
                  <span className="text-[#81c995]">3D Mechanical Studio</span>
                ) : (
                  <span>
                    <strong className="font-medium text-[#aecbfa]">{preview.bhk}BHK</strong> · {(preview.widthMm / 1000).toFixed(1)}×{(preview.depthMm / 1000).toFixed(1)}m
                    {preview.hasBalcony ? ' · Balcony' : ''}
                  </span>
                )
              ) : (
                <span>Press Enter or open Studio</span>
              )}
            </div>
            <button
              type="submit"
              className="shrink-0 rounded-full bg-[#f1f3f4] px-4 py-1.5 text-xs font-semibold text-[#111216] transition hover:bg-white"
            >
              Generate →
            </button>
          </div>
        </form>

        {/* Three quiet starter pills */}
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {STARTER_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => submit(chip.prompt)}
              className="rounded-full border border-white/[0.08] bg-[#16171d]/55 px-3.5 py-1.5 text-xs text-[#b7bdc7] backdrop-blur-md transition hover:border-white/25 hover:bg-white/[0.07] hover:text-white"
            >
              {chip.label}
            </button>
          ))}
        </div>
      </main>

      {/* Ultra-quiet legal footer */}
      <footer className="relative z-10 flex h-10 shrink-0 items-center justify-center gap-3 px-6 text-[11px] text-[#70757a]">
        <span>© 2026 Cad-Lab</span>
        <span aria-hidden="true">·</span>
        <button type="button" onClick={() => onOpenLegal('terms')} className="transition hover:text-[#cbd5e1]">
          Terms
        </button>
        <span aria-hidden="true">·</span>
        <button type="button" onClick={() => onOpenLegal('privacy')} className="transition hover:text-[#cbd5e1]">
          Privacy
        </button>
        <span aria-hidden="true">·</span>
        <button type="button" onClick={() => onOpenLegal('acceptable-use')} className="transition hover:text-[#cbd5e1]">
          Acceptable Use
        </button>
      </footer>
    </div>
  )
}
