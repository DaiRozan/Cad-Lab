// Precision modify tools: PowerTrim, 2-entity Fillet/Chamfer, safeguarded Offset, Rect/Polar Array
// Inspired by DraftSight PowerTrim and LibreCAD RS_Modification

import { dist, explodeEntity, nextId, rotateEntity, translateEntity } from './geometry'
import { entitySegments, intersectCircleCircle, intersectSegCircle, intersectSegSeg, isAngleInArc, normalizeAngle } from './snapEngine'
import type { CadSpatialIndex } from './spatialIndex'
import type { CadEntity, Vec2 } from './types'

export const OFFSET_VANISH_BAND = 1.25e-6
export const MAX_ARRAY_COPIES = 200

export type TrimResult =
  | { ok: true; removeIds: string[]; addEntities: CadEntity[]; message: string }
  | { ok: false; reason: string }

export type ModifyPairResult =
  | { ok: true; removeIds: string[]; addEntities: CadEntity[]; message: string }
  | { ok: false; reason: string }

export type OffsetErrorCode = 'ZeroLength' | 'InvalidDistance' | 'Vanished' | 'AmbiguousSide' | 'UnsupportedType'

export type OffsetResult =
  | { ok: true; entity: CadEntity; message: string }
  | { ok: false; code: OffsetErrorCode; reason: string }

export type ArrayConfig =
  | { mode: 'rect'; rows: number; cols: number; rowSpacing: number; colSpacing: number; angleDeg?: number }
  | { mode: 'polar'; center: Vec2; count: number; fillAngleDeg: number; rotateItems: boolean }

function infiniteLineIntersect(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): Vec2 | null {
  const dx1 = a2.x - a1.x
  const dy1 = a2.y - a1.y
  const dx2 = b2.x - b1.x
  const dy2 = b2.y - b1.y
  const denom = dx1 * dy2 - dy1 * dx2
  if (Math.abs(denom) < 1e-9) return null
  const t = ((b1.x - a1.x) * dy2 - (b1.y - a1.y) * dx2) / denom
  return { x: a1.x + t * dx1, y: a1.y + t * dy1 }
}

function collectOtherIntersectionsWithLine(target: CadEntity, others: CadEntity[], a: Vec2, b: Vec2): number[] {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq < 1e-12) return []
  const ts: number[] = []
  const pushPt = (pt: Vec2) => {
    const t = ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq
    if (t > 1e-4 && t < 1 - 1e-4) ts.push(t)
  }

  for (const o of others) {
    if (o.id === target.id) continue
    for (const seg of entitySegments(o)) {
      const hit = intersectSegSeg(a, b, seg.a, seg.b)
      if (hit) pushPt(hit)
    }
    if (o.type === 'circle' || o.type === 'arc') {
      const arc = o.type === 'arc' ? { startAngle: o.startAngle ?? 0, endAngle: o.endAngle ?? Math.PI / 2 } : undefined
      for (const hit of intersectSegCircle(a, b, { x: o.x ?? 0, y: o.y ?? 0 }, o.r ?? 0, arc)) {
        pushPt(hit)
      }
    }
  }
  return dedupeSorted(ts, 1e-4)
}

function dedupeSorted(vals: number[], eps: number): number[] {
  const s = [...vals].sort((x, y) => x - y)
  const out: number[] = []
  for (const v of s) {
    if (!out.length || v - out[out.length - 1] > eps) out.push(v)
  }
  return out
}

// Trim line, circle, arc, or edge of rect/polyline against all crossing candidate entities
export function trimEntityAtIntersections(
  target: CadEntity,
  others: CadEntity[],
  clickPt: Vec2,
  deleteIfIsolated = false,
): TrimResult {
  if (target.type === 'line') {
    const a = { x: target.x ?? 0, y: target.y ?? 0 }
    const b = { x: target.x2 ?? a.x, y: target.y2 ?? a.y }
    const dx = b.x - a.x
    const dy = b.y - a.y
    const lenSq = dx * dx + dy * dy
    if (lenSq < 1e-12) return { ok: false, reason: 'Line has zero length.' }
    const tClick = Math.max(0, Math.min(1, ((clickPt.x - a.x) * dx + (clickPt.y - a.y) * dy) / lenSq))
    const splits = collectOtherIntersectionsWithLine(target, others, a, b)
    if (!splits.length) {
      if (deleteIfIsolated) return { ok: true, removeIds: [target.id], addEntities: [], message: 'TRIM: removed isolated line.' }
      return { ok: false, reason: 'No cutting intersection along line.' }
    }
    const ts = [0, ...splits, 1]
    const kept: CadEntity[] = []
    for (let i = 0; i < ts.length - 1; i++) {
      const t0 = ts[i]
      const t1 = ts[i + 1]
      if (t1 - t0 < 1e-4) continue
      if (tClick >= t0 && tClick <= t1) continue
      kept.push({
        ...target,
        id: nextId('l'),
        x: a.x + t0 * dx,
        y: a.y + t0 * dy,
        x2: a.x + t1 * dx,
        y2: a.y + t1 * dy,
      })
    }
    return { ok: true, removeIds: [target.id], addEntities: kept, message: `TRIM: line split into ${kept.length} segment(s).` }
  }

  if (target.type === 'circle' || target.type === 'arc') {
    const c = { x: target.x ?? 0, y: target.y ?? 0 }
    const r = Math.abs(target.r ?? 0)
    if (r < 1e-6) return { ok: false, reason: 'Zero-radius circle/arc.' }
    const isArc = target.type === 'arc'
    const arcDef = isArc ? { startAngle: target.startAngle ?? 0, endAngle: target.endAngle ?? Math.PI / 2 } : undefined
    const angles: number[] = []
    for (const o of others) {
      if (o.id === target.id) continue
      for (const seg of entitySegments(o)) {
        for (const p of intersectSegCircle(seg.a, seg.b, c, r, arcDef)) {
          angles.push(normalizeAngle(Math.atan2(p.y - c.y, p.x - c.x)))
        }
      }
      if (o.type === 'circle' || o.type === 'arc') {
        const oArc = o.type === 'arc' ? { startAngle: o.startAngle ?? 0, endAngle: o.endAngle ?? Math.PI / 2 } : undefined
        for (const p of intersectCircleCircle(c, r, { x: o.x ?? 0, y: o.y ?? 0 }, o.r ?? 0, arcDef, oArc)) {
          angles.push(normalizeAngle(Math.atan2(p.y - c.y, p.x - c.x)))
        }
      }
    }
    const uniq = dedupeSorted(angles, 1e-4)
    if (!isArc) {
      if (uniq.length < 2) return { ok: false, reason: 'Circle needs at least 2 cutting intersections to trim.' }
      const clickAng = normalizeAngle(Math.atan2(clickPt.y - c.y, clickPt.x - c.x))
      let remIdx = uniq.length - 1
      for (let i = 0; i < uniq.length - 1; i++) {
        if (clickAng >= uniq[i] && clickAng <= uniq[i + 1]) { remIdx = i; break }
      }
      const start = uniq[(remIdx + 1) % uniq.length]
      const end = uniq[remIdx]
      const arc: CadEntity = { ...target, id: nextId('a'), type: 'arc', startAngle: start, endAngle: end }
      return { ok: true, removeIds: [target.id], addEntities: [arc], message: 'TRIM: circle opened into arc.' }
    }
    if (!uniq.length) return { ok: false, reason: 'No cutting intersection along arc.' }
    const s = normalizeAngle(target.startAngle ?? 0)
    const span = normalizeAngle((target.endAngle ?? Math.PI / 2) - s)
    const relSplits = dedupeSorted(
      uniq.map((a) => normalizeAngle(a - s)).filter((rel) => rel > 1e-4 && rel < span - 1e-4),
      1e-4,
    )
    if (!relSplits.length) return { ok: false, reason: 'No interior intersection along arc.' }
    const relClick = normalizeAngle(Math.atan2(clickPt.y - c.y, clickPt.x - c.x) - s)
    const bounds = [0, ...relSplits, span]
    const kept: CadEntity[] = []
    for (let i = 0; i < bounds.length - 1; i++) {
      if (relClick >= bounds[i] && relClick <= bounds[i + 1]) continue
      kept.push({ ...target, id: nextId('a'), startAngle: s + bounds[i], endAngle: s + bounds[i + 1] })
    }
    return { ok: true, removeIds: [target.id], addEntities: kept, message: `TRIM: arc split into ${kept.length} piece(s).` }
  }

  // Explode rect/polyline to trim only the clicked edge when an intersection cuts it
  if (target.type === 'rect' || target.type === 'polyline') {
    const parts = explodeEntity(target)
    if (parts.length < 2) return { ok: false, reason: 'Cannot trim entity.' }
    let bestIdx = 0
    let bestD = Infinity
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]
      const mx = ((p.x ?? 0) + (p.x2 ?? 0)) / 2
      const my = ((p.y ?? 0) + (p.y2 ?? 0)) / 2
      const d = Math.hypot(clickPt.x - mx, clickPt.y - my)
      if (d < bestD) { bestD = d; bestIdx = i }
    }
    const edge = parts[bestIdx]
    const res = trimEntityAtIntersections({ ...edge, id: target.id }, others, clickPt, false)
    if (!res.ok) return res
    const remaining = parts.filter((_, idx) => idx !== bestIdx)
    return {
      ok: true,
      removeIds: [target.id],
      addEntities: [...remaining, ...res.addEntities],
      message: `TRIM: ${target.type} edge trimmed (${remaining.length + res.addEntities.length} segments).`,
    }
  }

  return { ok: false, reason: `Trim not supported for ${target.type}.` }
}

// Extend nearest endpoint of a line to the closest crossing segment/circle/arc
export function extendEntityToNearest(target: CadEntity, others: CadEntity[], clickPt: Vec2): CadEntity | null {
  if (target.type !== 'line') return null
  const a = { x: target.x ?? 0, y: target.y ?? 0 }
  const b = { x: target.x2 ?? a.x, y: target.y2 ?? a.y }
  const extendEnd = dist(clickPt, b) <= dist(clickPt, a)
  const origin = extendEnd ? a : b
  const dirPt = extendEnd ? b : a
  const dx = dirPt.x - origin.x
  const dy = dirPt.y - origin.y
  const len = Math.hypot(dx, dy)
  if (len < 1e-8) return null
  const ux = dx / len
  const uy = dy / len
  const rayEnd = { x: dirPt.x + ux * 1000, y: dirPt.y + uy * 1000 }

  let bestDist = Infinity
  let bestPt: Vec2 | null = null
  const consider = (pt: Vec2) => {
    const proj = (pt.x - dirPt.x) * ux + (pt.y - dirPt.y) * uy
    if (proj > 1e-4 && proj < bestDist) {
      bestDist = proj
      bestPt = pt
    }
  }

  for (const o of others) {
    if (o.id === target.id) continue
    for (const seg of entitySegments(o)) {
      const hit = intersectSegSeg(dirPt, rayEnd, seg.a, seg.b)
      if (hit) consider(hit)
    }
    if (o.type === 'circle' || o.type === 'arc') {
      const arc = o.type === 'arc' ? { startAngle: o.startAngle ?? 0, endAngle: o.endAngle ?? Math.PI / 2 } : undefined
      for (const hit of intersectSegCircle(dirPt, rayEnd, { x: o.x ?? 0, y: o.y ?? 0 }, o.r ?? 0, arc)) {
        consider(hit)
      }
    }
  }
  if (!bestPt) return null
  const bp = bestPt as Vec2
  return extendEnd ? { ...target, x2: bp.x, y2: bp.y } : { ...target, x: bp.x, y: bp.y }
}

// DraftSight-style PowerTrim drag sweep: trim (or Shift=extend) every unlocked entity crossed by sweepA->sweepB
export function powerTrimSweep(
  entities: CadEntity[],
  sweepA: Vec2,
  sweepB: Vec2,
  lockedLayerIds: Set<string>,
  extendMode: boolean,
  index?: CadSpatialIndex | null,
): { changed: boolean; nextEntities: CadEntity[]; count: number; summary: string } {
  if (dist(sweepA, sweepB) < 1e-4) return { changed: false, nextEntities: entities, count: 0, summary: '' }
  const box = {
    minX: Math.min(sweepA.x, sweepB.x) - 0.1,
    minY: Math.min(sweepA.y, sweepB.y) - 0.1,
    maxX: Math.max(sweepA.x, sweepB.x) + 0.1,
    maxY: Math.max(sweepA.y, sweepB.y) + 0.1,
  }
  const candidateIds = index ? index.searchEntityIds(box) : null
  let current = entities
  let count = 0

  for (const e of entities) {
    if (candidateIds && !candidateIds.has(e.id)) continue
    if (lockedLayerIds.has(e.layerId)) continue
    if (!current.some((x) => x.id === e.id)) continue

    let hitPt: Vec2 | null = null
    for (const seg of entitySegments(e)) {
      const h = intersectSegSeg(sweepA, sweepB, seg.a, seg.b)
      if (h) { hitPt = h; break }
    }
    if (!hitPt && (e.type === 'circle' || e.type === 'arc')) {
      const arc = e.type === 'arc' ? { startAngle: e.startAngle ?? 0, endAngle: e.endAngle ?? Math.PI / 2 } : undefined
      const hits = intersectSegCircle(sweepA, sweepB, { x: e.x ?? 0, y: e.y ?? 0 }, e.r ?? 0, arc)
      if (hits.length) hitPt = hits[0]
    }
    if (!hitPt) continue

    if (extendMode) {
      const ext = extendEntityToNearest(e, current, hitPt)
      if (ext) {
        current = current.map((x) => (x.id === e.id ? ext : x))
        count++
      }
    } else {
      const res = trimEntityAtIntersections(e, current, hitPt, false)
      if (res.ok) {
        const remSet = new Set(res.removeIds)
        current = [...current.filter((x) => !remSet.has(x.id)), ...res.addEntities]
        count++
      }
    }
  }

  return {
    changed: count > 0,
    nextEntities: current,
    count,
    summary: count > 0 ? `${extendMode ? 'POWER-EXTEND' : 'POWER-TRIM'}: updated ${count} entity(s).` : '',
  }
}

function keptDirectionFromIntersection(line: CadEntity, inter: Vec2, pickPt: Vec2): { dir: Vec2; farPt: Vec2 } {
  const a = { x: line.x ?? 0, y: line.y ?? 0 }
  const b = { x: line.x2 ?? a.x, y: line.y2 ?? a.y }
  // Pick the endpoint on the same side as pickPt relative to intersection
  const da = dist(pickPt, a)
  const db = dist(pickPt, b)
  const farPt = dist(a, inter) < 1e-4 ? b : dist(b, inter) < 1e-4 ? a : da <= db ? a : b
  const dx = farPt.x - inter.x
  const dy = farPt.y - inter.y
  const len = Math.hypot(dx, dy) || 1
  return { dir: { x: dx / len, y: dy / len }, farPt }
}

// True 2-entity Fillet (handles R=0 sharp corner, R>0 tangent arc + trim/extend, and single-rect toggle)
export function filletTwoEntities(e1: CadEntity, e2: CadEntity, p1: Vec2, p2: Vec2, radius: number): ModifyPairResult {
  if (e1.id === e2.id && e1.type === 'rect') {
    const maxR = Math.min(Math.abs(e1.w ?? 2), Math.abs(e1.h ?? 2)) * 0.45
    const r = radius > 0 ? Math.min(radius, maxR) : 0
    return {
      ok: true,
      removeIds: [e1.id],
      addEntities: [{ ...e1, cornerRadius: r }],
      message: `FILLET rect R=${r.toFixed(2)}`,
    }
  }
  if (e1.type !== 'line' || e2.type !== 'line') {
    return { ok: false, reason: 'Select two non-parallel lines (or one rectangle) to fillet.' }
  }
  const inter = infiniteLineIntersect(
    { x: e1.x ?? 0, y: e1.y ?? 0 },
    { x: e1.x2 ?? 0, y: e1.y2 ?? 0 },
    { x: e2.x ?? 0, y: e2.y ?? 0 },
    { x: e2.x2 ?? 0, y: e2.y2 ?? 0 },
  )
  if (!inter) return { ok: false, reason: 'Lines are parallel — cannot fillet.' }

  const k1 = keptDirectionFromIntersection(e1, inter, p1)
  const k2 = keptDirectionFromIntersection(e2, inter, p2)
  const r = Math.max(0, radius)

  if (r < 1e-6) {
    const l1: CadEntity = { ...e1, x: inter.x, y: inter.y, x2: k1.farPt.x, y2: k1.farPt.y }
    const l2: CadEntity = { ...e2, x: inter.x, y: inter.y, x2: k2.farPt.x, y2: k2.farPt.y }
    return { ok: true, removeIds: [e1.id, e2.id], addEntities: [l1, l2], message: 'FILLET R=0 (sharp corner).' }
  }

  const dot = Math.max(-0.999999, Math.min(0.999999, k1.dir.x * k2.dir.x + k1.dir.y * k2.dir.y))
  const theta = Math.acos(dot)
  const half = theta / 2
  const tanH = Math.tan(half)
  const sinH = Math.sin(half)
  if (tanH < 1e-5 || sinH < 1e-5) return { ok: false, reason: 'Angle too shallow for fillet radius.' }

  const tOff = r / tanH
  const t1 = { x: inter.x + k1.dir.x * tOff, y: inter.y + k1.dir.y * tOff }
  const t2 = { x: inter.x + k2.dir.x * tOff, y: inter.y + k2.dir.y * tOff }

  const bx = k1.dir.x + k2.dir.x
  const by = k1.dir.y + k2.dir.y
  const bLen = Math.hypot(bx, by)
  if (bLen < 1e-8) return { ok: false, reason: 'Collinear lines cannot form a fillet arc.' }
  const cDist = r / sinH
  const center = { x: inter.x + (bx / bLen) * cDist, y: inter.y + (by / bLen) * cDist }

  let a1 = normalizeAngle(Math.atan2(t1.y - center.y, t1.x - center.x))
  let a2 = normalizeAngle(Math.atan2(t2.y - center.y, t2.x - center.x))
  // Order CCW so sweep is always the minor corner arc (<= PI)
  if (normalizeAngle(a2 - a1) > Math.PI) {
    const tmp = a1
    a1 = a2
    a2 = tmp
  }

  const l1: CadEntity = { ...e1, x: t1.x, y: t1.y, x2: k1.farPt.x, y2: k1.farPt.y }
  const l2: CadEntity = { ...e2, x: t2.x, y: t2.y, x2: k2.farPt.x, y2: k2.farPt.y }
  const arc: CadEntity = {
    ...e1,
    id: nextId('fil'),
    type: 'arc',
    x: center.x,
    y: center.y,
    r,
    startAngle: a1,
    endAngle: a2,
    label: `Fillet R=${r.toFixed(2)}`,
  }
  return { ok: true, removeIds: [e1.id, e2.id], addEntities: [l1, l2, arc], message: `FILLET R=${r.toFixed(2)} created.` }
}

// True 2-entity Chamfer (bevel between two lines at distances d1, d2, or single rect)
export function chamferTwoEntities(e1: CadEntity, e2: CadEntity, p1: Vec2, p2: Vec2, d1: number, d2 = d1): ModifyPairResult {
  if (e1.id === e2.id && e1.type === 'rect') {
    const x = e1.x ?? 0
    const y = e1.y ?? 0
    const w = e1.w ?? 2
    const h = e1.h ?? 2
    const c = Math.max(0.05, Math.min(d1, Math.min(Math.abs(w), Math.abs(h)) * 0.45))
    const rx = Math.min(x, x + w)
    const ry = Math.min(y, y + h)
    const rw = Math.abs(w)
    const rh = Math.abs(h)
    const poly: CadEntity = {
      ...e1,
      type: 'polyline',
      closed: true,
      points: [
        { x: rx + c, y: ry }, { x: rx + rw - c, y: ry }, { x: rx + rw, y: ry + c }, { x: rx + rw, y: ry + rh - c },
        { x: rx + rw - c, y: ry + rh }, { x: rx + c, y: ry + rh }, { x: rx, y: ry + rh - c }, { x: rx, y: ry + c },
      ],
    }
    return { ok: true, removeIds: [e1.id], addEntities: [poly], message: `CHAMFER rect d=${c.toFixed(2)}` }
  }
  if (e1.type !== 'line' || e2.type !== 'line') {
    return { ok: false, reason: 'Select two non-parallel lines (or one rectangle) to chamfer.' }
  }
  const inter = infiniteLineIntersect(
    { x: e1.x ?? 0, y: e1.y ?? 0 },
    { x: e1.x2 ?? 0, y: e1.y2 ?? 0 },
    { x: e2.x ?? 0, y: e2.y ?? 0 },
    { x: e2.x2 ?? 0, y: e2.y2 ?? 0 },
  )
  if (!inter) return { ok: false, reason: 'Lines are parallel — cannot chamfer.' }

  const k1 = keptDirectionFromIntersection(e1, inter, p1)
  const k2 = keptDirectionFromIntersection(e2, inter, p2)
  const dd1 = Math.max(0, d1)
  const dd2 = Math.max(0, d2)
  const t1 = { x: inter.x + k1.dir.x * dd1, y: inter.y + k1.dir.y * dd1 }
  const t2 = { x: inter.x + k2.dir.x * dd2, y: inter.y + k2.dir.y * dd2 }
  const l1: CadEntity = { ...e1, x: t1.x, y: t1.y, x2: k1.farPt.x, y2: k1.farPt.y }
  const l2: CadEntity = { ...e2, x: t2.x, y: t2.y, x2: k2.farPt.x, y2: k2.farPt.y }
  const bevel: CadEntity = { ...e1, id: nextId('ch'), type: 'line', x: t1.x, y: t1.y, x2: t2.x, y2: t2.y, label: `Chamfer ${dd1.toFixed(2)}×${dd2.toFixed(2)}` }
  return { ok: true, removeIds: [e1.id, e2.id], addEntities: [l1, l2, bevel], message: `CHAMFER D1=${dd1.toFixed(2)}, D2=${dd2.toFixed(2)} created.` }
}

// Safeguarded Offset inspired by LibreCAD RS_Modification
export function offsetEntityPro(
  e: CadEntity,
  distance: number,
  sidePt?: Vec2 | null,
  join: 'miter' | 'round' = 'miter',
): OffsetResult {
  if (!Number.isFinite(distance) || Math.abs(distance) <= OFFSET_VANISH_BAND) {
    return { ok: false, code: 'InvalidDistance', reason: 'Offset distance must be greater than 0.' }
  }
  const absD = Math.abs(distance)

  if (e.type === 'line') {
    const x1 = e.x ?? 0
    const y1 = e.y ?? 0
    const x2 = e.x2 ?? x1
    const y2 = e.y2 ?? y1
    const len = Math.hypot(x2 - x1, y2 - y1)
    if (len < OFFSET_VANISH_BAND) return { ok: false, code: 'ZeroLength', reason: 'Zero-length line cannot be offset.' }
    const nx = -(y2 - y1) / len
    const ny = (x2 - x1) / len
    let sign = distance >= 0 ? 1 : -1
    if (sidePt) {
      const side = (sidePt.x - x1) * nx + (sidePt.y - y1) * ny
      if (Math.abs(side) <= OFFSET_VANISH_BAND) return { ok: false, code: 'AmbiguousSide', reason: 'Click slightly off the line to choose offset side.' }
      sign = side >= 0 ? 1 : -1
    }
    const dx = nx * absD * sign
    const dy = ny * absD * sign
    return {
      ok: true,
      entity: { ...e, id: nextId('off'), x: x1 + dx, y: y1 + dy, x2: x2 + dx, y2: y2 + dy },
      message: `OFFSET line by ${absD.toFixed(2)}`,
    }
  }

  if (e.type === 'circle' || e.type === 'arc') {
    const r = Math.abs(e.r ?? 0)
    let sign = distance >= 0 ? 1 : -1
    if (sidePt) {
      const d = dist(sidePt, { x: e.x ?? 0, y: e.y ?? 0 })
      if (Math.abs(d - r) <= OFFSET_VANISH_BAND) return { ok: false, code: 'AmbiguousSide', reason: 'Click inside or outside the curve.' }
      sign = d >= r ? 1 : -1
    }
    const nextR = r + absD * sign
    if (nextR <= OFFSET_VANISH_BAND) return { ok: false, code: 'Vanished', reason: 'Offset vanished: inner radius <= 0.' }
    return {
      ok: true,
      entity: { ...e, id: nextId('off'), r: nextR },
      message: `OFFSET ${e.type} → r=${nextR.toFixed(2)}`,
    }
  }

  if (e.type === 'rect') {
    const x = e.x ?? 0
    const y = e.y ?? 0
    const w = e.w ?? 0
    const h = e.h ?? 0
    const rx = Math.min(x, x + w)
    const ry = Math.min(y, y + h)
    const rw = Math.abs(w)
    const rh = Math.abs(h)
    let sign = distance >= 0 ? 1 : -1
    if (sidePt) {
      const inside = sidePt.x > rx && sidePt.x < rx + rw && sidePt.y > ry && sidePt.y < ry + rh
      sign = inside ? -1 : 1
    }
    const delta = absD * sign
    const nw = rw + delta * 2
    const nh = rh + delta * 2
    if (nw <= OFFSET_VANISH_BAND || nh <= OFFSET_VANISH_BAND) return { ok: false, code: 'Vanished', reason: 'Offset vanished: rectangle shrunk below 0.' }
    const cr = join === 'round' && sign > 0 ? Math.max(0, (e.cornerRadius ?? 0) + absD) : e.cornerRadius
    return {
      ok: true,
      entity: { ...e, id: nextId('off'), x: rx - delta, y: ry - delta, w: nw, h: nh, cornerRadius: cr },
      message: `OFFSET rect ${nw.toFixed(2)}×${nh.toFixed(2)}`,
    }
  }

  if ((e.type === 'polyline' || e.type === 'polygon') && e.points && e.points.length >= 2) {
    const pts = e.points
    const n = pts.length
    const closed = Boolean(e.closed || e.type === 'polygon')
    const count = closed ? n : n - 1
    const normals: Vec2[] = []
    for (let i = 0; i < count; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % n]
      const len = Math.hypot(b.x - a.x, b.y - a.y)
      normals.push(len < 1e-9 ? { x: 0, y: 0 } : { x: -(b.y - a.y) / len, y: (b.x - a.x) / len })
    }
    let sign = distance >= 0 ? 1 : -1
    if (sidePt) {
      // Pick closest edge normal to decide side
      let bestI = 0
      let bestD = Infinity
      for (let i = 0; i < count; i++) {
        const a = pts[i]
        const b = pts[(i + 1) % n]
        const mx = (a.x + b.x) / 2
        const my = (a.y + b.y) / 2
        const d = Math.hypot(sidePt.x - mx, sidePt.y - my)
        if (d < bestD) { bestD = d; bestI = i }
      }
      const dot = (sidePt.x - pts[bestI].x) * normals[bestI].x + (sidePt.y - pts[bestI].y) * normals[bestI].y
      sign = dot >= 0 ? 1 : -1
    }

    const d = absD * sign
    const out: Vec2[] = []
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) {
        const ni = i === 0 ? 0 : count - 1
        out.push({ x: pts[i].x + normals[ni].x * d, y: pts[i].y + normals[ni].y * d })
        continue
      }
      const prevIdx = (i - 1 + count) % count
      const nextIdx = i % count
      const n1 = normals[prevIdx]
      const n2 = normals[nextIdx]
      const a1 = { x: pts[(i - 1 + n) % n].x + n1.x * d, y: pts[(i - 1 + n) % n].y + n1.y * d }
      const a2 = { x: pts[i].x + n1.x * d, y: pts[i].y + n1.y * d }
      const b1 = { x: pts[i].x + n2.x * d, y: pts[i].y + n2.y * d }
      const b2 = { x: pts[(i + 1) % n].x + n2.x * d, y: pts[(i + 1) % n].y + n2.y * d }
      const inter = infiniteLineIntersect(a1, a2, b1, b2)
      if (join === 'round') {
        const ang1 = Math.atan2(n1.y * sign, n1.x * sign)
        const ang2 = Math.atan2(n2.y * sign, n2.x * sign)
        let diff = ang2 - ang1
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        if (Math.abs(diff) > 0.15) {
          for (let s = 0; s <= 4; s++) {
            const ang = ang1 + (diff * s) / 4
            out.push({ x: pts[i].x + Math.cos(ang) * absD, y: pts[i].y + Math.sin(ang) * absD })
          }
          continue
        }
      }
      // Miter limit clamp (4x offset) avoids sharp spike explosions
      if (inter && dist(pts[i], inter) <= absD * 4) out.push(inter)
      else out.push({ x: pts[i].x + ((n1.x + n2.x) * 0.5) * d, y: pts[i].y + ((n1.y + n2.y) * 0.5) * d })
    }
    return {
      ok: true,
      entity: { ...e, id: nextId('off'), points: out, closed },
      message: `OFFSET ${e.type} (${join}) by ${absD.toFixed(2)}`,
    }
  }

  return { ok: false, code: 'UnsupportedType', reason: `Offset not supported for ${e.type}.` }
}

// Generate Rectangular or Polar Array clones (capped at MAX_ARRAY_COPIES)
export function buildArrayEntities(sources: CadEntity[], config: ArrayConfig): { clones: CadEntity[]; message: string } {
  if (!sources.length) return { clones: [], message: 'ARRAY: select object(s) first.' }
  const clones: CadEntity[] = []

  if (config.mode === 'rect') {
    const rows = Math.max(1, Math.min(50, Math.round(config.rows)))
    const cols = Math.max(1, Math.min(50, Math.round(config.cols)))
    const rad = ((config.angleDeg ?? 0) * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (r === 0 && c === 0) continue
        if (clones.length >= MAX_ARRAY_COPIES) break
        const lx = c * config.colSpacing
        const ly = r * config.rowSpacing
        const dx = lx * cos - ly * sin
        const dy = lx * sin + ly * cos
        for (const s of sources) {
          if (clones.length >= MAX_ARRAY_COPIES) break
          clones.push(translateEntity({ ...s, id: nextId('arr') }, dx, dy))
        }
      }
    }
    return { clones, message: `ARRAY Rect ${rows}×${cols}: created ${clones.length} clone(s).` }
  }

  const count = Math.max(2, Math.min(MAX_ARRAY_COPIES, Math.round(config.count)))
  const fillRad = (config.fillAngleDeg * Math.PI) / 180
  const fullCircle = Math.abs(Math.abs(config.fillAngleDeg) - 360) < 1e-3
  const step = fullCircle ? fillRad / count : fillRad / Math.max(1, count - 1)
  for (let i = 1; i < count; i++) {
    const ang = step * i
    for (const s of sources) {
      if (clones.length >= MAX_ARRAY_COPIES) break
      if (config.rotateItems) {
        clones.push(rotateEntity({ ...s, id: nextId('arr') }, config.center, ang))
      } else {
        const cx = s.x ?? 0
        const cy = s.y ?? 0
        const dx0 = cx - config.center.x
        const dy0 = cy - config.center.y
        const nx = config.center.x + dx0 * Math.cos(ang) - dy0 * Math.sin(ang)
        const ny = config.center.y + dx0 * Math.sin(ang) + dy0 * Math.cos(ang)
        clones.push(translateEntity({ ...s, id: nextId('arr') }, nx - cx, ny - cy))
      }
    }
  }
  return { clones, message: `ARRAY Polar ×${count} (${config.fillAngleDeg}°): created ${clones.length} clone(s).` }
}

export { isAngleInArc }
