// BricsCAD-style CopyGuided: extracts local guide wall/line, auto-aligns copy rotation, and auto-breaks destination wall

import { dist, entityBBox, nextId, rotateEntity, translateEntity } from './geometry'
import { entitySegments } from './snapEngine'
import type { CadSpatialIndex } from './spatialIndex'
import type { CadEntity, Vec2 } from './types'

export interface GuideLine {
  entityId: string
  a: Vec2
  b: Vec2
  angle: number
  isLineEntity: boolean
}

export interface GuidedPlacement {
  targetPoint: Vec2
  deltaAngle: number
  guide: GuideLine | null
  projectedT: number
  sourceCenter: Vec2
  copies: CadEntity[]
  breakWidth: number
}

function closestPointOnSeg(p: Vec2, a: Vec2, b: Vec2): { pt: Vec2; dist: number; t: number } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq < 1e-10) return { pt: a, dist: dist(p, a), t: 0 }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
  const pt = { x: a.x + t * dx, y: a.y + t * dy }
  return { pt, dist: dist(p, pt), t }
}

export function selectionCentroid(sources: CadEntity[]): { center: Vec2; span: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const e of sources) {
    const b = entityBBox(e)
    if (b.minX < minX) minX = b.minX
    if (b.minY < minY) minY = b.minY
    if (b.maxX > maxX) maxX = b.maxX
    if (b.maxY > maxY) maxY = b.maxY
  }
  if (!Number.isFinite(minX)) return { center: { x: 0, y: 0 }, span: 1.0 }
  return {
    center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
    span: Math.max(0.6, Math.min(8, Math.max(maxX - minX, maxY - minY))),
  }
}

export function extractGuideForSources(
  sources: CadEntity[],
  allEntities: CadEntity[],
  searchRadius = 3.5,
): { guide: GuideLine | null; sourceAngle: number } {
  const sourceIds = new Set(sources.map((s) => s.id))
  const { center } = selectionCentroid(sources)
  let bestD = searchRadius
  let best: GuideLine | null = null

  for (const e of allEntities) {
    if (sourceIds.has(e.id)) continue
    if (e.type !== 'line' && e.type !== 'rect' && e.type !== 'polyline') continue
    for (const seg of entitySegments(e)) {
      const cp = closestPointOnSeg(center, seg.a, seg.b)
      if (cp.dist < bestD) {
        bestD = cp.dist
        best = {
          entityId: e.id,
          a: seg.a,
          b: seg.b,
          angle: Math.atan2(seg.b.y - seg.a.y, seg.b.x - seg.a.x),
          isLineEntity: e.type === 'line',
        }
      }
    }
  }
  return { guide: best, sourceAngle: best?.angle ?? (sources[0]?.rotation ?? 0) }
}

export function computeGuidedPlacement(
  sources: CadEntity[],
  sourceAngle: number,
  cursor: Vec2,
  allEntities: CadEntity[],
  snapRadius = 2.8,
  index?: CadSpatialIndex | null,
): GuidedPlacement {
  const sourceIds = new Set(sources.map((s) => s.id))
  const { center: sourceCenter, span } = selectionCentroid(sources)

  const candIds = index ? index.searchRadius(cursor, snapRadius) : null
  let bestD = snapRadius
  let bestGuide: GuideLine | null = null
  let bestPt = cursor
  let bestT = 0.5

  for (const e of allEntities) {
    if (sourceIds.has(e.id)) continue
    if (candIds && !candIds.has(e.id)) continue
    if (e.type !== 'line' && e.type !== 'rect' && e.type !== 'polyline') continue
    for (const seg of entitySegments(e)) {
      const cp = closestPointOnSeg(cursor, seg.a, seg.b)
      if (cp.dist < bestD) {
        bestD = cp.dist
        bestPt = cp.pt
        bestT = cp.t
        bestGuide = {
          entityId: e.id,
          a: seg.a,
          b: seg.b,
          angle: Math.atan2(seg.b.y - seg.a.y, seg.b.x - seg.a.x),
          isLineEntity: e.type === 'line',
        }
      }
    }
  }

  let deltaAngle = 0
  if (bestGuide) {
    deltaAngle = bestGuide.angle - sourceAngle
    while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2
    while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2
  }

  const copies = sources.map((s) => {
    const cloned: CadEntity = { ...s, id: nextId('cg') }
    const rot = Math.abs(deltaAngle) > 1e-4 ? rotateEntity(cloned, sourceCenter, deltaAngle) : cloned
    return translateEntity(rot, bestPt.x - sourceCenter.x, bestPt.y - sourceCenter.y)
  })

  return {
    targetPoint: bestPt,
    deltaAngle,
    guide: bestGuide,
    projectedT: bestT,
    sourceCenter,
    copies,
    breakWidth: span,
  }
}

// Automatically heal/split a destination wall line around the placed opening width
export function applyGuidedCopyWithBreak(
  entities: CadEntity[],
  placement: GuidedPlacement,
  lockedLayerIds: Set<string>,
  autoBreak = true,
): { nextEntities: CadEntity[]; brokeWall: boolean; message: string } {
  let next = [...entities]
  let brokeWall = false
  if (autoBreak && placement.guide?.isLineEntity) {
    const wall = entities.find((e) => e.id === placement.guide!.entityId)
    if (wall && !lockedLayerIds.has(wall.layerId) && wall.type === 'line') {
      const a = { x: wall.x ?? 0, y: wall.y ?? 0 }
      const b = { x: wall.x2 ?? a.x, y: wall.y2 ?? a.y }
      const len = dist(a, b)
      const half = placement.breakWidth * 0.5
      if (len > placement.breakWidth + 0.4) {
        const sCenter = placement.projectedT * len
        const s0 = Math.max(0, sCenter - half)
        const s1 = Math.min(len, sCenter + half)
        const ux = (b.x - a.x) / len
        const uy = (b.y - a.y) / len
        const segs: CadEntity[] = []
        if (s0 > 0.15) segs.push({ ...wall, id: nextId('w'), x: a.x, y: a.y, x2: a.x + ux * s0, y2: a.y + uy * s0 })
        if (len - s1 > 0.15) segs.push({ ...wall, id: nextId('w'), x: a.x + ux * s1, y: a.y + uy * s1, x2: b.x, y2: b.y })
        if (segs.length) {
          next = [...next.filter((e) => e.id !== wall.id), ...segs]
          brokeWall = true
        }
      }
    }
  }
  next.push(...placement.copies)
  const deg = ((placement.deltaAngle * 180) / Math.PI).toFixed(0)
  return {
    nextEntities: next,
    brokeWall,
    message: placement.guide
      ? `COPYGUIDED: placed ${placement.copies.length} aligned (${deg}°)${brokeWall ? ' + wall auto-broken' : ''}.`
      : `COPYGUIDED: placed ${placement.copies.length} copy (free).`,
  }
}
