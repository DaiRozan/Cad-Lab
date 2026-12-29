// Real CTB (Color-Dependent) & STB (Named) Plot Style Table Engine

import { resolveColor } from './geometry'
import type { CadEntity, CadLayer, PlotStylePen, PlotStyleTable } from './types'

const HEX_TO_ACI: Record<string, string> = {
  '#ef4444': '1', '#f87171': '1',
  '#fde047': '2', '#fbbf24': '2', '#f59e0b': '2',
  '#4ade80': '3', '#34d399': '3',
  '#38bdf8': '4',
  '#3b82f6': '5', '#60a5fa': '5', '#818cf8': '5',
  '#e879f9': '6',
  '#f8fafc': '7', '#f1f5f9': '7', '#e2e8f0': '7', '#cbd5e1': '7',
  '#94a3b8': '8', '#64748b': '8',
}

export function hexToAciKey(hex: string): string {
  return HEX_TO_ACI[hex.trim().toLowerCase()] ?? '7'
}

export const BUILTIN_PLOT_TABLES: Record<string, PlotStyleTable> = {
  'monochrome.ctb': {
    id: 'monochrome.ctb',
    name: 'monochrome.ctb',
    mode: 'ctb',
    pens: [
      { key: '1', label: 'Color 1 (Red / Columns)', plotColor: '#000000', lineweightMm: 0.50, screeningPct: 100 },
      { key: '2', label: 'Color 2 (Yellow / Furniture)', plotColor: '#1f2937', lineweightMm: 0.15, screeningPct: 65 },
      { key: '3', label: 'Color 3 (Green / Dims)', plotColor: '#0f172a', lineweightMm: 0.15, screeningPct: 85 },
      { key: '4', label: 'Color 4 (Cyan / Windows)', plotColor: '#0f172a', lineweightMm: 0.25, screeningPct: 100 },
      { key: '5', label: 'Color 5 (Blue / Doors)', plotColor: '#0f172a', lineweightMm: 0.25, screeningPct: 100 },
      { key: '6', label: 'Color 6 (Magenta / Center)', plotColor: '#374151', lineweightMm: 0.13, screeningPct: 70 },
      { key: '7', label: 'Color 7 (White / Walls)', plotColor: '#000000', lineweightMm: 0.40, screeningPct: 100 },
      { key: '8', label: 'Color 8 (Gray / Hatch)', plotColor: '#4b5563', lineweightMm: 0.13, screeningPct: 45 },
    ],
  },
  'acad.ctb': {
    id: 'acad.ctb',
    name: 'acad.ctb',
    mode: 'ctb',
    pens: [
      { key: '1', label: 'Color 1 (Red)', plotColor: 'UseObject', lineweightMm: 0.40, screeningPct: 100 },
      { key: '2', label: 'Color 2 (Yellow)', plotColor: 'UseObject', lineweightMm: 0.18, screeningPct: 100 },
      { key: '3', label: 'Color 3 (Green)', plotColor: 'UseObject', lineweightMm: 0.18, screeningPct: 100 },
      { key: '4', label: 'Color 4 (Cyan)', plotColor: 'UseObject', lineweightMm: 0.25, screeningPct: 100 },
      { key: '5', label: 'Color 5 (Blue)', plotColor: 'UseObject', lineweightMm: 0.25, screeningPct: 100 },
      { key: '6', label: 'Color 6 (Magenta)', plotColor: 'UseObject', lineweightMm: 0.15, screeningPct: 90 },
      { key: '7', label: 'Color 7 (White -> Ink)', plotColor: '#0f172a', lineweightMm: 0.35, screeningPct: 100 },
      { key: '8', label: 'Color 8 (Gray)', plotColor: 'UseObject', lineweightMm: 0.13, screeningPct: 65 },
    ],
  },
  'arch-bold.ctb': {
    id: 'arch-bold.ctb',
    name: 'arch-bold.ctb',
    mode: 'ctb',
    pens: [
      { key: '1', label: 'Color 1 (Structural Cut)', plotColor: '#b91c1c', lineweightMm: 0.70, screeningPct: 100 },
      { key: '2', label: 'Color 2 (Furniture Light)', plotColor: '#6b7280', lineweightMm: 0.13, screeningPct: 45 },
      { key: '3', label: 'Color 3 (Dims Crisp)', plotColor: '#111827', lineweightMm: 0.15, screeningPct: 90 },
      { key: '4', label: 'Color 4 (Glazing)', plotColor: '#0369a1', lineweightMm: 0.25, screeningPct: 95 },
      { key: '5', label: 'Color 5 (Doors)', plotColor: '#1d4ed8', lineweightMm: 0.30, screeningPct: 100 },
      { key: '6', label: 'Color 6 (Centerline)', plotColor: '#6b7280', lineweightMm: 0.10, screeningPct: 60 },
      { key: '7', label: 'Color 7 (Cut Walls Bold)', plotColor: '#000000', lineweightMm: 0.60, screeningPct: 100 },
      { key: '8', label: 'Color 8 (Hatch Screened)', plotColor: '#64748b', lineweightMm: 0.10, screeningPct: 35 },
    ],
  },
  'iso-named.stb': {
    id: 'iso-named.stb',
    name: 'iso-named.stb',
    mode: 'stb',
    pens: [
      { key: 'walls', label: 'Heavy Cut (Walls)', plotColor: '#000000', lineweightMm: 0.55, screeningPct: 100 },
      { key: 'doors', label: 'Medium (Doors/Windows)', plotColor: '#0f172a', lineweightMm: 0.25, screeningPct: 100 },
      { key: 'windows', label: 'Medium (Glazing)', plotColor: '#0f172a', lineweightMm: 0.22, screeningPct: 95 },
      { key: 'furniture', label: 'Screened 45% (Furn)', plotColor: '#4b5563', lineweightMm: 0.13, screeningPct: 45 },
      { key: 'dimensions', label: 'Fine (Dims)', plotColor: '#111827', lineweightMm: 0.15, screeningPct: 90 },
      { key: 'hatch', label: 'Screened 35% (Hatch)', plotColor: '#64748b', lineweightMm: 0.10, screeningPct: 35 },
      { key: 'text', label: 'Text Crisp', plotColor: '#000000', lineweightMm: 0.20, screeningPct: 100 },
      { key: 'centerline', label: 'Thin Center', plotColor: '#64748b', lineweightMm: 0.12, screeningPct: 60 },
    ],
  },
}

export function getPlotTable(name: string, custom?: Record<string, PlotStyleTable>): PlotStyleTable {
  return custom?.[name] ?? BUILTIN_PLOT_TABLES[name] ?? BUILTIN_PLOT_TABLES['monochrome.ctb']
}

export function listPlotTables(custom?: Record<string, PlotStyleTable>): PlotStyleTable[] {
  const merged: Record<string, PlotStyleTable> = { ...BUILTIN_PLOT_TABLES, ...(custom ?? {}) }
  return Object.values(merged)
}

export function resolvePen(
  e: CadEntity,
  layers: CadLayer[],
  table: PlotStyleTable,
): { stroke: string; lineweightMm: number; opacity: number } {
  const rawHex = resolveColor(e, layers)
  let pen: PlotStylePen | undefined
  if (table.mode === 'stb') {
    pen = table.pens.find((p) => p.key.toLowerCase() === e.layerId.toLowerCase())
  } else {
    const aci = hexToAciKey(rawHex)
    pen = table.pens.find((p) => p.key === aci)
  }
  const stroke = !pen || pen.plotColor === 'UseObject' ? rawHex : pen.plotColor
  const lineweightMm = pen ? pen.lineweightMm : e.lineweight > 0 ? e.lineweight : layers.find((l) => l.id === e.layerId)?.lineweight ?? 0.25
  const opacity = pen ? Math.max(0.1, Math.min(1, pen.screeningPct / 100)) : 1
  return { stroke, lineweightMm, opacity }
}

export function updatePenInTable(table: PlotStyleTable, key: string, patch: Partial<PlotStylePen>): PlotStyleTable {
  return {
    ...table,
    pens: table.pens.map((p) => (p.key === key ? { ...p, ...patch } : p)),
  }
}
