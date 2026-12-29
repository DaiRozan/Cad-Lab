// 12 real parametric architectural vector blocks (coordinates in local meters, centered around origin)

export type BlockShape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string }
  | { kind: 'circle'; cx: number; cy: number; r: number; fill?: string; stroke?: string }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; stroke?: string; dashed?: boolean }
  | { kind: 'arc'; cx: number; cy: number; r: number; startDeg: number; endDeg: number; stroke?: string }

export interface BlockDef {
  name: string
  category: string
  defaultLayer: string
  defaultColor: string
  w: number
  h: number
  shapes: BlockShape[]
}

export const BLOCK_LIBRARY: BlockDef[] = [
  {
    name: 'Door',
    category: 'Architectural',
    defaultLayer: 'doors',
    defaultColor: '#4ade80',
    w: 0.9,
    h: 0.9,
    shapes: [
      { kind: 'line', x1: -0.45, y1: -0.45, x2: -0.45, y2: 0.45 },
      { kind: 'arc', cx: -0.45, cy: -0.45, r: 0.9, startDeg: 0, endDeg: 90 },
      { kind: 'line', x1: -0.45, y1: -0.45, x2: 0.45, y2: -0.45, dashed: true },
    ],
  },
  {
    name: 'Window',
    category: 'Architectural',
    defaultLayer: 'windows',
    defaultColor: '#38bdf8',
    w: 1.5,
    h: 0.2,
    shapes: [
      { kind: 'rect', x: -0.75, y: -0.1, w: 1.5, h: 0.2 },
      { kind: 'line', x1: -0.75, y1: -0.02, x2: 0.75, y2: -0.02 },
      { kind: 'line', x1: -0.75, y1: 0.02, x2: 0.75, y2: 0.02 },
      { kind: 'line', x1: 0, y1: -0.1, x2: 0, y2: 0.1 },
    ],
  },
  {
    name: 'Bed',
    category: 'Furniture',
    defaultLayer: 'furniture',
    defaultColor: '#818cf8',
    w: 1.8,
    h: 2.0,
    shapes: [
      { kind: 'rect', x: -0.9, y: -1.0, w: 1.8, h: 2.0, fill: 'rgba(96,165,250,0.08)' },
      { kind: 'rect', x: -0.78, y: 0.45, w: 0.68, h: 0.42 },
      { kind: 'rect', x: 0.1, y: 0.45, w: 0.68, h: 0.42 },
      { kind: 'line', x1: -0.9, y1: 0.2, x2: 0.9, y2: 0.2 },
      { kind: 'line', x1: -0.9, y1: -0.4, x2: 0.9, y2: 0.2 },
    ],
  },
  {
    name: 'Sofa',
    category: 'Furniture',
    defaultLayer: 'furniture',
    defaultColor: '#60a5fa',
    w: 2.2,
    h: 0.9,
    shapes: [
      { kind: 'rect', x: -1.1, y: -0.45, w: 2.2, h: 0.9, fill: 'rgba(96,165,250,0.08)' },
      { kind: 'rect', x: -1.1, y: 0.22, w: 2.2, h: 0.23 },
      { kind: 'rect', x: -1.1, y: -0.45, w: 0.22, h: 0.67 },
      { kind: 'rect', x: 0.88, y: -0.45, w: 0.22, h: 0.67 },
      { kind: 'line', x1: -0.29, y1: -0.45, x2: -0.29, y2: 0.22 },
      { kind: 'line', x1: 0.29, y1: -0.45, x2: 0.29, y2: 0.22 },
    ],
  },
  {
    name: 'Table',
    category: 'Furniture',
    defaultLayer: 'furniture',
    defaultColor: '#f59e0b',
    w: 1.6,
    h: 1.0,
    shapes: [
      { kind: 'rect', x: -0.8, y: -0.5, w: 1.6, h: 1.0, fill: 'rgba(245,158,11,0.08)' },
      { kind: 'rect', x: -0.62, y: 0.55, w: 0.42, h: 0.34 },
      { kind: 'rect', x: 0.2, y: 0.55, w: 0.42, h: 0.34 },
      { kind: 'rect', x: -0.62, y: -0.89, w: 0.42, h: 0.34 },
      { kind: 'rect', x: 0.2, y: -0.89, w: 0.42, h: 0.34 },
    ],
  },
  {
    name: 'Chair',
    category: 'Furniture',
    defaultLayer: 'furniture',
    defaultColor: '#f59e0b',
    w: 0.5,
    h: 0.5,
    shapes: [
      { kind: 'rect', x: -0.25, y: -0.25, w: 0.5, h: 0.5 },
      { kind: 'rect', x: -0.25, y: 0.14, w: 0.5, h: 0.11 },
    ],
  },
  {
    name: 'Plant',
    category: 'Decor',
    defaultLayer: 'doors',
    defaultColor: '#4ade80',
    w: 0.6,
    h: 0.6,
    shapes: [
      { kind: 'circle', cx: 0, cy: 0, r: 0.28, fill: 'rgba(74,222,128,0.12)' },
      { kind: 'circle', cx: 0, cy: 0, r: 0.1 },
      { kind: 'line', x1: -0.22, y1: -0.22, x2: 0.22, y2: 0.22 },
      { kind: 'line', x1: -0.22, y1: 0.22, x2: 0.22, y2: -0.22 },
      { kind: 'line', x1: 0, y1: -0.28, x2: 0, y2: 0.28 },
      { kind: 'line', x1: -0.28, y1: 0, x2: 0.28, y2: 0 },
    ],
  },
  {
    name: 'Toilet',
    category: 'Plumbing',
    defaultLayer: 'furniture',
    defaultColor: '#94a3b8',
    w: 0.45,
    h: 0.72,
    shapes: [
      { kind: 'rect', x: -0.22, y: 0.14, w: 0.44, h: 0.22 },
      { kind: 'circle', cx: 0, cy: -0.08, r: 0.2 },
    ],
  },
  {
    name: 'Sink',
    category: 'Plumbing',
    defaultLayer: 'furniture',
    defaultColor: '#4ade80',
    w: 0.9,
    h: 0.5,
    shapes: [
      { kind: 'rect', x: -0.45, y: -0.25, w: 0.9, h: 0.5 },
      { kind: 'rect', x: -0.37, y: -0.17, w: 0.34, h: 0.34 },
      { kind: 'rect', x: 0.03, y: -0.17, w: 0.34, h: 0.34 },
      { kind: 'circle', cx: -0.2, cy: 0, r: 0.04 },
      { kind: 'circle', cx: 0.2, cy: 0, r: 0.04 },
    ],
  },
  {
    name: 'Stove',
    category: 'Kitchen',
    defaultLayer: 'furniture',
    defaultColor: '#4ade80',
    w: 0.75,
    h: 0.55,
    shapes: [
      { kind: 'rect', x: -0.375, y: -0.275, w: 0.75, h: 0.55 },
      { kind: 'circle', cx: -0.18, cy: -0.12, r: 0.09 },
      { kind: 'circle', cx: 0.18, cy: -0.12, r: 0.09 },
      { kind: 'circle', cx: -0.18, cy: 0.12, r: 0.09 },
      { kind: 'circle', cx: 0.18, cy: 0.12, r: 0.09 },
    ],
  },
  {
    name: 'Fridge',
    category: 'Kitchen',
    defaultLayer: 'furniture',
    defaultColor: '#94a3b8',
    w: 0.75,
    h: 0.7,
    shapes: [
      { kind: 'rect', x: -0.375, y: -0.35, w: 0.75, h: 0.7, fill: 'rgba(148,163,184,0.08)' },
      { kind: 'line', x1: -0.375, y1: -0.35, x2: 0.375, y2: 0.35 },
      { kind: 'line', x1: -0.375, y1: 0.35, x2: 0.375, y2: -0.35 },
    ],
  },
  {
    name: 'Car',
    category: 'Site',
    defaultLayer: 'furniture',
    defaultColor: '#94a3b8',
    w: 1.85,
    h: 4.2,
    shapes: [
      { kind: 'rect', x: -0.925, y: -2.1, w: 1.85, h: 4.2, fill: 'rgba(148,163,184,0.06)' },
      { kind: 'rect', x: -0.78, y: -1.1, w: 1.56, h: 2.1 },
      { kind: 'line', x1: -0.925, y1: 1.3, x2: 0.925, y2: 1.3 },
      { kind: 'line', x1: -0.925, y1: -1.5, x2: 0.925, y2: -1.5 },
    ],
  },
  {
    name: 'Tree',
    category: 'Site',
    defaultLayer: 'dimensions',
    defaultColor: '#4ade80',
    w: 1.2,
    h: 1.2,
    shapes: [
      { kind: 'circle', cx: 0, cy: 0, r: 0.55, fill: 'rgba(74,222,128,0.08)' },
      { kind: 'circle', cx: 0, cy: 0, r: 0.14 },
      { kind: 'line', x1: -0.45, y1: 0, x2: 0.45, y2: 0 },
      { kind: 'line', x1: 0, y1: -0.45, x2: 0, y2: 0.45 },
      { kind: 'line', x1: -0.32, y1: -0.32, x2: 0.32, y2: 0.32 },
      { kind: 'line', x1: -0.32, y1: 0.32, x2: 0.32, y2: -0.32 },
    ],
  },
  {
    name: 'Light',
    category: 'Electrical',
    defaultLayer: 'windows',
    defaultColor: '#fde047',
    w: 0.55,
    h: 0.55,
    shapes: [
      { kind: 'circle', cx: 0, cy: 0.06, r: 0.2 },
      { kind: 'line', x1: -0.09, y1: -0.22, x2: 0.09, y2: -0.22 },
      { kind: 'line', x1: -0.07, y1: -0.14, x2: 0.07, y2: -0.14 },
      { kind: 'line', x1: 0, y1: 0.29, x2: 0, y2: 0.38 },
      { kind: 'line', x1: -0.24, y1: 0.22, x2: -0.32, y2: 0.28 },
      { kind: 'line', x1: 0.24, y1: 0.22, x2: 0.32, y2: 0.28 },
    ],
  },
  {
    name: 'Stairs',
    category: 'Architectural',
    defaultLayer: 'walls',
    defaultColor: '#cbd5e1',
    w: 1.2,
    h: 3.0,
    shapes: [
      { kind: 'rect', x: -0.6, y: -1.5, w: 1.2, h: 3.0 },
      { kind: 'line', x1: -0.6, y1: -1.0, x2: 0.6, y2: -1.0 },
      { kind: 'line', x1: -0.6, y1: -0.5, x2: 0.6, y2: -0.5 },
      { kind: 'line', x1: -0.6, y1: 0.0, x2: 0.6, y2: 0.0 },
      { kind: 'line', x1: -0.6, y1: 0.5, x2: 0.6, y2: 0.5 },
      { kind: 'line', x1: -0.6, y1: 1.0, x2: 0.6, y2: 1.0 },
      { kind: 'line', x1: 0, y1: -1.3, x2: 0, y2: 1.3 },
      { kind: 'line', x1: -0.22, y1: 1.02, x2: 0, y2: 1.3 },
      { kind: 'line', x1: 0.22, y1: 1.02, x2: 0, y2: 1.3 },
    ],
  },
  {
    name: 'NorthArrow',
    category: 'Symbols',
    defaultLayer: 'dimensions',
    defaultColor: '#e2e8f0',
    w: 1.2,
    h: 1.2,
    shapes: [
      { kind: 'circle', cx: 0, cy: 0, r: 0.52 },
      { kind: 'line', x1: 0, y1: -0.58, x2: 0, y2: 0.6 },
      { kind: 'line', x1: -0.58, y1: 0, x2: 0.58, y2: 0 },
      { kind: 'line', x1: -0.22, y1: 0.15, x2: 0, y2: 0.56 },
      { kind: 'line', x1: 0.22, y1: 0.15, x2: 0, y2: 0.56 },
    ],
  },
  {
    name: 'Level',
    category: 'Symbols',
    defaultLayer: 'dimensions',
    defaultColor: '#93c5fd',
    w: 1.0,
    h: 1.0,
    shapes: [
      { kind: 'circle', cx: 0, cy: 0, r: 0.36 },
      { kind: 'line', x1: -0.5, y1: 0, x2: 0.5, y2: 0 },
      { kind: 'line', x1: 0, y1: -0.5, x2: 0, y2: 0.5 },
      { kind: 'line', x1: -0.36, y1: 0, x2: 0, y2: 0.36 },
      { kind: 'line', x1: 0, y1: -0.36, x2: 0.36, y2: 0 },
    ],
  },
  {
    name: 'Section',
    category: 'Symbols',
    defaultLayer: 'dimensions',
    defaultColor: '#f8fafc',
    w: 1.1,
    h: 1.1,
    shapes: [
      { kind: 'circle', cx: 0, cy: 0, r: 0.38 },
      { kind: 'line', x1: -0.55, y1: 0, x2: 0.55, y2: 0 },
      { kind: 'line', x1: 0, y1: -0.55, x2: 0, y2: 0.55 },
      { kind: 'line', x1: -0.38, y1: 0.38, x2: 0, y2: 0.55 },
      { kind: 'line', x1: 0.38, y1: 0.38, x2: 0, y2: 0.55 },
    ],
  },
  {
    name: 'Detail',
    category: 'Symbols',
    defaultLayer: 'dimensions',
    defaultColor: '#fde047',
    w: 1.1,
    h: 1.1,
    shapes: [
      { kind: 'circle', cx: 0, cy: 0, r: 0.44 },
      { kind: 'circle', cx: 0, cy: 0, r: 0.24 },
      { kind: 'line', x1: -0.52, y1: 0, x2: 0.52, y2: 0 },
      { kind: 'line', x1: 0, y1: -0.52, x2: 0, y2: 0.52 },
    ],
  },
]

export const PRIMARY_BLOCK_NAMES = ['Door', 'Window', 'Chair', 'Table', 'Bed', 'Sofa', 'Tree', 'Car', 'Light']

import type { CustomBlockRecord } from './types'

export function normalizeCustomBlock(rec: CustomBlockRecord): BlockDef {
  const shapes: BlockShape[] = []
  for (const s of rec.shapes) {
    if (s.kind === 'rect') {
      shapes.push({ kind: 'rect', x: s.x ?? 0, y: s.y ?? 0, w: s.w ?? 0, h: s.h ?? 0, fill: s.fill, stroke: s.stroke })
    } else if (s.kind === 'circle') {
      shapes.push({ kind: 'circle', cx: s.cx ?? 0, cy: s.cy ?? 0, r: s.r ?? 0.5, fill: s.fill, stroke: s.stroke })
    } else if (s.kind === 'line') {
      shapes.push({ kind: 'line', x1: s.x1 ?? 0, y1: s.y1 ?? 0, x2: s.x2 ?? 0, y2: s.y2 ?? 0, stroke: s.stroke, dashed: s.dashed })
    } else if (s.kind === 'arc') {
      shapes.push({ kind: 'arc', cx: s.cx ?? 0, cy: s.cy ?? 0, r: s.r ?? 0.5, startDeg: s.startDeg ?? 0, endDeg: s.endDeg ?? 90, stroke: s.stroke })
    }
  }
  return { name: rec.name, category: rec.category, defaultLayer: rec.defaultLayer, defaultColor: rec.defaultColor, w: rec.w, h: rec.h, shapes }
}

export function getBlockDef(name?: string, customBlocks?: Record<string, CustomBlockRecord>): BlockDef | undefined {
  if (!name) return undefined
  if (customBlocks?.[name]) return normalizeCustomBlock(customBlocks[name])
  const lower = name.toLowerCase()
  const builtIn = BLOCK_LIBRARY.find((b) => b.name.toLowerCase() === lower)
  if (builtIn) return builtIn
  if (customBlocks) {
    for (const [k, v] of Object.entries(customBlocks)) {
      if (k.toLowerCase() === lower) return normalizeCustomBlock(v)
    }
  }
  return undefined
}

export function blockArcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const s = (startDeg * Math.PI) / 180
  const e = (endDeg * Math.PI) / 180
  const x1 = cx + r * Math.cos(s)
  const y1 = cy + r * Math.sin(s)
  const x2 = cx + r * Math.cos(e)
  const y2 = cy + r * Math.sin(e)
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0
  return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`
}
