// Universal local-only multi-provider AI client (OpenRouter, OpenAI, Gemini, Groq, NVIDIA NIM, Custom/Ollama)
// API keys live ONLY in the user's browser localStorage — never uploaded to Cad-Lab servers.

import type { CadEntity } from '../autocad/types'
import { nextId } from '../autocad/geometry'

export type AiProviderId = 'openrouter' | 'openai' | 'gemini' | 'groq' | 'nvidia' | 'custom'

export interface AiProviderPreset {
  id: AiProviderId
  name: string
  baseUrl: string
  defaultModel: string
  models: string[]
  requiresKey: boolean
  hint: string
  keyPlaceholder: string
}

export const AI_PROVIDERS: AiProviderPreset[] = [
  {
    id: 'openrouter',
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
    models: ['openai/gpt-4o-mini', 'google/gemini-2.0-flash-001', 'anthropic/claude-3.5-sonnet', 'meta-llama/llama-3.3-70b-instruct:free'],
    requiresKey: true,
    hint: 'One key for OpenAI, Gemini, Claude, DeepSeek & free Llama models.',
    keyPlaceholder: 'sk-or-v1-...',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
    requiresKey: true,
    hint: 'Direct OpenAI API key.',
    keyPlaceholder: 'sk-proj-...',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.0-flash',
    models: ['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-1.5-pro'],
    requiresKey: true,
    hint: 'Google AI Studio key (OpenAI-compatible endpoint).',
    keyPlaceholder: 'AIza...',
  },
  {
    id: 'groq',
    name: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen/qwen3-32b'],
    requiresKey: true,
    hint: 'Ultra-fast inference on Llama / Qwen.',
    keyPlaceholder: 'gsk_...',
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'meta/llama-3.3-70b-instruct',
    models: ['meta/llama-3.3-70b-instruct', 'nvidia/llama-3.1-nemotron-70b-instruct', 'deepseek-ai/deepseek-r1'],
    requiresKey: true,
    hint: 'NVIDIA build.nvidia.com API key.',
    keyPlaceholder: 'nvapi-...',
  },
  {
    id: 'custom',
    name: 'Custom / Ollama',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5-coder:7b',
    models: ['qwen2.5-coder:7b', 'llama3.2', 'deepseek-coder-v2'],
    requiresKey: false,
    hint: 'Any OpenAI-compatible server (Ollama, LM Studio, DeepSeek, Mistral, vLLM).',
    keyPlaceholder: 'optional api key...',
  },
]

export interface AiConfig {
  provider: AiProviderId
  baseUrl: string
  apiKey: string
  model: string
}

const AI_CONFIG_KEY = 'cadlab_ai_config_v1'

export function getPreset(id: AiProviderId): AiProviderPreset {
  return AI_PROVIDERS.find((p) => p.id === id) ?? AI_PROVIDERS[0]
}

export function loadAiConfig(): AiConfig {
  try {
    const raw = window.localStorage.getItem(AI_CONFIG_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AiConfig>
      const preset = getPreset(parsed.provider ?? 'openrouter')
      return {
        provider: preset.id,
        baseUrl: (parsed.baseUrl || preset.baseUrl).replace(/\/+$/, ''),
        apiKey: parsed.apiKey ?? '',
        model: parsed.model || preset.defaultModel,
      }
    }
  } catch {}
  const def = AI_PROVIDERS[0]
  return { provider: def.id, baseUrl: def.baseUrl, apiKey: '', model: def.defaultModel }
}

export function saveAiConfig(cfg: AiConfig): void {
  try {
    window.localStorage.setItem(AI_CONFIG_KEY, JSON.stringify({ ...cfg, baseUrl: cfg.baseUrl.replace(/\/+$/, '') }))
  } catch {}
  window.dispatchEvent(new CustomEvent('cadlab-ai-config-changed'))
}

export function clearAiKey(): AiConfig {
  const cur = loadAiConfig()
  const next = { ...cur, apiKey: '' }
  saveAiConfig(next)
  return next
}

export function isAiReady(cfg: AiConfig): boolean {
  const preset = getPreset(cfg.provider)
  if (!cfg.baseUrl.trim() || !cfg.model.trim()) return false
  return preset.requiresKey ? cfg.apiKey.trim().length > 4 : true
}

type DesktopAiRequest = (opts: { url: string; method: string; headers: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; text: string; error?: string }>

async function doHttpRequest(url: string, method: string, headers: Record<string, string>, body?: string): Promise<{ ok: boolean; status: number; text: string }> {
  const desktopReq = (window as unknown as { cadDesktop?: { aiRequest?: DesktopAiRequest } }).cadDesktop?.aiRequest
  if (desktopReq) {
    const res = await desktopReq({ url, method, headers, body })
    if (res.error) throw new Error(res.error)
    return { ok: res.ok, status: res.status, text: res.text }
  }
  const resp = await fetch(url, { method, headers, body })
  const text = await resp.text()
  return { ok: resp.ok, status: resp.status, text }
}

function buildHeaders(cfg: AiConfig): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (cfg.apiKey.trim()) h.Authorization = `Bearer ${cfg.apiKey.trim()}`
  if (cfg.provider === 'openrouter') {
    h['HTTP-Referer'] = 'https://cad-lab-gamma.vercel.app'
    h['X-Title'] = 'Cad-Lab 2026'
  }
  return h
}

export async function fetchProviderModels(cfg: AiConfig): Promise<string[]> {
  const base = cfg.baseUrl.replace(/\/+$/, '')
  const res = await doHttpRequest(`${base}/models`, 'GET', buildHeaders(cfg))
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.text.slice(0, 180)}`)
  const data = JSON.parse(res.text) as { data?: { id?: string }[] }
  return (data.data ?? []).map((m) => String(m.id || '')).filter(Boolean).slice(0, 60)
}

export async function callAiChat(
  cfg: AiConfig,
  systemPrompt: string,
  userPrompt: string,
  maxTokens = 900,
): Promise<{ content: string; latencyMs: number; status: number }> {
  const base = cfg.baseUrl.replace(/\/+$/, '')
  const t0 = performance.now()
  const payload = JSON.stringify({
    model: cfg.model.trim(),
    temperature: 0,
    max_tokens: maxTokens,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  })
  const res = await doHttpRequest(`${base}/chat/completions`, 'POST', buildHeaders(cfg), payload)
  const latencyMs = Math.round(performance.now() - t0)
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${res.text.slice(0, 260)}`)
  }
  const data = JSON.parse(res.text) as { choices?: { message?: { content?: string } }[] }
  const content = data.choices?.[0]?.message?.content ?? ''
  if (!content) throw new Error('Model returned an empty response.')
  return { content, latencyMs, status: res.status }
}

export async function testAiConnection(cfg: AiConfig): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const res = await callAiChat(cfg, 'Reply with the single word OK.', 'ping', 16)
  return { ok: true, latencyMs: res.latencyMs, message: `HTTP ${res.status} · ${res.latencyMs}ms · "${res.content.trim().slice(0, 40)}"` }
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = (fenced ? fenced[1] : raw).trim()
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) throw new Error('Model did not return valid JSON.')
  return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>
}

const ALLOWED_HATCHES = new Set(['solid', 'angle', 'ansi31', 'ansi32', 'ansi33', 'ansi34', 'concrete', 'brick', 'steel', 'gradient'])
const ALLOWED_LINETYPES = new Set(['ByLayer', 'Continuous', 'Dashed', 'Center', 'Hidden'])

const ALLOWED_NUM_FIELDS = ['x', 'y', 'x2', 'y2', 'x3', 'y3', 'w', 'h', 'r', 'rx', 'ry', 'fontSize', 'rotation', 'scale', 'thickness', 'lineweight', 'cornerRadius'] as const

export function sanitizeEntityPatch(raw: Record<string, unknown>): { delete?: boolean; patch: Partial<CadEntity>; summary: string } {
  if (raw.delete === true) return { delete: true, patch: {}, summary: String(raw.summary || 'Deleted element') }
  const patch: Partial<CadEntity> = {}
  const src = (typeof raw.patch === 'object' && raw.patch ? raw.patch : raw) as Record<string, unknown>
  for (const key of ALLOWED_NUM_FIELDS) {
    const val = src[key]
    if (typeof val === 'number' && Number.isFinite(val)) {
      if (['w', 'h', 'r', 'rx', 'ry', 'scale', 'fontSize'].includes(key)) {
        ;(patch as Record<string, number>)[key] = Math.max(0.05, Math.min(500, val))
      } else {
        ;(patch as Record<string, number>)[key] = Math.max(-5000, Math.min(5000, val))
      }
    }
  }
  if (typeof src.color === 'string' && /^(ByLayer|#[0-9a-fA-F]{3,8})$/.test(src.color.trim())) patch.color = src.color.trim()
  if (typeof src.layerId === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(src.layerId.trim())) patch.layerId = src.layerId.trim()
  if (typeof src.text === 'string') patch.text = src.text.slice(0, 200)
  if (typeof src.label === 'string') patch.label = src.label.slice(0, 120)
  if (typeof src.hatchPattern === 'string' && ALLOWED_HATCHES.has(src.hatchPattern)) {
    patch.hatchPattern = src.hatchPattern as CadEntity['hatchPattern']
  } else if (src.hatchPattern === null || src.hatchPattern === 'none') {
    patch.hatchPattern = undefined
  }
  if (typeof src.linetype === 'string' && ALLOWED_LINETYPES.has(src.linetype)) patch.linetype = src.linetype as CadEntity['linetype']
  return { patch, summary: String(raw.summary || 'Applied AI edit') }
}

const COLOR_WORDS: Record<string, string> = {
  red: '#ef4444', blue: '#3b82f6', green: '#22c55e', yellow: '#facc15', cyan: '#06b6d4',
  white: '#f8fafc', orange: '#f97316', purple: '#a855f7', pink: '#ec4899', gray: '#94a3b8', grey: '#94a3b8',
}

// Safe deterministic fallback when no API key is configured (honestly labeled Local)
export function localCadElementEdit(el: CadEntity, prompt: string): { delete?: boolean; patch: Partial<CadEntity>; summary: string } {
  const s = prompt.trim()
  const lower = s.toLowerCase()
  if (/\b(delete|remove|erase)\b/.test(lower)) return { delete: true, patch: {}, summary: 'Deleted element (local)' }
  const patch: Partial<CadEntity> = {}
  const notes: string[] = []

  const wM = lower.match(/\b(?:w|width|wide|wider)\s*[:=]?\s*(\d+(?:\.\d+)?)/)
  if (wM && el.type === 'rect') {
    const n = Number(wM[1])
    patch.w = lower.includes('wider') ? (el.w ?? 2) + n : n
    notes.push(`width=${patch.w.toFixed(2)}`)
  }
  const hM = lower.match(/\b(?:h|height|tall|taller)\s*[:=]?\s*(\d+(?:\.\d+)?)/)
  if (hM && el.type === 'rect') {
    const n = Number(hM[1])
    patch.h = lower.includes('taller') ? (el.h ?? 2) + n : n
    notes.push(`height=${patch.h.toFixed(2)}`)
  }
  const rM = lower.match(/\b(?:r|radius|rad)\s*[:=]?\s*(\d+(?:\.\d+)?)/)
  if (rM && (el.type === 'circle' || el.type === 'arc' || el.type === 'polygon')) {
    patch.r = Number(rM[1])
    notes.push(`r=${patch.r.toFixed(2)}`)
  }
  if (/\bdouble\b/.test(lower)) {
    if (el.w !== undefined) patch.w = el.w * 2
    if (el.h !== undefined) patch.h = el.h * 2
    if (el.r !== undefined) patch.r = el.r * 2
    if (el.scale !== undefined) patch.scale = el.scale * 2
    notes.push('scaled 2×')
  }
  if (/\bhalf\b/.test(lower)) {
    if (el.w !== undefined) patch.w = Math.max(0.2, el.w / 2)
    if (el.h !== undefined) patch.h = Math.max(0.2, el.h / 2)
    if (el.r !== undefined) patch.r = Math.max(0.2, el.r / 2)
    if (el.scale !== undefined) patch.scale = Math.max(0.2, el.scale / 2)
    notes.push('scaled 0.5×')
  }
  const moveM = lower.match(/move\s+(left|right|up|down)\s*(\d+(?:\.\d+)?)/)
  if (moveM) {
    const amt = Number(moveM[2])
    const dir = moveM[1]
    const dx = dir === 'right' ? amt : dir === 'left' ? -amt : 0
    const dy = dir === 'up' ? amt : dir === 'down' ? -amt : 0
    if (el.x !== undefined) patch.x = el.x + dx
    if (el.y !== undefined) patch.y = el.y + dy
    if (el.x2 !== undefined) patch.x2 = el.x2 + dx
    if (el.y2 !== undefined) patch.y2 = el.y2 + dy
    notes.push(`moved ${dir} ${amt}`)
  }
  const rotM = lower.match(/rotat\w*\s+(-?\d+(?:\.\d+)?)/)
  if (rotM && el.type === 'block') {
    patch.rotation = (el.rotation ?? 0) + (Number(rotM[1]) * Math.PI) / 180
    notes.push(`rotated ${rotM[1]}°`)
  }
  for (const h of ['brick', 'concrete', 'steel', 'solid', 'ansi31', 'ansi32', 'angle', 'gradient'] as const) {
    if (lower.includes(h) && el.type === 'rect') {
      patch.hatchPattern = h
      notes.push(`hatch=${h}`)
      break
    }
  }
  const hexM = s.match(/#[0-9a-fA-F]{6}/)
  if (hexM) { patch.color = hexM[0]; notes.push(`color=${hexM[0]}`) }
  else {
    for (const [w, hex] of Object.entries(COLOR_WORDS)) {
      if (new RegExp(`\\b${w}\\b`).test(lower)) { patch.color = hex; notes.push(`color=${w}`); break }
    }
  }
  const renM = s.match(/^(?:rename|label|text)\s+(.+)$/i)
  if (renM) {
    if (el.type === 'text') patch.text = renM[1].trim()
    patch.label = renM[1].trim()
    notes.push(`renamed "${renM[1].trim()}"`)
  } else if (el.type === 'text' && notes.length === 0) {
    patch.text = s
    patch.label = s
    notes.push(`text="${s}"`)
  } else if (notes.length === 0) {
    patch.label = s
    notes.push(`label="${s}"`)
  }
  return { patch, summary: `${notes.join(', ')} (local)` }
}

export async function aiEditCadElement(
  cfg: AiConfig,
  el: CadEntity,
  prompt: string,
  units: string,
): Promise<{ delete?: boolean; patch: Partial<CadEntity>; summary: string; viaAi: boolean }> {
  if (!isAiReady(cfg)) {
    return { ...localCadElementEdit(el, prompt), viaAi: false }
  }
  const sys = `You are a precision CAD editing assistant inside Cad-Lab 2026 (units: ${units}).
Return ONLY a single JSON object matching:
{"delete": false, "summary": "short plain description", "patch": { ...only changed fields... }}
Allowed patch fields: x, y, x2, y2, w, h, r, rx, ry, color (hex like "#ef4444" or "ByLayer"), layerId (0, defpoints, walls, doors, windows, furniture, dimensions, hatch, text, centerline), hatchPattern (solid|angle|ansi31|ansi32|ansi33|ansi34|concrete|brick|steel|gradient|null), text, label, fontSize, rotation (radians), scale, thickness, linetype (ByLayer|Continuous|Dashed|Center|Hidden), cornerRadius.
If user asks to delete/remove/erase the element, return {"delete": true, "summary": "Deleted element"}.
Keep untouched fields out of patch. No prose, no markdown.`
  const user = `Current entity JSON:\n${JSON.stringify(el)}\n\nUser edit request: ${prompt}`
  const { content } = await callAiChat(cfg, sys, user, 400)
  const parsed = extractJsonObject(content)
  return { ...sanitizeEntityPatch(parsed), viaAi: true }
}

export async function aiGenerateCadEntities(
  cfg: AiConfig,
  prompt: string,
  units: string,
): Promise<{ entities: CadEntity[]; summary: string }> {
  const sys = `You are a CAD drafting generator for Cad-Lab 2026 (units: ${units}, origin 0,0 bottom-left, +X right, +Y up).
Return ONLY valid JSON:
{"summary":"short description","entities":[{"type":"rect|line|circle|text|dimension","layerId":"walls|0|doors|windows|furniture|dimensions|text|hatch","x":0,"y":0,"w":10,"h":0.5,"x2":10,"y2":0,"r":2,"text":"Room","fontSize":0.8,"color":"ByLayer","hatchPattern":"brick","thickness":9,"label":"Wall"}]}
Rules:
- Only use types: rect, line, circle, text, dimension.
- Keep coordinates clean, positive, non-overlapping, mathematically exact.
- Limit to <= 55 entities. No markdown prose.`
  const { content } = await callAiChat(cfg, sys, prompt, 2400)
  const obj = extractJsonObject(content)
  const rawList = Array.isArray(obj.entities) ? obj.entities : []
  const clean: CadEntity[] = []
  for (const item of rawList.slice(0, 60)) {
    if (!item || typeof item !== 'object') continue
    const r = item as Record<string, unknown>
    const t = String(r.type || '')
    if (!['rect', 'line', 'circle', 'text', 'dimension'].includes(t)) continue
    const base: CadEntity = {
      id: nextId('ai'),
      type: t as CadEntity['type'],
      layerId: typeof r.layerId === 'string' && /^[a-z0-9_-]+$/i.test(r.layerId) ? r.layerId : '0',
      color: typeof r.color === 'string' && /^(ByLayer|#[0-9a-fA-F]{3,8})$/.test(r.color) ? r.color : 'ByLayer',
      linetype: 'ByLayer',
      lineweight: 0,
      transparency: 0,
      material: 'ByLayer',
      thickness: typeof r.thickness === 'number' && Number.isFinite(r.thickness) ? Math.max(0, Math.min(30, r.thickness)) : (r.layerId === 'walls' ? 9 : 0),
      x: typeof r.x === 'number' && Number.isFinite(r.x) ? r.x : 0,
      y: typeof r.y === 'number' && Number.isFinite(r.y) ? r.y : 0,
      label: typeof r.label === 'string' ? r.label.slice(0, 80) : undefined,
    }
    if (t === 'rect') {
      base.w = typeof r.w === 'number' && r.w > 0 ? Math.min(300, r.w) : 4
      base.h = typeof r.h === 'number' && r.h > 0 ? Math.min(300, r.h) : 4
      if (typeof r.hatchPattern === 'string' && ALLOWED_HATCHES.has(r.hatchPattern)) base.hatchPattern = r.hatchPattern as CadEntity['hatchPattern']
    } else if (t === 'line' || t === 'dimension') {
      base.x2 = typeof r.x2 === 'number' && Number.isFinite(r.x2) ? r.x2 : (base.x ?? 0) + 5
      base.y2 = typeof r.y2 === 'number' && Number.isFinite(r.y2) ? r.y2 : (base.y ?? 0)
      if (t === 'dimension') base.dimOffset = 1.6
    } else if (t === 'circle') {
      base.r = typeof r.r === 'number' && r.r > 0 ? Math.min(150, r.r) : 2
    } else if (t === 'text') {
      base.text = typeof r.text === 'string' ? r.text.slice(0, 120) : 'Note'
      base.fontSize = typeof r.fontSize === 'number' && r.fontSize > 0 ? Math.min(6, r.fontSize) : 0.75
    }
    clean.push(base)
  }
  if (!clean.length) throw new Error('Model returned 0 valid CAD entities.')
  return { entities: clean, summary: String(obj.summary || `Generated ${clean.length} CAD entities`) }
}
