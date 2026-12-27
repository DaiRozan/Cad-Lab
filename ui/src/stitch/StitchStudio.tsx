import { useEffect, useMemo, useRef, useState } from 'react'
import { callAiChat, getPreset, isAiReady, loadAiConfig, type AiConfig } from '../ai/aiProviders'
import AiSettingsModal from '../ai/AiSettingsModal'
import FloorPlan3D from './FloorPlan3D'
import {
  applyGlobalChat,
  applyInlineEdit,
  buildFloorPlan,
  exportModelToDxf,
  type FloorPlanModel,
  type PlanElement,
} from './floorplanEngine'

interface ChatMsg {
  role: 'user' | 'assistant'
  text: string
  steps?: string[]
}

interface Props {
  initialPrompt?: string
  onBackHome: () => void
}

const MINI_QUICK_ACTIONS = ['wider 500mm', 'narrow 500mm', 'move right 400mm', 'move up 400mm', 'delete']
const DEFAULT_CHAT_WIDTH = 348
const MIN_CHAT_WIDTH = 240
const MAX_CHAT_ABS = 680
const CHAT_WIDTH_KEY = 'cadlab_chat_width'
const STUDIO_AUTOSAVE_KEY = 'cadlab_studio_autosave_v1'

function loadStudioSave(): { model: FloorPlanModel; messages: ChatMsg[]; savedAt: string } | null {
  try {
    const raw = window.localStorage.getItem(STUDIO_AUTOSAVE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { model?: FloorPlanModel; messages?: ChatMsg[]; savedAt?: string }
    if (!parsed.model?.elements?.length) return null
    return { model: parsed.model, messages: Array.isArray(parsed.messages) ? parsed.messages : [], savedAt: parsed.savedAt || '' }
  } catch {
    return null
  }
}

function loadChatWidth(): number {
  try {
    const n = Number(window.localStorage.getItem(CHAT_WIDTH_KEY))
    return Number.isFinite(n) && n >= MIN_CHAT_WIDTH && n <= MAX_CHAT_ABS ? n : DEFAULT_CHAT_WIDTH
  } catch {
    return DEFAULT_CHAT_WIDTH
  }
}

// Render simple **bold** spans safely without dangerouslySetInnerHTML
function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith('**') && part.endsWith('**') ? (
          <strong key={i} className="font-semibold text-[#f1f3f4]">
            {part.slice(2, -2)}
          </strong>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  )
}

export default function StitchStudio({ initialPrompt, onBackHome }: Props) {
  const restored = useMemo(() => (initialPrompt ? null : loadStudioSave()), [initialPrompt])
  const [model, setModel] = useState<FloorPlanModel>(() =>
    restored?.model ?? buildFloorPlan(initialPrompt || 'Design a 3BHK house 15m x 11m with modern kitchen'),
  )
  const [aiCfg, setAiCfg] = useState<AiConfig>(() => loadAiConfig())
  const [showAiModal, setShowAiModal] = useState(false)
  const [inlineBusy, setInlineBusy] = useState(false)
  const [canvasMode, setCanvasMode] = useState<'2d' | '3d'>('2d')
  const [history, setHistory] = useState<FloorPlanModel[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [inlinePos, setInlinePos] = useState<{ x: number; y: number } | null>(null)
  const [inlineInput, setInlineInput] = useState('')
  const [chatInput, setChatInput] = useState('')
  const [messages, setMessages] = useState<ChatMsg[]>(() => {
    if (restored?.messages?.length) return restored.messages
    const start = buildFloorPlan(initialPrompt || 'Design a 3BHK house 15m x 11m with modern kitchen')
    return [
      {
        role: 'assistant',
        text: `Planned **${start.title}** (${(start.widthMm / 1000).toFixed(1)}m × ${(start.depthMm / 1000).toFixed(1)}m). Gross: ${start.grossAreaSqm} m², Carpet: ${start.carpetAreaSqm} m² (${start.carpetAreaSqft} ft²). Switch to **3D** to orbit, or double-click any element to edit inline.`,
        steps: start.planSteps,
      },
    ]
  })
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const splitRef = useRef<HTMLDivElement | null>(null)
  const dragStartRef = useRef<{ x: number; width: number } | null>(null)
  const [chatWidth, setChatWidth] = useState<number>(loadChatWidth)
  const [draggingSplit, setDraggingSplit] = useState(false)
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true,
  )

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const onChange = () => setIsDesktop(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const getMaxChatWidth = () => {
    const containerW = splitRef.current?.getBoundingClientRect().width ?? window.innerWidth
    return Math.max(MIN_CHAT_WIDTH + 60, Math.min(MAX_CHAT_ABS, Math.floor(containerW * 0.58)))
  }

  const clampChatWidth = (w: number) => Math.round(Math.max(MIN_CHAT_WIDTH, Math.min(getMaxChatWidth(), w)))

  const persistChatWidth = (w: number) => {
    try {
      window.localStorage.setItem(CHAT_WIDTH_KEY, String(w))
    } catch {
      // session width still applies
    }
  }

  const onSplitPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDesktop) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragStartRef.current = { x: e.clientX, width: chatWidth }
    setDraggingSplit(true)
  }

  const onSplitPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current
    if (!start) return
    const next = clampChatWidth(start.width + (start.x - e.clientX))
    setChatWidth(next)
  }

  const onSplitPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current
    if (!start) return
    dragStartRef.current = null
    setDraggingSplit(false)
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {}
    const finalWidth = clampChatWidth(start.width + (start.x - e.clientX))
    setChatWidth(finalWidth)
    persistChatWidth(finalWidth)
  }

  const onSplitKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null
    if (e.key === 'ArrowLeft') next = clampChatWidth(chatWidth + 16)
    else if (e.key === 'ArrowRight') next = clampChatWidth(chatWidth - 16)
    else if (e.key === 'Home') next = MIN_CHAT_WIDTH
    else if (e.key === 'End') next = getMaxChatWidth()
    if (next !== null) {
      e.preventDefault()
      setChatWidth(next)
      persistChatWidth(next)
    }
  }

  const selectedEl = useMemo(
    () => model.elements.find((e) => e.id === selectedId) ?? null,
    [model.elements, selectedId],
  )

  const viewBox = useMemo(() => {
    let minX = 0, minY = 0, maxX = model.widthMm, maxY = model.depthMm
    for (const e of model.elements) {
      minX = Math.min(minX, e.x)
      minY = Math.min(minY, e.y)
      maxX = Math.max(maxX, e.x + e.w)
      maxY = Math.max(maxY, e.y + e.h)
    }
    const pad = 1200
    return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 }
  }, [model])

  const commitModel = (next: FloorPlanModel, reply: string, userText: string, steps?: string[]) => {
    setHistory((h) => [...h, model])
    setModel(next)
    setMessages((m) => [
      ...m,
      { role: 'user', text: userText },
      { role: 'assistant', text: reply, steps },
    ])
  }

  const handleUndo = () => {
    if (!history.length) return
    const prev = history[history.length - 1]
    setHistory((h) => h.slice(0, -1))
    setModel(prev)
    setInlinePos(null)
    setMessages((m) => [...m, { role: 'assistant', text: 'Reverted to previous checkpoint.' }])
  }

  const handleChatSend = (e: React.FormEvent) => {
    e.preventDefault()
    const txt = chatInput.trim()
    if (!txt) return
    setChatInput('')
    if (txt.toLowerCase() === 'undo') {
      handleUndo()
      return
    }
    const { next, reply } = applyGlobalChat(model, txt)
    commitModel(next, reply, txt, next !== model ? next.planSteps : undefined)
  }

  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        window.localStorage.setItem(STUDIO_AUTOSAVE_KEY, JSON.stringify({ model, messages: messages.slice(-40), savedAt: new Date().toISOString() }))
      } catch {}
    }, 300)
    return () => window.clearTimeout(t)
  }, [model, messages])

  useEffect(() => {
    const sync = () => setAiCfg(loadAiConfig())
    window.addEventListener('cadlab-ai-config-changed', sync)
    return () => window.removeEventListener('cadlab-ai-config-changed', sync)
  }, [])

  const handleInlineSubmit = async (instruction: string) => {
    if (!selectedEl || !instruction.trim()) return
    if (isAiReady(aiCfg)) {
      setInlineBusy(true)
      try {
        const sys = `You edit one architectural floor-plan element (mm units). Return ONLY JSON: {"delete":false,"summary":"short note","patch":{"label":"...","x":0,"y":0,"w":3000,"h":3000}} with only changed keys. If user asks to delete/remove, return {"delete":true,"summary":"Deleted"}.`
        const { content } = await callAiChat(aiCfg, sys, `Element: ${JSON.stringify(selectedEl)}\nRequest: ${instruction}`, 260)
        const m = content.match(/\{[\s\S]*\}/)
        if (!m) throw new Error('Model returned non-JSON.')
        const parsed = JSON.parse(m[0]) as { delete?: boolean; summary?: string; patch?: Partial<PlanElement> }
        if (parsed.delete) {
          const next = { ...model, elements: model.elements.filter((e) => e.id !== selectedEl.id) }
          commitModel(next, `**${selectedEl.label}** (AI · ${aiCfg.model}): ${parsed.summary || 'Deleted element'}`, `@${selectedEl.label}: ${instruction}`)
          setInlinePos(null); setSelectedId(null); setInlineInput('')
          return
        }
        const p = parsed.patch || {}
        const nextEl: PlanElement = {
          ...selectedEl,
          ...(typeof p.label === 'string' ? { label: p.label.slice(0, 60) } : {}),
          ...(typeof p.x === 'number' && Number.isFinite(p.x) ? { x: Math.max(-5000, Math.min(50000, p.x)) } : {}),
          ...(typeof p.y === 'number' && Number.isFinite(p.y) ? { y: Math.max(-5000, Math.min(50000, p.y)) } : {}),
          ...(typeof p.w === 'number' && Number.isFinite(p.w) ? { w: Math.max(200, Math.min(30000, p.w)) } : {}),
          ...(typeof p.h === 'number' && Number.isFinite(p.h) ? { h: Math.max(200, Math.min(30000, p.h)) } : {}),
        }
        const next = { ...model, elements: model.elements.map((e) => (e.id === selectedEl.id ? nextEl : e)) }
        commitModel(next, `**${selectedEl.label}** (AI · ${aiCfg.model}): ${parsed.summary || 'Applied edit'}`, `@${selectedEl.label}: ${instruction}`)
        setInlineInput('')
        return
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'AI error'
        setMessages((prev) => [...prev, { role: 'assistant', text: `AI edit error (${msg}) — used local fallback.` }])
      } finally {
        setInlineBusy(false)
      }
    }
    const { next, reply } = applyInlineEdit(model, selectedEl.id, instruction)
    commitModel(next, `**${selectedEl.label}** (local): ${reply}`, `@${selectedEl.label}: ${instruction}`)
    setInlineInput('')
    if (/\b(delete|remove)\b/i.test(instruction)) {
      setInlinePos(null)
      setSelectedId(null)
    }
  }

  const openInlineAtCoords = (el: PlanElement, clientX: number, clientY: number) => {
    setSelectedId(el.id)
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return
    const lx = Math.min(Math.max(16, clientX - rect.left + 10), Math.max(16, rect.width - 336))
    const ly = Math.min(Math.max(16, clientY - rect.top + 10), Math.max(16, rect.height - 220))
    setInlinePos({ x: lx, y: ly })
    setInlineInput('')
  }

  const openInlineAt = (el: PlanElement, ev: React.MouseEvent) => {
    ev.stopPropagation()
    openInlineAtCoords(el, ev.clientX, ev.clientY)
  }

  const downloadDxf = () => {
    const blob = new Blob([exportModelToDxf(model)], { type: 'application/dxf' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${model.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.dxf`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div
      ref={splitRef}
      className={`flex h-full min-h-0 flex-col bg-[#111216] text-[#f1f3f4] lg:flex-row ${draggingSplit ? 'cursor-col-resize select-none' : ''}`}
    >
      {showAiModal && <AiSettingsModal onClose={() => setShowAiModal(false)} onSaved={setAiCfg} />}
      {/* Left / Main Interactive Canvas (2D SVG or Live 3D Dollhouse) */}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Minimal Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-[#141519] px-4 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onBackHome}
              className="shrink-0 rounded-full border border-white/[0.09] bg-white/[0.03] px-3 py-1 text-[#d4d8df] transition hover:border-white/25 hover:text-white"
            >
              ← Prompt
            </button>
            <div className="min-w-0 truncate">
              <span className="font-semibold text-[#f1f3f4]">{model.title}</span>
              <span className="num ml-2 text-[#9aa0a6]">
                {(model.widthMm / 1000).toFixed(1)}×{(model.depthMm / 1000).toFixed(1)}m · {model.carpetAreaSqm} m²
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Clean 2D / 3D Segmented Toggle */}
            <div role="group" aria-label="Canvas mode" className="flex rounded-full border border-white/[0.09] bg-[#111216] p-0.5 text-[11px] font-medium">
              <button
                type="button"
                aria-pressed={canvasMode === '2d'}
                onClick={() => { setCanvasMode('2d'); setInlinePos(null) }}
                className={`rounded-full px-3 py-1 transition ${canvasMode === '2d' ? 'bg-white/[0.12] text-white' : 'text-[#9aa0a6] hover:text-white'}`}
              >
                2D
              </button>
              <button
                type="button"
                aria-pressed={canvasMode === '3d'}
                onClick={() => { setCanvasMode('3d'); setInlinePos(null) }}
                className={`rounded-full px-3 py-1 transition ${canvasMode === '3d' ? 'bg-[#8ab4f8]/20 text-[#aecbfa]' : 'text-[#9aa0a6] hover:text-white'}`}
              >
                3D
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowAiModal(true)}
              className={`rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                isAiReady(aiCfg)
                  ? 'border-[#14532d] bg-[#052e16]/70 text-[#86efac]'
                  : 'border-[#713f12] bg-[#2a1f0b]/80 text-[#fde047]'
              }`}
            >
              {isAiReady(aiCfg) ? `AI: ${getPreset(aiCfg.provider).name.replace('Google ', '').replace(' NIM', '')}` : 'AI Key'}
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={!history.length}
              className="rounded-full border border-white/[0.09] bg-white/[0.03] px-3 py-1 text-[#d4d8df] transition hover:border-white/25 disabled:opacity-35"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={downloadDxf}
              className="rounded-full bg-[#f1f3f4] px-3.5 py-1 font-semibold text-[#111216] transition hover:bg-white"
            >
              DXF
            </button>
          </div>
        </div>

        {/* Canvas Container */}
        <div
          ref={canvasRef}
          className="relative flex-1 overflow-hidden bg-[#111216]"
          style={
            canvasMode === '2d'
              ? {
                  backgroundImage: 'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.05) 1px, transparent 0)',
                  backgroundSize: '26px 26px',
                }
              : undefined
          }
          onClick={() => {
            if (canvasMode === '2d') {
              setInlinePos(null)
              setSelectedId(null)
            }
          }}
        >
          {canvasMode === '3d' ? (
            <FloorPlan3D
              model={model}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onDoubleClickElement={openInlineAtCoords}
            />
          ) : (
            <svg
              viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
              className="h-full w-full select-none"
            >
              <g transform={`translate(0, ${model.depthMm}) scale(1, -1)`}>
                {['room', 'furniture', 'wall', 'door', 'window', 'column'].map((kind) =>
                  model.elements
                    .filter((e) => e.kind === kind)
                    .map((el) => {
                      const isSel = el.id === selectedId
                      return (
                        <g
                          key={el.id}
                          className="cursor-pointer"
                          onClick={(ev) => { ev.stopPropagation(); setSelectedId(el.id) }}
                          onDoubleClick={(ev) => openInlineAt(el, ev)}
                        >
                          <rect
                            x={el.x}
                            y={el.y}
                            width={el.w}
                            height={el.h}
                            fill={el.fill}
                            stroke={isSel ? '#8ab4f8' : el.color}
                            strokeWidth={isSel ? 90 : el.kind === 'wall' ? 35 : 22}
                          />
                          {(el.kind === 'room' || el.kind === 'furniture') && (
                            <text
                              x={el.x + el.w / 2}
                              y={
                                el.kind !== 'room'
                                  ? -(el.y + el.h / 2)
                                  : el.id === 'room_living' || el.id.startsWith('room_bed_b_')
                                    ? -(el.y + el.h * 0.84)
                                    : el.id === 'room_kitchen' || el.id.startsWith('room_bed_t_') || el.id === 'room_bed_1'
                                      ? -(el.y + el.h * 0.22)
                                      : -(el.y + el.h / 2)
                              }
                              transform="scale(1, -1)"
                              textAnchor="middle"
                              dominantBaseline="middle"
                              fill={el.kind === 'room' ? '#e8edf7' : '#cbd5e1'}
                              fontSize={el.kind === 'room' ? Math.max(145, Math.min(220, Math.round(el.w * 0.075))) : 140}
                              fontWeight={el.kind === 'room' ? '600' : '400'}
                              opacity={el.kind === 'room' ? 0.92 : 0.85}
                            >
                              {el.label}
                              {el.kind === 'room' ? ` (${((el.w * el.h) / 1e6).toFixed(1)} m²)` : ''}
                            </text>
                          )}
                        </g>
                      )
                    }),
                )}
                <line x1={0} y1={-600} x2={model.widthMm} y2={-600} stroke="#8ab4f8" strokeWidth={24} opacity={0.75} />
                <text
                  x={model.widthMm / 2}
                  y={880}
                  transform="scale(1, -1)"
                  textAnchor="middle"
                  fill="#aecbfa"
                  fontSize={280}
                >
                  {model.widthMm} mm ({(model.widthMm / 1000).toFixed(1)} m)
                </text>
              </g>
            </svg>
          )}

          {canvasMode === '2d' && (
            <div className="pointer-events-none absolute bottom-3 left-3 rounded-full border border-white/[0.08] bg-[#141519]/75 px-3 py-1 text-[11px] text-[#9aa0a6] backdrop-blur-md">
              Double-click any element for inline AI edit
            </div>
          )}

          {/* VS Code–style Double-Click Inline Mini Chat Agent */}
          {selectedEl && inlinePos && (
            <div
              role="dialog"
              aria-label={`Inline AI edit for ${selectedEl.label}`}
              className="absolute z-30 w-80 rounded-2xl border border-[#8ab4f8]/40 bg-[#18191f]/92 p-3 shadow-2xl backdrop-blur-xl"
              style={{ left: inlinePos.x, top: inlinePos.y }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-white">{selectedEl.label}</div>
                  <div className="num text-[11px] text-[#9aa0a6]">
                    {selectedEl.layer} · {(selectedEl.w / 1000).toFixed(2)}m × {(selectedEl.h / 1000).toFixed(2)}m
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInlinePos(null)}
                  className="rounded-full px-1.5 py-0.5 text-xs text-[#9aa0a6] hover:bg-white/[0.08] hover:text-white"
                >
                  ✕
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  handleInlineSubmit(inlineInput)
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  autoFocus
                  value={inlineInput}
                  onChange={(e) => setInlineInput(e.target.value)}
                  placeholder="wider 600mm, rename to Study…"
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#111216] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#8ab4f8] focus-visible:outline-none"
                />
                <button
                  type="submit"
                  disabled={inlineBusy}
                  className="rounded-xl bg-[#f1f3f4] px-3 py-1.5 text-xs font-semibold text-[#111216] hover:bg-white disabled:opacity-50"
                >
                  {inlineBusy ? '…' : 'Fix'}
                </button>
              </form>
              <div className="mt-1.5 flex items-center justify-between text-[9.5px]">
                <span className={isAiReady(aiCfg) ? 'text-[#86efac]' : 'text-[#fde047]'}>
                  {isAiReady(aiCfg) ? `● ${getPreset(aiCfg.provider).name} · ${aiCfg.model}` : '○ Local mode (no key)'}
                </span>
                <button type="button" onClick={() => setShowAiModal(true)} className="text-[#93c5fd] hover:underline">
                  {isAiReady(aiCfg) ? 'AI Settings' : 'Connect AI'}
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {MINI_QUICK_ACTIONS.map((qa) => (
                  <button
                    key={qa}
                    type="button"
                    onClick={() => handleInlineSubmit(qa)}
                    className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] text-[#d4d8df] hover:border-white/25 hover:text-white"
                  >
                    {qa}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Draggable Split-Pane Resize Handle */}
      {isDesktop && (
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Resize Architect Agent panel"
          aria-valuemin={MIN_CHAT_WIDTH}
          aria-valuemax={MAX_CHAT_ABS}
          aria-valuenow={chatWidth}
          title="Drag to resize · Double-click to reset"
          onPointerDown={onSplitPointerDown}
          onPointerMove={onSplitPointerMove}
          onPointerUp={onSplitPointerUp}
          onPointerCancel={onSplitPointerUp}
          onDoubleClick={() => {
            setChatWidth(DEFAULT_CHAT_WIDTH)
            persistChatWidth(DEFAULT_CHAT_WIDTH)
          }}
          onKeyDown={onSplitKeyDown}
          className="group relative z-20 flex w-2.5 -mx-[5px] shrink-0 cursor-col-resize items-center justify-center focus-visible:outline-none"
        >
          <span
            className={`h-full transition-colors ${
              draggingSplit
                ? 'w-[2px] bg-[#8ab4f8]'
                : 'w-px bg-white/[0.08] group-hover:w-[2px] group-hover:bg-[#8ab4f8]/70 group-focus-visible:w-[2px] group-focus-visible:bg-[#8ab4f8]'
            }`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute h-9 w-[4px] rounded-full transition-opacity ${
              draggingSplit
                ? 'bg-[#8ab4f8] opacity-100'
                : 'bg-white/35 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
            }`}
          />
        </div>
      )}

      {/* Right-Side AI Architect Chat */}
      <aside
        aria-label="AI CAD Chat"
        style={isDesktop ? { width: `${chatWidth}px` } : undefined}
        className="flex min-h-[220px] shrink-0 flex-col border-t border-white/[0.08] bg-[#141519] lg:min-h-0 lg:border-t-0"
      >
        <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-[#f1f3f4]">Architect Agent</h3>
            <p className="text-[11px] text-[#9aa0a6]">Live planning &amp; edits</p>
          </div>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-medium text-[#aecbfa]">
            {model.bhk}BHK
          </span>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          {messages.map((m, i) => (
            <div
              key={i}
              className={`rounded-2xl border p-3 ${
                m.role === 'user'
                  ? 'ml-6 border-white/10 bg-[#1f2636] text-[#f1f3f4]'
                  : 'mr-2 border-white/[0.07] bg-[#1a1b21] text-[#d4d8df]'
              }`}
            >
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-[#9aa0a6]">
                {m.role === 'user' ? 'You' : 'Agent'}
              </div>
              <p className="leading-relaxed">
                <RichText text={m.text} />
              </p>
              {m.steps && (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-[#9aa0a6]">
                  {m.steps.map((s, si) => (
                    <li key={si}>{s}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={handleChatSend} className="border-t border-white/[0.07] p-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="e.g. 3BHK 16×12m, add balcony, undo"
              className="min-w-0 flex-1 rounded-full border border-white/10 bg-[#111216] px-3.5 py-2 text-xs text-white outline-none focus:border-[#8ab4f8] focus-visible:outline-none"
            />
            <button
              type="submit"
              className="rounded-full bg-[#f1f3f4] px-4 py-2 text-xs font-semibold text-[#111216] transition hover:bg-white"
            >
              Send
            </button>
          </div>
        </form>
      </aside>
    </div>
  )
}
