// Interactive Paper Space Layout view with real MVIEW viewports, Annotative Scale, Title Block & Batch Publish

import { useState } from 'react'
import { exportDocToSvg } from './dxfIO'
import { nextId } from './geometry'
import { computeViewportWorldBox, STANDARD_SCALES } from './paperSpace'
import { PAPER_SIZES_MM, type CadDocument, type PaperViewport, type PlotStyleTable, type SheetMeta } from './types'

interface Props {
  doc: CadDocument
  sheet: SheetMeta
  plotTable: PlotStyleTable
  onUpdateSheet: (next: SheetMeta) => void
  onOpenPlot: () => void
  onBatchPublish: () => void
}

export default function PaperSpaceView({
  doc,
  sheet,
  plotTable,
  onUpdateSheet,
  onOpenPlot,
  onBatchPublish,
}: Props) {
  const [activeVpId, setActiveVpId] = useState<string>(sheet.viewports[0]?.id ?? '')
  const [editingMeta, setEditingMeta] = useState(false)
  const paper = PAPER_SIZES_MM[sheet.paperSize]
  const activeVp = sheet.viewports.find((v) => v.id === activeVpId) ?? sheet.viewports[0] ?? null

  const patchVp = (id: string, patch: Partial<PaperViewport>) => {
    onUpdateSheet({
      ...sheet,
      viewports: sheet.viewports.map((v) => (v.id === id ? { ...v, ...patch } : v)),
    })
  }

  const toggleFreezeLayer = (vp: PaperViewport, layerId: string) => {
    const has = vp.frozenLayerIds.includes(layerId)
    patchVp(vp.id, {
      frozenLayerIds: has ? vp.frozenLayerIds.filter((x) => x !== layerId) : [...vp.frozenLayerIds, layerId],
    })
  }

  const addDetailViewport = () => {
    const id = nextId('vp')
    const base = sheet.viewports[0]
    const wMm = Math.round(paper.w * 0.34)
    const hMm = Math.round(paper.h * 0.38)
    const nv: PaperViewport = {
      id,
      title: `DETAIL ${sheet.viewports.length + 1}`,
      xMm: paper.w - wMm - 16,
      yMm: 16,
      wMm,
      hMm,
      centerWorld: base ? { ...base.centerWorld } : { x: 15, y: 10 },
      scaleDenom: 25,
      locked: false,
      frozenLayerIds: [],
    }
    onUpdateSheet({ ...sheet, viewports: [...sheet.viewports, nv] })
    setActiveVpId(id)
  }

  return (
    <div className="flex h-full w-full flex-col bg-[#1b2029] text-[10.5px]">
      {/* Layout Control Bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[#2a3346] bg-[#111620] px-2.5 py-1.5 text-[#dce3ef]">
        <span className="rounded bg-[#1e3a5f] px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
          {sheet.sheetCode} · {sheet.paperSize}
        </span>
        {activeVp && (
          <>
            <span className="text-[#94a3b8]">VP:</span>
            <select
              value={activeVp.id}
              onChange={(e) => setActiveVpId(e.target.value)}
              className="rounded border border-[#2f3a52] bg-[#0b0f17] px-1.5 py-0.5 text-[10px] text-white"
            >
              {sheet.viewports.map((v) => (
                <option key={v.id} value={v.id}>{v.title} (1:{v.scaleDenom})</option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-[#94a3b8]">
              <span>Scale</span>
              <select
                value={activeVp.scaleDenom}
                onChange={(e) => patchVp(activeVp.id, { scaleDenom: Number(e.target.value) })}
                className="rounded border border-[#2f3a52] bg-[#0b0f17] px-1.5 py-0.5 text-[10px] text-[#93c5fd]"
              >
                {STANDARD_SCALES.map((sc) => (
                  <option key={sc} value={sc}>1:{sc}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => patchVp(activeVp.id, { locked: !activeVp.locked })}
              className={`rounded px-2 py-0.5 text-[9.5px] font-medium ${activeVp.locked ? 'bg-[#14532d] text-[#86efac]' : 'bg-[#78350f] text-[#fde68a]'}`}
            >
              {activeVp.locked ? '🔒 Locked' : '🔓 Unlocked'}
            </button>
            <button
              type="button"
              onClick={() => toggleFreezeLayer(activeVp, 'hatch')}
              title="Toggle Hatch layer freeze inside this viewport only"
              className={`rounded border px-1.5 py-0.5 text-[9.5px] ${activeVp.frozenLayerIds.includes('hatch') ? 'border-[#3b82f6] bg-[#1e3a5f] text-white' : 'border-[#2f3a52] bg-[#0b0f17] text-[#94a3b8]'}`}
            >
              VP-Freeze Hatch
            </button>
          </>
        )}
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={addDetailViewport} className="rounded bg-[#1e293b] px-2 py-0.5 text-[9.5px] text-[#cbd5e1] hover:bg-[#334155]">+ Detail VP</button>
          <button type="button" onClick={() => setEditingMeta((v) => !v)} className="rounded bg-[#1e293b] px-2 py-0.5 text-[9.5px] text-[#cbd5e1] hover:bg-[#334155]">Title Block</button>
          <button type="button" onClick={onOpenPlot} className="rounded bg-[#1e3a5f] px-2 py-0.5 text-[9.5px] text-white hover:bg-[#2563eb]">CTB / Plot</button>
          <button type="button" onClick={onBatchPublish} className="rounded bg-[#2563eb] px-2 py-0.5 text-[9.5px] font-semibold text-white hover:bg-[#1d4ed8]">Publish All</button>
        </div>
      </div>

      {editingMeta && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[#2a3346] bg-[#0e131c] px-2.5 py-1.5 text-[10px]">
          <input value={sheet.projectName} onChange={(e) => onUpdateSheet({ ...sheet, projectName: e.target.value })} placeholder="Project" className="w-36 rounded border border-[#2f3a52] bg-[#080b10] px-1.5 py-0.5 text-white" />
          <input value={sheet.sheetCode} onChange={(e) => onUpdateSheet({ ...sheet, sheetCode: e.target.value })} placeholder="Code" className="w-14 rounded border border-[#2f3a52] bg-[#080b10] px-1.5 py-0.5 text-white" />
          <input value={sheet.sheetTitle} onChange={(e) => onUpdateSheet({ ...sheet, sheetTitle: e.target.value })} placeholder="Sheet Title" className="w-40 rounded border border-[#2f3a52] bg-[#080b10] px-1.5 py-0.5 text-white" />
          <input value={sheet.drawnBy} onChange={(e) => onUpdateSheet({ ...sheet, drawnBy: e.target.value })} placeholder="Author" className="w-24 rounded border border-[#2f3a52] bg-[#080b10] px-1.5 py-0.5 text-white" />
          <input value={sheet.revision} onChange={(e) => onUpdateSheet({ ...sheet, revision: e.target.value })} placeholder="Rev" className="w-12 rounded border border-[#2f3a52] bg-[#080b10] px-1.5 py-0.5 text-white" />
        </div>
      )}

      {/* White Paper Sheet Canvas — strictly fits inside visible area with zero clipping */}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-2.5">
        <div
          className="relative h-full max-w-full bg-white shadow-2xl"
          style={{
            aspectRatio: `${paper.w} / ${paper.h}`,
          }}
        >
          {/* Outer Drafting Sheet Border */}
          <div className="pointer-events-none absolute inset-[2.6%] border border-[#0f172a]" />

          {/* MVIEW Viewports */}
          {sheet.viewports.map((vp) => {
            const vb = computeViewportWorldBox(vp, doc.units)
            const svg = exportDocToSvg(doc, false, {
              plotTable,
              frozenLayerIds: vp.frozenLayerIds,
              viewBox: vb,
              vpScaleDenom: vp.scaleDenom,
            })
            const isSel = vp.id === activeVp?.id
            return (
              <div
                key={vp.id}
                onClick={() => setActiveVpId(vp.id)}
                className={`absolute overflow-hidden bg-white transition ${
                  isSel ? 'ring-2 ring-[#2563eb]' : 'border border-[#475569]'
                }`}
                style={{
                  left: `${(vp.xMm / paper.w) * 100}%`,
                  top: `${(vp.yMm / paper.h) * 100}%`,
                  width: `${(vp.wMm / paper.w) * 100}%`,
                  height: `${(vp.hMm / paper.h) * 100}%`,
                }}
              >
                <img
                  alt={`${vp.title} 1:${vp.scaleDenom}`}
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
                  className="h-full w-full object-contain"
                />
                <div className="absolute bottom-1 left-1 rounded border border-[#94a3b8] bg-white/92 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-[#0f172a]">
                  {vp.title} · 1:{vp.scaleDenom}{vp.locked ? ' 🔒' : ''}
                  {vp.frozenLayerIds.length ? ` · -${vp.frozenLayerIds.join(',')}` : ''}
                </div>
                {!vp.locked && (
                  <div className="absolute top-1 right-1 flex gap-0.5 rounded bg-[#0f172a]/80 p-0.5 text-[8px] text-white">
                    <button type="button" onClick={(e) => { e.stopPropagation(); patchVp(vp.id, { centerWorld: { x: vp.centerWorld.x - 2, y: vp.centerWorld.y } }) }} className="px-1 hover:text-[#60a5fa]">←</button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); patchVp(vp.id, { centerWorld: { x: vp.centerWorld.x + 2, y: vp.centerWorld.y } }) }} className="px-1 hover:text-[#60a5fa]">→</button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); patchVp(vp.id, { centerWorld: { x: vp.centerWorld.x, y: vp.centerWorld.y + 2 } }) }} className="px-1 hover:text-[#60a5fa]">↑</button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); patchVp(vp.id, { centerWorld: { x: vp.centerWorld.x, y: vp.centerWorld.y - 2 } }) }} className="px-1 hover:text-[#60a5fa]">↓</button>
                  </div>
                )}
              </div>
            )
          })}

          {/* Architectural Title Block */}
          <div
            className="absolute grid grid-cols-[1.5fr_2fr_0.9fr_1fr_1fr] items-center border border-[#0f172a] bg-[#f8fafc] text-[#0f172a]"
            style={{ left: '2.85%', right: '2.85%', bottom: '3.2%', height: '8.4%' }}
          >
            <div className="truncate border-r border-[#cbd5e1] px-2">
              <div className="text-[6.5px] font-bold tracking-wider text-[#64748b]">PROJECT</div>
              <div className="truncate text-[9.5px] font-bold">{sheet.projectName}</div>
            </div>
            <div className="truncate border-r border-[#cbd5e1] px-2">
              <div className="text-[6.5px] font-bold tracking-wider text-[#64748b]">SHEET</div>
              <div className="truncate text-[9.5px] font-bold">{sheet.sheetCode} — {sheet.sheetTitle}</div>
            </div>
            <div className="truncate border-r border-[#cbd5e1] px-2">
              <div className="text-[6.5px] font-bold tracking-wider text-[#64748b]">DRAWN BY</div>
              <div className="truncate text-[8.5px]">{sheet.drawnBy}</div>
            </div>
            <div className="truncate border-r border-[#cbd5e1] px-2">
              <div className="text-[6.5px] font-bold tracking-wider text-[#64748b]">REV / DATE</div>
              <div className="truncate text-[8px]">{sheet.revision} · {sheet.dateStr}</div>
            </div>
            <div className="truncate px-2">
              <div className="text-[6.5px] font-bold tracking-wider text-[#64748b]">STYLE</div>
              <div className="truncate text-[8px] font-medium">{plotTable.name}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
