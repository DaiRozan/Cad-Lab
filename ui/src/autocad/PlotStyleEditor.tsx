// Compact CTB / STB Pen Plot Style Editor panel embedded in Plot - Model dialog

import { updatePenInTable } from './ctb'
import type { PlotStyleTable } from './types'

export default function PlotStyleEditor({
  table,
  onChange,
}: {
  table: PlotStyleTable
  onChange: (next: PlotStyleTable) => void
}) {
  return (
    <div className="rounded border border-[#2d374c] bg-[#0b0f17] p-2 text-[10px]">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="font-semibold text-[#e2e8f0]">
          {table.name} <span className="rounded bg-[#1e3a5f] px-1 py-0 text-[8.5px] uppercase text-[#93c5fd]">{table.mode}</span>
        </span>
        <span className="text-[9px] text-[#64748b]">Color · Lineweight (mm) · Screening (%)</span>
      </div>
      <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
        {table.pens.map((pen) => (
          <div key={pen.key} className="grid grid-cols-[1fr_76px_58px_58px] items-center gap-1.5 rounded border border-[#1f293b] bg-[#111722] px-1.5 py-0.5">
            <span className="truncate text-[#cbd5e1]">{pen.label}</span>
            <select
              value={pen.plotColor}
              onChange={(e) => onChange(updatePenInTable(table, pen.key, { plotColor: e.target.value }))}
              className="rounded border border-[#2f3b52] bg-[#090d14] px-1 py-0.5 text-[9px] text-white"
            >
              <option value="UseObject">Object</option>
              <option value="#000000">Black</option>
              <option value="#0f172a">Ink Dark</option>
              <option value="#4b5563">Gray</option>
              <option value="#b91c1c">Red</option>
              <option value="#1d4ed8">Blue</option>
              <option value="#0369a1">Cyan</option>
            </select>
            <input
              type="number"
              step="0.05"
              min="0.05"
              max="2.0"
              value={pen.lineweightMm}
              onChange={(e) => onChange(updatePenInTable(table, pen.key, { lineweightMm: Math.max(0.05, Number(e.target.value) || 0.25) }))}
              className="w-full rounded border border-[#2f3b52] bg-[#090d14] px-1 py-0.5 text-right font-mono text-[9px] text-white"
              title="Lineweight (mm)"
            />
            <input
              type="number"
              step="5"
              min="10"
              max="100"
              value={pen.screeningPct}
              onChange={(e) => onChange(updatePenInTable(table, pen.key, { screeningPct: Math.max(10, Math.min(100, Number(e.target.value) || 100)) }))}
              className="w-full rounded border border-[#2f3b52] bg-[#090d14] px-1 py-0.5 text-right font-mono text-[9px] text-white"
              title="Screening %"
            />
          </div>
        ))}
      </div>
    </div>
  )
}
