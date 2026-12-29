// Sleek P0 overlays: OSNAP 10-mode popover, Activity History timeline, and live Modify parameter bar

import { DEFAULT_OSNAP_MASK, SNAP_MODE_META } from './snapEngine'
import { formatTxBadge } from './transactions'
import type { CadTool, CadTransaction, DraftingSettings } from './types'

export interface ModifyBarState {
  filletRadius: number
  chamferD1: number
  chamferD2: number
  offsetDist: number
  offsetJoin: 'miter' | 'round'
  arrayMode: 'rect' | 'polar'
  arrayRows: number
  arrayCols: number
  arrayDx: number
  arrayDy: number
  arrayCount: number
  arrayFillDeg: number
  arrayRotate: boolean
}

export const DEFAULT_MODIFY_STATE: ModifyBarState = {
  filletRadius: 1.0,
  chamferD1: 0.75,
  chamferD2: 0.75,
  offsetDist: 1.0,
  offsetJoin: 'miter',
  arrayMode: 'rect',
  arrayRows: 2,
  arrayCols: 3,
  arrayDx: 4,
  arrayDy: 4,
  arrayCount: 6,
  arrayFillDeg: 360,
  arrayRotate: true,
}

export function OsnapSettingsPopover({
  settings,
  onChange,
  onClose,
}: {
  settings: DraftingSettings
  onChange: (patch: Partial<DraftingSettings>) => void
  onClose: () => void
}) {
  const mask = settings.osnapMask ?? DEFAULT_OSNAP_MASK
  const toggleFlag = (flag: number) => onChange({ osnapMask: mask ^ flag, osnap: true })
  const midPts = settings.snapMiddlePoints ?? 1

  return (
    <div
      role="dialog"
      aria-label="OSNAP Mode Settings"
      className="fixed right-24 bottom-8 z-40 w-64 max-w-[calc(100vw-24px)] rounded-lg border border-[#334155] bg-[#101520]/96 p-2.5 text-[10.5px] text-[#e2e8f0] shadow-2xl backdrop-blur"
    >
      <div className="mb-1.5 flex items-center justify-between border-b border-[#252f42] pb-1">
        <span className="font-semibold text-white">Object Snap Modes (F3)</span>
        <button type="button" onClick={onClose} className="rounded px-1 text-[#94a3b8] hover:bg-[#1e2636] hover:text-white">×</button>
      </div>
      <div className="grid grid-cols-2 gap-1">
        {SNAP_MODE_META.map((m) => {
          const on = (mask & m.flag) !== 0
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => toggleFlag(m.flag)}
              className={`flex items-center gap-1.5 rounded border px-1.5 py-1 text-left transition ${
                on ? 'border-[#3b82f6]/80 bg-[#17253a] text-white' : 'border-[#222c3e] bg-[#0b0f17] text-[#64748b] hover:text-[#cbd5e1]'
              }`}
            >
              <span className="w-4 text-center font-mono text-[11px]" style={{ color: on ? m.color : undefined }}>{m.symbol}</span>
              <span className="truncate text-[10px]">{m.label}</span>
            </button>
          )
        })}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-[#252f42] pt-1.5 text-[9.5px] text-[#94a3b8]">
        <span>Midpoint divisions</span>
        <select
          value={midPts}
          onChange={(e) => onChange({ snapMiddlePoints: Number(e.target.value) })}
          className="rounded border border-[#2f3b52] bg-[#0b0f17] px-1.5 py-0.5 text-white"
        >
          {[1, 2, 3, 4].map((n) => (
            <option key={n} value={n}>{n} ({n === 1 ? 'mid' : `1/${n + 1}s`})</option>
          ))}
        </select>
      </div>
      <div className="mt-1.5 flex gap-1">
        <button
          type="button"
          onClick={() => onChange({ osnapMask: DEFAULT_OSNAP_MASK | 128, osnap: true })}
          className="flex-1 rounded bg-[#1b2436] py-0.5 text-[9.5px] text-[#cbd5e1] hover:bg-[#25324b]"
        >
          All On
        </button>
        <button
          type="button"
          onClick={() => onChange({ osnapMask: 0 })}
          className="flex-1 rounded bg-[#1b2436] py-0.5 text-[9.5px] text-[#cbd5e1] hover:bg-[#25324b]"
        >
          Clear
        </button>
      </div>
    </div>
  )
}

export function ActivityHistoryPopover({
  past,
  futureCount,
  indexStats,
  onUndo,
  onRedo,
  onClose,
}: {
  past: CadTransaction[]
  futureCount: number
  indexStats: { entities: number; boxes: number; height: number; queries: number; lastCandidates: number }
  onUndo: () => void
  onRedo: () => void
  onClose: () => void
}) {
  const recent = [...past].reverse().slice(0, 14)
  return (
    <div
      role="dialog"
      aria-label="Transaction History & Index Stats"
      className="fixed top-10 left-44 z-40 w-80 rounded-lg border border-[#334155] bg-[#101520]/96 p-2.5 text-[10.5px] text-[#e2e8f0] shadow-2xl backdrop-blur"
    >
      <div className="mb-1.5 flex items-center justify-between border-b border-[#252f42] pb-1">
        <span className="font-semibold text-white">Delta History ({past.length} undo · {futureCount} redo)</span>
        <button type="button" onClick={onClose} className="rounded px-1 text-[#94a3b8] hover:bg-[#1e2636] hover:text-white">×</button>
      </div>
      <div className="mb-2 flex gap-1">
        <button type="button" onClick={onUndo} disabled={!past.length} className="flex-1 rounded bg-[#1d4ed8] py-1 text-[10px] font-medium text-white disabled:opacity-40">Undo</button>
        <button type="button" onClick={onRedo} disabled={!futureCount} className="flex-1 rounded bg-[#1e293b] py-1 text-[10px] font-medium text-white disabled:opacity-40">Redo</button>
      </div>
      <div className="max-h-52 space-y-1 overflow-y-auto pr-0.5">
        {recent.length === 0 ? (
          <div className="py-3 text-center text-[10px] text-[#64748b]">No transactions yet.</div>
        ) : (
          recent.map((tx) => (
            <div key={tx.id} className="flex items-center justify-between gap-2 rounded border border-[#222c3e] bg-[#0b0f17] px-2 py-1">
              <div className="min-w-0">
                <div className="truncate text-[10px] text-white">{tx.label}</div>
                <div className="text-[8.5px] text-[#64748b]">{tx.kind} · {new Date(tx.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>
              </div>
              <span className="shrink-0 rounded bg-[#17253a] px-1.5 py-0.5 font-mono text-[9px] text-[#93c5fd]">{formatTxBadge(tx)}</span>
            </div>
          ))
        )}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-[#252f42] pt-1.5 font-mono text-[9px] text-[#86efac]">
        <span>R-Tree: {indexStats.entities} ents / {indexStats.boxes} boxes (h={indexStats.height})</span>
        <span>last={indexStats.lastCandidates}</span>
      </div>
    </div>
  )
}

export function ModifyToolBar({
  tool,
  state,
  pendingFirstId,
  selectedCount,
  units,
  shiftHeld,
  onChange,
  onApplyArray,
  onCancel,
}: {
  tool: CadTool
  state: ModifyBarState
  pendingFirstId: string | null
  selectedCount: number
  units: string
  shiftHeld: boolean
  onChange: (patch: Partial<ModifyBarState>) => void
  onApplyArray: () => void
  onCancel: () => void
}) {
  if (!['trim', 'fillet', 'chamfer', 'offset', 'array'].includes(tool)) return null

  return (
    <div className="absolute bottom-2.5 left-1/2 z-20 flex max-w-[calc(100%-120px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-full border border-[#3b82f6]/60 bg-[#0d121c]/95 px-3 py-1 text-[10px] text-[#e2e8f0] shadow-xl backdrop-blur">
      {tool === 'trim' && (
        <>
          <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${shiftHeld ? 'bg-[#14532d] text-[#86efac]' : 'bg-[#7f1d1d]/80 text-[#fca5a5]'}`}>
            {shiftHeld ? 'POWER-EXTEND' : 'POWER-TRIM'}
          </span>
          <span className="text-[#cbd5e1]">Click or drag across geometry · hold <kbd className="rounded bg-[#1e293b] px-1">Shift</kbd> to extend</span>
        </>
      )}

      {tool === 'fillet' && (
        <>
          <span className="font-semibold text-[#93c5fd]">FILLET</span>
          <label className="flex items-center gap-1">
            <span className="text-[#94a3b8]">R=</span>
            <input
              type="number"
              min="0"
              step="0.25"
              value={state.filletRadius}
              onChange={(e) => onChange({ filletRadius: Math.max(0, Number(e.target.value) || 0) })}
              className="w-14 rounded border border-[#334155] bg-[#080b10] px-1 py-0.5 font-mono text-white"
            />
            <span className="text-[#64748b]">{units}</span>
          </label>
          <span className="text-[#cbd5e1]">{pendingFirstId ? 'Pick 2nd line (or same rect)' : 'Pick 1st line or rect'}</span>
        </>
      )}

      {tool === 'chamfer' && (
        <>
          <span className="font-semibold text-[#93c5fd]">CHAMFER</span>
          <label className="flex items-center gap-1">
            <span className="text-[#94a3b8]">D1=</span>
            <input type="number" min="0" step="0.25" value={state.chamferD1} onChange={(e) => onChange({ chamferD1: Math.max(0, Number(e.target.value) || 0) })} className="w-12 rounded border border-[#334155] bg-[#080b10] px-1 py-0.5 font-mono text-white" />
          </label>
          <label className="flex items-center gap-1">
            <span className="text-[#94a3b8]">D2=</span>
            <input type="number" min="0" step="0.25" value={state.chamferD2} onChange={(e) => onChange({ chamferD2: Math.max(0, Number(e.target.value) || 0) })} className="w-12 rounded border border-[#334155] bg-[#080b10] px-1 py-0.5 font-mono text-white" />
          </label>
          <span className="text-[#cbd5e1]">{pendingFirstId ? 'Pick 2nd line' : 'Pick 1st line or rect'}</span>
        </>
      )}

      {tool === 'offset' && (
        <>
          <span className="font-semibold text-[#93c5fd]">OFFSET</span>
          <label className="flex items-center gap-1">
            <span className="text-[#94a3b8]">Dist=</span>
            <input type="number" min="0.05" step="0.25" value={state.offsetDist} onChange={(e) => onChange({ offsetDist: Math.max(0.05, Number(e.target.value) || 0.5) })} className="w-14 rounded border border-[#334155] bg-[#080b10] px-1 py-0.5 font-mono text-white" />
          </label>
          <button
            type="button"
            onClick={() => onChange({ offsetJoin: state.offsetJoin === 'miter' ? 'round' : 'miter' })}
            className="rounded border border-[#334155] bg-[#162033] px-1.5 py-0.5 text-[9.5px] uppercase text-[#cbd5e1] hover:text-white"
          >
            {state.offsetJoin}
          </button>
          <span className="text-[#94a3b8]">Click object to offset</span>
        </>
      )}

      {tool === 'array' && (
        <>
          <span className="font-semibold text-[#93c5fd]">ARRAY</span>
          <button type="button" onClick={() => onChange({ arrayMode: state.arrayMode === 'rect' ? 'polar' : 'rect' })} className="rounded bg-[#1e3a5f] px-1.5 py-0.5 text-[9.5px] uppercase text-white">
            {state.arrayMode}
          </button>
          {state.arrayMode === 'rect' ? (
            <>
              <label className="flex items-center gap-0.5"><span className="text-[#94a3b8]">R</span><input type="number" min="1" max="50" value={state.arrayRows} onChange={(e) => onChange({ arrayRows: Math.max(1, Math.round(Number(e.target.value) || 1)) })} className="w-10 rounded border border-[#334155] bg-[#080b10] px-1 py-0.5 font-mono text-white" /></label>
              <label className="flex items-center gap-0.5"><span className="text-[#94a3b8]">C</span><input type="number" min="1" max="50" value={state.arrayCols} onChange={(e) => onChange({ arrayCols: Math.max(1, Math.round(Number(e.target.value) || 1)) })} className="w-10 rounded border border-[#334155] bg-[#080b10] px-1 py-0.5 font-mono text-white" /></label>
              <label className="flex items-center gap-0.5"><span className="text-[#94a3b8]">ΔX</span><input type="number" step="0.5" value={state.arrayDx} onChange={(e) => onChange({ arrayDx: Number(e.target.value) || 0 })} className="w-11 rounded border border-[#334155] bg-[#080b10] px-1 py-0.5 font-mono text-white" /></label>
              <label className="flex items-center gap-0.5"><span className="text-[#94a3b8]">ΔY</span><input type="number" step="0.5" value={state.arrayDy} onChange={(e) => onChange({ arrayDy: Number(e.target.value) || 0 })} className="w-11 rounded border border-[#334155] bg-[#080b10] px-1 py-0.5 font-mono text-white" /></label>
            </>
          ) : (
            <>
              <label className="flex items-center gap-0.5"><span className="text-[#94a3b8]">N</span><input type="number" min="2" max="120" value={state.arrayCount} onChange={(e) => onChange({ arrayCount: Math.max(2, Math.round(Number(e.target.value) || 2)) })} className="w-11 rounded border border-[#334155] bg-[#080b10] px-1 py-0.5 font-mono text-white" /></label>
              <label className="flex items-center gap-0.5"><span className="text-[#94a3b8]">∠</span><input type="number" min="15" max="360" value={state.arrayFillDeg} onChange={(e) => onChange({ arrayFillDeg: Number(e.target.value) || 360 })} className="w-12 rounded border border-[#334155] bg-[#080b10] px-1 py-0.5 font-mono text-white" /></label>
              <button type="button" onClick={() => onChange({ arrayRotate: !state.arrayRotate })} className={`rounded px-1.5 py-0.5 text-[9.5px] ${state.arrayRotate ? 'bg-[#14532d] text-[#86efac]' : 'bg-[#1e293b] text-[#94a3b8]'}`}>Rot</button>
              <span className="text-[#94a3b8]">{selectedCount > 0 ? 'Click center' : 'Click object'}</span>
            </>
          )}
          {state.arrayMode === 'rect' && selectedCount > 0 && (
            <button type="button" onClick={onApplyArray} className="rounded bg-[#2563eb] px-2 py-0.5 font-semibold text-white hover:bg-[#1d4ed8]">Apply</button>
          )}
        </>
      )}

      <button type="button" onClick={onCancel} className="rounded px-1 text-[#94a3b8] hover:bg-[#1e2636] hover:text-white" title="Done (Esc)">×</button>
    </div>
  )
}
