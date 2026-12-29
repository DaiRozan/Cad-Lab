// BricsCAD-style BLOCKIFY: detects congruent loose geometry clusters & collapses into reusable blocks

import { dist, entityBBox, nextId } from './geometry'
import type { CadEntity, CustomBlockRecord, CustomBlockShape, Vec2 } from './types'

export interface BlockifyResult {
  entities: CadEntity[]
  newBlocks: Record<string, CustomBlockRecord>
  blocksCreated: number
  instancesReplaced: number
  entitiesBefore: number
  entitiesAfter: number
  summary: string
}

const CLUSTER_GAP = 0.35
const SIG_EPS = 0.05
const VERT_MATCH_TOL = 0.08

function isClusterable(e: CadEntity, lockedIds: Set<string>): boolean {
  if (lockedIds.has(e.layerId)) return false
  return e.type === 'line' || e.type === 'rect' || e.type === 'circle' || e.type === 'arc'
}

function bboxClose(a: ReturnType<typeof entityBBox>, b: ReturnType<typeof entityBBox>, gap: number): boolean {
  return a.minX - gap <= b.maxX && a.maxX + gap >= b.minX && a.minY - gap <= b.maxY && a.maxY + gap >= b.minY
}

function clusterEntities(candidates: CadEntity[], gap = CLUSTER_GAP): CadEntity[][] {
  const n = candidates.length
  const parent = Array.from({ length: n }, (_, i) => i)
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])))
  const union = (a: number, b: number) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent[ra] = rb
  }
  const boxes = candidates.map((e) => entityBBox(e))
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (bboxClose(boxes[i], boxes[j], gap)) union(i, j)
    }
  }
  const groups = new Map<number, CadEntity[]>()
  for (let i = 0; i < n; i++) {
    const r = find(i)
    const arr = groups.get(r) ?? []
    arr.push(candidates[i])
    groups.set(r, arr)
  }
  return Array.from(groups.values())
}

function clusterCentroidAndSamples(ents: CadEntity[]): { centroid: Vec2; samples: Vec2[]; w: number; h: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  const samples: Vec2[] = []
  for (const e of ents) {
    const b = entityBBox(e)
    if (b.minX < minX) minX = b.minX
    if (b.minY < minY) minY = b.minY
    if (b.maxX > maxX) maxX = b.maxX
    if (b.maxY > maxY) maxY = b.maxY
    if (e.type === 'line') {
      samples.push({ x: e.x ?? 0, y: e.y ?? 0 }, { x: e.x2 ?? 0, y: e.y2 ?? 0 })
    } else if (e.type === 'rect') {
      const x = e.x ?? 0, y = e.y ?? 0, w = e.w ?? 0, h = e.h ?? 0
      samples.push({ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h })
    } else if (e.type === 'circle' || e.type === 'arc') {
      samples.push({ x: e.x ?? 0, y: e.y ?? 0 })
    }
  }
  return {
    centroid: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
    samples,
    w: Math.max(0.1, maxX - minX),
    h: Math.max(0.1, maxY - minY),
  }
}

// Translation- and rotation-invariant canonical signature of a cluster
function clusterSignature(ents: CadEntity[]): string {
  const counts: Record<string, number> = {}
  const dims: number[] = []
  for (const e of ents) {
    counts[e.type] = (counts[e.type] ?? 0) + 1
    if (e.type === 'line') dims.push(Math.hypot((e.x2 ?? 0) - (e.x ?? 0), (e.y2 ?? 0) - (e.y ?? 0)))
    else if (e.type === 'rect') {
      const a = Math.abs(e.w ?? 0)
      const b = Math.abs(e.h ?? 0)
      dims.push(Math.min(a, b), Math.max(a, b))
    } else if (e.type === 'circle' || e.type === 'arc') dims.push(Math.abs(e.r ?? 0))
  }
  const { centroid, samples } = clusterCentroidAndSamples(ents)
  const radii = samples.map((p) => dist(p, centroid)).sort((x, y) => x - y)
  dims.sort((x, y) => x - y)
  const q = (v: number) => Math.round(v / SIG_EPS)
  const countKey = Object.entries(counts).sort().map(([k, v]) => `${k}:${v}`).join(',')
  return `${countKey}|D:${dims.map(q).join(',')}|R:${radii.map(q).join(',')}`
}

function principalAngle(ents: CadEntity[], centroid: Vec2): number {
  let bestD = -1
  let ang = 0
  for (const e of ents) {
    if (e.type === 'line') {
      const d = Math.hypot((e.x2 ?? 0) - (e.x ?? 0), (e.y2 ?? 0) - (e.y ?? 0))
      if (d > bestD) { bestD = d; ang = Math.atan2((e.y2 ?? 0) - (e.y ?? 0), (e.x2 ?? 0) - (e.x ?? 0)) }
    } else if (e.type === 'rect') {
      const rx = (e.x ?? 0) + (e.w ?? 0) / 2
      const ry = (e.y ?? 0) + (e.h ?? 0) / 2
      const d = Math.hypot(rx - centroid.x, ry - centroid.y)
      if (d > bestD) { bestD = d; ang = Math.atan2(ry - centroid.y, rx - centroid.x) }
    }
  }
  return ang
}

function rotateLocal(p: Vec2, origin: Vec2, ang: number): Vec2 {
  const cos = Math.cos(ang)
  const sin = Math.sin(ang)
  const dx = p.x - origin.x
  const dy = p.y - origin.y
  return { x: dx * cos - dy * sin, y: dx * sin + dy * cos }
}

function verifyRigidMatch(tplSamples: Vec2[], tplC: Vec2, candSamples: Vec2[], candC: Vec2, deltaAng: number): boolean {
  if (tplSamples.length !== candSamples.length) return false
  const rotated = tplSamples.map((p) => {
    const r = rotateLocal(p, tplC, deltaAng)
    return { x: r.x + candC.x, y: r.y + candC.y }
  })
  const used = new Set<number>()
  for (const rp of rotated) {
    let matched = false
    for (let j = 0; j < candSamples.length; j++) {
      if (used.has(j)) continue
      if (dist(rp, candSamples[j]) <= VERT_MATCH_TOL) {
        used.add(j)
        matched = true
        break
      }
    }
    if (!matched) return false
  }
  return true
}

function buildBlockRecord(name: string, ents: CadEntity[], centroid: Vec2, w: number, h: number): CustomBlockRecord {
  const shapes: CustomBlockShape[] = []
  for (const e of ents) {
    if (e.type === 'line') {
      shapes.push({
        kind: 'line',
        x1: (e.x ?? 0) - centroid.x,
        y1: (e.y ?? 0) - centroid.y,
        x2: (e.x2 ?? 0) - centroid.x,
        y2: (e.y2 ?? 0) - centroid.y,
      })
    } else if (e.type === 'rect') {
      shapes.push({
        kind: 'rect',
        x: (e.x ?? 0) - centroid.x,
        y: (e.y ?? 0) - centroid.y,
        w: e.w ?? 0,
        h: e.h ?? 0,
      })
    } else if (e.type === 'circle') {
      shapes.push({
        kind: 'circle',
        cx: (e.x ?? 0) - centroid.x,
        cy: (e.y ?? 0) - centroid.y,
        r: e.r ?? 0.5,
      })
    } else if (e.type === 'arc') {
      shapes.push({
        kind: 'arc',
        cx: (e.x ?? 0) - centroid.x,
        cy: (e.y ?? 0) - centroid.y,
        r: e.r ?? 0.5,
        startDeg: ((e.startAngle ?? 0) * 180) / Math.PI,
        endDeg: ((e.endAngle ?? Math.PI / 2) * 180) / Math.PI,
      })
    }
  }
  return {
    name,
    category: 'Blockify',
    defaultLayer: ents[0]?.layerId ?? '0',
    defaultColor: ents[0]?.color ?? '#e2e8f0',
    w,
    h,
    shapes,
  }
}

export function runBlockify(
  entities: CadEntity[],
  lockedLayerIds: Set<string>,
  existingBlockCount = 0,
  minEntitiesPerCluster = 2,
): BlockifyResult {
  const clusterable = entities.filter((e) => isClusterable(e, lockedLayerIds))
  const clusters = clusterEntities(clusterable).filter((c) => c.length >= minEntitiesPerCluster)

  const buckets = new Map<string, CadEntity[][]>()
  for (const c of clusters) {
    const sig = clusterSignature(c)
    const list = buckets.get(sig) ?? []
    list.push(c)
    buckets.set(sig, list)
  }

  const newBlocks: Record<string, CustomBlockRecord> = {}
  const removeIds = new Set<string>()
  const inserts: CadEntity[] = []
  let seq = existingBlockCount + 1
  let blocksCreated = 0
  let instancesReplaced = 0

  for (const group of buckets.values()) {
    if (group.length < 2) continue
    const tpl = group[0]
    const tplInfo = clusterCentroidAndSamples(tpl)
    const tplAng = principalAngle(tpl, tplInfo.centroid)
    const matched: { ents: CadEntity[]; centroid: Vec2; rot: number }[] = [{ ents: tpl, centroid: tplInfo.centroid, rot: 0 }]

    for (let i = 1; i < group.length; i++) {
      const cand = group[i]
      const cInfo = clusterCentroidAndSamples(cand)
      const cAng = principalAngle(cand, cInfo.centroid)
      const d1 = cAng - tplAng
      const d2 = d1 + Math.PI
      if (verifyRigidMatch(tplInfo.samples, tplInfo.centroid, cInfo.samples, cInfo.centroid, d1)) {
        matched.push({ ents: cand, centroid: cInfo.centroid, rot: d1 })
      } else if (verifyRigidMatch(tplInfo.samples, tplInfo.centroid, cInfo.samples, cInfo.centroid, d2)) {
        matched.push({ ents: cand, centroid: cInfo.centroid, rot: d2 })
      } else if (verifyRigidMatch(tplInfo.samples, tplInfo.centroid, cInfo.samples, cInfo.centroid, 0)) {
        matched.push({ ents: cand, centroid: cInfo.centroid, rot: 0 })
      }
    }

    if (matched.length < 2) continue
    const name = `BFY_BLK_${seq++}`
    newBlocks[name] = buildBlockRecord(name, tpl, tplInfo.centroid, tplInfo.w, tplInfo.h)
    blocksCreated++

    for (const m of matched) {
      for (const e of m.ents) removeIds.add(e.id)
      inserts.push({
        id: nextId('bfy'),
        type: 'block',
        layerId: tpl[0]?.layerId ?? '0',
        color: tpl[0]?.color ?? 'ByLayer',
        linetype: 'ByLayer',
        lineweight: 0,
        transparency: 0,
        material: 'ByLayer',
        thickness: tpl[0]?.thickness ?? 0,
        blockName: name,
        x: m.centroid.x,
        y: m.centroid.y,
        rotation: m.rot,
        scale: 1,
        label: name,
      })
      instancesReplaced++
    }
  }

  if (!blocksCreated) {
    return {
      entities,
      newBlocks: {},
      blocksCreated: 0,
      instancesReplaced: 0,
      entitiesBefore: entities.length,
      entitiesAfter: entities.length,
      summary: 'BLOCKIFY: no repeated multi-entity patterns found.',
    }
  }

  const nextEntities = [...entities.filter((e) => !removeIds.has(e.id)), ...inserts]
  const pct = entities.length ? Math.round(((entities.length - nextEntities.length) / entities.length) * 100) : 0
  return {
    entities: nextEntities,
    newBlocks,
    blocksCreated,
    instancesReplaced,
    entitiesBefore: entities.length,
    entitiesAfter: nextEntities.length,
    summary: `BLOCKIFY: ${removeIds.size} entities → ${blocksCreated} block(s) + ${instancesReplaced} insert(s) (-${pct}% entities).`,
  }
}
