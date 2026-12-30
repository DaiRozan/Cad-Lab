// Pure deterministic Prompt Classifier, Context Serializer & DesignIR Generator.
// Zero DOM/network dependencies — ships in both UI and cad-lab-core.

import type { DesignIR, DesignMode, DesignUnits, IROpeningSpec, IRRoomSpec, IRSolidSpec, IRWallSpec } from './designIR'
import { drawingBBox } from './geometry'
import type { CadDocument, SolidPrimitiveKind } from './types'

export interface ParsedPromptIntent {
  mode: DesignMode
  units: DesignUnits
  title: string
  raw: string
  width?: number
  depth?: number
  height?: number
  radius?: number
  radiusTop?: number
  bhk?: number
  primitive?: SolidPrimitiveKind
  material?: string
  warnings: string[]
}

const PRIMITIVE_PATTERNS: { kind: SolidPrimitiveKind; regex: RegExp }[] = [
  { kind: 'cylinder', regex: /\b(cylinder|cylindrical|pillar|column\s+shaft|pipe|drum|rod)\b/i },
  { kind: 'sphere', regex: /\b(sphere|ball|dome|globe)\b/i },
  { kind: 'cone', regex: /\b(cone|conical|frustum|pyramid|taper)\b/i },
  { kind: 'wedge', regex: /\b(wedge|ramp|slope|gusset|prism)\b/i },
  { kind: 'box', regex: /\b(box|cube|block|plate|slab|cuboid|bar)\b/i },
]

const MATERIAL_WORDS = ['concrete', 'brick', 'wood', 'glass', 'steel', 'aluminum', 'pla'] as const

function detectUnits(text: string, fallback: DesignUnits): DesignUnits {
  if (/(?:^|[\s\d×x])mm\b|millimet/i.test(text)) return 'mm'
  if (/(?:^|[\s\d×x])(?:ft|feet|foot)\b|'/i.test(text)) return 'ft'
  if (/(?:^|[\s\d×x])m\b|\bmeter/i.test(text)) return 'm'
  return fallback
}

function detectMaterial(text: string): string | undefined {
  const lower = text.toLowerCase()
  for (const m of MATERIAL_WORDS) {
    if (new RegExp(`\\b${m}\\b`).test(lower)) return m
  }
  return undefined
}

/** Classifies a plain-English prompt into 2D plan, 3D solid, or hybrid intent + extracted dimensions. */
export function classifyDesignPrompt(rawPrompt: string, fallbackUnits: DesignUnits = 'ft'): ParsedPromptIntent {
  const raw = rawPrompt.trim()
  const lower = raw.toLowerCase()
  const warnings: string[] = []
  const units = detectUnits(raw, fallbackUnits)
  const material = detectMaterial(raw)

  let primitive: SolidPrimitiveKind | undefined
  for (const entry of PRIMITIVE_PATTERNS) {
    if (entry.regex.test(lower)) {
      primitive = entry.kind
      break
    }
  }

  const hasArchWords = /\b(\d\s*bhk|floor\s*plan|plan|house|home|studio|office|apartment|flat|room|kitchen|bed|bedroom|layout|villa)\b/i.test(lower)
  const has3DWords = /\b(3d|solid|extrude|model|revolve|cone|cylinder|sphere|cube|box|wedge|ramp|frustum)\b/i.test(lower)

  const mode: DesignMode =
    hasArchWords && primitive && /\bwith\b|\band\b|\bplus\b/i.test(lower)
      ? 'hybrid'
      : primitive && (has3DWords || !hasArchWords)
        ? '3d-solid'
        : '2d-plan'

  const bhkM = lower.match(/(\d)\s*bhk/)
  const bhk = bhkM ? Math.max(1, Math.min(5, Number(bhkM[1]))) : /\bstudio\b/.test(lower) ? 1 : undefined

  // Triple dimensions e.g. "10x6x4" or "80 x 60 x 5 mm"
  const triM = lower.match(/(\d+(?:\.\d+)?)\s*(?:mm|ft|m|')?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:mm|ft|m|')?\s*[x×]\s*(\d+(?:\.\d+)?)/)
  // Pair dimensions e.g. "36x24" or "12m x 9m"
  const pairM = !triM ? lower.match(/(\d+(?:\.\d+)?)\s*(?:mm|ft|m|')?\s*[x×by]+\s*(\d+(?:\.\d+)?)/) : null

  let width: number | undefined
  let depth: number | undefined
  let height: number | undefined
  if (triM) {
    width = Number(triM[1])
    depth = Number(triM[2])
    height = Number(triM[3])
  } else if (pairM) {
    width = Number(pairM[1])
    depth = Number(pairM[2])
  }

  const rM = lower.match(/\b(?:r|rad|radius)\s*[:=]?\s*(\d+(?:\.\d+)?)/)
  const diaM = !rM ? lower.match(/\b(?:d|dia|diameter)\s*[:=]?\s*(\d+(?:\.\d+)?)/) : null
  const radius = rM ? Number(rM[1]) : diaM ? Number(diaM[1]) / 2 : undefined

  const rtM = lower.match(/\b(?:rt|rtop|top\s*radius)\s*[:=]?\s*(\d+(?:\.\d+)?)/)
  const radiusTop = rtM ? Number(rtM[1]) : undefined

  const hM = lower.match(/\b(?:h|height|tall|thick|thickness)\s*[:=]?\s*(\d+(?:\.\d+)?)/)
  if (hM && height === undefined) height = Number(hM[1])

  const cubeM = !triM && !pairM && /\bcube\b/i.test(lower) ? lower.match(/\bcube\s*(?:of\s*)?(\d+(?:\.\d+)?)/) : null
  if (cubeM) {
    const s = Number(cubeM[1])
    width = s
    depth = s
    height = s
  }

  const title =
    mode === '3d-solid'
      ? `3D ${(primitive ?? 'box').charAt(0).toUpperCase() + (primitive ?? 'box').slice(1)}`
      : mode === 'hybrid'
        ? `${bhk ?? 2}BHK Plan + 3D ${(primitive ?? 'solid')}`
        : `${bhk ?? (/\bstudio\b/.test(lower) ? 1 : /\boffice\b/.test(lower) ? 1 : 2)}BHK Plan`

  if (!raw) warnings.push('Empty prompt — using default starter parameters.')

  return {
    mode,
    units,
    title,
    raw,
    width,
    depth,
    height,
    radius,
    radiusTop,
    bhk,
    primitive,
    material,
    warnings,
  }
}

function buildSolidSpecFromIntent(intent: ParsedPromptIntent, cx: number, cy: number): IRSolidSpec {
  const kind = intent.primitive ?? 'box'
  const uScale = intent.units === 'mm' ? 10 : intent.units === 'm' ? 0.5 : 1
  const defSide = Number((6 * uScale).toFixed(2))
  const defH = Number((4 * uScale).toFixed(2))
  const defR = Number((2.5 * uScale).toFixed(2))

  if (kind === 'sphere') {
    const r = Math.max(0.1, intent.radius ?? (intent.width ? intent.width / 2 : defR))
    return {
      id: 'solid_main',
      name: intent.title,
      kind,
      x: cx,
      y: cy,
      z: 0,
      radius: r,
      height: r * 2,
      segments: 24,
      material: intent.material ?? 'pla',
      color: '#38bdf8',
      layerId: '0',
    }
  }
  if (kind === 'cylinder' || kind === 'cone') {
    const r = Math.max(0.1, intent.radius ?? (intent.width ? intent.width / 2 : defR))
    const h = Math.max(0.1, intent.height ?? intent.depth ?? defH * 1.5)
    return {
      id: 'solid_main',
      name: intent.title,
      kind,
      x: cx,
      y: cy,
      z: 0,
      radius: r,
      radiusTop: kind === 'cone' ? (intent.radiusTop ?? 0) : r,
      height: h,
      segments: 24,
      material: intent.material ?? 'steel',
      color: '#60a5fa',
      layerId: '0',
    }
  }
  const w = Math.max(0.1, intent.width ?? defSide)
  const d = Math.max(0.1, intent.depth ?? (kind === 'box' && intent.width ? intent.width * 0.65 : defSide * 0.7))
  const h = Math.max(0.1, intent.height ?? defH)
  return {
    id: 'solid_main',
    name: intent.title,
    kind,
    x: cx,
    y: cy,
    z: 0,
    width: w,
    depth: d,
    height: h,
    material: intent.material ?? (kind === 'wedge' ? 'concrete' : 'steel'),
    color: '#38bdf8',
    layerId: '0',
  }
}

function buildFloorPlanIR(intent: ParsedPromptIntent): DesignIR {
  const units = intent.units
  const defW = units === 'mm' ? 9000 : units === 'm' ? 12 : 30
  const defD = units === 'mm' ? 6000 : units === 'm' ? 9 : 20
  const minW = units === 'mm' ? 4000 : units === 'm' ? 5 : 16
  const minD = units === 'mm' ? 3500 : units === 'm' ? 4.5 : 14
  const maxW = units === 'mm' ? 40000 : units === 'm' ? 40 : 120
  const maxD = units === 'mm' ? 30000 : units === 'm' ? 30 : 90

  const W = Math.max(minW, Math.min(maxW, intent.width ?? defW))
  const D = Math.max(minD, Math.min(maxD, intent.depth ?? defD))
  const bhk = intent.bhk ?? 2
  const wt = units === 'mm' ? 230 : units === 'm' ? 0.23 : 0.55
  const it = units === 'mm' ? 115 : units === 'm' ? 0.12 : 0.36
  const wallH = units === 'mm' ? 2850 : units === 'm' ? 2.85 : 9.0
  const doorW = units === 'mm' ? 900 : units === 'm' ? 0.9 : 3.0
  const doorH = units === 'mm' ? 2100 : units === 'm' ? 2.1 : 7.0
  const winW = units === 'mm' ? 1200 : units === 'm' ? 1.2 : 4.0
  const winH = units === 'mm' ? 1200 : units === 'm' ? 1.2 : 4.0
  const winSill = units === 'mm' ? 900 : units === 'm' ? 0.9 : 3.0

  const midY = Number((D * 0.5).toFixed(2))
  const walls: IRWallSpec[] = [
    { id: 'w_south', x1: 0, y1: wt / 2, x2: W, y2: wt / 2, thickness: wt, height: wallH, label: 'South Exterior Wall' },
    { id: 'w_north', x1: 0, y1: D - wt / 2, x2: W, y2: D - wt / 2, thickness: wt, height: wallH, label: 'North Exterior Wall' },
    { id: 'w_west', x1: wt / 2, y1: wt, x2: wt / 2, y2: D - wt, thickness: wt, height: wallH, label: 'West Exterior Wall' },
    { id: 'w_east', x1: W - wt / 2, y1: wt, x2: W - wt / 2, y2: D - wt, thickness: wt, height: wallH, label: 'East Exterior Wall' },
    { id: 'w_mid', x1: wt, y1: midY, x2: W - wt, y2: midY, thickness: it, height: wallH, label: 'Central Partition Wall' },
  ]

  const rooms: IRRoomSpec[] = []
  const topCols = Math.max(2, Math.min(4, bhk + 1))
  const colW = (W - 2 * wt) / topCols
  for (let i = 0; i < topCols; i++) {
    const rx = wt + i * colW
    const name = i === 0 ? 'Kitchen' : `Bedroom ${i}`
    rooms.push({
      id: `rm_t_${i}`,
      name,
      x: Number((rx + (i === 0 ? 0 : it / 2)).toFixed(2)),
      y: Number((midY + it / 2).toFixed(2)),
      w: Number((colW - (i === 0 ? it / 2 : i === topCols - 1 ? it / 2 : it)).toFixed(2)),
      h: Number((D - midY - wt - it / 2).toFixed(2)),
    })
    if (i > 0) {
      walls.push({
        id: `w_top_${i}`,
        x1: Number(rx.toFixed(2)),
        y1: Number((midY + it / 2).toFixed(2)),
        x2: Number(rx.toFixed(2)),
        y2: Number((D - wt).toFixed(2)),
        thickness: it,
        height: wallH,
        label: `Top Partition ${i}`,
      })
    }
  }

  const bathSplit = Number((wt + (W - 2 * wt) * 0.72).toFixed(2))
  walls.push({
    id: 'w_bot_bath',
    x1: bathSplit,
    y1: wt,
    x2: bathSplit,
    y2: Number((midY - it / 2).toFixed(2)),
    thickness: it,
    height: wallH,
    label: 'Living / Bath Wall',
  })
  rooms.push(
    {
      id: 'rm_living',
      name: 'Living / Dining',
      x: wt,
      y: wt,
      w: Number((bathSplit - wt - it / 2).toFixed(2)),
      h: Number((midY - wt - it / 2).toFixed(2)),
    },
    {
      id: 'rm_bath',
      name: 'Bath / Utility',
      x: Number((bathSplit + it / 2).toFixed(2)),
      y: wt,
      w: Number((W - wt - bathSplit - it / 2).toFixed(2)),
      h: Number((midY - wt - it / 2).toFixed(2)),
    },
  )

  const openings: IROpeningSpec[] = [
    { id: 'd_main', kind: 'door', x: Number((W * 0.22).toFixed(2)), y: wt / 2, width: doorW, height: doorH, sillHeight: 0, rotation: 0, label: 'Main Door' },
    { id: 'w_front', kind: 'window', x: Number((W * 0.5).toFixed(2)), y: wt / 2, width: winW, height: winH, sillHeight: winSill, rotation: 0, label: 'Living Window' },
    { id: 'w_back', kind: 'window', x: Number((W * 0.5).toFixed(2)), y: Number((D - wt / 2).toFixed(2)), width: winW, height: winH, sillHeight: winSill, rotation: 0, label: 'Bedroom Window' },
  ]

  const dimOff = units === 'mm' ? 750 : units === 'm' ? 0.9 : 2.0
  return {
    version: 1,
    title: intent.title,
    mode: intent.mode,
    units,
    footprint: { w: W, d: D },
    wallHeight: wallH,
    rooms,
    walls,
    openings,
    solids: intent.mode === 'hybrid' && intent.primitive ? [buildSolidSpecFromIntent(intent, W * 0.5, D * 0.25)] : [],
    annotations: [
      { id: 'dim_w', kind: 'dimension', x: 0, y: 0, x2: W, y2: 0, dimOffset: -dimOff, text: 'Overall Width' },
      { id: 'dim_d', kind: 'dimension', x: W, y: 0, x2: W, y2: D, dimOffset: dimOff, text: 'Overall Depth' },
    ],
    notes: [...intent.warnings, `Generated via local DesignIR engine (${bhk}BHK, ${W}×${D} ${units}).`],
    source: 'local-engine',
  }
}

/** Deterministically compiles any natural-language prompt into a structured, valid DesignIR. */
export function compilePromptToDesignIR(rawPrompt: string, fallbackUnits: DesignUnits = 'ft'): DesignIR {
  const intent = classifyDesignPrompt(rawPrompt, fallbackUnits)
  if (intent.mode === '3d-solid') {
    const solid = buildSolidSpecFromIntent(intent, 0, 0)
    const spanX = solid.radius !== undefined ? solid.radius * 2 : (solid.width ?? 4)
    const spanY = solid.radius !== undefined ? solid.radius * 2 : (solid.depth ?? 4)
    const dimOff = intent.units === 'mm' ? 12 : Math.max(0.8, Math.min(3, spanX * 0.22))
    const fontSize = intent.units === 'mm' ? Math.max(4, spanX * 0.08) : Math.max(0.45, Math.min(1.4, spanX * 0.1))
    return {
      version: 1,
      title: intent.title,
      mode: '3d-solid',
      units: intent.units,
      footprint: { w: Number(spanX.toFixed(2)), d: Number(spanY.toFixed(2)) },
      wallHeight: solid.height,
      rooms: [],
      walls: [],
      openings: [],
      solids: [solid],
      annotations: [
        { id: 'dim_sx', kind: 'dimension', x: -spanX / 2, y: -spanY / 2, x2: spanX / 2, y2: -spanY / 2, dimOffset: -dimOff, text: 'Width' },
        { id: 'lbl_s', kind: 'text', x: -spanX / 2, y: spanY / 2 + dimOff * 0.7, text: `${solid.name} (H=${solid.height} ${intent.units})`, fontSize },
      ],
      notes: [...intent.warnings, `Generated 3D ${solid.kind} via local DesignIR engine.`],
      source: 'local-engine',
    }
  }
  return buildFloorPlanIR(intent)
}

/** Token-budgeted compact summary of a live CadDocument for multi-turn LLM editing & context injection. */
export function summarizeDocForAi(doc: CadDocument, maxEntities = 24): string {
  const bbox = drawingBBox(doc.entities)
  const counts: Record<string, number> = {}
  const labels: string[] = []
  let solidCount = 0

  for (const e of doc.entities) {
    counts[e.type] = (counts[e.type] ?? 0) + 1
    if (e.solid3d) solidCount++
    if (e.type === 'text' && e.text && labels.length < 16) labels.push(e.text.slice(0, 32))
  }

  const countStr = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `${t}:${n}`)
    .join(', ')

  const sample = doc.entities.slice(0, Math.max(0, maxEntities)).map((e) => {
    const pos = e.x !== undefined && e.y !== undefined ? `(${Number(e.x.toFixed(1))},${Number(e.y.toFixed(1))})` : ''
    const extra = e.solid3d ? ` 3d=${e.solid3d.kind}:${e.solid3d.height}` : e.w && e.h ? ` ${Number(e.w.toFixed(1))}x${Number(e.h.toFixed(1))}` : e.r ? ` r=${Number(e.r.toFixed(1))}` : ''
    return `${e.id}:${e.type}@${e.layerId}${pos}${extra}`
  })

  return [
    `Doc="${doc.name}" units=${doc.units} visualStyle="${doc.visualStyle}" entities=${doc.entities.length} solids3d=${solidCount}`,
    `Bounds=[${bbox.minX.toFixed(1)},${bbox.minY.toFixed(1)}..${bbox.maxX.toFixed(1)},${bbox.maxY.toFixed(1)}]`,
    `Types={${countStr || 'empty'}}`,
    labels.length ? `Labels=[${labels.join(' | ')}]` : '',
    sample.length ? `Sample=[${sample.join('; ')}]` : '',
  ]
    .filter(Boolean)
    .join('\n')
}
