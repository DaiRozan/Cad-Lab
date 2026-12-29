import { useId, useState } from 'react'
import { BLOCK_LIBRARY, blockArcPath, getBlockDef } from './blocks'
import type { CadDocument, CadEntity, DimensionStyle } from './types'

export type HatchChoice = NonNullable<CadEntity['hatchPattern']>

const HATCH_PATTERNS: { id: HatchChoice; label: string; desc: string }[] = [
  { id: 'solid', label: 'SOLID', desc: 'Solid fill' },
  { id: 'angle', label: 'ANGLE', desc: 'Crossed 90°' },
  { id: 'ansi31', label: 'ANSI31', desc: 'Diagonal 45°' },
  { id: 'ansi32', label: 'ANSI32', desc: 'Double steel' },
  { id: 'ansi33', label: 'ANSI33', desc: 'Dashed steel' },
  { id: 'ansi34', label: 'ANSI34', desc: 'Triple lines' },
  { id: 'concrete', label: 'CONCRETE', desc: 'Aggregate' },
  { id: 'brick', label: 'BRICK', desc: 'Masonry' },
  { id: 'steel', label: 'STEEL', desc: 'Heavy hatch' },
]

function PatternPreviewSvg({
  pattern,
  color,
  color2,
  angle,
  scale,
  isGrad,
}: {
  pattern: HatchChoice
  color: string
  color2: string
  angle: number
  scale: number
  isGrad: boolean
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const gradId = `dlg-grad-${uid}`
  const patId = `dlg-pat-${uid}`
  const s = Math.max(0.4, Math.min(3, scale))
  const step = 10 * s
  return (
    <svg viewBox="0 0 120 90" className="h-full w-full rounded border border-[#32405a] bg-[#090d14]">
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={color} />
          <stop offset="100%" stopColor={color2} />
        </linearGradient>
        <pattern id={patId} width={step} height={step} patternUnits="userSpaceOnUse" patternTransform={`rotate(${angle})`}>
          {pattern === 'solid' && <rect width={step} height={step} fill={color} fillOpacity="0.85" />}
          {pattern === 'angle' && <path d={`M0 0h${step}M0 0v${step}`} stroke={color} strokeWidth="1.4" />}
          {(pattern === 'ansi31' || pattern === 'steel') && <line x1="0" y1="0" x2="0" y2={step} stroke={color} strokeWidth={pattern === 'steel' ? 2.4 : 1.4} />}
          {pattern === 'ansi32' && <path d={`M0 0v${step}M${step * 0.28} 0v${step}`} stroke={color} strokeWidth="1.2" />}
          {pattern === 'ansi33' && <line x1="0" y1="0" x2="0" y2={step} stroke={color} strokeWidth="1.5" strokeDasharray="4 2" />}
          {pattern === 'ansi34' && <path d={`M0 0v${step}M${step * 0.22} 0v${step}M${step * 0.44} 0v${step}`} stroke={color} strokeWidth="1.0" />}
          {pattern === 'brick' && <path d={`M0 0h${step}M0 ${step / 2}h${step}M${step / 2} 0v${step / 2}M0 ${step / 2}v${step / 2}`} stroke={color} strokeWidth="1.3" />}
          {pattern === 'concrete' && (
            <>
              <circle cx={step * 0.2} cy={step * 0.3} r="1.6" fill={color} />
              <circle cx={step * 0.75} cy={step * 0.65} r="1.3" fill={color} />
              <polygon points={`${step * 0.4},${step * 0.75} ${step * 0.6},${step * 0.9} ${step * 0.35},${step * 0.95}`} fill={color} opacity="0.85" />
            </>
          )}
        </pattern>
      </defs>
      <rect x="6" y="6" width="108" height="78" fill={isGrad ? `url(#${gradId})` : `url(#${patId})`} stroke={color} strokeWidth="1.4" />
    </svg>
  )
}

export function InputPromptDialog({
  title,
  label,
  defaultValue = '',
  placeholder,
  confirmText = 'OK',
  onConfirm,
  onClose,
}: {
  title: string
  label?: string
  defaultValue?: string
  placeholder?: string
  confirmText?: string
  onConfirm: (value: string) => void
  onClose: () => void
}) {
  const [val, setVal] = useState(defaultValue)
  return (
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-black/70 p-4"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onClose()
        }
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          const trimmed = val.trim()
          if (!trimmed) return
          onConfirm(trimmed)
          onClose()
        }}
        className="w-[min(92vw,380px)] rounded-lg border border-[#3b475f] bg-[#141923] p-4 text-xs text-[#e2e8f0] shadow-2xl"
      >
        <div className="mb-2 flex items-center justify-between font-semibold text-white">
          <span>{title}</span>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded px-1 text-[#94a3b8] hover:bg-[#1e2636] hover:text-white">×</button>
        </div>
        {label && <label className="mb-1.5 block text-[10.5px] text-[#9aa6ba]">{label}</label>}
        <input
          autoFocus
          value={val}
          onChange={(e) => setVal(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded border border-[#32405a] bg-[#0b0f17] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#3b82f6]"
        />
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded border border-[#334155] px-3 py-1 text-[#cbd5e1] hover:bg-[#1f293d]">Cancel</button>
          <button type="submit" disabled={!val.trim()} className="rounded bg-[#2563eb] px-4 py-1 font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-45">{confirmText}</button>
        </div>
      </form>
    </div>
  )
}

export function HatchGradientDialog({
  selectedCount,
  initialPattern,
  onApply,
  onClose,
}: {
  selectedCount: number
  initialPattern: HatchChoice
  onApply: (opts: { pattern: HatchChoice; angle: number; scale: number; color: string; color2: string }) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<'hatch' | 'gradient'>(initialPattern === 'gradient' ? 'gradient' : 'hatch')
  const [pattern, setPattern] = useState<HatchChoice>(initialPattern === 'gradient' ? 'ansi31' : initialPattern)
  const [angle, setAngle] = useState(45)
  const [scale, setScale] = useState(1.0)
  const [color, setColor] = useState('#38bdf8')
  const [color2, setColor2] = useState('#1e3a8a')

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Hatch and Gradient" className="flex max-h-[90vh] w-[min(95vw,540px)] flex-col overflow-hidden rounded-lg border border-[#3b475f] bg-[#141923] text-xs shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex shrink-0 items-center justify-between border-b border-[#242c3c] px-4 py-2.5 font-semibold text-white">
          <span>Hatch and Gradient</span>
          <button type="button" onClick={onClose} className="rounded px-1.5 py-0.5 text-[#94a3b8] hover:bg-[#1e2636] hover:text-white">×</button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mb-3 flex gap-1 border-b border-[#273041]">
          {(['hatch', 'gradient'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-1.5 capitalize ${tab === t ? 'border-b-2 border-[#3b82f6] bg-[#1b2333] font-medium text-white' : 'text-[#8892a6] hover:text-white'}`}>
              {t}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_148px]">
          {tab === 'hatch' ? (
            <div className="grid grid-cols-3 gap-1.5">
              {HATCH_PATTERNS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPattern(p.id)}
                  className={`flex flex-col items-center rounded border p-1.5 text-[9.5px] transition ${pattern === p.id ? 'border-[#3b82f6] bg-[#1e3a5f] text-white' : 'border-[#273041] bg-[#0d1118] text-[#cbd5e1] hover:border-[#475569]'}`}
                >
                  <div className="mb-1 h-7 w-full">
                    <PatternPreviewSvg pattern={p.id} color={color} color2={color2} angle={angle} scale={0.9} isGrad={false} />
                  </div>
                  <span className="font-semibold">{p.label}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-3 rounded border border-[#273041] bg-[#0d1118] p-3">
              <div className="text-[11px] text-[#cbd5e1]">Two-Color Linear Gradient Fill</div>
              <label className="flex items-center justify-between text-[#9aa6ba]">
                Start Color
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-6 w-12 rounded border border-[#32405a] bg-transparent" />
              </label>
              <label className="flex items-center justify-between text-[#9aa6ba]">
                End Color
                <input type="color" value={color2} onChange={(e) => setColor2(e.target.value)} className="h-6 w-12 rounded border border-[#32405a] bg-transparent" />
              </label>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <div className="h-24">
              <PatternPreviewSvg pattern={pattern} color={color} color2={color2} angle={angle} scale={scale} isGrad={tab === 'gradient'} />
            </div>
            <label className="flex flex-col gap-0.5 text-[10px] text-[#9aa6ba]">
              Color
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-5 w-full rounded border border-[#32405a] bg-transparent" />
            </label>
            <label className="flex flex-col gap-0.5 text-[10px] text-[#9aa6ba]">
              Angle ({angle}°)
              <input type="range" min={0} max={180} step={15} value={angle} onChange={(e) => setAngle(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-0.5 text-[10px] text-[#9aa6ba]">
              Scale ({scale.toFixed(1)})
              <input type="range" min={0.4} max={2.5} step={0.1} value={scale} onChange={(e) => setScale(Number(e.target.value))} />
            </label>
          </div>
        </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#242c3c] bg-[#11151f] px-4 py-2.5">
          <span className="text-[10px] text-[#94a3b8]">
            {selectedCount > 0 ? `Applies to ${selectedCount} selected object(s)` : 'Select a rectangle after clicking OK'}
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded border border-[#334155] px-3 py-1 text-[#cbd5e1] hover:bg-[#1f293d]">Cancel</button>
            <button
              type="button"
              onClick={() => {
                onApply({ pattern: tab === 'gradient' ? 'gradient' : pattern, angle, scale, color, color2 })
                onClose()
              }}
              className="rounded bg-[#2563eb] px-4 py-1 font-semibold text-white hover:bg-[#1d4ed8]"
            >
              OK
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function DimensionStyleDialog({
  styles,
  activeId,
  onSetCurrent,
  onAddStyle,
  onUpdateStyle,
  onClose,
}: {
  styles: DimensionStyle[]
  activeId: string
  onSetCurrent: (id: string) => void
  onAddStyle: (style: DimensionStyle) => void
  onUpdateStyle: (id: string, patch: Partial<DimensionStyle>) => void
  onClose: () => void
}) {
  const [selectedId, setSelectedId] = useState(activeId)
  const [creating, setCreating] = useState(false)
  const st = styles.find((s) => s.id === selectedId) ?? styles[0]

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Dimension Style Manager" className="flex max-h-[90vh] w-[min(95vw,580px)] flex-col overflow-hidden rounded-lg border border-[#3b475f] bg-[#141923] text-xs shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex shrink-0 items-center justify-between border-b border-[#242c3c] px-4 py-2.5 font-semibold text-white">
          <span>Dimension Style Manager</span>
          <button type="button" onClick={onClose} className="rounded px-1.5 py-0.5 text-[#94a3b8] hover:bg-[#1e2636] hover:text-white">×</button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-4 sm:grid-cols-[150px_1fr_104px]">
          <div className="rounded border border-[#273041] bg-[#0b0f17] p-1">
            {styles.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedId(s.id)}
                className={`mb-0.5 flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] ${selectedId === s.id ? 'bg-[#1e3a5f] text-white' : 'text-[#cbd5e1] hover:bg-[#192233]'}`}
              >
                <span>{s.name}</span>
                {s.id === activeId && <span className="text-[9px] text-[#4ade80]">●</span>}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2">
            <svg viewBox="0 0 220 120" className="h-32 w-full rounded border border-[#273041] bg-[#090d14]">
              <path d="M40 38 H165 V95 H95 A30 30 0 1 1 40 75 Z" fill="none" stroke="#94a3b8" strokeWidth="1.4" />
              <line x1="40" y1="20" x2="165" y2="20" stroke={st.color} strokeWidth="1" />
              <line x1="40" y1="15" x2="40" y2="35" stroke={st.color} strokeWidth="0.7" />
              <line x1="165" y1="15" x2="165" y2="35" stroke={st.color} strokeWidth="0.7" />
              <text x="102" y="15" fill={st.color} textAnchor="middle" fontSize={10 * (st.textHeight / 0.8)}>
                {(125).toFixed(st.precision)}{st.unitSuffix}
              </text>
              <line x1="185" y1="38" x2="185" y2="95" stroke={st.color} strokeWidth="1" />
              <text x="190" y="70" fill={st.color} fontSize={9.5 * (st.textHeight / 0.8)}>
                {(57).toFixed(st.precision)}
              </text>
              <circle cx="65" cy="80" r="14" fill="none" stroke={st.color} strokeWidth="0.8" />
              <text x="48" y="109" fill={st.color} fontSize="9">R{(14).toFixed(st.precision)}</text>
            </svg>
            <div className="grid grid-cols-2 gap-2 text-[10px] text-[#cbd5e1]">
              <label className="flex items-center justify-between gap-1">
                Color
                <input type="color" value={st.color} onChange={(e) => onUpdateStyle(st.id, { color: e.target.value })} className="h-5 w-10 rounded border border-[#32405a] bg-transparent" />
              </label>
              <label className="flex items-center justify-between gap-1">
                Precision
                <select value={st.precision} onChange={(e) => onUpdateStyle(st.id, { precision: Number(e.target.value) })} className="rounded border border-[#32405a] bg-[#0b0f17] px-1.5 py-0.5">
                  {[0, 1, 2, 3].map((p) => <option key={p} value={p}>{p} dec</option>)}
                </select>
              </label>
              <label className="flex items-center justify-between gap-1">
                Height
                <input type="number" step="0.05" min="0.4" max="1.6" value={st.textHeight} onChange={(e) => onUpdateStyle(st.id, { textHeight: Number(e.target.value) || 0.8 })} className="w-16 rounded border border-[#32405a] bg-[#0b0f17] px-1.5 py-0.5" />
              </label>
              <label className="flex items-center justify-between gap-1">
                Suffix
                <input value={st.unitSuffix} onChange={(e) => onUpdateStyle(st.id, { unitSuffix: e.target.value })} className="w-16 rounded border border-[#32405a] bg-[#0b0f17] px-1.5 py-0.5" />
              </label>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <button type="button" onClick={() => onSetCurrent(st.id)} className="rounded bg-[#2563eb] py-1 font-semibold text-white hover:bg-[#1d4ed8]">Set Current</button>
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="rounded border border-[#334155] bg-[#1a2232] py-1 text-[#e2e8f0] hover:bg-[#243047]"
            >
              New...
            </button>
            <button type="button" onClick={onClose} className="mt-auto rounded border border-[#334155] py-1 text-[#cbd5e1] hover:bg-[#1f293d]">Close</button>
          </div>
        </div>
      </div>
      {creating && (
        <InputPromptDialog
          title="Create New Dimension Style"
          label="Style name:"
          defaultValue={`Custom-${styles.length + 1}`}
          confirmText="Create"
          onConfirm={(name) => {
            const ns: DimensionStyle = { ...st, id: `ds_${Date.now()}`, name }
            onAddStyle(ns)
            setSelectedId(ns.id)
          }}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  )
}

export function InsertBlockDialog({
  onInsertExact,
  onPickOnScreen,
  onClose,
}: {
  onInsertExact: (opts: { blockName: string; x: number; y: number; scale: number; rotationDeg: number }) => void
  onPickOnScreen: (blockName: string) => void
  onClose: () => void
}) {
  const [blockName, setBlockName] = useState('Chair')
  const [onScreen, setOnScreen] = useState(true)
  const [x, setX] = useState(15)
  const [y, setY] = useState(10)
  const [scale, setScale] = useState(2.0)
  const [rotationDeg, setRotationDeg] = useState(0)
  const def = getBlockDef(blockName)

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Insert Block" className="flex max-h-[90vh] w-[min(94vw,460px)] flex-col overflow-hidden rounded-lg border border-[#3b475f] bg-[#141923] text-xs shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex shrink-0 items-center justify-between border-b border-[#242c3c] px-4 py-2.5 font-semibold text-white">
          <span>Insert Block</span>
          <button type="button" onClick={onClose} className="rounded px-1.5 py-0.5 text-[#94a3b8] hover:bg-[#1e2636] hover:text-white">×</button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[96px_1fr]">
          <div className="grid h-24 place-items-center rounded border border-[#273041] bg-[#090d14] text-[#93c5fd]">
            {def && (
              <svg viewBox={`${-Math.max(def.w, def.h) * 0.75} ${-Math.max(def.w, def.h) * 0.75} ${Math.max(def.w, def.h) * 1.5} ${Math.max(def.w, def.h) * 1.5}`} className="h-20 w-20" stroke="currentColor" strokeWidth={Math.max(0.06, Math.max(def.w, def.h) * 0.04)} fill="none">
                {def.shapes.map((s, idx) =>
                  s.kind === 'rect' ? <rect key={idx} x={s.x} y={s.y} width={s.w} height={s.h} />
                    : s.kind === 'circle' ? <circle key={idx} cx={s.cx} cy={s.cy} r={s.r} />
                      : s.kind === 'line' ? <line key={idx} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
                        : <path key={idx} d={blockArcPath(s.cx, s.cy, s.r, s.startDeg, s.endDeg)} />,
                )}
              </svg>
            )}
          </div>
          <div className="space-y-2">
            <label className="flex flex-col gap-1 text-[#9aa6ba]">
              Name
              <select value={blockName} onChange={(e) => setBlockName(e.target.value)} className="rounded border border-[#32405a] bg-[#0b0f17] px-2 py-1 text-white">
                {BLOCK_LIBRARY.map((b) => <option key={b.name} value={b.name}>{b.name} ({b.category})</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-[#cbd5e1]">
              <input type="checkbox" checked={onScreen} onChange={(e) => setOnScreen(e.target.checked)} />
              Specify insertion point on-screen
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 text-[10.5px] sm:grid-cols-2">
          <div className="space-y-1.5 rounded border border-[#273041] bg-[#0d1118] p-2">
            <div className="font-semibold text-[#cbd5e1]">Insertion Point</div>
            <label className="flex items-center justify-between text-[#9aa6ba]">X <input type="number" disabled={onScreen} value={x} onChange={(e) => setX(Number(e.target.value))} className="w-20 rounded border border-[#32405a] bg-[#141923] px-1.5 py-0.5 text-white disabled:opacity-40" /></label>
            <label className="flex items-center justify-between text-[#9aa6ba]">Y <input type="number" disabled={onScreen} value={y} onChange={(e) => setY(Number(e.target.value))} className="w-20 rounded border border-[#32405a] bg-[#141923] px-1.5 py-0.5 text-white disabled:opacity-40" /></label>
          </div>
          <div className="space-y-1.5 rounded border border-[#273041] bg-[#0d1118] p-2">
            <div className="font-semibold text-[#cbd5e1]">Scale &amp; Rotation</div>
            <label className="flex items-center justify-between text-[#9aa6ba]">Scale <input type="number" step="0.25" min="0.25" value={scale} onChange={(e) => setScale(Number(e.target.value) || 1)} className="w-20 rounded border border-[#32405a] bg-[#141923] px-1.5 py-0.5 text-white" /></label>
            <label className="flex items-center justify-between text-[#9aa6ba]">Angle° <input type="number" step="15" value={rotationDeg} onChange={(e) => setRotationDeg(Number(e.target.value) || 0)} className="w-20 rounded border border-[#32405a] bg-[#141923] px-1.5 py-0.5 text-white" /></label>
          </div>
        </div>
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-[#242c3c] bg-[#11151f] px-4 py-2.5">
          <button type="button" onClick={onClose} className="rounded border border-[#334155] px-3 py-1 text-[#cbd5e1]">Cancel</button>
          <button
            type="button"
            onClick={() => {
              if (onScreen) onPickOnScreen(blockName)
              else onInsertExact({ blockName, x, y, scale, rotationDeg })
              onClose()
            }}
            className="rounded bg-[#2563eb] px-4 py-1 font-semibold text-white hover:bg-[#1d4ed8]"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  )
}

export function DesignCenterDialog({
  docs,
  onLoadTemplate,
  onSelectDoc,
  onPickBlock,
  onClose,
}: {
  docs: CadDocument[]
  onLoadTemplate: (id: '30x20' | '36x24' | '15x10m') => void
  onSelectDoc: (id: string) => void
  onPickBlock: (name: string) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<'Templates' | 'Blocks' | 'Open Drawings'>('Templates')
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Design Center" className="flex max-h-[90vh] w-[min(95vw,620px)] flex-col overflow-hidden rounded-lg border border-[#3b475f] bg-[#141923] text-xs shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex shrink-0 items-center justify-between border-b border-[#242c3c] px-4 py-2.5 font-semibold text-white">
          <span>Design Center</span>
          <button type="button" onClick={onClose} className="rounded px-1.5 py-0.5 text-[#94a3b8] hover:bg-[#1e2636] hover:text-white">×</button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mb-3 flex gap-1 border-b border-[#273041]">
          {(['Templates', 'Blocks', 'Open Drawings'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-1 ${tab === t ? 'border-b-2 border-[#3b82f6] bg-[#1b2333] font-medium text-white' : 'text-[#8892a6]'}`}>
              {t}
            </button>
          ))}
        </div>

        {tab === 'Templates' && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {([
              { id: '30x20', title: "30'-0\" × 20'-0\" 2BHK", sub: '8 red columns · exact math · furniture' },
              { id: '36x24', title: "36'-0\" × 24'-0\" 3BHK", sub: 'Stairs + Balcony + Living/Dining' },
              { id: '15x10m', title: '15 × 10 m Metric 3BHK', sub: '15000 × 10000 mm · Master + 2 Beds' },
            ] as const).map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  onLoadTemplate(tpl.id)
                  onClose()
                }}
                className="flex flex-col items-start rounded border border-[#2d374c] bg-[#0d1118] p-3 text-left transition hover:border-[#3b82f6] hover:bg-[#172033]"
              >
                <span className="font-semibold text-white">{tpl.title}</span>
                <span className="mt-1 text-[10px] text-[#94a3b8]">{tpl.sub}</span>
                <span className="mt-2 rounded bg-[#1d4ed8] px-2 py-0.5 text-[9.5px] font-medium text-white">Open Plan</span>
              </button>
            ))}
          </div>
        )}

        {tab === 'Blocks' && (
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
            {BLOCK_LIBRARY.map((b) => (
              <button
                key={b.name}
                type="button"
                onClick={() => {
                  onPickBlock(b.name)
                  onClose()
                }}
                className="rounded border border-[#273041] bg-[#0d1118] px-1.5 py-2 text-[10px] text-[#cbd5e1] hover:border-[#3b82f6] hover:text-white"
              >
                {b.name}
              </button>
            ))}
          </div>
        )}

        {tab === 'Open Drawings' && (
          <div className="space-y-1">
            {docs.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  onSelectDoc(d.id)
                  onClose()
                }}
                className="flex w-full items-center justify-between rounded border border-[#273041] bg-[#0d1118] px-3 py-2 text-left hover:border-[#3b82f6]"
              >
                <span className="font-medium text-white">{d.name}{d.dirty ? '*' : ''}</span>
                <span className="text-[10px] text-[#94a3b8]">{d.entities.length} entities · {d.layers.length} layers · {d.units}</span>
              </button>
            ))}
          </div>
        )}
        </div>
      </div>
    </div>
  )
}
