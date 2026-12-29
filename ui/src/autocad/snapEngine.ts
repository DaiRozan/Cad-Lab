// 10-mode R-Tree-backed OSNAP engine (inspired by LibreCAD RS_Snapper)

import { dist, pointToSegmentDist } from './geometry'
import type { CadSpatialIndex } from './spatialIndex'
import type { CadEntity, CadLayer, DraftingSettings, SnapResult, Vec2 } from './types'

export const SNAP_FLAGS = {
  ENDPOINT: 1 << 0,
  MIDPOINT: 1 << 1,
  CENTER: 1 << 2,
  QUADRANT: 1 << 3,
  INTERSECTION: 1 << 4,
  PERPENDICULAR: 1 << 5,
  TANGENT: 1 << 6,
  NEAREST: 1 << 7,
  EXTENSION: 1 << 8,
  GRID: 1 << 9,
} as const

export const DEFAULT_OSNAP_MASK =
  SNAP_FLAGS.ENDPOINT |
  SNAP_FLAGS.MIDPOINT |
  SNAP_FLAGS.CENTER |
  SNAP_FLAGS.QUADRANT |
  SNAP_FLAGS.INTERSECTION |
  SNAP_FLAGS.PERPENDICULAR |
  SNAP_FLAGS.TANGENT |
  SNAP_FLAGS.EXTENSION

export const SNAP_MODE_META: { flag: number; key: SnapResult['kind']; label: string; symbol: string; color: string }[] = [
  { flag: SNAP_FLAGS.ENDPOINT, key: 'endpoint', label: 'Endpoint', symbol: '□', color: '#4ade80' },
  { flag: SNAP_FLAGS.MIDPOINT, key: 'midpoint', label: 'Midpoint', symbol: '△', color: '#22d3ee' },
  { flag: SNAP_FLAGS.CENTER, key: 'center', label: 'Center', symbol: '○', color: '#34d399' },
  { flag: SNAP_FLAGS.QUADRANT, key: 'quadrant', label: 'Quadrant', symbol: '◇', color: '#4ade80' },
  { flag: SNAP_FLAGS.INTERSECTION, key: 'intersection', label: 'Intersection', symbol: '×', color: '#fbbf24' },
  { flag: SNAP_FLAGS.PERPENDICULAR, key: 'perpendicular', label: 'Perpendicular', symbol: '∟', color: '#38bdf8' },
  { flag: SNAP_FLAGS.TANGENT, key: 'tangent', label: 'Tangent', symbol: '○─', color: '#e879f9' },
  { flag: SNAP_FLAGS.NEAREST, key: 'nearest', label: 'Nearest', symbol: '⋈', color: '#a3e635' },
  { flag: SNAP_FLAGS.EXTENSION, key: 'extension', label: 'Extension', symbol: '⋯', color: '#86efac' },
]

interface Segment {
  a: Vec2
  b: Vec2
  entityId: string
}

export function normalizeAngle(a: number): number {
  const tau = Math.PI * 2
  return ((a % tau) + tau) % tau
}

export function isAngleInArc(ang: number, startAngle: number, endAngle: number, eps = 1e-6): boolean {
  const a = normalizeAngle(ang)
  const s = normalizeAngle(startAngle)
  const e = normalizeAngle(endAngle)
  const span = normalizeAngle(e - s)
  const rel = normalizeAngle(a - s)
  return rel <= span + eps || rel >= Math.PI * 2 - eps
}

export function entitySegments(e: CadEntity): Segment[] {
  if (e.type === 'line' || e.type === 'dimension' || e.type === 'leader') {
    return [{ a: { x: e.x ?? 0, y: e.y ?? 0 }, b: { x: e.x2 ?? e.x ?? 0, y: e.y2 ?? e.y ?? 0 }, entityId: e.id }]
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
    return [
      { a: c[0], b: c[1], entityId: e.id },
      { a: c[1], b: c[2], entityId: e.id },
      { a: c[2], b: c[3], entityId: e.id },
      { a: c[3], b: c[0], entityId: e.id },
    ]
  }
  if ((e.type === 'polyline' || e.type === 'polygon' || e.type === 'spline') && e.points && e.points.length >= 2) {
    const out: Segment[] = []
    const n = e.points.length
    const count = e.closed || e.type === 'polygon' ? n : n - 1
    for (let i = 0; i < count; i++) {
      out.push({ a: e.points[i], b: e.points[(i + 1) % n], entityId: e.id })
    }
    return out
  }
  return []
}

export function intersectSegSeg(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): Vec2 | null {
  const dx1 = a2.x - a1.x
  const dy1 = a2.y - a1.y
  const dx2 = b2.x - b1.x
  const dy2 = b2.y - b1.y
  const denom = dx1 * dy2 - dy1 * dx2
  if (Math.abs(denom) < 1e-9) return null
  const t = ((b1.x - a1.x) * dy2 - (b1.y - a1.y) * dx2) / denom
  const u = ((b1.x - a1.x) * dy1 - (b1.y - a1.y) * dx1) / denom
  if (t >= -1e-4 && t <= 1 + 1e-4 && u >= -1e-4 && u <= 1 + 1e-4) {
    return { x: a1.x + t * dx1, y: a1.y + t * dy1 }
  }
  return null
}

export function intersectSegCircle(a: Vec2, b: Vec2, c: Vec2, r: number, arc?: { startAngle: number; endAngle: number }): Vec2[] {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const fx = a.x - c.x
  const fy = a.y - c.y
  const A = dx * dx + dy * dy
  if (A < 1e-12) return []
  const B = 2 * (fx * dx + fy * dy)
  const C = fx * fx + fy * fy - r * r
  let disc = B * B - 4 * A * C
  if (disc < -1e-9) return []
  disc = Math.max(0, disc)
  const sqrtD = Math.sqrt(disc)
  const ts = disc < 1e-9 ? [-B / (2 * A)] : [(-B - sqrtD) / (2 * A), (-B + sqrtD) / (2 * A)]
  const out: Vec2[] = []
  for (const t of ts) {
    if (t < -1e-4 || t > 1 + 1e-4) continue
    const p = { x: a.x + t * dx, y: a.y + t * dy }
    if (arc && !isAngleInArc(Math.atan2(p.y - c.y, p.x - c.x), arc.startAngle, arc.endAngle)) continue
    out.push(p)
  }
  return out
}

export function intersectCircleCircle(
  c1: Vec2,
  r1: number,
  c2: Vec2,
  r2: number,
  arc1?: { startAngle: number; endAngle: number },
  arc2?: { startAngle: number; endAngle: number },
): Vec2[] {
  const d = dist(c1, c2)
  if (d < 1e-9 || d > r1 + r2 + 1e-6 || d < Math.abs(r1 - r2) - 1e-6) return []
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d)
  const hSq = Math.max(0, r1 * r1 - a * a)
  const h = Math.sqrt(hSq)
  const ux = (c2.x - c1.x) / d
  const uy = (c2.y - c1.y) / d
  const px = c1.x + a * ux
  const py = c1.y + a * uy
  const pts: Vec2[] = h < 1e-7 ? [{ x: px, y: py }] : [{ x: px - h * uy, y: py + h * ux }, { x: px + h * uy, y: py - h * ux }]
  return pts.filter((p) => {
    if (arc1 && !isAngleInArc(Math.atan2(p.y - c1.y, p.x - c1.x), arc1.startAngle, arc1.endAngle)) return false
    if (arc2 && !isAngleInArc(Math.atan2(p.y - c2.y, p.x - c2.x), arc2.startAngle, arc2.endAngle)) return false
    return true
  })
}

function projectPointOnSegment(p: Vec2, a: Vec2, b: Vec2): { pt: Vec2; t: number } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq < 1e-12) return { pt: a, t: 0 }
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq
  return { pt: { x: a.x + t * dx, y: a.y + t * dy }, t }
}

function tangentPointsToCircle(anchor: Vec2, center: Vec2, r: number): Vec2[] {
  const d = dist(anchor, center)
  if (d <= r + 1e-5) return []
  const base = Math.atan2(anchor.y - center.y, anchor.x - center.x)
  const off = Math.acos(Math.min(1, Math.max(-1, r / d)))
  return [
    { x: center.x + r * Math.cos(base + off), y: center.y + r * Math.sin(base + off) },
    { x: center.x + r * Math.cos(base - off), y: center.y + r * Math.sin(base - off) },
  ]
}

export interface SnapQueryOptions {
  anchor?: Vec2 | null
  index?: CadSpatialIndex | null
  entityMap?: Map<string, CadEntity> | null
}

// Priority tiers: 1=exact point, 2=anchor-derived, 3=extension tracking, 4=nearest, 5=grid
export function findSnapPro(
  raw: Vec2,
  entities: CadEntity[],
  layers: CadLayer[],
  settings: DraftingSettings,
  tol: number,
  opts: SnapQueryOptions = {},
): SnapResult | null {
  if (settings.osnap) {
    const mask = settings.osnapMask ?? DEFAULT_OSNAP_MASK
    const midCount = Math.max(1, Math.min(8, Math.round(settings.snapMiddlePoints ?? 1)))
    const visibleIds = new Set(layers.filter((l) => l.visible && !l.frozen).map((l) => l.id))
    const anchor = opts.anchor ?? null

    // Query R-Tree neighborhood (fall back to linear list when index omitted)
    let candidates: CadEntity[]
    if (opts.index && opts.entityMap) {
      const searchR = tol * (mask & SNAP_FLAGS.EXTENSION ? 8 : 2.5)
      const hitIds = opts.index.searchRadius(raw, searchR)
      candidates = []
      for (const id of hitIds) {
        const e = opts.entityMap.get(id)
        if (e && visibleIds.has(e.layerId)) candidates.push(e)
      }
    } else {
      candidates = entities.filter((e) => visibleIds.has(e.layerId))
    }

    let bestT1: SnapResult | null = null
    let bestD1 = tol
    let bestT2: SnapResult | null = null
    let bestD2 = tol
    let bestT3: SnapResult | null = null
    let bestD3 = tol * 1.15
    let bestT4: SnapResult | null = null
    let bestD4 = tol

    const tierRank = (k: SnapResult['kind']): number =>
      k === 'endpoint' || k === 'intersection' ? 0 : k === 'center' || k === 'quadrant' ? 1 : 2

    const consider = (tier: 1 | 2 | 3 | 4, res: SnapResult) => {
      const d = dist(raw, res.point)
      if (tier === 1) {
        const sameSpot = bestT1 !== null && Math.abs(d - bestD1) < 1e-4
        if (d < bestD1 - 1e-6 || (sameSpot && tierRank(res.kind) < tierRank(bestT1!.kind))) {
          bestD1 = d
          bestT1 = res
        }
      } else if (tier === 2 && d < bestD2) { bestD2 = d; bestT2 = res }
      else if (tier === 3 && d < bestD3) { bestD3 = d; bestT3 = res }
      else if (tier === 4 && d < bestD4) { bestD4 = d; bestT4 = res }
    }

    const segs: Segment[] = []
    const circles: { c: Vec2; r: number; entityId: string; arc?: { startAngle: number; endAngle: number } }[] = []

    for (const e of candidates) {
      const eSegs = entitySegments(e)
      for (const s of eSegs) {
        segs.push(s)
        if (mask & SNAP_FLAGS.ENDPOINT) {
          consider(1, { point: s.a, kind: 'endpoint', entityId: e.id })
          consider(1, { point: s.b, kind: 'endpoint', entityId: e.id })
        }
        if (mask & SNAP_FLAGS.MIDPOINT) {
          for (let k = 1; k <= midCount; k++) {
            const t = k / (midCount + 1)
            consider(1, { point: { x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t }, kind: 'midpoint', entityId: e.id })
          }
        }
        if (anchor && (mask & SNAP_FLAGS.PERPENDICULAR)) {
          const proj = projectPointOnSegment(anchor, s.a, s.b)
          if (proj.t >= -1e-4 && proj.t <= 1 + 1e-4) {
            consider(2, { point: proj.pt, kind: 'perpendicular', entityId: e.id, guideLine: { a: anchor, b: proj.pt, label: '⊥' } })
          }
        }
        if ((mask & SNAP_FLAGS.EXTENSION) && e.type === 'line') {
          const proj = projectPointOnSegment(raw, s.a, s.b)
          if (proj.t < -0.02 || proj.t > 1.02) {
            const fromPt = proj.t < 0 ? s.a : s.b
            if (dist(raw, proj.pt) < tol && dist(fromPt, proj.pt) < tol * 24) {
              consider(3, { point: proj.pt, kind: 'extension', entityId: e.id, guideLine: { a: fromPt, b: proj.pt, label: 'EXT' } })
            }
          }
        }
        if (mask & SNAP_FLAGS.NEAREST) {
          if (pointToSegmentDist(raw, s.a, s.b) <= tol) {
            const proj = projectPointOnSegment(raw, s.a, s.b)
            const tc = Math.max(0, Math.min(1, proj.t))
            consider(4, { point: { x: s.a.x + (s.b.x - s.a.x) * tc, y: s.a.y + (s.b.y - s.a.y) * tc }, kind: 'nearest', entityId: e.id })
          }
        }
      }

      if (e.type === 'rect' && (mask & SNAP_FLAGS.CENTER)) {
        consider(1, { point: { x: (e.x ?? 0) + (e.w ?? 0) / 2, y: (e.y ?? 0) + (e.h ?? 0) / 2 }, kind: 'center', entityId: e.id })
      } else if (e.type === 'circle' || e.type === 'arc' || e.type === 'polygon') {
        const cx = e.x ?? 0
        const cy = e.y ?? 0
        const r = e.r ?? 0
        const arc = e.type === 'arc' ? { startAngle: e.startAngle ?? 0, endAngle: e.endAngle ?? Math.PI / 2 } : undefined
        if (e.type === 'circle' || e.type === 'arc') circles.push({ c: { x: cx, y: cy }, r, entityId: e.id, arc })
        if (mask & SNAP_FLAGS.CENTER) consider(1, { point: { x: cx, y: cy }, kind: 'center', entityId: e.id })
        if (mask & SNAP_FLAGS.QUADRANT) {
          const quads = [
            { pt: { x: cx + r, y: cy }, ang: 0 },
            { pt: { x: cx - r, y: cy }, ang: Math.PI },
            { pt: { x: cx, y: cy + r }, ang: Math.PI / 2 },
            { pt: { x: cx, y: cy - r }, ang: (Math.PI * 3) / 2 },
          ]
          for (const q of quads) {
            if (!arc || isAngleInArc(q.ang, arc.startAngle, arc.endAngle)) {
              consider(1, { point: q.pt, kind: 'quadrant', entityId: e.id })
            }
          }
        }
        if (arc && (mask & SNAP_FLAGS.ENDPOINT)) {
          consider(1, { point: { x: cx + r * Math.cos(arc.startAngle), y: cy + r * Math.sin(arc.startAngle) }, kind: 'endpoint', entityId: e.id })
          consider(1, { point: { x: cx + r * Math.cos(arc.endAngle), y: cy + r * Math.sin(arc.endAngle) }, kind: 'endpoint', entityId: e.id })
        }
        if (anchor && (e.type === 'circle' || e.type === 'arc')) {
          if (mask & SNAP_FLAGS.TANGENT) {
            for (const tp of tangentPointsToCircle(anchor, { x: cx, y: cy }, r)) {
              if (!arc || isAngleInArc(Math.atan2(tp.y - cy, tp.x - cx), arc.startAngle, arc.endAngle)) {
                consider(2, { point: tp, kind: 'tangent', entityId: e.id, guideLine: { a: anchor, b: tp, label: 'TAN' } })
              }
            }
          }
          if (mask & SNAP_FLAGS.PERPENDICULAR) {
            const ang = Math.atan2(anchor.y - cy, anchor.x - cx)
            if (dist(anchor, { x: cx, y: cy }) > 1e-6 && (!arc || isAngleInArc(ang, arc.startAngle, arc.endAngle))) {
              const p = { x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) }
              consider(2, { point: p, kind: 'perpendicular', entityId: e.id, guideLine: { a: anchor, b: p, label: '⊥' } })
            }
          }
        }
        if ((mask & SNAP_FLAGS.NEAREST) && (e.type === 'circle' || e.type === 'arc') && r > 1e-6) {
          const ang = Math.atan2(raw.y - cy, raw.x - cx)
          if (!arc || isAngleInArc(ang, arc.startAngle, arc.endAngle)) {
            consider(4, { point: { x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) }, kind: 'nearest', entityId: e.id })
          }
        }
      } else if (e.type === 'block' || e.type === 'point' || e.type === 'text') {
        if (mask & SNAP_FLAGS.CENTER) consider(1, { point: { x: e.x ?? 0, y: e.y ?? 0 }, kind: 'center', entityId: e.id })
      }
    }

    // Pairwise intersections on local R-Tree candidates (capped at 60 segs to stay 60fps even in ultra-dense zones)
    if (mask & SNAP_FLAGS.INTERSECTION) {
      const limSegs = segs.length > 60 ? segs.slice(0, 60) : segs
      for (let i = 0; i < limSegs.length; i++) {
        for (let j = i + 1; j < limSegs.length; j++) {
          if (limSegs[i].entityId === limSegs[j].entityId) continue
          const pt = intersectSegSeg(limSegs[i].a, limSegs[i].b, limSegs[j].a, limSegs[j].b)
          if (pt) consider(1, { point: pt, kind: 'intersection', entityId: limSegs[i].entityId, otherEntityId: limSegs[j].entityId })
        }
        for (const cir of circles) {
          if (cir.entityId === limSegs[i].entityId) continue
          for (const pt of intersectSegCircle(limSegs[i].a, limSegs[i].b, cir.c, cir.r, cir.arc)) {
            consider(1, { point: pt, kind: 'intersection', entityId: limSegs[i].entityId, otherEntityId: cir.entityId })
          }
        }
      }
      for (let i = 0; i < circles.length; i++) {
        for (let j = i + 1; j < circles.length; j++) {
          if (circles[i].entityId === circles[j].entityId) continue
          for (const pt of intersectCircleCircle(circles[i].c, circles[i].r, circles[j].c, circles[j].r, circles[i].arc, circles[j].arc)) {
            consider(1, { point: pt, kind: 'intersection', entityId: circles[i].entityId, otherEntityId: circles[j].entityId })
          }
        }
      }
    }

    if (bestT1) return bestT1
    if (bestT2) return bestT2
    if (bestT3) return bestT3
    if (bestT4) return bestT4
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
