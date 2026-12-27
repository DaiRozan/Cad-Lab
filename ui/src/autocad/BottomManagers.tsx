import { useState } from 'react'
import { BLOCK_LIBRARY, blockArcPath } from './blocks'
import { drawingBBox, resolveColor } from './geometry'
import {
  PAPER_SIZES_MM,
  PROJECT_SHEETS,
  VISUAL_STYLES,
  type CadDocument,
  type DimensionStyle,
  type PlotSettings,
  type VisualStyle,
} from './types'

interface Props {
  doc: CadDocument
  activeBlock: string | null
  onSelectBlock: (name: string) => void
  onChangeDimStyle: (id: string) => void
  onAddDimStyle: (name: string) => void
  onUpdateDimStyle: (id: string, patch: Partial<DimensionStyle>) => void
  onChangeVisualStyle: (style: VisualStyle) => void
  onSelectSheet: (sheetId: string) => void
  plot: PlotSettings
  onPlotChange: (next: PlotSettings) => void
  onExecutePlot: () => void
  onCloseTray: () => void
}

function MiniDrawingPreview({ doc, mono = false }: { doc: CadDocument; mono?: boolean }) {
  const b = drawingBBox(doc.entities)
  const pad = 1.2
  const vx = b.minX - pad
  const vy = b.minY - pad
  const vw = Math.max(4, b.maxX - b.minX + pad * 2)
  const vh = Math.max(4, b.maxY - b.minY + pad * 2)
  return (
    <svg viewBox={`${vx} ${-vy - vh} ${vw} ${vh}`} className="h-full w-full">
      <g transform="scale(1, -1)">
        {doc.entities.map((e) => {
          const c = mono ? '#111827' : resolveColor(e, doc.layers)
          if (e.type === 'rect') return <rect key={e.id} x={e.x} y={e.y} width={e.w} height={e.h} fill="none" stroke={c} strokeWidth={0.14} />
          if (e.type === 'line') return <line key={e.id} x1={e.x} y1={e.y} x2={e.x2} y2={e.y2} stroke={c} strokeWidth={0.12} />
          if (e.type === 'circle') return <circle key={e.id} cx={e.x} cy={e.y} r={e.r} fill="none" stroke={c} strokeWidth={0.12} />
          if (e.type === 'block') return <rect key={e.id} x={(e.x ?? 0) - 0.3} y={(e.y ?? 0) - 0.3} width={0.6} height={0.6} fill="none" stroke={c} strokeWidth={0.09} />
          return null
        })}
      </g>
    </svg>
  )
}

export default function BottomManagers({
  doc,
  activeBlock,
  onSelectBlock,
  onChangeDimStyle,
  onAddDimStyle,
  onUpdateDimStyle,
  onChangeVisualStyle,
  onSelectSheet,
  plot,
  onPlotChange,
  onExecutePlot,
  onCloseTray,
}: Props) {
  const [blockSearch, setBlockSearch] = useState('')
  const [editingDim, setEditingDim] = useState(false)
  const currentStyle = doc.dimStyles.find((s) => s.id === doc.activeDimStyleId) ?? doc.dimStyles[0]
  const paper = PAPER_SIZES_MM[plot.paperSize]

  const filteredBlocks = BLOCK_LIBRARY.filter(
    (b) =>
      b.name.toLowerCase().includes(blockSearch.trim().toLowerCase()) ||
      b.category.toLowerCase().includes(blockSearch.trim().toLowerCase()),
  )

  return (
    <section
      aria-label="CAD Manager Panels"
      className="flex max-h-[228px] shrink-0 gap-2 overflow-x-auto overflow-y-hidden border-t border-[#2a3140] bg-[#12161f] p-2 text-xs text-[#d6dce6] xl:grid xl:grid-cols-[1.05fr_1.35fr_1.05fr_1.25fr_1.35fr]"
    >
      {/* 1. Blocks Palette */}
      <div className="flex h-[208px] min-w-[230px] shrink-0 flex-col rounded border border-[#2a3140] bg-[#171c26] xl:min-w-0">
        <div className="flex items-center justify-between border-b border-[#262d3b] px-2.5 py-1.5 font-semibold text-[#e6ecf5]">
          <span>Blocks</span>
          <button type="button" onClick={onCloseTray} className="text-[#8892a6] hover:text-white" title="Hide managers">
            ×
          </button>
        </div>
        <div className="p-1.5">
          <input
            type="text"
            value={blockSearch}
            onChange={(e) => setBlockSearch(e.target.value)}
            placeholder="Search blocks…"
            className="w-full rounded border border-[#2e3647] bg-[#0f131b] px-2 py-1 text-[11px] text-white outline-none focus:border-[#3b82f6]"
          />
        </div>
        <div className="grid flex-1 grid-cols-4 gap-1 overflow-y-auto px-1.5 pb-1.5">
          {filteredBlocks.map((b) => {
            const active = activeBlock === b.name
            return (
              <button
                key={b.name}
                type="button"
                onClick={() => onSelectBlock(b.name)}
                title={`Insert ${b.name} (${b.w}×${b.h}m)`}
                className={`flex flex-col items-center justify-center rounded border p-1 transition ${
                  active ? 'border-[#3b82f6] bg-[#1e3a5f]/40 text-white' : 'border-transparent bg-[#12161f] hover:border-[#3a455a]'
                }`}
              >
                <svg viewBox="-1.4 -1.4 2.8 2.8" className="h-7 w-7">
                  <g transform="scale(1, -1)">
                    {b.shapes.map((s, idx) =>
                      s.kind === 'rect' ? (
                        <rect key={idx} x={s.x} y={s.y} width={s.w} height={s.h} fill="none" stroke={b.defaultColor} strokeWidth={0.1} />
                      ) : s.kind === 'circle' ? (
                        <circle key={idx} cx={s.cx} cy={s.cy} r={s.r} fill="none" stroke={b.defaultColor} strokeWidth={0.1} />
                      ) : s.kind === 'line' ? (
                        <line key={idx} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={b.defaultColor} strokeWidth={0.1} />
                      ) : (
                        <path key={idx} d={blockArcPath(s.cx, s.cy, s.r, s.startDeg, s.endDeg)} fill="none" stroke={b.defaultColor} strokeWidth={0.1} />
                      ),
                    )}
                  </g>
                </svg>
                <span className="mt-0.5 truncate text-[10px] text-[#aeb7c6]">{b.name}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 2. Dimension Style Manager */}
      <div className="flex h-[208px] min-w-[270px] shrink-0 flex-col rounded border border-[#2a3140] bg-[#171c26] xl:min-w-0">
        <div className="flex items-center justify-between border-b border-[#262d3b] px-2.5 py-1.5 font-semibold text-[#e6ecf5]">
          <span>Dimension Style Manager</span>
          <span className="text-[10px] font-normal text-[#8e9ab0]">{currentStyle.name}</span>
        </div>
        <div className="grid flex-1 grid-cols-[96px_minmax(0,1fr)_68px] gap-1.5 p-2 min-h-0">
          <div className="overflow-y-auto rounded border border-[#2b3344] bg-[#0f131b] p-1">
            {doc.dimStyles.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => onChangeDimStyle(st.id)}
                className={`mb-0.5 w-full rounded px-1.5 py-1 text-left text-[11px] ${
                  st.id === doc.activeDimStyleId ? 'bg-[#2563eb] text-white' : 'text-[#b7c0cf] hover:bg-[#1e2636]'
                }`}
              >
                {st.name}
              </button>
            ))}
          </div>

          {/* Live Dimension Preview or Quick Editor */}
          {editingDim ? (
            <div className="flex flex-col gap-1.5 overflow-y-auto rounded border border-[#2b3344] bg-[#0f131b] p-2 text-[10px]">
              <label className="flex items-center justify-between gap-1">
                Text H
                <input
                  type="number"
                  step="0.02"
                  min="0.1"
                  max="1"
                  value={currentStyle.textHeight}
                  onChange={(e) => onUpdateDimStyle(currentStyle.id, { textHeight: Number(e.target.value) || 0.25 })}
                  className="w-14 rounded border border-[#323c52] bg-[#171c26] px-1 py-0.5 text-white"
                />
              </label>
              <label className="flex items-center justify-between gap-1">
                Arrow
                <input
                  type="number"
                  step="0.02"
                  min="0.08"
                  max="0.6"
                  value={currentStyle.arrowSize}
                  onChange={(e) => onUpdateDimStyle(currentStyle.id, { arrowSize: Number(e.target.value) || 0.2 })}
                  className="w-14 rounded border border-[#323c52] bg-[#171c26] px-1 py-0.5 text-white"
                />
              </label>
              <label className="flex items-center justify-between gap-1">
                Decimals
                <input
                  type="number"
                  min="0"
                  max="4"
                  value={currentStyle.precision}
                  onChange={(e) => onUpdateDimStyle(currentStyle.id, { precision: Math.max(0, Math.min(4, Number(e.target.value))) })}
                  className="w-14 rounded border border-[#323c52] bg-[#171c26] px-1 py-0.5 text-white"
                />
              </label>
              <label className="flex items-center justify-between gap-1">
                Color
                <input
                  type="color"
                  value={currentStyle.color}
                  onChange={(e) => onUpdateDimStyle(currentStyle.id, { color: e.target.value })}
                  className="h-5 w-10 rounded border-0 bg-transparent"
                />
              </label>
            </div>
          ) : (
            <div className="grid place-items-center rounded border border-[#2b3344] bg-[#0f131b] p-1">
              <svg viewBox="0 0 120 82" className="h-full w-full">
                <circle cx="52" cy="48" r="18" fill="none" stroke="#d97706" strokeWidth="1.2" />
                <line x1="22" y1="22" x2="80" y2="22" stroke={currentStyle.color} strokeWidth="1" />
                <line x1="22" y1="16" x2="22" y2="48" stroke="#64748b" strokeWidth="0.7" />
                <line x1="80" y1="16" x2="80" y2="48" stroke="#64748b" strokeWidth="0.7" />
                <text x="51" y="18" textAnchor="middle" fill={currentStyle.color} fontSize="8">
                  {(14.11).toFixed(currentStyle.precision)}
                </text>
                <line x1="14" y1="30" x2="14" y2="68" stroke={currentStyle.color} strokeWidth="1" />
                <text x="10" y="50" textAnchor="middle" fill={currentStyle.color} fontSize="7" transform="rotate(-90 10 50)">
                  {(11.28).toFixed(currentStyle.precision)}
                </text>
                <line x1="80" y1="22" x2="104" y2="68" stroke={currentStyle.color} strokeWidth="0.9" />
                <text x="88" y="64" fill="#e2e8f0" fontSize="7">60°</text>
              </svg>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => onChangeDimStyle(currentStyle.id)}
              className="rounded border border-[#323c52] bg-[#202736] py-1 text-[10px] hover:border-[#3b82f6]"
            >
              Set Current
            </button>
            <button
              type="button"
              onClick={() => onAddDimStyle(`Style-${doc.dimStyles.length + 1}`)}
              className="rounded border border-[#323c52] bg-[#202736] py-1 text-[10px] hover:border-[#3b82f6]"
            >
              New…
            </button>
            <button
              type="button"
              onClick={() => setEditingDim((v) => !v)}
              className={`rounded border py-1 text-[10px] ${editingDim ? 'border-[#3b82f6] bg-[#1e3a5f]' : 'border-[#323c52] bg-[#202736]'}`}
            >
              {editingDim ? 'Preview' : 'Modify…'}
            </button>
          </div>
        </div>
      </div>

      {/* 3. Visual Styles */}
      <div className="flex h-[208px] min-w-[220px] shrink-0 flex-col rounded border border-[#2a3140] bg-[#171c26] xl:min-w-0">
        <div className="border-b border-[#262d3b] px-2.5 py-1.5 font-semibold text-[#e6ecf5]">Visual Styles</div>
        <div className="grid flex-1 grid-cols-3 gap-1.5 p-2">
          {VISUAL_STYLES.map((vs) => {
            const active = doc.visualStyle === vs
            const swatch =
              vs === '2D Wireframe'
                ? 'border border-[#ef4444] bg-transparent'
                : vs === 'Conceptual'
                  ? 'bg-gradient-to-br from-[#38bdf8] via-[#475569] to-[#f97316]'
                  : vs === 'Realistic'
                    ? 'bg-gradient-to-br from-[#cbd5e1] via-[#38bdf8] to-[#b45309]'
                    : vs === 'Shaded'
                      ? 'bg-gradient-to-br from-[#e2e8f0] to-[#334155]'
                      : vs === 'Shaded with Edges'
                        ? 'border border-[#93c5fd] bg-gradient-to-br from-[#64748b] to-[#1e293b]'
                        : 'border border-dashed border-[#94a3b8] bg-[#0f131b]'
            return (
              <button
                key={vs}
                type="button"
                onClick={() => onChangeVisualStyle(vs)}
                className={`flex flex-col items-center justify-center rounded border p-1 transition ${
                  active ? 'border-[#3b82f6] bg-[#1e3a5f]/50 text-white' : 'border-transparent bg-[#12161f] text-[#aeb7c6] hover:border-[#3b475f]'
                }`}
              >
                <span className={`mb-1 h-9 w-9 rounded-md ${swatch}`} />
                <span className="line-clamp-2 text-center text-[9.5px] leading-tight">{vs}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 4. Sheet Set Manager */}
      <div className="flex h-[208px] min-w-[250px] shrink-0 flex-col rounded border border-[#2a3140] bg-[#171c26] xl:min-w-0">
        <div className="border-b border-[#262d3b] px-2.5 py-1.5 font-semibold text-[#e6ecf5]">Sheet Set Manager</div>
        <div className="grid flex-1 grid-cols-[120px_minmax(0,1fr)] gap-1.5 p-2 min-h-0">
          <div className="overflow-y-auto text-[10.5px]">
            <div className="mb-1 font-medium text-[#93c5fd]">▾ Project_Sheets</div>
            {PROJECT_SHEETS.map((sh) => (
              <button
                key={sh.id}
                type="button"
                onClick={() => onSelectSheet(sh.id)}
                className={`mb-0.5 flex w-full items-center gap-1 rounded px-1.5 py-1 text-left ${
                  doc.activeSheetId === sh.id ? 'bg-[#1e3a5f] text-white' : 'text-[#aeb7c6] hover:bg-[#1e2636]'
                }`}
              >
                <span className="text-[#64748b]">📄</span>
                <span className="truncate">{sh.code} - {sh.title}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-col rounded border border-[#2b3344] bg-white p-1.5">
            <div className="text-[9px] font-semibold text-[#334155]">
              Preview · {doc.activeSheetId}
            </div>
            <div className="min-h-0 flex-1">
              <MiniDrawingPreview doc={doc} mono />
            </div>
          </div>
        </div>
      </div>

      {/* 5. Plot - Model */}
      <div className="flex h-[208px] min-w-[265px] shrink-0 flex-col rounded border border-[#2a3140] bg-[#171c26] xl:min-w-0">
        <div className="border-b border-[#262d3b] px-2.5 py-1.5 font-semibold text-[#e6ecf5]">Plot - Model</div>
        <div className="grid flex-1 grid-cols-[minmax(0,1fr)_88px] gap-2 p-2 text-[10.5px] min-h-0">
          <div className="flex flex-col gap-1.5">
            <label className="flex flex-col gap-0.5">
              <span className="text-[#94a3b8]">Printer / Export</span>
              <select
                value={plot.printer}
                onChange={(e) => onPlotChange({ ...plot, printer: e.target.value as PlotSettings['printer'] })}
                className="rounded border border-[#323c52] bg-[#0f131b] px-1.5 py-1 text-white"
              >
                <option value="pdf">Cad-Lab PDF Plotter</option>
                <option value="svg">Vector SVG Export</option>
                <option value="dxf">AutoCAD DXF R2000</option>
              </select>
            </label>
            <div className="grid grid-cols-2 gap-1">
              <label className="flex flex-col gap-0.5">
                <span className="text-[#94a3b8]">Paper</span>
                <select
                  value={plot.paperSize}
                  onChange={(e) => onPlotChange({ ...plot, paperSize: e.target.value as PlotSettings['paperSize'] })}
                  className="rounded border border-[#323c52] bg-[#0f131b] px-1 py-1 text-white"
                >
                  {Object.keys(PAPER_SIZES_MM).map((k) => (
                    <option key={k} value={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[#94a3b8]">Style</span>
                <select
                  value={plot.plotStyle}
                  onChange={(e) => onPlotChange({ ...plot, plotStyle: e.target.value as PlotSettings['plotStyle'] })}
                  className="rounded border border-[#323c52] bg-[#0f131b] px-1 py-1 text-white"
                >
                  <option value="monochrome.ctb">mono.ctb</option>
                  <option value="acad.ctb">acad.ctb</option>
                </select>
              </label>
            </div>
            <label className="flex items-center gap-1.5 text-[#cbd5e1]">
              <input
                type="checkbox"
                checked={plot.fitToPaper}
                onChange={(e) => onPlotChange({ ...plot, fitToPaper: e.target.checked })}
              />
              Fit to paper
            </label>
            <div className="mt-auto flex gap-1.5">
              <button
                type="button"
                onClick={onExecutePlot}
                className="flex-1 rounded bg-[#2563eb] py-1 font-semibold text-white hover:bg-[#1d4ed8]"
              >
                Plot / OK
              </button>
            </div>
          </div>

          {/* Paper preview */}
          <div className="flex flex-col items-center justify-center rounded border border-[#2b3344] bg-[#0f131b] p-1">
            <div className="mb-0.5 text-[8.5px] text-[#94a3b8]">{paper.w}×{paper.h}mm</div>
            <div className="h-[108px] w-[72px] rounded-[2px] border border-[#64748b] bg-white p-1">
              <MiniDrawingPreview doc={doc} mono={plot.plotStyle === 'monochrome.ctb'} />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
