import { useState } from 'react'
import { BLOCK_LIBRARY, blockArcPath } from './blocks'
import QuickCalc from './QuickCalc'
import type { CadDocument, CadLayer } from './types'

const DOCK_BLOCKS = ['Door', 'Window', 'Chair', 'Table', 'Car', 'Tree', 'Plant', 'Bed']

interface Props {
  doc: CadDocument
  activeBlock: string | null
  onSelectBlock: (name: string) => void
  onSelectLayer: (id: string) => void
  onPatchLayer: (id: string, patch: Partial<CadLayer>) => void
  onAddLayer: () => void
  cmdLog: string[]
  cmdInput: string
  onCmdInputChange: (v: string) => void
  onCmdSubmit: (e: React.FormEvent) => void
  onUtility: (action: 'measure' | 'id' | 'area' | 'distance' | 'list' | 'calc' | 'check' | 'compare') => void
  onSendCalcToCmd: (val: string) => void
  onCloseTray: () => void
}

export default function BottomManagers({
  doc,
  activeBlock,
  onSelectBlock,
  onSelectLayer,
  onPatchLayer,
  onAddLayer,
  cmdLog,
  cmdInput,
  onCmdInputChange,
  onCmdSubmit,
  onUtility,
  onSendCalcToCmd,
  onCloseTray,
}: Props) {
  const [blockSearch, setBlockSearch] = useState('')
  const blocks = DOCK_BLOCKS.map((n) => BLOCK_LIBRARY.find((b) => b.name === n)!).filter(
    (b) => b && b.name.toLowerCase().includes(blockSearch.trim().toLowerCase()),
  )

  return (
    <section
      aria-label="CAD Bottom Dock"
      className="flex max-h-[234px] shrink-0 gap-1.5 overflow-x-auto overflow-y-hidden border-t border-[#263042] bg-[#0e121a] p-1.5 text-[11px] text-[#dce3ef] xl:grid xl:grid-cols-[1.05fr_1.45fr_1.25fr_0.95fr_0.95fr]"
    >
      {/* 1. Blocks (4x2 Grid) */}
      <div className="flex h-[218px] min-w-[235px] shrink-0 flex-col rounded border border-[#2a3448] bg-[#141923] xl:min-w-0">
        <div className="flex items-center justify-between border-b border-[#242c3c] px-2.5 py-1 font-semibold">
          <span>Blocks</span>
          <button type="button" onClick={onCloseTray} title="Hide dock" className="text-[#7f8ba3] hover:text-white">×</button>
        </div>
        <div className="px-2 py-1">
          <input
            type="text"
            value={blockSearch}
            onChange={(e) => setBlockSearch(e.target.value)}
            placeholder="Search for blocks…"
            className="w-full rounded border border-[#2e374b] bg-[#0c1017] px-2 py-0.5 text-[10px] text-white outline-none focus:border-[#3b82f6]"
          />
        </div>
        <div className="grid flex-1 grid-cols-4 gap-1 overflow-y-auto px-1.5 pb-1.5">
          {blocks.map((b) => (
            <button
              key={b.name}
              type="button"
              onClick={() => onSelectBlock(b.name)}
              title={`Insert ${b.name}`}
              className={`flex flex-col items-center justify-center rounded border p-1 transition ${
                activeBlock === b.name
                  ? 'border-[#3b82f6] bg-[#1e3a5f]/50 text-white'
                  : 'border-[#252e40] bg-[#0f141e] text-[#cbd5e1] hover:border-[#3b82f6]/60'
              }`}
            >
              <svg viewBox="-1.35 -1.35 2.7 2.7" className="h-8 w-8">
                <g transform="scale(1, -1)">
                  {b.shapes.map((s, idx) =>
                    s.kind === 'rect' ? (
                      <rect key={idx} x={s.x} y={s.y} width={s.w} height={s.h} fill="none" stroke="#dbeafe" strokeWidth={0.09} />
                    ) : s.kind === 'circle' ? (
                      <circle key={idx} cx={s.cx} cy={s.cy} r={s.r} fill="none" stroke="#dbeafe" strokeWidth={0.09} />
                    ) : s.kind === 'line' ? (
                      <line key={idx} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="#dbeafe" strokeWidth={0.09} />
                    ) : (
                      <path key={idx} d={blockArcPath(s.cx, s.cy, s.r, s.startDeg, s.endDeg)} fill="none" stroke="#dbeafe" strokeWidth={0.09} />
                    ),
                  )}
                </g>
              </svg>
              <span className="mt-0.5 text-[9px]">{b.name}</span>
            </button>
          ))}
        </div>
        <div className="border-t border-[#222a38] px-2 py-0.5 text-[9.5px] text-[#8895ab]">Insert ▾</div>
      </div>

      {/* 2. Layer Properties Manager */}
      <div className="flex h-[218px] min-w-[295px] shrink-0 flex-col rounded border border-[#2a3448] bg-[#141923] xl:min-w-0">
        <div className="flex items-center justify-between border-b border-[#242c3c] px-2.5 py-1 font-semibold">
          <span>Layer Properties Manager</span>
          <button type="button" onClick={onAddLayer} className="rounded border border-[#323d54] bg-[#0e131c] px-1.5 py-0 text-[9.5px] hover:border-[#3b82f6]">+ Layer</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-1">
          <table className="w-full text-left text-[10px]">
            <thead className="sticky top-0 bg-[#141923] text-[#8895ab]">
              <tr>
                <th className="py-1 pl-1">Name</th>
                <th className="text-center">On</th>
                <th className="text-center">Freeze</th>
                <th className="text-center">Lock</th>
                <th className="text-center">Color</th>
                <th className="pr-1">Linetype</th>
              </tr>
            </thead>
            <tbody>
              {doc.layers.map((l) => (
                <tr
                  key={l.id}
                  onClick={() => onSelectLayer(l.id)}
                  className={`cursor-pointer border-t border-[#202736] ${
                    l.id === doc.activeLayerId ? 'bg-[#1e3a5f]/55 text-white' : 'text-[#c9d2e1] hover:bg-[#1a2230]'
                  }`}
                >
                  <td className="py-1 pl-1 font-medium">{l.name}</td>
                  <td className="text-center">
                    <button type="button" onClick={(ev) => { ev.stopPropagation(); onPatchLayer(l.id, { visible: !l.visible }) }}>
                      {l.visible ? '👁' : '○'}
                    </button>
                  </td>
                  <td className="text-center">
                    <button type="button" onClick={(ev) => { ev.stopPropagation(); onPatchLayer(l.id, { frozen: !l.frozen }) }}>
                      {l.frozen ? '❄' : '☀'}
                    </button>
                  </td>
                  <td className="text-center">
                    <button type="button" onClick={(ev) => { ev.stopPropagation(); onPatchLayer(l.id, { locked: !l.locked }) }}>
                      {l.locked ? '🔒' : '🔓'}
                    </button>
                  </td>
                  <td className="text-center">
                    <input
                      type="color"
                      value={l.color}
                      onClick={(ev) => ev.stopPropagation()}
                      onChange={(ev) => onPatchLayer(l.id, { color: ev.target.value })}
                      className="h-3.5 w-4 cursor-pointer border-0 bg-transparent p-0 align-middle"
                    />
                  </td>
                  <td className="pr-1 text-[#9aa6ba]">{l.linetype}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="border-t border-[#222a38] px-2 py-0.5 text-[9.5px] text-[#8895ab]">
          All: {doc.layers.length} layers displayed of {doc.layers.length} total
        </div>
      </div>

      {/* 3. Real Multi-Line Command Window */}
      <div className="flex h-[218px] min-w-[260px] shrink-0 flex-col rounded border border-[#2a3448] bg-[#141923] xl:min-w-0">
        <div className="border-b border-[#242c3c] px-2.5 py-1 font-semibold">Command Window</div>
        <div className="min-h-0 flex-1 overflow-y-auto bg-[#0c1017] p-2 font-mono text-[10px] leading-relaxed text-[#cbd5e1]">
          {cmdLog.slice(-10).map((line, i) => (
            <div key={i} className="break-words">{line}</div>
          ))}
        </div>
        <form onSubmit={onCmdSubmit} className="flex items-center gap-1.5 border-t border-[#242c3c] bg-[#0f141d] px-2 py-1.5 font-mono text-[10.5px]">
          <span className="text-[#60a5fa]">&gt;</span>
          <input
            type="text"
            value={cmdInput}
            onChange={(e) => onCmdInputChange(e.target.value)}
            placeholder="Type a command…"
            className="min-w-0 flex-1 bg-transparent text-white outline-none placeholder-[#5a667c]"
          />
        </form>
      </div>

      {/* 4. Real Working QuickCalc Calculator */}
      <div className="flex h-[218px] min-w-[205px] shrink-0 flex-col rounded border border-[#2a3448] bg-[#141923] xl:min-w-0">
        <div className="border-b border-[#242c3c] px-2.5 py-1 font-semibold">Calculator</div>
        <div className="min-h-0 flex-1">
          <QuickCalc onSendToCommand={onSendCalcToCmd} />
        </div>
      </div>

      {/* 5. Drawing Utilities (8 real actions) */}
      <div className="flex h-[218px] min-w-[205px] shrink-0 flex-col rounded border border-[#2a3448] bg-[#141923] xl:min-w-0">
        <div className="border-b border-[#242c3c] px-2.5 py-1 font-semibold">Drawing Utilities</div>
        <div className="grid flex-1 grid-cols-4 gap-1 p-2">
          {([
            ['measure', '📏', 'Measure'],
            ['id', '⌖', 'ID Point'],
            ['area', '⬡', 'Area'],
            ['distance', '⇹', 'Distance'],
            ['list', '≡', 'List'],
            ['calc', '⊞', 'QuickCalc'],
            ['check', '✓', 'Check'],
            ['compare', '⇄', 'Compare'],
          ] as const).map(([act, icon, lbl]) => (
            <button
              key={act}
              type="button"
              onClick={() => onUtility(act)}
              className="flex flex-col items-center justify-center rounded border border-[#252e40] bg-[#0f141e] p-1 text-[#cbd5e1] transition hover:border-[#3b82f6] hover:text-white"
            >
              <span className="text-base leading-none">{icon}</span>
              <span className="mt-1 text-[8.5px]">{lbl}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
