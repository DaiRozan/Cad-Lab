// BricsCAD-style contextual Quad Cursor floating hover toolbar

import { CadIcon, type CadIconName } from './CadIcons'
import { entityArea, entityLength } from './geometry'
import type { CadEntity, CadTool } from './types'

export type QuadAction =
  | { kind: 'tool'; tool: CadTool; label: string; icon: CadIconName }
  | { kind: 'cmd'; cmd: 'delete' | 'explode' | 'hatch_dlg' | 'blockify'; label: string; icon: CadIconName }

function quadActionsFor(e: CadEntity): QuadAction[] {
  if (e.type === 'line') {
    return [
      { kind: 'tool', tool: 'extend', label: 'Extend', icon: 'extend' },
      { kind: 'tool', tool: 'trim', label: 'Trim', icon: 'trim' },
      { kind: 'tool', tool: 'offset', label: 'Offset', icon: 'offset' },
      { kind: 'tool', tool: 'fillet', label: 'Fillet', icon: 'fillet' },
      { kind: 'tool', tool: 'matchprop', label: 'Match', icon: 'matchprop' },
    ]
  }
  if (e.type === 'rect') {
    return [
      { kind: 'cmd', cmd: 'hatch_dlg', label: 'Hatch', icon: 'hatch' },
      { kind: 'tool', tool: 'offset', label: 'Offset', icon: 'offset' },
      { kind: 'tool', tool: 'fillet', label: 'Fillet', icon: 'fillet' },
      { kind: 'tool', tool: 'chamfer', label: 'Chamfer', icon: 'chamfer' },
      { kind: 'tool', tool: 'array', label: 'Array', icon: 'array' },
      { kind: 'cmd', cmd: 'explode', label: 'Explode', icon: 'explode' },
    ]
  }
  if (e.type === 'circle' || e.type === 'arc') {
    return [
      { kind: 'tool', tool: 'trim', label: 'Trim', icon: 'trim' },
      { kind: 'tool', tool: 'offset', label: 'Offset', icon: 'offset' },
      { kind: 'tool', tool: 'array', label: 'Array', icon: 'array' },
      { kind: 'tool', tool: 'copy', label: 'Copy', icon: 'copy' },
      { kind: 'tool', tool: 'move', label: 'Move', icon: 'move' },
      { kind: 'cmd', cmd: 'blockify', label: 'Blockify', icon: 'insert' },
    ]
  }
  if (e.type === 'block') {
    return [
      { kind: 'tool', tool: 'rotate', label: 'Rotate', icon: 'rotate' },
      { kind: 'tool', tool: 'mirror', label: 'Mirror', icon: 'mirror' },
      { kind: 'tool', tool: 'copy', label: 'Copy', icon: 'copy' },
      { kind: 'tool', tool: 'move', label: 'Move', icon: 'move' },
      { kind: 'cmd', cmd: 'explode', label: 'Explode', icon: 'explode' },
    ]
  }
  if (e.type === 'hatch') {
    return [
      { kind: 'cmd', cmd: 'hatch_dlg', label: 'Pattern', icon: 'hatch' },
      { kind: 'tool', tool: 'copy', label: 'Copy', icon: 'copy' },
      { kind: 'tool', tool: 'move', label: 'Move', icon: 'move' },
    ]
  }
  return [
    { kind: 'tool', tool: 'move', label: 'Move', icon: 'move' },
    { kind: 'tool', tool: 'copy', label: 'Copy', icon: 'copy' },
    { kind: 'tool', tool: 'rotate', label: 'Rotate', icon: 'rotate' },
    { kind: 'tool', tool: 'matchprop', label: 'Match', icon: 'matchprop' },
  ]
}

export default function QuadCursor({
  entity,
  screenX,
  screenY,
  units,
  onAction,
  onDismiss,
}: {
  entity: CadEntity
  screenX: number
  screenY: number
  units: string
  onAction: (action: QuadAction, entity: CadEntity) => void
  onDismiss: () => void
}) {
  const actions = quadActionsFor(entity)
  const area = entity.type === 'hatch' && entity.hatchArea ? entity.hatchArea : entityArea(entity)
  const len = entityLength(entity)
  const metric = area > 0.01 ? `A ${area.toFixed(2)} sq ${units}` : len > 0.01 ? `L ${len.toFixed(2)} ${units}` : ''

  return (
    <div
      role="toolbar"
      aria-label="Quad Cursor"
      onPointerLeave={onDismiss}
      style={{
        left: Math.max(8, Math.min(screenX + 18, typeof window !== 'undefined' ? window.innerWidth - 280 : 600)),
        top: Math.max(8, Math.min(screenY - 58, typeof window !== 'undefined' ? window.innerHeight - 140 : 400)),
      }}
      className="fixed z-30 rounded-lg border border-[#38bdf8]/60 bg-[#0d121d]/95 p-1 shadow-2xl backdrop-blur"
    >
      <div className="mb-0.5 flex items-center justify-between gap-2 px-1.5 text-[8.5px]">
        <span className="font-semibold uppercase tracking-wide text-[#93c5fd]">{entity.type}</span>
        <span className="truncate font-mono text-[#94a3b8]">
          {entity.layerId}{metric ? ` · ${metric}` : ''}
        </span>
      </div>
      <div className="flex items-center gap-0.5">
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            title={a.label}
            onClick={() => onAction(a, entity)}
            className="flex flex-col items-center gap-0.5 rounded px-1.5 py-1 text-[8px] text-[#e2e8f0] transition hover:bg-[#1e3a5f] hover:text-white"
          >
            <CadIcon name={a.icon} size={14} />
            <span>{a.label}</span>
          </button>
        ))}
        <button
          type="button"
          title="Erase"
          onClick={() => onAction({ kind: 'cmd', cmd: 'delete', label: 'Erase', icon: 'check' }, entity)}
          className="flex flex-col items-center gap-0.5 rounded px-1.5 py-1 text-[8px] text-[#fca5a5] transition hover:bg-[#7f1d1d]/60 hover:text-white"
        >
          <span className="text-[12px] leading-[14px]">✕</span>
          <span>Del</span>
        </button>
      </div>
    </div>
  )
}
