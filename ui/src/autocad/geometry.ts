import { getBlockDef } from './blocks'
import {
  DEFAULT_DIM_STYLES,
  DEFAULT_LAYERS,
  type CadDocument,
  type CadEntity,
  type CadLayer,
  type DraftingSettings,
  type SnapResult,
  type Vec2,
} from './types'

let seq = 100
export const nextId = (prefix = 'e') => `${prefix}_${Date.now().toString(36)}_${(seq++).toString(36)}`

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function resolveColor(el: CadEntity, layers: CadLayer[]): string {
  if (el.color && el.color !== 'ByLayer') return el.color
  return layers.find((l) => l.id === el.layerId)?.color ?? '#e2e8f0'
}

export function resolveLinetype(el: CadEntity, layers: CadLayer[]): string {
  const lt = el.linetype === 'ByLayer' ? layers.find((l) => l.id === el.layerId)?.linetype ?? 'Continuous' : el.linetype
  if (lt === 'Dashed') return '0.28 0.16'
  if (lt === 'Hidden') return '0.14 0.12'
  if (lt === 'Center') return '0.45 0.12 0.1 0.12'
  return ''
}

export function resolveLineweight(el: CadEntity, layers: CadLayer[]): number {
  if (el.lineweight > 0) return el.lineweight
  return layers.find((l) => l.id === el.layerId)?.lineweight ?? 0.25
}

export interface BBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function entityBBox(e: CadEntity): BBox {
  if (e.type === 'line' || e.type === 'dimension') {
    const x1 = e.x ?? 0
    const y1 = e.y ?? 0
    const x2 = e.x2 ?? x1
    const y2 = e.y2 ?? y1
    return { minX: Math.min(x1, x2), minY: Math.min(y1, y2), maxX: Math.max(x1, x2), maxY: Math.max(y1, y2) }
  }
  if (e.type === 'rect') {
    const x = e.x ?? 0
    const y = e.y ?? 0
    const w = e.w ?? 0
    const h = e.h ?? 0
    return { minX: Math.min(x, x + w), minY: Math.min(y, y + h), maxX: Math.max(x, x + w), maxY: Math.max(y, y + h) }
  }
  if (e.type === 'circle' || e.type === 'arc' || e.type === 'polygon') {
    const cx = e.x ?? 0
    const cy = e.y ?? 0
    const r = Math.abs(e.r ?? 0)
    return { minX: cx - r, minY: cy - r, maxX: cx + r, maxY: cy + r }
  }
  if (e.type === 'ellipse') {
    const cx = e.x ?? 0
    const cy = e.y ?? 0
    const rx = Math.abs(e.rx ?? e.r ?? 0)
    const ry = Math.abs(e.ry ?? e.r ?? 0)
    return { minX: cx - rx, minY: cy - ry, maxX: cx + rx, maxY: cy + ry }
  }
  if ((e.type === 'polyline' || e.type === 'spline' || e.type === 'hatch') && e.points?.length) {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const p of e.points) {
      minX = Math.min(minX, p.x)
      minY = Math.min(minY, p.y)
      maxX = Math.max(maxX, p.x)
      maxY = Math.max(maxY, p.y)
    }
    return { minX, minY, maxX, maxY }
  }
  if (e.type === 'block') {
    const def = getBlockDef(e.blockName)
    const sc = e.scale ?? 1
    const hw = ((def?.w ?? 1) * sc) / 2
    const hh = ((def?.h ?? 1) * sc) / 2
    const cx = e.x ?? 0
    const cy = e.y ?? 0
    return { minX: cx - hw, minY: cy - hh, maxX: cx + hw, maxY: cy + hh }
  }
  if (e.type === 'text') {
    const fs = e.fontSize ?? 0.35
    const len = (e.text?.length ?? 4) * fs * 0.55
    const x = e.x ?? 0
    const y = e.y ?? 0
    return { minX: x, minY: y - fs * 0.4, maxX: x + len, maxY: y + fs }
  }
  const x = e.x ?? 0
  const y = e.y ?? 0
  return { minX: x - 0.1, minY: y - 0.1, maxX: x + 0.1, maxY: y + 0.1 }
}

export function drawingBBox(entities: CadEntity[]): BBox {
  if (!entities.length) return { minX: 0, minY: 0, maxX: 16, maxY: 12 }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const e of entities) {
    const b = entityBBox(e)
    minX = Math.min(minX, b.minX)
    minY = Math.min(minY, b.minY)
    maxX = Math.max(maxX, b.maxX)
    maxY = Math.max(maxY, b.maxY)
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 16, maxY: 12 }
  return { minX, minY, maxX, maxY }
}

export function pointToSegmentDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return dist(p, a)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

export function hitTestEntity(e: CadEntity, p: Vec2, tol: number): boolean {
  if (e.type === 'line' || e.type === 'dimension') {
    const a = { x: e.x ?? 0, y: e.y ?? 0 }
    const b = { x: e.x2 ?? 0, y: e.y2 ?? 0 }
    if (e.type === 'dimension') {
      const off = e.dimOffset ?? 0.8
      const len = dist(a, b) || 1
      const nx = -(b.y - a.y) / len
      const ny = (b.x - a.x) / len
      const da = { x: a.x + nx * off, y: a.y + ny * off }
      const db = { x: b.x + nx * off, y: b.y + ny * off }
      if (pointToSegmentDist(p, da, db) <= tol) return true
    }
    return pointToSegmentDist(p, a, b) <= tol
  }
  if (e.type === 'rect') {
    const x = e.x ?? 0
    const y = e.y ?? 0
    const w = e.w ?? 0
    const h = e.h ?? 0
    const c = [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ]
    return (
      pointToSegmentDist(p, c[0], c[1]) <= tol ||
      pointToSegmentDist(p, c[1], c[2]) <= tol ||
      pointToSegmentDist(p, c[2], c[3]) <= tol ||
      pointToSegmentDist(p, c[3], c[0]) <= tol ||
      (p.x >= Math.min(x, x + w) && p.x <= Math.max(x, x + w) && p.y >= Math.min(y, y + h) && p.y <= Math.max(y, y + h))
    )
  }
  if (e.type === 'circle' || e.type === 'arc' || e.type === 'polygon') {
    const d = Math.hypot(p.x - (e.x ?? 0), p.y - (e.y ?? 0))
    return Math.abs(d - (e.r ?? 0)) <= tol * 1.4
  }
  if (e.type === 'ellipse') {
    const rx = Math.max(0.05, e.rx ?? 1)
    const ry = Math.max(0.05, e.ry ?? 1)
    const nx = (p.x - (e.x ?? 0)) / rx
    const ny = (p.y - (e.y ?? 0)) / ry
    return Math.abs(Math.hypot(nx, ny) - 1) <= tol * 1.5
  }
  if ((e.type === 'polyline' || e.type === 'spline') && e.points?.length) {
    for (let i = 0; i < e.points.length - 1; i++) {
      if (pointToSegmentDist(p, e.points[i], e.points[i + 1]) <= tol) return true
    }
    if (e.closed && e.points.length > 2) {
      if (pointToSegmentDist(p, e.points[e.points.length - 1], e.points[0]) <= tol) return true
    }
    return false
  }
  const b = entityBBox(e)
  return p.x >= b.minX - tol && p.x <= b.maxX + tol && p.y >= b.minY - tol && p.y <= b.maxY + tol
}

export function applyOrthoPolar(raw: Vec2, anchor: Vec2 | null, settings: DraftingSettings): Vec2 {
  if (!anchor) return raw
  const dx = raw.x - anchor.x
  const dy = raw.y - anchor.y
  if (settings.ortho) {
    return Math.abs(dx) >= Math.abs(dy) ? { x: raw.x, y: anchor.y } : { x: anchor.x, y: raw.y }
  }
  if (settings.polar) {
    const ang = Math.atan2(dy, dx)
    const step = Math.PI / 12 // 15 deg
    const snapped = Math.round(ang / step) * step
    if (Math.abs(ang - snapped) < (5 * Math.PI) / 180) {
      const len = Math.hypot(dx, dy)
      return { x: anchor.x + Math.cos(snapped) * len, y: anchor.y + Math.sin(snapped) * len }
    }
  }
  return raw
}

export function findSnap(raw: Vec2, entities: CadEntity[], layers: CadLayer[], settings: DraftingSettings, tol: number): SnapResult | null {
  if (settings.osnap) {
    const visibleIds = new Set(layers.filter((l) => l.visible && !l.frozen).map((l) => l.id))
    let best: SnapResult | null = null
    let bestD = tol
    const consider = (pt: Vec2, kind: SnapResult['kind']) => {
      const d = dist(raw, pt)
      if (d < bestD) {
        bestD = d
        best = { point: pt, kind }
      }
    }
    for (const e of entities) {
      if (!visibleIds.has(e.layerId)) continue
      if (e.type === 'line' || e.type === 'dimension') {
        const a = { x: e.x ?? 0, y: e.y ?? 0 }
        const b = { x: e.x2 ?? 0, y: e.y2 ?? 0 }
        consider(a, 'endpoint')
        consider(b, 'endpoint')
        consider({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 'midpoint')
      } else if (e.type === 'rect') {
        const x = e.x ?? 0
        const y = e.y ?? 0
        const w = e.w ?? 0
        const h = e.h ?? 0
        const c = [
          { x, y },
          { x: x + w, y },
          { x: x + w, y: y + h },
          { x, y: y + h },
        ]
        c.forEach((p, i) => {
          consider(p, 'endpoint')
          const n = c[(i + 1) % 4]
          consider({ x: (p.x + n.x) / 2, y: (p.y + n.y) / 2 }, 'midpoint')
        })
        consider({ x: x + w / 2, y: y + h / 2 }, 'center')
      } else if (e.type === 'circle' || e.type === 'arc' || e.type === 'polygon') {
        const cx = e.x ?? 0
        const cy = e.y ?? 0
        const r = e.r ?? 0
        consider({ x: cx, y: cy }, 'center')
        consider({ x: cx + r, y: cy }, 'quadrant')
        consider({ x: cx - r, y: cy }, 'quadrant')
        consider({ x: cx, y: cy + r }, 'quadrant')
        consider({ x: cx, y: cy - r }, 'quadrant')
      } else if (e.type === 'polyline' || e.type === 'spline') {
        e.points?.forEach((p, idx) => {
          consider(p, 'endpoint')
          if (idx > 0 && e.points) {
            const prev = e.points[idx - 1]
            consider({ x: (prev.x + p.x) / 2, y: (prev.y + p.y) / 2 }, 'midpoint')
          }
        })
      } else if (e.type === 'block' || e.type === 'point' || e.type === 'text') {
        consider({ x: e.x ?? 0, y: e.y ?? 0 }, 'center')
      }
    }
    if (best) return best
  }
  if (settings.snap) {
    const s = settings.snapStep || 0.25
    return {
      point: { x: Math.round(raw.x / s) * s, y: Math.round(raw.y / s) * s },
      kind: 'grid',
    }
  }
  return null
}

export function polygonPoints(cx: number, cy: number, r: number, sides = 6): Vec2[] {
  const n = Math.max(3, Math.round(sides))
  return Array.from({ length: n }, (_, i) => {
    const a = (i * Math.PI * 2) / n - Math.PI / 2
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }
  })
}

export function translateEntity(e: CadEntity, dx: number, dy: number): CadEntity {
  const out: CadEntity = { ...e }
  if (out.x !== undefined) out.x += dx
  if (out.y !== undefined) out.y += dy
  if (out.x2 !== undefined) out.x2 += dx
  if (out.y2 !== undefined) out.y2 += dy
  if (out.points) out.points = out.points.map((p) => ({ x: p.x + dx, y: p.y + dy }))
  return out
}

export function scaleEntity(e: CadEntity, base: Vec2, factor: number): CadEntity {
  const s = (v: number, b: number) => b + (v - b) * factor
  const out: CadEntity = { ...e }
  if (out.x !== undefined) out.x = s(out.x, base.x)
  if (out.y !== undefined) out.y = s(out.y, base.y)
  if (out.x2 !== undefined) out.x2 = s(out.x2, base.x)
  if (out.y2 !== undefined) out.y2 = s(out.y2, base.y)
  if (out.w !== undefined) out.w *= factor
  if (out.h !== undefined) out.h *= factor
  if (out.r !== undefined) out.r *= Math.abs(factor)
  if (out.rx !== undefined) out.rx *= Math.abs(factor)
  if (out.ry !== undefined) out.ry *= Math.abs(factor)
  if (out.fontSize !== undefined) out.fontSize *= Math.abs(factor)
  if (out.scale !== undefined) out.scale *= Math.abs(factor)
  if (out.points) out.points = out.points.map((p) => ({ x: s(p.x, base.x), y: s(p.y, base.y) }))
  return out
}

export function rotatePoint(p: Vec2, c: Vec2, rad: number): Vec2 {
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const dx = p.x - c.x
  const dy = p.y - c.y
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos }
}

export function rotateEntity(e: CadEntity, center: Vec2, rad: number): CadEntity {
  const out: CadEntity = { ...e }
  if (out.type === 'line' || out.type === 'dimension') {
    const a = rotatePoint({ x: out.x ?? 0, y: out.y ?? 0 }, center, rad)
    const b = rotatePoint({ x: out.x2 ?? 0, y: out.y2 ?? 0 }, center, rad)
    out.x = a.x
    out.y = a.y
    out.x2 = b.x
    out.y2 = b.y
  } else if (out.type === 'rect') {
    const x = out.x ?? 0
    const y = out.y ?? 0
    const w = out.w ?? 0
    const h = out.h ?? 0
    return {
      ...out,
      type: 'polyline',
      closed: true,
      points: [
        rotatePoint({ x, y }, center, rad),
        rotatePoint({ x: x + w, y }, center, rad),
        rotatePoint({ x: x + w, y: y + h }, center, rad),
        rotatePoint({ x, y: y + h }, center, rad),
      ],
    }
  } else if (out.points) {
    out.points = out.points.map((p) => rotatePoint(p, center, rad))
  } else {
    const p = rotatePoint({ x: out.x ?? 0, y: out.y ?? 0 }, center, rad)
    out.x = p.x
    out.y = p.y
    out.rotation = (out.rotation ?? 0) + rad
  }
  return out
}

export function mirrorEntity(e: CadEntity, a: Vec2, b: Vec2): CadEntity {
  const mx = (p: Vec2): Vec2 => {
    const dx = b.x - a.x
    const dy = b.y - a.y
    const lenSq = dx * dx + dy * dy || 1
    const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq
    const proj = { x: a.x + t * dx, y: a.y + t * dy }
    return { x: 2 * proj.x - p.x, y: 2 * proj.y - p.y }
  }
  const out: CadEntity = { ...e, id: nextId() }
  if (out.type === 'line' || out.type === 'dimension') {
    const p1 = mx({ x: out.x ?? 0, y: out.y ?? 0 })
    const p2 = mx({ x: out.x2 ?? 0, y: out.y2 ?? 0 })
    out.x = p1.x
    out.y = p1.y
    out.x2 = p2.x
    out.y2 = p2.y
  } else if (out.points) {
    out.points = out.points.map(mx)
  } else if (out.type === 'rect') {
    const x = out.x ?? 0
    const y = out.y ?? 0
    const w = out.w ?? 0
    const h = out.h ?? 0
    const c1 = mx({ x, y })
    const c2 = mx({ x: x + w, y: y + h })
    out.x = Math.min(c1.x, c2.x)
    out.y = Math.min(c1.y, c2.y)
    out.w = Math.abs(c2.x - c1.x)
    out.h = Math.abs(c2.y - c1.y)
  } else {
    const p = mx({ x: out.x ?? 0, y: out.y ?? 0 })
    out.x = p.x
    out.y = p.y
  }
  return out
}

export function offsetEntity(e: CadEntity, d: number): CadEntity | null {
  if (e.type === 'circle') return { ...e, id: nextId(), r: Math.max(0.05, (e.r ?? 0.5) + d) }
  if (e.type === 'rect') {
    return {
      ...e,
      id: nextId(),
      x: (e.x ?? 0) - d,
      y: (e.y ?? 0) - d,
      w: Math.max(0.1, (e.w ?? 1) + d * 2),
      h: Math.max(0.1, (e.h ?? 1) + d * 2),
    }
  }
  if (e.type === 'line') {
    const x1 = e.x ?? 0
    const y1 = e.y ?? 0
    const x2 = e.x2 ?? 0
    const y2 = e.y2 ?? 0
    const len = Math.hypot(x2 - x1, y2 - y1) || 1
    const nx = (-(y2 - y1) / len) * d
    const ny = ((x2 - x1) / len) * d
    return { ...e, id: nextId(), x: x1 + nx, y: y1 + ny, x2: x2 + nx, y2: y2 + ny }
  }
  return null
}

export function explodeEntity(e: CadEntity): CadEntity[] {
  if (e.type === 'rect') {
    const x = e.x ?? 0
    const y = e.y ?? 0
    const w = e.w ?? 0
    const h = e.h ?? 0
    const base = { ...e, type: 'line' as const }
    return [
      { ...base, id: nextId(), x, y, x2: x + w, y2: y },
      { ...base, id: nextId(), x: x + w, y, x2: x + w, y2: y + h },
      { ...base, id: nextId(), x: x + w, y: y + h, x2: x, y2: y + h },
      { ...base, id: nextId(), x, y: y + h, x2: x, y2: y },
    ]
  }
  if (e.type === 'polyline' && e.points && e.points.length >= 2) {
    const out: CadEntity[] = []
    for (let i = 0; i < e.points.length - 1; i++) {
      out.push({ ...e, id: nextId(), type: 'line', points: undefined, x: e.points[i].x, y: e.points[i].y, x2: e.points[i + 1].x, y2: e.points[i + 1].y })
    }
    if (e.closed) {
      const a = e.points[e.points.length - 1]
      const b = e.points[0]
      out.push({ ...e, id: nextId(), type: 'line', points: undefined, x: a.x, y: a.y, x2: b.x, y2: b.y })
    }
    return out
  }
  return [e]
}

export function entityArea(e: CadEntity): number {
  if (e.type === 'rect') return Math.abs((e.w ?? 0) * (e.h ?? 0))
  if (e.type === 'circle') return Math.PI * (e.r ?? 0) ** 2
  if (e.type === 'ellipse') return Math.PI * (e.rx ?? 0) * (e.ry ?? 0)
  if ((e.type === 'polyline' || e.type === 'hatch' || e.type === 'polygon') && e.points && e.points.length >= 3) {
    let s = 0
    for (let i = 0; i < e.points.length; i++) {
      const a = e.points[i]
      const b = e.points[(i + 1) % e.points.length]
      s += a.x * b.y - b.x * a.y
    }
    return Math.abs(s) / 2
  }
  if (e.type === 'polygon') {
    const n = e.sides ?? 6
    const r = e.r ?? 1
    return 0.5 * n * r * r * Math.sin((2 * Math.PI) / n)
  }
  return 0
}

export function entityLength(e: CadEntity): number {
  if (e.type === 'line' || e.type === 'dimension') return dist({ x: e.x ?? 0, y: e.y ?? 0 }, { x: e.x2 ?? 0, y: e.y2 ?? 0 })
  if (e.type === 'rect') return 2 * (Math.abs(e.w ?? 0) + Math.abs(e.h ?? 0))
  if (e.type === 'circle') return 2 * Math.PI * (e.r ?? 0)
  if ((e.type === 'polyline' || e.type === 'spline') && e.points?.length) {
    let total = 0
    for (let i = 1; i < e.points.length; i++) total += dist(e.points[i - 1], e.points[i])
    if (e.closed && e.points.length > 2) total += dist(e.points[e.points.length - 1], e.points[0])
    return total
  }
  return 0
}

// Create the default 15.00 m x 11.00 m architectural floor plan matching the screenshot
export function buildStarterFloorPlan(width = 15, depth = 11, bhk = 2): CadEntity[] {
  const wt = 0.22
  const it = 0.14
  const els: CadEntity[] = []
  const base = { color: 'ByLayer', linetype: 'ByLayer' as const, lineweight: 0, transparency: 0, material: 'ByLayer' }

  // Outer perimeter walls (double-line thickness represented as crisp filled/stroked wall rects)
  const addWall = (x: number, y: number, w: number, h: number, label: string) =>
    els.push({ ...base, id: nextId('w'), type: 'rect', layerId: 'walls', thickness: 2.85, x, y, w, h, label })

  const x1 = Number((width * 0.37).toFixed(2))
  const x2 = Number((width * 0.65).toFixed(2))
  const yMid = Number((depth * 0.52).toFixed(2))

  // Exterior walls
  addWall(0, 0, width * 0.38, wt, 'South Wall Left')
  addWall(width * 0.46, 0, width * 0.54, wt, 'South Wall Right')
  addWall(0, depth - wt, width, wt, 'North Exterior Wall')
  addWall(0, wt, wt, depth - 2 * wt, 'West Exterior Wall')
  addWall(width - wt, wt, wt, depth - 2 * wt, 'East Exterior Wall')

  // Interior walls
  addWall(x1, wt, it, depth - 2 * wt, 'Core Partition Left')
  addWall(x2, wt, it, depth - 2 * wt, 'Core Partition Right')
  addWall(wt, yMid, x1 - wt, it, 'Living / Kitchen Wall')
  addWall(x2 + it, yMid, width - x2 - it - wt, it, 'Bedroom Divider Wall')
  if (bhk >= 3) {
    addWall(x1 + it, yMid, x2 - x1 - it, it, 'Mid Divider')
  }

  // Subtle floor hatch in Kitchen & Dining
  els.push({
    ...base,
    id: nextId('h'),
    type: 'hatch',
    layerId: 'hatch',
    thickness: 0.02,
    hatchPattern: 'grid',
    points: [
      { x: wt, y: yMid + it },
      { x: x1, y: yMid + it },
      { x: x1, y: depth - wt },
      { x: wt, y: depth - wt },
    ],
    closed: true,
    label: 'Kitchen Tile Hatch',
  })

  // Room labels
  const addText = (x: number, y: number, text: string, fontSize = 0.42, layerId = 'text') =>
    els.push({ ...base, id: nextId('t'), type: 'text', layerId, thickness: 0, x, y, text, fontSize, label: text })

  const kitW = x1 - wt
  const kitH = depth - wt - yMid - it
  const dinW = x2 - x1 - it
  const bedW = width - wt - x2 - it
  const bedTopH = depth - wt - yMid - it
  const bedBotH = yMid - wt

  addText(wt + kitW * 0.25, yMid + it + kitH * 0.56, 'Kitchen', 0.42, 'doors')
  addText(wt + kitW * 0.22, yMid + it + kitH * 0.43, `(${kitW.toFixed(1)} × ${kitH.toFixed(1)})`, 0.28, 'doors')

  addText(x1 + it + dinW * 0.26, yMid + it + kitH * 0.58, 'Dining', 0.42, 'text')
  addText(x1 + it + dinW * 0.2, yMid + it + kitH * 0.44, `(${dinW.toFixed(1)} × ${kitH.toFixed(1)})`, 0.28, 'text')

  addText(x2 + it + bedW * 0.25, yMid + it + bedTopH * 0.56, bhk >= 3 ? 'Master Bed' : 'Bedroom', 0.42, 'furniture')
  addText(x2 + it + bedW * 0.25, yMid + it + bedTopH * 0.43, `(${bedW.toFixed(1)} × ${bedTopH.toFixed(1)})`, 0.28, 'furniture')

  addText(wt + kitW * 0.18, wt + bedBotH * 0.56, 'Living Room', 0.42, 'furniture')
  addText(wt + kitW * 0.23, wt + bedBotH * 0.42, `(${kitW.toFixed(1)} × ${bedBotH.toFixed(1)})`, 0.28, 'furniture')

  addText(x2 + it + bedW * 0.25, wt + bedBotH * 0.58, bhk >= 3 ? 'Bedroom 2' : 'Bedroom', 0.42, 'furniture')
  addText(x2 + it + bedW * 0.25, wt + bedBotH * 0.44, `(${bedW.toFixed(1)} × ${bedBotH.toFixed(1)})`, 0.28, 'furniture')

  addText(width * 0.37, -0.58, 'Main Door', 0.26, 'dimensions')

  // Architectural Blocks (real reusable symbols)
  const addBlock = (blockName: string, x: number, y: number, rotation = 0, scale = 1, layerId = 'furniture') =>
    els.push({ ...base, id: nextId('b'), type: 'block', layerId, thickness: blockName === 'Door' ? 2.1 : 0.75, blockName, x, y, rotation, scale, label: blockName })

  // Doors & Windows
  addBlock('Door', width * 0.42, 0.55, 0, 1.0, 'doors')
  addBlock('Door', x1 + 0.55, yMid - 0.1, Math.PI, 0.9, 'doors')
  addBlock('Door', x2 - 0.35, yMid + 1.0, Math.PI / 2, 0.85, 'doors')
  addBlock('Window', 2.2, depth - 0.11, 0, 1.15, 'windows')
  addBlock('Window', width - 2.3, depth - 0.11, 0, 1.2, 'windows')
  addBlock('Window', width - 0.11, 2.8, Math.PI / 2, 1.1, 'windows')
  addBlock('Window', 2.0, 0.11, 0, 1.1, 'windows')

  // Kitchen / Dining / Living / Bedroom Furniture
  addBlock('Sink', 1.2, depth - 0.65, 0, 1.0, 'doors')
  addBlock('Stove', 2.7, depth - 0.65, 0, 1.0, 'doors')
  addBlock('Fridge', 0.68, depth - 2.1, Math.PI / 2, 1.0, 'furniture')
  addBlock('Table', x1 + it + dinW / 2, depth - 2.4, 0, 1.15, 'furniture')
  addBlock('Sofa', 0.82, 2.8, -Math.PI / 2, 1.1, 'furniture')
  addBlock('Bed', width - 2.15, depth - 1.5, 0, 1.05, 'furniture')
  addBlock('Bed', width - 1.5, 2.4, Math.PI / 2, 1.05, 'furniture')

  // Corner Plants
  addBlock('Plant', 0.65, 0.72, 0, 0.85, 'doors')
  addBlock('Plant', width - 0.68, 0.72, 0, 0.85, 'doors')
  addBlock('Plant', width - 0.68, depth - 0.72, 0, 0.85, 'doors')
  addBlock('Plant', width * 0.32, -0.58, 0, 0.75, 'doors')
  addBlock('Plant', width * 0.52, -0.58, 0, 0.75, 'doors')

  // Linear Dimensions matching screenshot (15.00 m top, 11.00 m left)
  els.push({
    ...base,
    id: nextId('d'),
    type: 'dimension',
    layerId: 'dimensions',
    thickness: 0,
    x: 0,
    y: depth,
    x2: width,
    y2: depth,
    dimStyleId: 'standard',
    dimOffset: 1.0,
    label: `${width.toFixed(2)} m`,
  })
  els.push({
    ...base,
    id: nextId('d'),
    type: 'dimension',
    layerId: 'dimensions',
    thickness: 0,
    x: 0,
    y: 0,
    x2: 0,
    y2: depth,
    dimStyleId: 'standard',
    dimOffset: 1.0,
    label: `${depth.toFixed(2)} m`,
  })

  return els
}

export function createDocument(name: string, withStarterPlan = true): CadDocument {
  return {
    id: nextId('doc'),
    name,
    filePath: null,
    dirty: false,
    units: 'm',
    entities: withStarterPlan ? buildStarterFloorPlan(15, 11, 2) : [],
    layers: DEFAULT_LAYERS.map((l) => ({ ...l })),
    activeLayerId: 'walls',
    dimStyles: DEFAULT_DIM_STYLES.map((s) => ({ ...s })),
    activeDimStyleId: 'standard',
    visualStyle: '2D Wireframe',
    layout: 'Model',
    activeSheetId: 'A01',
    xrefs: [],
    historyPast: [],
    historyFuture: [],
  }
}
