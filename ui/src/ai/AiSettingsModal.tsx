import { useState } from 'react'
import {
  AI_PROVIDERS,
  clearAiKey,
  fetchProviderModels,
  getPreset,
  isAiReady,
  loadAiConfig,
  saveAiConfig,
  testAiConnection,
  type AiConfig,
  type AiProviderId,
} from './aiProviders'

interface Props {
  onClose: () => void
  onSaved?: (cfg: AiConfig) => void
}

export default function AiSettingsModal({ onClose, onSaved }: Props) {
  const [cfg, setCfg] = useState<AiConfig>(() => loadAiConfig())
  const [showKey, setShowKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [loadingModels, setLoadingModels] = useState(false)
  const [fetchedModels, setFetchedModels] = useState<string[]>([])
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)

  const preset = getPreset(cfg.provider)

  const pickProvider = (id: AiProviderId) => {
    const p = getPreset(id)
    setCfg((c) => ({ ...c, provider: id, baseUrl: p.baseUrl, model: p.defaultModel }))
    setFetchedModels([])
    setStatus(null)
  }

  const handleTest = async () => {
    if (!isAiReady(cfg)) {
      setStatus({ ok: false, text: preset.requiresKey ? 'Enter your API key first.' : 'Enter Base URL and Model ID.' })
      return
    }
    setTesting(true)
    setStatus(null)
    try {
      const res = await testAiConnection(cfg)
      saveAiConfig(cfg)
      setStatus({ ok: true, text: `Connected · ${res.message}` })
      onSaved?.(cfg)
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : 'Connection failed.' })
    } finally {
      setTesting(false)
    }
  }

  const handleFetchModels = async () => {
    if (!isAiReady(cfg)) {
      setStatus({ ok: false, text: 'Add your API key (or Ollama URL) first.' })
      return
    }
    setLoadingModels(true)
    setStatus(null)
    try {
      const list = await fetchProviderModels(cfg)
      setFetchedModels(list)
      setStatus({ ok: true, text: `Loaded ${list.length} model(s) from ${preset.name}.` })
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : 'Could not fetch model list.' })
    } finally {
      setLoadingModels(false)
    }
  }

  const handleSave = () => {
    saveAiConfig(cfg)
    onSaved?.(cfg)
    onClose()
  }

  const modelChoices = fetchedModels.length ? fetchedModels : preset.models

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-3 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="AI Provider Connection"
        className="max-h-[90vh] w-[min(95vw,560px)] overflow-y-auto rounded-xl border border-[#32405a] bg-[#121722] p-4 text-xs text-[#e2e8f0] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold text-white">AI Provider Connection</div>
            <div className="text-[10.5px] text-[#94a3b8]">
              Connect any API key to power double-click prompt edits &amp; AI CAD generation. Stored <strong className="text-[#cbd5e1]">locally on your device only</strong>.
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded px-1.5 py-0.5 text-base text-[#94a3b8] hover:bg-[#1e2636] hover:text-white">×</button>
        </div>

        {/* Provider grid */}
        <div className="mb-3 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
          {AI_PROVIDERS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => pickProvider(p.id)}
              className={`rounded border px-2 py-1.5 text-[10px] font-medium transition ${
                cfg.provider === p.id
                  ? 'border-[#3b82f6] bg-[#1d4ed8]/30 text-white'
                  : 'border-[#273041] bg-[#0b0f17] text-[#94a3b8] hover:border-[#475569] hover:text-white'
              }`}
            >
              {p.name.replace('Google ', '').replace(' NIM', '')}
            </button>
          ))}
        </div>

        <div className="space-y-2.5 rounded-lg border border-[#242c3c] bg-[#0b0f17] p-3">
          <div className="text-[10px] text-[#93c5fd]">{preset.hint}</div>

          <label className="block space-y-1">
            <span className="text-[10px] text-[#9aa6ba]">API Key {preset.requiresKey ? '(required)' : '(optional for local Ollama)'}</span>
            <div className="flex gap-1.5">
              <input
                type={showKey ? 'text' : 'password'}
                value={cfg.apiKey}
                onChange={(e) => setCfg({ ...cfg, apiKey: e.target.value })}
                placeholder={preset.keyPlaceholder}
                autoComplete="off"
                className="flex-1 rounded border border-[#2d374c] bg-[#121722] px-2.5 py-1.5 font-mono text-[11px] text-white outline-none focus:border-[#3b82f6]"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                className="rounded border border-[#2d374c] bg-[#151c28] px-2 text-[10px] text-[#cbd5e1] hover:text-white"
              >
                {showKey ? 'Hide' : 'Show'}
              </button>
              {cfg.apiKey && (
                <button
                  type="button"
                  onClick={() => {
                    setCfg(clearAiKey())
                    setStatus({ ok: true, text: 'API key cleared from local device.' })
                  }}
                  className="rounded border border-[#7f1d1d] bg-[#2a1215] px-2 text-[10px] text-[#fca5a5] hover:bg-[#3f161a]"
                >
                  Clear
                </button>
              )}
            </div>
          </label>

          <label className="block space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-[#9aa6ba]">Model ID</span>
              <button
                type="button"
                disabled={loadingModels}
                onClick={() => void handleFetchModels()}
                className="text-[10px] text-[#93c5fd] hover:underline disabled:opacity-50"
              >
                {loadingModels ? 'Loading…' : 'Fetch Models'}
              </button>
            </div>
            <input
              list="cadlab-ai-models"
              value={cfg.model}
              onChange={(e) => setCfg({ ...cfg, model: e.target.value })}
              placeholder={preset.defaultModel}
              className="w-full rounded border border-[#2d374c] bg-[#121722] px-2.5 py-1.5 font-mono text-[11px] text-white outline-none focus:border-[#3b82f6]"
            />
            <datalist id="cadlab-ai-models">
              {modelChoices.map((m) => <option key={m} value={m} />)}
            </datalist>
            <div className="flex flex-wrap gap-1 pt-0.5">
              {preset.models.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCfg({ ...cfg, model: m })}
                  className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] ${
                    cfg.model === m ? 'bg-[#1e3a5f] text-white' : 'bg-[#151c28] text-[#94a3b8] hover:text-white'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </label>

          <label className="block space-y-1">
            <span className="text-[10px] text-[#9aa6ba]">Base URL (OpenAI-compatible)</span>
            <input
              value={cfg.baseUrl}
              onChange={(e) => setCfg({ ...cfg, baseUrl: e.target.value })}
              className="w-full rounded border border-[#2d374c] bg-[#121722] px-2.5 py-1 font-mono text-[10.5px] text-[#cbd5e1] outline-none focus:border-[#3b82f6]"
            />
          </label>
        </div>

        {status && (
          <div
            className={`mt-2.5 rounded border px-2.5 py-1.5 text-[10.5px] ${
              status.ok
                ? 'border-[#14532d] bg-[#052e16]/70 text-[#86efac]'
                : 'border-[#7f1d1d] bg-[#2a1215] text-[#fca5a5]'
            }`}
          >
            {status.text}
          </div>
        )}

        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTest()}
            className="rounded border border-[#3b82f6] bg-[#172554]/60 px-3 py-1.5 font-medium text-[#93c5fd] hover:bg-[#1e3a8a] hover:text-white disabled:opacity-50"
          >
            {testing ? 'Testing…' : 'Test Connection'}
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded border border-[#334155] px-3 py-1.5 text-[#cbd5e1] hover:bg-[#1f293d]">
              Cancel
            </button>
            <button type="button" onClick={handleSave} className="rounded bg-[#2563eb] px-4 py-1.5 font-semibold text-white hover:bg-[#1d4ed8]">
              Save Locally
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
