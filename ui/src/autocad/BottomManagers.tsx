import { useState } from 'react'
import {
  PAPER_SIZES_MM,
  type CadDocument,
  type CadLayer,
  type CadTool,
  type DimensionStyle,
  type PlotSettings,
} from './types'

interface Props {
  doc: CadDocument
  tool: CadTool
  onSelectTool: (t: CadTool) => void
  onSelectLayer: (id: string) => void
  onPatchLayer: (id: string, patch: Partial<CadLayer>) => void
  onAddLayer: () => void
  onDeleteLayer: (id: string) => void
  onChangeDimStyle: (id: string) => void
  onAddDimStyle: (name: string) => void
  onUpdateDimStyle: (id: string, patch: Partial<DimensionStyle>) => void
  plot: PlotSettings
  onPlotChange: (next: PlotSettings) => void
  onExecutePlot: () => void
  onPreviewPlot: () => void
  onQuickAction: (action: 'new' | 'open' | 'save' | 'saveas' | 'print' | 'undo' | 'redo' | 'workspace') => void
  onCloseTray: () => void
}

const PALETTE_CATS = ['Draw', 'Modify', 'Annotation', 'Parametric', 'Layers', 'Blocks', 'Hatches', 'Tables', 'Constraints', 'Utilities'] as const

const DRAW_PALETTE_ITEMS: { id: CadTool; label: string; icon: string }[] = [
  { id: 'line', label: 'Line', icon: '╱' },
  { id: 'polyline', label: 'Polyline', icon: '⌇' },
  { id: 'circle', label: 'Circle', icon: '◯' },
  { id: 'arc', label: 'Arc', icon: '⌒' },
  { id: 'rect', label: 'Rectangle', icon: '▭' },
  { id: 'ellipse', label: 'Ellipse', icon: '⬭' },
  { id: 'polygon', label: 'Polygon', icon: '⬡' },
  { id: 'spline', label: 'Spline', icon: '〜' },
  { id: 'hatch', label: 'Hatch', icon: '▤' },
  { id: 'gradient', label: 'Gradient', icon: '◧' },
  { id: 'region', label: 'Region', icon: '◰' },
  { id: 'wipeout', label: 'Wipeout', icon: '⊠' },
]

const MODIFY_PALETTE_ITEMS: { id: CadTool; label: string; icon: string }[] = [
  { id: 'move', label: 'Move', icon: '✛' },
  { id: 'copy', label: 'Copy', icon: '⧉' },
  { id: 'stretch', label: 'Stretch', icon: '⬌' },
  { id: 'rotate', label: 'Rotate', icon: '↻' },
  { id: 'mirror', label: 'Mirror', icon: '◫' },
  { id: 'scale', label: 'Scale', icon: '⤢' },
  { id: 'trim', label: 'Trim', icon: '✂' },
  { id: 'fillet', label: 'Fillet', icon: '╭' },
  { id: 'offset', label: 'Offset', icon: '▤' },
  { id: 'array', label: 'Array', icon: '▦' },
  { id: 'measure_dist', label: 'Dist', icon: '📏' },
  { id: 'measure_area', label: 'Area', icon: '⬡' },
]

export default function BottomManagers({
  doc,
  tool,
  onSelectTool,
  onSelectLayer,
  onPatchLayer,
  onAddLayer,
  onDeleteLayer,
  onChangeDimStyle,
  onAddDimStyle,
  onUpdateDimStyle,
  plot,
  onPlotChange,
  onExecutePlot,
  onPreviewPlot,
  onQuickAction,
  onCloseTray,
}: Props) {
  const [layerSearch, setLayerSearch] = useState('')
  const [paletteCat, setPaletteCat] = useState<(typeof PALETTE_CATS)[number]>('Draw')
  const [editingDim, setEditingDim] = useState(false)
  const [plotLineweights, setPlotLineweights] = useState(true)
  const [centerPlot, setCenterPlot] = useState(true)

  const currentStyle = doc.dimStyles.find((s) => s.id === doc.activeDimStyleId) ?? doc.dimStyles[0]
  const filteredLayers = doc.layers.filter((l) => l.name.toLowerCase().includes(layerSearch.trim().toLowerCase()))
  const paletteItems = paletteCat === 'Modify' || paletteCat === 'Utilities' ? MODIFY_PALETTE_ITEMS : DRAW_PALETTE_ITEMS

  return (
    <section
      aria-label="CAD Manager Dock"
      className="flex max-h-[234px] shrink-0 gap-1.5 overflow-x-auto overflow-y-hidden border-t border-[#283142] bg-[#0f131b] p-1.5 text-[11px] text-[#d6dce6] xl:grid xl:grid-cols-[1.35fr_1.15fr_1.15fr_1.35fr_118px]"
    >
      {/* 1. Layer Properties Manager */}
      <div className="flex h-[218px] min-w-[290px] shrink-0 flex-col rounded border border-[#2a3345] bg-[#151a24] xl:min-w-0">
        <div className="flex items-center justify-between border-b border-[#252d3d] px-2.5 py-1 font-semibold text-[#e6ecf5]">
          <span>Layer Properties Manager</span>
          <button type="button" onClick={onCloseTray} title="Collapse bottom dock" className="text-[#8892a6] hover:text-white">×</button>
        </div>
        <div className="px-2 py-1">
          <input
            type="text"
            value={layerSearch}
            onChange={(e) => setLayerSearch(e.target.value)}
            placeholder="Search for layer…"
            className="w-full rounded border border-[#2d3648] bg-[#0d1118] px-2 py-0.5 text-[10.5px] text-white outline-none focus:border-[#3b82f6]"
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-1">
          <table className="w-full text-left text-[10px]">
            <thead className="sticky top-0 bg-[#151a24] text-[#8895ab]">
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
              {filteredLayers.map((l) => (
                <tr
                  key={l.id}
                  onClick={() => onSelectLayer(l.id)}
                  className={`cursor-pointer border-t border-[#202736] ${l.id === doc.activeLayerId ? 'bg-[#1e3a5f]/55 text-white' : 'text-[#c9d2e1] hover:bg-[#1a2230]'}`}
                >
                  <td className="max-w-[78px] truncate py-1 pl-1 font-medium">{l.name}</td>
                  <td className="text-center">
                    <button type="button" onClick={(ev) => { ev.stopPropagation(); onPatchLayer(l.id, { visible: !l.visible }) }} title="On/Off">
                      {l.visible ? '💡' : '○'}
                    </button>
                  </td>
                  <td className="text-center">
                    <button type="button" onClick={(ev) => { ev.stopPropagation(); onPatchLayer(l.id, { frozen: !l.frozen }) }} title="Freeze">
                      {l.frozen ? '❄' : '✦'}
                    </button>
                  </td>
                  <td className="text-center">
                    <button type="button" onClick={(ev) => { ev.stopPropagation(); onPatchLayer(l.id, { locked: !l.locked }) }} title="Lock">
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
        <div className="flex items-center justify-between border-t border-[#232b3a] px-2 py-1 text-[9.5px] text-[#8895ab]">
          <span>All: {doc.layers.length} layers displayed of {doc.layers.length} total</span>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={onAddLayer} title="New Layer" className="rounded border border-[#323d54] bg-[#0f141d] px-1.5 py-0.5 text-white hover:border-[#3b82f6]">+</button>
            <button
              type="button"
              onClick={() => onDeleteLayer(doc.activeLayerId)}
              title="Delete active layer"
              disabled={doc.activeLayerId === '0'}
              className="rounded border border-[#323d54] bg-[#0f141d] px-1.5 py-0.5 text-[#fca5a5] disabled:opacity-35"
            >
              ×
            </button>
          </div>
        </div>
      </div>

      {/* 2. Tool Palettes */}
      <div className="flex h-[218px] min-w-[270px] shrink-0 flex-col rounded border border-[#2a3345] bg-[#151a24] xl:min-w-0">
        <div className="flex items-center justify-between border-b border-[#252d3d] px-2.5 py-1 font-semibold text-[#e6ecf5]">
          <span>Tool Palettes</span>
          <span className="text-[9.5px] font-normal text-[#7f8ba3]">{paletteCat}</span>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[74px_minmax(0,1fr)]">
          <div className="overflow-y-auto border-r border-[#232b3a] bg-[#11161f] p-1 text-[9.5px]">
            {PALETTE_CATS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setPaletteCat(cat)}
                className={`mb-0.5 w-full rounded px-1.5 py-0.5 text-left ${paletteCat === cat ? 'bg-[#1e3a5f] text-white' : 'text-[#9aa6ba] hover:bg-[#1a2230]'}`}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1 overflow-y-auto p-1.5">
            {paletteItems.map((it) => (
              <button
                key={it.id}
                type="button"
                onClick={() => onSelectTool(it.id)}
                className={`flex flex-col items-center justify-center rounded border p-1 transition ${
                  tool === it.id ? 'border-[#3b82f6] bg-[#1e3a5f]/60 text-white' : 'border-transparent bg-[#10151e] text-[#b9c4d6] hover:border-[#32405a]'
                }`}
              >
                <span className="text-base leading-none">{it.icon}</span>
                <span className="mt-1 truncate text-[9px]">{it.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Dimension Style Manager */}
      <div className="flex h-[218px] min-w-[265px] shrink-0 flex-col rounded border border-[#2a3345] bg-[#151a24] xl:min-w-0">
        <div className="border-b border-[#252d3d] px-2.5 py-1 font-semibold text-[#e6ecf5]">
          Dimension Style Manager
        </div>
        <div className="px-2 pt-1 text-[10px] text-[#9aa6ba]">
          Current dimension style: <strong className="text-white">{currentStyle.name}</strong>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_70px] gap-1.5 p-2">
          <div className="flex flex-col gap-1.5 min-h-0">
            {editingDim ? (
              <div className="flex flex-1 flex-col gap-1 rounded border border-[#2a3345] bg-[#0c1017] p-1.5 text-[10px]">
                <label className="flex items-center justify-between">
                  Text H
                  <input type="number" step="0.02" min="0.1" max="1" value={currentStyle.textHeight} onChange={(e) => onUpdateDimStyle(currentStyle.id, { textHeight: Number(e.target.value) || 0.24 })} className="w-12 rounded border border-[#323c52] bg-[#151a24] px-1 text-white" />
                </label>
                <label className="flex items-center justify-between">
                  Arrow
                  <input type="number" step="0.02" min="0.08" max="0.6" value={currentStyle.arrowSize} onChange={(e) => onUpdateDimStyle(currentStyle.id, { arrowSize: Number(e.target.value) || 0.16 })} className="w-12 rounded border border-[#323c52] bg-[#151a24] px-1 text-white" />
                </label>
                <label className="flex items-center justify-between">
                  Prec.
                  <input type="number" min="0" max="4" value={currentStyle.precision} onChange={(e) => onUpdateDimStyle(currentStyle.id, { precision: Math.max(0, Math.min(4, Number(e.target.value))) })} className="w-12 rounded border border-[#323c52] bg-[#151a24] px-1 text-white" />
                </label>
              </div>
            ) : (
              <div className="grid flex-1 place-items-center rounded border border-[#2a3345] bg-[#0c1017] p-1">
                <svg viewBox="0 0 124 80" className="h-full w-full">
                  <path d="M 28 24 L 84 24 L 106 66 L 28 66 Z" fill="none" stroke="#eab308" strokeWidth="1" />
                  <circle cx="58" cy="48" r="14" fill="none" stroke={currentStyle.color} strokeWidth="1.1" />
                  <line x1="28" y1="14" x2="84" y2="14" stroke={currentStyle.color} strokeWidth="0.9" />
                  <text x="56" y="10" textAnchor="middle" fill={currentStyle.color} fontSize="8">14.11</text>
                  <text x="16" y="45" fill={currentStyle.color} fontSize="7" transform="rotate(-90 16 45)">11.97</text>
                  <text x="78" y="61" fill={currentStyle.color} fontSize="7.5">R8.00</text>
                </svg>
              </div>
            )}
            <select
              value={doc.activeDimStyleId}
              onChange={(e) => onChangeDimStyle(e.target.value)}
              className="rounded border border-[#2e374b] bg-[#0d1118] px-1.5 py-0.5 text-[10px] text-white"
            >
              {doc.dimStyles.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>

          <div className="flex flex-col gap-1 text-[10px]">
            <button type="button" onClick={() => onChangeDimStyle(currentStyle.id)} className="rounded border border-[#343f56] bg-[#1e2636] py-0.5 hover:border-[#3b82f6]">Set Current</button>
            <button type="button" onClick={() => onAddDimStyle(`Style-${doc.dimStyles.length + 1}`)} className="rounded border border-[#343f56] bg-[#1e2636] py-0.5 hover:border-[#3b82f6]">New…</button>
            <button type="button" onClick={() => setEditingDim((v) => !v)} className={`rounded border py-0.5 ${editingDim ? 'border-[#3b82f6] bg-[#1e3a5f]' : 'border-[#343f56] bg-[#1e2636]'}`}>
              {editingDim ? 'Preview' : 'Modify…'}
            </button>
            <button type="button" onClick={() => setEditingDim(true)} className="rounded border border-[#343f56] bg-[#1e2636] py-0.5 hover:border-[#3b82f6]">Override…</button>
            <button type="button" onClick={() => setEditingDim(false)} className="rounded border border-[#343f56] bg-[#1e2636] py-0.5 hover:border-[#3b82f6]">Compare…</button>
          </div>
        </div>
      </div>

      {/* 4. Plot - Model */}
      <div className="flex h-[218px] min-w-[285px] shrink-0 flex-col rounded border border-[#2a3345] bg-[#151a24] xl:min-w-0">
        <div className="border-b border-[#252d3d] px-2.5 py-1 font-semibold text-[#e6ecf5]">Plot - Model</div>
        <div className="flex flex-1 flex-col gap-1 p-2 text-[10px]">
          <div className="grid grid-cols-[68px_minmax(0,1fr)] items-center gap-1">
            <span className="text-[#9aa6ba]">Printer:</span>
            <select
              value={plot.printer}
              onChange={(e) => onPlotChange({ ...plot, printer: e.target.value as PlotSettings['printer'] })}
              className="rounded border border-[#313b52] bg-[#0d1118] px-1.5 py-0.5 text-white"
            >
              <option value="pdf">Microsoft Print to PDF</option>
              <option value="svg">Vector SVG Export</option>
              <option value="dxf">AutoCAD DXF R2000</option>
            </select>
            <span className="text-[#9aa6ba]">Paper Size:</span>
            <select
              value={plot.paperSize}
              onChange={(e) => onPlotChange({ ...plot, paperSize: e.target.value as PlotSettings['paperSize'] })}
              className="rounded border border-[#313b52] bg-[#0d1118] px-1.5 py-0.5 text-white"
            >
              {Object.entries(PAPER_SIZES_MM).map(([k, v]) => (
                <option key={k} value={k}>{k} ({v.w} × {v.h} mm)</option>
              ))}
            </select>
            <span className="text-[#9aa6ba]">Plot Area:</span>
            <select
              value={plot.plotArea}
              onChange={(e) => onPlotChange({ ...plot, plotArea: e.target.value as PlotSettings['plotArea'] })}
              className="rounded border border-[#313b52] bg-[#0d1118] px-1.5 py-0.5 text-white"
            >
              <option value="Display">Display</option>
              <option value="Extents">Extents</option>
            </select>
            <span className="text-[#9aa6ba]">Plot Style:</span>
            <select
              value={plot.plotStyle}
              onChange={(e) => onPlotChange({ ...plot, plotStyle: e.target.value as PlotSettings['plotStyle'] })}
              className="rounded border border-[#313b52] bg-[#0d1118] px-1.5 py-0.5 text-white"
            >
              <option value="monochrome.ctb">monochrome.ctb</option>
              <option value="acad.ctb">acad.ctb</option>
            </select>
          </div>
          <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[#cbd5e1]">
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={plotLineweights} onChange={(e) => setPlotLineweights(e.target.checked)} />
              Plot lineweights
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={centerPlot} onChange={(e) => setCenterPlot(e.target.checked)} />
              Center plot
            </label>
          </div>
          <div className="mt-auto flex items-center gap-1">
            <button type="button" onClick={onPreviewPlot} className="rounded border border-[#343f56] bg-[#1e2636] px-2 py-1 hover:border-[#3b82f6]">Preview…</button>
            <button type="button" onClick={onExecutePlot} className="ml-auto rounded bg-[#2563eb] px-4 py-1 font-semibold text-white hover:bg-[#1d4ed8]">OK</button>
            <button type="button" onClick={onCloseTray} className="rounded border border-[#343f56] bg-[#1e2636] px-2 py-1">Cancel</button>
          </div>
        </div>
      </div>

      {/* 5. Quick Access Vertical Rail */}
      <div className="flex h-[218px] min-w-[116px] shrink-0 flex-col rounded border border-[#2a3345] bg-[#151a24] xl:min-w-0">
        <div className="border-b border-[#252d3d] px-2 py-1 font-semibold text-[#e6ecf5]">Quick Access</div>
        <div className="flex flex-1 flex-col justify-between p-1 text-[10.5px]">
          {([
            ['new', '📄', 'New'],
            ['open', '📂', 'Open'],
            ['save', '💾', 'Save'],
            ['saveas', '📥', 'Save As…'],
            ['print', '🖨', 'Print'],
            ['undo', '↩', 'Undo'],
            ['redo', '↪', 'Redo'],
            ['workspace', '⚙', 'Workspace'],
          ] as const).map(([act, icon, lbl]) => (
            <button
              key={act}
              type="button"
              onClick={() => onQuickAction(act)}
              className="flex items-center gap-2 rounded px-1.5 py-0.5 text-left text-[#cbd5e1] transition hover:bg-[#1e2636] hover:text-white"
            >
              <span className="w-4 text-center">{icon}</span>
              <span>{lbl}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
