// Pure unified Prompt-to-2D / Prompt-to-3D Intermediate Representation (IR).
// Zero DOM, React, or Three.js dependencies. Single source of truth connecting
// natural-language prompts, LLM outputs, 2D CadEntity[], and 3D SceneNode3D[].

import { nextId } from './geometry'
import { compileDocToScene3D, type Scene3DReport } from './solid3d'
import {
  DEFAULT_DIM_STYLES,
  DEFAULT_LAYERS,
  type CadDocument,
  type CadEntity,
  type SolidPrimitiveKind,
} from './types'

export type DesignMode = '2d-plan' | '3d-solid' | 'hybrid'
export type DesignUnits = CadDocument['units']

export interface IRRoomSpec {
  id: string
  name: string
  x: number
  y: number
  w: number
  h: number
  hatchPattern?: CadEntity['hatchPattern']
}

export interface IRWallSpec {
  id: string
  x1: number
  y1: number
  x2: number
  y2: number
  thickness: number
  height: number
  label?: string
}

export interface IROpeningSpec {
  id: string
  kind: 'door' | 'window'
  x: number
  y: number
  width: number
  height: number
  sillHeight: number
  rotation: number // radians
  label?: string
  attribs?: Record<string, string>
}

export interface IRSolidSpec {
  id: string
  name: string
  kind: SolidPrimitiveKind
  x: number
  y: number
  z: number
  width?: number
  depth?: number
  height: number
  radius?: number
  radiusTop?: number
  segments?: number
  color?: string
  material?: string
  operation?: 'solid' | 'union' | 'subtract' | 'intersect'
  layerId?: string
}

export interface IRAnnotationSpec {
  id: string
  kind: 'text' | 'dimension'
  x: number
  y: number
  x2?: number
  y2?: number
  text?: string
  fontSize?: number
  dimOffset?: number
  layerId?: string
}

export interface DesignIR {
  version: 1
  title: string
  mode: DesignMode
  units: DesignUnits
  footprint: { w: number; d: number }
  wallHeight: number
  rooms: IRRoomSpec[]
  walls: IRWallSpec[]
  openings: IROpeningSpec[]
  solids: IRSolidSpec[]
  annotations: IRAnnotationSpec[]
  notes: string[]
  source: 'llm' | 'local-engine'
}

export interface DesignIRMetrics {
  grossArea: number
  totalRoomArea: number
  roomCount: number
  wallCount: number
  openingCount: number
  solidCount: number
  annotationCount: number
  totalSolidVolume: number
}

const VALID_MODES = new Set<DesignMode>(['2d-plan', '3d-solid', 'hybrid'])
const VALID_UNITS = new Set<DesignUnits>(['m', 'mm', 'ft'])
const VALID_PRIMITIVES = new Set<SolidPrimitiveKind>(['box', 'cylinder', 'sphere', 'cone', 'wedge'])
const VALID_OPS = new Set(['solid', 'union', 'subtract', 'intersect'])
const VALID_HATCHES = new Set([
  'solid', 'angle', 'ansi31', 'ansi32', 'ansi33', 'ansi34', 'grid', 'dots',
  'concrete', 'brick', 'steel', 'gradient', 'honey', 'ar-sand', 'cross',
])

function finiteNum(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val)
}

export function validateDesignIR(
  raw: unknown,
): { ok: true; ir: DesignIR; warnings: string[] } | { ok: false; errors: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  if (!isRecord(raw)) {
    return { ok: false, errors: ['DesignIR root must be a JSON object.'] }
  }

  const modeRaw = typeof raw.mode === 'string' ? raw.mode : '2d-plan'
  const mode: DesignMode = VALID_MODES.has(modeRaw as DesignMode) ? (modeRaw as DesignMode) : '2d-plan'
  if (!VALID_MODES.has(modeRaw as DesignMode)) {
    warnings.push(`Unknown mode "${modeRaw}", defaulted to "2d-plan".`)
  }

  const unitsRaw = typeof raw.units === 'string' ? raw.units : 'ft'
  const units: DesignUnits = VALID_UNITS.has(unitsRaw as DesignUnits) ? (unitsRaw as DesignUnits) : 'ft'
  if (!VALID_UNITS.has(unitsRaw as DesignUnits)) {
    warnings.push(`Unknown units "${unitsRaw}", defaulted to "ft".`)
  }

  const maxCoord = units === 'mm' ? 200000 : 2000
  const maxDim = units === 'mm' ? 100000 : 1000
  const defaultWallH = units === 'mm' ? 2850 : units === 'ft' ? 9 : 2.85

  const fpObj = isRecord(raw.footprint) ? raw.footprint : {}
  const fpW = clamp(finiteNum(fpObj.w) ?? (units === 'mm' ? 9000 : 30), 0.1, maxDim)
  const fpD = clamp(finiteNum(fpObj.d) ?? (units === 'mm' ? 6000 : 20), 0.1, maxDim)
  const wallHeight = clamp(finiteNum(raw.wallHeight) ?? defaultWallH, 0.1, maxDim)

  const rooms: IRRoomSpec[] = []
  if (Array.isArray(raw.rooms)) {
    for (let i = 0; i < Math.min(raw.rooms.length, 40); i++) {
      const r = raw.rooms[i]
      if (!isRecord(r)) continue
      const w = finiteNum(r.w)
      const h = finiteNum(r.h)
      if (w === null || h === null || w <= 0 || h <= 0) {
        warnings.push(`Skipped room[${i}] with invalid width/height.`)
        continue
      }
      const hatchRaw = typeof r.hatchPattern === 'string' ? r.hatchPattern : undefined
      rooms.push({
        id: typeof r.id === 'string' && r.id.trim() ? r.id.trim().slice(0, 48) : `room_${i + 1}`,
        name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 64) : `Room ${i + 1}`,
        x: clamp(finiteNum(r.x) ?? 0, -maxCoord, maxCoord),
        y: clamp(finiteNum(r.y) ?? 0, -maxCoord, maxCoord),
        w: clamp(w, 0.1, maxDim),
        h: clamp(h, 0.1, maxDim),
        hatchPattern: hatchRaw && VALID_HATCHES.has(hatchRaw) ? (hatchRaw as CadEntity['hatchPattern']) : undefined,
      })
    }
  }

  const walls: IRWallSpec[] = []
  if (Array.isArray(raw.walls)) {
    for (let i = 0; i < Math.min(raw.walls.length, 120); i++) {
      const w = raw.walls[i]
      if (!isRecord(w)) continue
      const x1 = finiteNum(w.x1)
      const y1 = finiteNum(w.y1)
      const x2 = finiteNum(w.x2)
      const y2 = finiteNum(w.y2)
      if (x1 === null || y1 === null || x2 === null || y2 === null) {
        warnings.push(`Skipped wall[${i}] with missing coordinates.`)
        continue
      }
      if (Math.hypot(x2 - x1, y2 - y1) < 1e-3) {
        warnings.push(`Skipped zero-length wall[${i}].`)
        continue
      }
      walls.push({
        id: typeof w.id === 'string' && w.id.trim() ? w.id.trim().slice(0, 48) : `wall_${i + 1}`,
        x1: clamp(x1, -maxCoord, maxCoord),
        y1: clamp(y1, -maxCoord, maxCoord),
        x2: clamp(x2, -maxCoord, maxCoord),
        y2: clamp(y2, -maxCoord, maxCoord),
        thickness: clamp(finiteNum(w.thickness) ?? (units === 'mm' ? 200 : units === 'ft' ? 0.55 : 0.2), 0.02, units === 'mm' ? 2000 : 10),
        height: clamp(finiteNum(w.height) ?? wallHeight, 0.1, maxDim),
        label: typeof w.label === 'string' ? w.label.slice(0, 80) : undefined,
      })
    }
  }

  const openings: IROpeningSpec[] = []
  if (Array.isArray(raw.openings)) {
    for (let i = 0; i < Math.min(raw.openings.length, 80); i++) {
      const o = raw.openings[i]
      if (!isRecord(o)) continue
      const kind = o.kind === 'window' ? 'window' : 'door'
      const x = finiteNum(o.x)
      const y = finiteNum(o.y)
      if (x === null || y === null) {
        warnings.push(`Skipped opening[${i}] with missing position.`)
        continue
      }
      const defW = kind === 'door' ? (units === 'mm' ? 900 : units === 'ft' ? 3 : 0.9) : units === 'mm' ? 1200 : units === 'ft' ? 4 : 1.2
      const defH = kind === 'door' ? (units === 'mm' ? 2100 : units === 'ft' ? 7 : 2.1) : units === 'mm' ? 1200 : units === 'ft' ? 4 : 1.2
      const attribs: Record<string, string> = {}
      if (isRecord(o.attribs)) {
        for (const [k, v] of Object.entries(o.attribs)) {
          if (typeof v === 'string' || typeof v === 'number') attribs[k.slice(0, 24)] = String(v).slice(0, 64)
        }
      }
      openings.push({
        id: typeof o.id === 'string' && o.id.trim() ? o.id.trim().slice(0, 48) : `${kind}_${i + 1}`,
        kind,
        x: clamp(x, -maxCoord, maxCoord),
        y: clamp(y, -maxCoord, maxCoord),
        width: clamp(finiteNum(o.width) ?? defW, 0.1, maxDim),
        height: clamp(finiteNum(o.height) ?? defH, 0.1, maxDim),
        sillHeight: clamp(finiteNum(o.sillHeight) ?? (kind === 'window' ? (units === 'mm' ? 900 : units === 'ft' ? 3 : 0.9) : 0), 0, maxDim),
        rotation: clamp(finiteNum(o.rotation) ?? 0, -Math.PI * 2, Math.PI * 2),
        label: typeof o.label === 'string' ? o.label.slice(0, 64) : undefined,
        attribs: Object.keys(attribs).length > 0 ? attribs : undefined,
      })
    }
  }

  const solids: IRSolidSpec[] = []
  if (Array.isArray(raw.solids)) {
    for (let i = 0; i < Math.min(raw.solids.length, 80); i++) {
      const s = raw.solids[i]
      if (!isRecord(s)) continue
      const kindRaw = typeof s.kind === 'string' ? s.kind : 'box'
      if (!VALID_PRIMITIVES.has(kindRaw as SolidPrimitiveKind)) {
        warnings.push(`Skipped solid[${i}] with unsupported primitive "${kindRaw}".`)
        continue
      }
      const kind = kindRaw as SolidPrimitiveKind
      const h = clamp(finiteNum(s.height) ?? (units === 'mm' ? 100 : 4), 0.05, maxDim)
      const opRaw = typeof s.operation === 'string' ? s.operation : 'solid'
      solids.push({
        id: typeof s.id === 'string' && s.id.trim() ? s.id.trim().slice(0, 48) : `solid_${i + 1}`,
        name: typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 64) : `${kind} ${i + 1}`,
        kind,
        x: clamp(finiteNum(s.x) ?? 0, -maxCoord, maxCoord),
        y: clamp(finiteNum(s.y) ?? 0, -maxCoord, maxCoord),
        z: clamp(finiteNum(s.z) ?? 0, -maxCoord, maxCoord),
        width: s.width !== undefined ? clamp(finiteNum(s.width) ?? 2, 0.05, maxDim) : undefined,
        depth: s.depth !== undefined ? clamp(finiteNum(s.depth) ?? 2, 0.05, maxDim) : undefined,
        height: h,
        radius: s.radius !== undefined ? clamp(finiteNum(s.radius) ?? 1, 0.05, maxDim) : undefined,
        radiusTop: s.radiusTop !== undefined ? clamp(finiteNum(s.radiusTop) ?? 0, 0, maxDim) : undefined,
        segments: s.segments !== undefined ? Math.round(clamp(finiteNum(s.segments) ?? 24, 6, 96)) : undefined,
        color: typeof s.color === 'string' && /^(ByLayer|#[0-9a-fA-F]{3,8})$/.test(s.color.trim()) ? s.color.trim() : undefined,
        material: typeof s.material === 'string' ? s.material.trim().slice(0, 32) : undefined,
        operation: VALID_OPS.has(opRaw) ? (opRaw as IRSolidSpec['operation']) : 'solid',
        layerId: typeof s.layerId === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(s.layerId.trim()) ? s.layerId.trim() : '0',
      })
    }
  }

  const annotations: IRAnnotationSpec[] = []
  if (Array.isArray(raw.annotations)) {
    for (let i = 0; i < Math.min(raw.annotations.length, 80); i++) {
      const a = raw.annotations[i]
      if (!isRecord(a)) continue
      const kind = a.kind === 'dimension' ? 'dimension' : 'text'
      const x = finiteNum(a.x)
      const y = finiteNum(a.y)
      if (x === null || y === null) continue
      annotations.push({
        id: typeof a.id === 'string' && a.id.trim() ? a.id.trim().slice(0, 48) : `ann_${i + 1}`,
        kind,
        x: clamp(x, -maxCoord, maxCoord),
        y: clamp(y, -maxCoord, maxCoord),
        x2: a.x2 !== undefined ? clamp(finiteNum(a.x2) ?? x, -maxCoord, maxCoord) : undefined,
        y2: a.y2 !== undefined ? clamp(finiteNum(a.y2) ?? y, -maxCoord, maxCoord) : undefined,
        text: typeof a.text === 'string' ? a.text.slice(0, 120) : undefined,
        fontSize: a.fontSize !== undefined ? clamp(finiteNum(a.fontSize) ?? 0.75, 0.05, maxDim) : undefined,
        dimOffset: a.dimOffset !== undefined ? clamp(finiteNum(a.dimOffset) ?? 1.5, -maxDim, maxDim) : undefined,
        layerId: typeof a.layerId === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(a.layerId.trim()) ? a.layerId.trim() : undefined,
      })
    }
  }

  if (rooms.length === 0 && walls.length === 0 && solids.length === 0 && openings.length === 0) {
    errors.push('DesignIR must contain at least one room, wall, opening, or 3D solid.')
    return { ok: false, errors }
  }

  const notes = Array.isArray(raw.notes)
    ? raw.notes.filter((n): n is string => typeof n === 'string').map((n) => n.slice(0, 180)).slice(0, 12)
    : []

  const ir: DesignIR = {
    version: 1,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 80) : 'Untitled Design',
    mode,
    units,
    footprint: { w: fpW, d: fpD },
    wallHeight,
    rooms,
    walls,
    openings,
    solids,
    annotations,
    notes,
    source: raw.source === 'llm' ? 'llm' : 'local-engine',
  }

  return { ok: true, ir, warnings }
}

const BASE_ENT = {
  color: 'ByLayer',
  linetype: 'ByLayer' as const,
  lineweight: 0,
  transparency: 0,
  material: 'ByLayer',
}

/** Compiles a validated DesignIR deterministically into editable 2D CadEntity[] (with solid3d metadata). */
export function compileDesignIRTo2D(ir: DesignIR): CadEntity[] {
  const entities: CadEntity[] = []
  const slabThickness = ir.units === 'mm' ? 60 : ir.units === 'ft' ? 0.12 : 0.08

  // 1. Rooms (thin slab on hatch layer + centered label)
  for (const room of ir.rooms) {
    entities.push({
      ...BASE_ENT,
      id: nextId('ir_rm'),
      type: 'rect',
      layerId: 'hatch',
      thickness: slabThickness,
      x: room.x,
      y: room.y,
      w: room.w,
      h: room.h,
      hatchPattern: room.hatchPattern,
      label: room.name,
    })
    const fs = ir.units === 'mm' ? Math.max(120, Math.min(350, room.w * 0.08)) : Math.max(0.45, Math.min(1.1, Math.min(room.w, room.h) * 0.11))
    entities.push({
      ...BASE_ENT,
      id: nextId('ir_lbl'),
      type: 'text',
      layerId: 'text',
      thickness: 0,
      x: room.x + room.w * 0.12,
      y: room.y + room.h * 0.56,
      text: room.name,
      fontSize: Number(fs.toFixed(2)),
      label: room.name,
    })
    const unitTag = ir.units === 'ft' ? "'" : ` ${ir.units}`
    entities.push({
      ...BASE_ENT,
      id: nextId('ir_sz'),
      type: 'text',
      layerId: 'text',
      thickness: 0,
      x: room.x + room.w * 0.12,
      y: room.y + room.h * 0.56 - fs * 1.35,
      text: `${Number(room.w.toFixed(1))}${unitTag} × ${Number(room.h.toFixed(1))}${unitTag}`,
      fontSize: Number((fs * 0.72).toFixed(2)),
      label: `${room.name} Size`,
    })
  }

  // 2. Walls (extruded axis-aligned rects for crisp 2D hatching + 3D walls)
  for (const wall of ir.walls) {
    const dx = wall.x2 - wall.x1
    const dy = wall.y2 - wall.y1
    const t = Math.max(0.05, wall.thickness)
    if (Math.abs(dy) <= 1e-4) {
      const minX = Math.min(wall.x1, wall.x2)
      entities.push({
        ...BASE_ENT,
        id: nextId('ir_w'),
        type: 'rect',
        layerId: 'walls',
        thickness: wall.height,
        x: minX,
        y: wall.y1 - t / 2,
        w: Math.max(0.05, Math.abs(dx)),
        h: t,
        label: wall.label ?? 'Wall',
      })
    } else if (Math.abs(dx) <= 1e-4) {
      const minY = Math.min(wall.y1, wall.y2)
      entities.push({
        ...BASE_ENT,
        id: nextId('ir_w'),
        type: 'rect',
        layerId: 'walls',
        thickness: wall.height,
        x: wall.x1 - t / 2,
        y: minY,
        w: t,
        h: Math.max(0.05, Math.abs(dy)),
        label: wall.label ?? 'Wall',
      })
    } else {
      entities.push({
        ...BASE_ENT,
        id: nextId('ir_w'),
        type: 'line',
        layerId: 'walls',
        thickness: wall.height,
        x: wall.x1,
        y: wall.y1,
        x2: wall.x2,
        y2: wall.y2,
        label: wall.label ?? 'Wall',
      })
    }
  }

  // 3. Openings (Door / Window block inserts with BOM ATTRIB tags)
  for (const op of ir.openings) {
    const isDoor = op.kind === 'door'
    const baseBlockSpan = isDoor ? 0.9 : 1.2
    const scaleFactor = ir.units === 'mm' ? op.width / (baseBlockSpan * 1000) : Math.max(0.3, op.width / baseBlockSpan)
    entities.push({
      ...BASE_ENT,
      id: nextId(isDoor ? 'ir_dr' : 'ir_wn'),
      type: 'block',
      blockName: isDoor ? 'Door' : 'Window',
      layerId: isDoor ? 'doors' : 'windows',
      thickness: op.height,
      x: op.x,
      y: op.y,
      rotation: op.rotation,
      scale: Number(Math.max(0.25, Math.min(8, scaleFactor)).toFixed(3)),
      label: op.label ?? (isDoor ? 'Door' : 'Window'),
      attribs: op.attribs ?? {
        TAG: op.id.toUpperCase(),
        WIDTH: `${Number(op.width.toFixed(2))} ${ir.units}`,
        HEIGHT: `${Number(op.height.toFixed(2))} ${ir.units}`,
        SILL: `${Number(op.sillHeight.toFixed(2))} ${ir.units}`,
      },
    })
  }

  // 4. True 3D Solids (2D plan footprint + solid3d spec for CadViewport3D & solid3d.ts)
  for (const s of ir.solids) {
    const solid3d = {
      kind: s.kind,
      z: s.z,
      width: s.width,
      depth: s.depth,
      height: s.height,
      radius: s.radius,
      radiusTop: s.radiusTop,
      segments: s.segments,
      operation: s.operation ?? 'solid',
    }
    if (s.kind === 'cylinder' || s.kind === 'cone' || s.kind === 'sphere') {
      const r = Math.max(0.05, s.radius ?? (s.width ? s.width / 2 : s.height / 2))
      entities.push({
        ...BASE_ENT,
        id: nextId('ir_s3d'),
        type: 'circle',
        layerId: s.layerId ?? '0',
        color: s.color ?? '#38bdf8',
        material: s.material ?? 'pla',
        thickness: s.kind === 'sphere' ? r * 2 : s.height,
        x: s.x,
        y: s.y,
        r,
        solid3d,
        label: s.name,
      })
    } else {
      const w = Math.max(0.05, s.width ?? 2)
      const d = Math.max(0.05, s.depth ?? w)
      entities.push({
        ...BASE_ENT,
        id: nextId('ir_s3d'),
        type: 'rect',
        layerId: s.layerId ?? '0',
        color: s.color ?? '#38bdf8',
        material: s.material ?? 'steel',
        thickness: s.height,
        x: s.x - w / 2,
        y: s.y - d / 2,
        w,
        h: d,
        solid3d,
        label: s.name,
      })
    }
  }

  // 5. Annotations (text & linear dimensions)
  for (const ann of ir.annotations) {
    if (ann.kind === 'dimension') {
      entities.push({
        ...BASE_ENT,
        id: nextId('ir_dim'),
        type: 'dimension',
        layerId: ann.layerId ?? 'dimensions',
        thickness: 0,
        x: ann.x,
        y: ann.y,
        x2: ann.x2 ?? ann.x + 5,
        y2: ann.y2 ?? ann.y,
        dimStyleId: ir.units === 'mm' ? 'metric' : ir.units === 'm' ? 'iso25' : 'arch-ft',
        dimOffset: ann.dimOffset ?? (ir.units === 'mm' ? 600 : 1.6),
        label: ann.text,
      })
    } else {
      entities.push({
        ...BASE_ENT,
        id: nextId('ir_txt'),
        type: 'text',
        layerId: ann.layerId ?? 'text',
        thickness: 0,
        x: ann.x,
        y: ann.y,
        text: ann.text ?? ir.title,
        fontSize: ann.fontSize ?? (ir.units === 'mm' ? 240 : 0.8),
        label: ann.text,
      })
    }
  }

  return entities
}

/** Compiles a DesignIR straight into a headless Scene3DReport via compileDocToScene3D. */
export function compileDesignIRTo3D(ir: DesignIR): Scene3DReport {
  const virtualDoc: CadDocument = {
    id: 'ir_virtual',
    name: ir.title,
    dirty: false,
    units: ir.units,
    entities: compileDesignIRTo2D(ir),
    layers: DEFAULT_LAYERS,
    activeLayerId: '0',
    dimStyles: DEFAULT_DIM_STYLES,
    activeDimStyleId: 'standard',
    visualStyle: 'Shaded with Edges',
    layout: 'Model',
    activeSheetId: 'A01',
    xrefs: [],
    historyPast: [],
    historyFuture: [],
  }
  return compileDocToScene3D(virtualDoc)
}

export function computeDesignIRMetrics(ir: DesignIR): DesignIRMetrics {
  const scene = compileDesignIRTo3D(ir)
  const totalRoomArea = ir.rooms.reduce((sum, r) => sum + r.w * r.h, 0)
  const solidIds = new Set(scene.nodes.filter((n) => n.solid3d !== undefined).map((n) => n.id))
  const totalSolidVolume = scene.nodes
    .filter((n) => solidIds.has(n.id))
    .reduce((sum, n) => sum + n.volume, 0)

  return {
    grossArea: Number((ir.footprint.w * ir.footprint.d).toFixed(2)),
    totalRoomArea: Number(totalRoomArea.toFixed(2)),
    roomCount: ir.rooms.length,
    wallCount: ir.walls.length,
    openingCount: ir.openings.length,
    solidCount: ir.solids.length,
    annotationCount: ir.annotations.length,
    totalSolidVolume: Number(totalSolidVolume.toFixed(3)),
  }
}
