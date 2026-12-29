// Pick-point closed-loop + island detector & area/centroid/MOI engine (inspired by LibreCAD RS_Hatch)

import { entityBBox, nextId } from './geometry'
import { DEFAULT_MAX_HATCH_PIECES, generateClippedHatchLines, getPatPattern, type CompiledPat } from './patParser'
import { entitySegments, intersectSegSeg } from './snapEngine'
import type { CadEntity, CadLayer, HatchInertia, Vec2 } from './types'

export type HatchStatus =
  | 'HATCH_OK'
  | 'HATCH_INVALID_CONTOUR'
  | 'HATCH_PATTERN_NOT_FOUND'
  | 'HATCH_TOO_SMALL'
  | 'HATCH_TOO_DENSE'

export interface LoopMoments {
  area: number
  signedArea: number
  centroid: Vec2
  inertia: HatchInertia
}

export interface PickHatchResult {
  status: HatchStatus
  message: string
  entity?: CadEntity
  outer?: Vec2[]
  holes?: Vec2[][]
  moments?: LoopMoments
  duplicateLoops?: number
}

// Green's theorem 0th, 1st, and 2nd central moments of area (exact for any simple polygon)
export function computeLoopMoments(pts: Vec2[]): LoopMoments {
  const n = pts.length
  if (n < 3) return { area: 0, signedArea: 0, centroid: { x: 0, y: 0 }, inertia: { ixx: 0, iyy: 0, ixy: 0 } }
  let twiceArea = 0
  let cxAcc = 0
  let cyAcc = 0
  let ixxAcc = 0
  let iyyAcc = 0
  let ixyAcc = 0

  for (let i = 0; i < n; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % n]
    const cross = a.x * b.y - b.x * a.y
    twiceArea += cross
    cxAcc += (a.x + b.x) * cross
    cyAcc += (a.y + b.y) * cross
    ixxAcc += (a.y * a.y + a.y * b.y + b.y * b.y) * cross
    iyyAcc += (a.x * a.x + a.x * b.x + b.x * b.x) * cross
    ixyAcc += (a.x * b.y + 2 * a.x * a.y + 2 * b.x * b.y + b.x * a.y) * cross
  }

  const signedArea = twiceArea * 0.5
  const area = Math.abs(signedArea)
  if (area < 1e-9) return { area: 0, signedArea: 0, centroid: pts[0], inertia: { ixx: 0, iyy: 0, ixy: 0 } }

  const sign = signedArea >= 0 ? 1 : -1
  const cx = cxAcc / (3 * twiceArea)
  const cy = cyAcc / (3 * twiceArea)
  const ixx = (sign * ixxAcc) / 12 - area * cy * cy
  const iyy = (sign * iyyAcc) / 12 - area * cx * cx
  const ixy = (sign * ixyAcc) / 24 - area * cx * cy

  return { area, signedArea, centroid: { x: cx, y: cy }, inertia: { ixx, iyy, ixy } }
}

// Composite properties subtracting contained island holes via Parallel Axis Theorem
export function computeCompositeMoments(outer: Vec2[], holes: Vec2[][] = []): LoopMoments {
  const om = computeLoopMoments(outer)
  if (!holes.length || om.area <= 0) return om
  const holeMs = holes.map((h) => computeLoopMoments(h)).filter((m) => m.area > 0)
  let netArea = om.area
  let sx = om.centroid.x * om.area
  let sy = om.centroid.y * om.area
  for (const hm of holeMs) {
    netArea -= hm.area
    sx -= hm.centroid.x * hm.area
    sy -= hm.centroid.y * hm.area
  }
  if (netArea <= 1e-9) return { area: 0, signedArea: 0, centroid: om.centroid, inertia: { ixx: 0, iyy: 0, ixy: 0 } }
  const cx = sx / netArea
  const cy = sy / netArea
  const shift = (m: LoopMoments): HatchInertia => {
    const dx = m.centroid.x - cx
    const dy = m.centroid.y - cy
    return {
      ixx: m.inertia.ixx + m.area * dy * dy,
      iyy: m.inertia.iyy + m.area * dx * dx,
      ixy: m.inertia.ixy + m.area * dx * dy,
    }
  }
  const base = shift(om)
  let ixx = base.ixx
  let iyy = base.iyy
  let ixy = base.ixy
  for (const hm of holeMs) {
    const hs = shift(hm)
    ixx -= hs.ixx
    iyy -= hs.iyy
    ixy -= hs.ixy
  }
  return { area: netArea, signedArea: netArea, centroid: { x: cx, y: cy }, inertia: { ixx, iyy, ixy } }
}

export function pointInPolygon(pt: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i]
    const pj = poly[j]
    const cross = (pi.y > pt.y) !== (pj.y > pt.y) && pt.x < ((pj.x - pi.x) * (pt.y - pi.y)) / (pj.y - pi.y + 1e-18) + pi.x
    if (cross) inside = !inside
  }
  return inside
}

// Canonical loop signature to catch duplicate loops that would cancel in odd-even fill
function loopCanonicalKey(pts: Vec2[], eps = 1e-3): string {
  const q = (v: number) => Math.round(v / eps)
  const keys = pts.map((p) => `${q(p.x)},${q(p.y)}`)
  keys.sort()
  return keys.join('|')
}

export function dedupeLoops(loops: Vec2[][]): { unique: Vec2[][]; duplicateCount: number } {
  const seen = new Set<string>()
  const unique: Vec2[][] = []
  let duplicateCount = 0
  for (const lp of loops) {
    const key = loopCanonicalKey(lp)
    if (seen.has(key)) {
      duplicateCount++
      continue
    }
    seen.add(key)
    unique.push(lp)
  }
  return { unique, duplicateCount }
}

function closedEntityPolygon(e: CadEntity): Vec2[] | null {
  if (e.type === 'rect') {
    const x = e.x ?? 0
    const y = e.y ?? 0
    const w = e.w ?? 0
    const h = e.h ?? 0
    if (Math.abs(w) < 1e-4 || Math.abs(h) < 1e-4) return null
    const rx = Math.min(x, x + w)
    const ry = Math.min(y, y + h)
    const rw = Math.abs(w)
    const rh = Math.abs(h)
    return [
      { x: rx, y: ry },
      { x: rx + rw, y: ry },
      { x: rx + rw, y: ry + rh },
      { x: rx, y: ry + rh },
    ]
  }
  if ((e.type === 'polyline' || e.type === 'polygon') && e.points && e.points.length >= 3 && (e.closed || e.type === 'polygon')) {
    return e.points.map((p) => ({ x: p.x, y: p.y }))
  }
  if (e.type === 'circle' && (e.r ?? 0) > 1e-4) {
    const cx = e.x ?? 0
    const cy = e.y ?? 0
    const r = e.r ?? 1
    return Array.from({ length: 24 }, (_, i) => {
      const a = (i * Math.PI * 2) / 24
      return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }
    })
  }
  return null
}

function normalizeAngle(a: number): number {
  const tau = Math.PI * 2
  return ((a % tau) + tau) % tau
}

// Planar arrangement face tracer: splits boundary segments at intersections and walks minimal CCW face around pickPt
export function findClosedLoopAtPoint(
  pickPt: Vec2,
  entities: CadEntity[],
  layers: CadLayer[],
  snapTol = 1e-3,
): { outer: Vec2[] | null; holes: Vec2[][]; duplicateLoops: number } {
  const visible = new Set(layers.filter((l) => l.visible && !l.frozen).map((l) => l.id))
  const boundaryEnts = entities.filter(
    (e) => visible.has(e.layerId) && (e.type === 'line' || e.type === 'rect' || e.type === 'polyline' || e.type === 'polygon'),
  )

  const rawSegs: { a: Vec2; b: Vec2 }[] = []
  for (const e of boundaryEnts) {
    for (const s of entitySegments(e)) {
      if (Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) > snapTol) rawSegs.push({ a: s.a, b: s.b })
    }
  }

  // Split every segment at mutual intersections
  const splitSegs: { a: Vec2; b: Vec2 }[] = []
  for (let i = 0; i < rawSegs.length; i++) {
    const s = rawSegs[i]
    const dx = s.b.x - s.a.x
    const dy = s.b.y - s.a.y
    const lenSq = dx * dx + dy * dy
    if (lenSq < 1e-10) continue
    const ts: number[] = [0, 1]
    for (let j = 0; j < rawSegs.length; j++) {
      if (i === j) continue
      const hit = intersectSegSeg(s.a, s.b, rawSegs[j].a, rawSegs[j].b)
      if (!hit) continue
      const t = ((hit.x - s.a.x) * dx + (hit.y - s.a.y) * dy) / lenSq
      if (t > 1e-4 && t < 1 - 1e-4) ts.push(t)
    }
    ts.sort((x, y) => x - y)
    for (let k = 0; k < ts.length - 1; k++) {
      if (ts[k + 1] - ts[k] < 1e-4) continue
      splitSegs.push({
        a: { x: s.a.x + dx * ts[k], y: s.a.y + dy * ts[k] },
        b: { x: s.a.x + dx * ts[k + 1], y: s.a.y + dy * ts[k + 1] },
      })
    }
  }

  // Quantize vertices to graph node IDs
  const vertKey = (p: Vec2) => `${Math.round(p.x / snapTol)},${Math.round(p.y / snapTol)}`
  const vertMap = new Map<string, number>()
  const verts: Vec2[] = []
  const getVid = (p: Vec2): number => {
    const k = vertKey(p)
    const hit = vertMap.get(k)
    if (hit !== undefined) return hit
    const id = verts.length
    verts.push(p)
    vertMap.set(k, id)
    return id
  }

  const adj = new Map<number, number[]>()
  const edgeSet = new Set<string>()
  const addEdge = (u: number, v: number) => {
    if (u === v) return
    const key = `${u}->${v}`
    if (edgeSet.has(key)) return
    edgeSet.add(key)
    const list = adj.get(u) ?? []
    list.push(v)
    adj.set(u, list)
  }

  for (const s of splitSegs) {
    const u = getVid(s.a)
    const v = getVid(s.b)
    addEdge(u, v)
    addEdge(v, u)
  }

  // Walk directed half-edges choosing minimum CCW turn to isolate minimal enclosed faces
  const visited = new Set<string>()
  const faces: Vec2[][] = []
  for (const [u, nbrs] of adj.entries()) {
    for (const v of nbrs) {
      const startKey = `${u}->${v}`
      if (visited.has(startKey)) continue
      const loop: Vec2[] = []
      let curU = u
      let curV = v
      let guard = 0
      let closed = false
      while (guard++ < 400) {
        const ek = `${curU}->${curV}`
        if (visited.has(ek)) break
        visited.add(ek)
        loop.push(verts[curU])
        const nextList = adj.get(curV)
        if (!nextList || !nextList.length) break
        const revAng = Math.atan2(verts[curU].y - verts[curV].y, verts[curU].x - verts[curV].x)
        let bestW = -1
        let bestTurn = Infinity
        for (const w of nextList) {
          if (w === curU && nextList.length > 1) continue
          const outAng = Math.atan2(verts[w].y - verts[curV].y, verts[w].x - verts[curV].x)
          const turn = normalizeAngle(revAng - outAng)
          const adjusted = turn < 1e-6 ? Math.PI * 2 : turn
          if (adjusted < bestTurn) {
            bestTurn = adjusted
            bestW = w
          }
        }
        if (bestW === -1) break
        curU = curV
        curV = bestW
        if (curU === u && curV === v) { closed = true; break }
      }
      if (closed && loop.length >= 3) {
        const m = computeLoopMoments(loop)
        // Positive signed area = interior bounded CCW face
        if (m.signedArea > 1e-4) faces.push(loop)
      }
    }
  }

  // Also include closed circle entities as standalone candidate outer loops
  for (const e of entities) {
    if (e.type === 'circle' && visible.has(e.layerId)) {
      const poly = closedEntityPolygon(e)
      if (poly) faces.push(poly)
    }
  }

  const { unique: uniqueFaces, duplicateCount } = dedupeLoops(faces)
  let bestOuter: Vec2[] | null = null
  let bestArea = Infinity
  for (const f of uniqueFaces) {
    if (!pointInPolygon(pickPt, f)) continue
    const a = computeLoopMoments(f).area
    if (a < bestArea) {
      bestArea = a
      bestOuter = f
    }
  }

  if (!bestOuter) return { outer: null, holes: [], duplicateLoops: duplicateCount }

  // Find inner island loops strictly inside outer loop and NOT containing pickPt
  const rawIslands: Vec2[][] = []
  for (const e of entities) {
    if (!visible.has(e.layerId)) continue
    const poly = closedEntityPolygon(e)
    if (!poly) continue
    if (loopCanonicalKey(poly) === loopCanonicalKey(bestOuter)) continue
    const m = computeLoopMoments(poly)
    if (m.area <= 1e-4 || m.area >= bestArea * 0.995) continue
    if (pointInPolygon(pickPt, poly)) continue
    if (poly.every((p) => pointInPolygon(p, bestOuter!))) {
      rawIslands.push(poly)
    }
  }
  const { unique: holes, duplicateCount: dupIslands } = dedupeLoops(rawIslands)
  return { outer: bestOuter, holes, duplicateLoops: duplicateCount + dupIslands }
}

// Convert Vec2 loop array into SVG path string (supports even-odd islands)
export function buildHatchSvgPath(outer: Vec2[], holes: Vec2[][] = []): string {
  const ring = (pts: Vec2[]) => pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(4)} ${p.y.toFixed(4)}`).join(' ') + ' Z'
  return [ring(outer), ...holes.map(ring)].join(' ')
}

export function createHatchAtPoint(
  pickPt: Vec2,
  entities: CadEntity[],
  layers: CadLayer[],
  opts: {
    pattern: CadEntity['hatchPattern']
    scale?: number
    angleDeg?: number
    color?: string
    color2?: string
    layerId?: string
    customPatLib?: Record<string, CompiledPat>
  },
): PickHatchResult {
  const { outer, holes, duplicateLoops } = findClosedLoopAtPoint(pickPt, entities, layers)
  if (!outer) {
    return { status: 'HATCH_INVALID_CONTOUR', message: 'HATCH: no closed boundary found around clicked point.' }
  }
  const moments = computeCompositeMoments(outer, holes)
  if (moments.area < 0.01) {
    return { status: 'HATCH_TOO_SMALL', message: 'HATCH: detected boundary area is too small.' }
  }
  const pattern = opts.pattern ?? 'ansi31'
  const sc = Math.max(0.15, opts.scale ?? 1.0)
  const ang = opts.angleDeg ?? 0
  let hatchLines: { x1: number; y1: number; x2: number; y2: number }[] | undefined

  if (pattern !== 'solid' && pattern !== 'gradient') {
    const compiled = getPatPattern(pattern, opts.customPatLib)
    if (compiled) {
      const clipped = generateClippedHatchLines([outer, ...holes], compiled.lines, sc, ang, DEFAULT_MAX_HATCH_PIECES)
      if (!clipped.ok) {
        return { status: 'HATCH_TOO_DENSE', message: 'HATCH: pattern scale too dense (increase scale to avoid freeze).' }
      }
      hatchLines = clipped.segments
    }
  }

  const bbox = entityBBox({
    id: 'tmp', type: 'hatch', layerId: 'hatch', color: 'ByLayer', linetype: 'ByLayer', lineweight: 0, transparency: 0, material: 'ByLayer', thickness: 0, points: outer,
  })
  const ent: CadEntity = {
    id: nextId('h'),
    type: 'hatch',
    layerId: opts.layerId ?? 'hatch',
    color: opts.color ?? '#94a3b8',
    linetype: 'ByLayer',
    lineweight: 0,
    transparency: 0,
    material: 'ByLayer',
    thickness: 0,
    points: outer,
    holes: holes.length ? holes : undefined,
    closed: true,
    hatchPattern: pattern,
    hatchScale: sc,
    hatchAngle: ang,
    hatchColor: opts.color,
    hatchColor2: opts.color2,
    hatchLines,
    hatchArea: moments.area,
    hatchCentroid: moments.centroid,
    hatchInertia: moments.inertia,
    x: bbox.minX,
    y: bbox.minY,
    w: bbox.maxX - bbox.minX,
    h: bbox.maxY - bbox.minY,
    label: `Hatch ${pattern.toUpperCase()} (${moments.area.toFixed(2)})`,
  }
  const islandNote = holes.length ? `, ${holes.length} island(s)` : ''
  return {
    status: 'HATCH_OK',
    outer,
    holes,
    moments,
    duplicateLoops,
    entity: ent,
    message: `HATCH (${pattern.toUpperCase()}): area=${moments.area.toFixed(2)}${islandNote}, centroid=(${moments.centroid.x.toFixed(2)}, ${moments.centroid.y.toFixed(2)}), Ixx=${moments.inertia.ixx.toFixed(2)}, Iyy=${moments.inertia.iyy.toFixed(2)}.`,
  }
}
