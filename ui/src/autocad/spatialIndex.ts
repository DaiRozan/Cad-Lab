// 2D R-Tree spatial index with multi-box (entityId, segIndex) entries (inspired by QCAD RSpatialIndexNavel)

import { entityBBox, type BBox } from './geometry'
import type { CadEntity, Vec2 } from './types'

export interface SpatialItem {
  minX: number
  minY: number
  maxX: number
  maxY: number
  entityId: string
  segIndex: number
}

interface RTreeNode {
  minX: number
  minY: number
  maxX: number
  maxY: number
  height: number
  leaf: boolean
  children: (RTreeNode | SpatialItem)[]
}

export interface SpatialIndexStats {
  entities: number
  boxes: number
  height: number
  queries: number
  lastCandidates: number
}

const MAX_ENTRIES = 9
const MIN_ENTRIES = 4

function calcNodeBBox(node: RTreeNode): void {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const c of node.children) {
    if (c.minX < minX) minX = c.minX
    if (c.minY < minY) minY = c.minY
    if (c.maxX > maxX) maxX = c.maxX
    if (c.maxY > maxY) maxY = c.maxY
  }
  node.minX = minX
  node.minY = minY
  node.maxX = maxX
  node.maxY = maxY
}

function createNode(children: (RTreeNode | SpatialItem)[], height: number, leaf: boolean): RTreeNode {
  const n: RTreeNode = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, height, leaf, children }
  if (children.length) calcNodeBBox(n)
  return n
}

function bboxArea(a: { minX: number; minY: number; maxX: number; maxY: number }): number {
  return Math.max(0, a.maxX - a.minX) * Math.max(0, a.maxY - a.minY)
}

function enlargedArea(
  a: { minX: number; minY: number; maxX: number; maxY: number },
  b: { minX: number; minY: number; maxX: number; maxY: number },
): number {
  return (Math.max(a.maxX, b.maxX) - Math.min(a.minX, b.minX)) * (Math.max(a.maxY, b.maxY) - Math.min(a.minY, b.minY))
}

function intersects(
  a: { minX: number; minY: number; maxX: number; maxY: number },
  b: { minX: number; minY: number; maxX: number; maxY: number },
): boolean {
  return b.minX <= a.maxX && b.minY <= a.maxY && b.maxX >= a.minX && b.maxY >= a.minY
}

function contains(
  outer: { minX: number; minY: number; maxX: number; maxY: number },
  inner: { minX: number; minY: number; maxX: number; maxY: number },
): boolean {
  return outer.minX <= inner.minX && outer.minY <= inner.minY && inner.maxX <= outer.maxX && inner.maxY <= outer.maxY
}

// Extract tight multi-box items so long diagonals and polylines avoid inflated bboxes
export function extractSpatialItems(e: CadEntity): SpatialItem[] {
  if ((e.type === 'polyline' || e.type === 'spline' || e.type === 'polygon' || e.type === 'hatch') && e.points && e.points.length >= 2) {
    const items: SpatialItem[] = []
    const n = e.points.length
    const count = e.closed ? n : n - 1
    for (let i = 0; i < count; i++) {
      const p1 = e.points[i]
      const p2 = e.points[(i + 1) % n]
      items.push({
        minX: Math.min(p1.x, p2.x),
        minY: Math.min(p1.y, p2.y),
        maxX: Math.max(p1.x, p2.x),
        maxY: Math.max(p1.y, p2.y),
        entityId: e.id,
        segIndex: i,
      })
    }
    return items
  }
  if (e.type === 'line') {
    const x1 = e.x ?? 0
    const y1 = e.y ?? 0
    const x2 = e.x2 ?? x1
    const y2 = e.y2 ?? y1
    const dx = Math.abs(x2 - x1)
    const dy = Math.abs(y2 - y1)
    // Split long diagonal lines into 4 sub-boxes to curb false positives
    if (dx > 1.5 && dy > 1.5) {
      const items: SpatialItem[] = []
      const parts = 4
      for (let i = 0; i < parts; i++) {
        const t0 = i / parts
        const t1 = (i + 1) / parts
        const ax = x1 + (x2 - x1) * t0
        const ay = y1 + (y2 - y1) * t0
        const bx = x1 + (x2 - x1) * t1
        const by = y1 + (y2 - y1) * t1
        items.push({
          minX: Math.min(ax, bx),
          minY: Math.min(ay, by),
          maxX: Math.max(ax, bx),
          maxY: Math.max(ay, by),
          entityId: e.id,
          segIndex: i,
        })
      }
      return items
    }
    return [{ minX: Math.min(x1, x2), minY: Math.min(y1, y2), maxX: Math.max(x1, x2), maxY: Math.max(y1, y2), entityId: e.id, segIndex: 0 }]
  }
  if (e.type === 'dimension') {
    const b = entityBBox(e)
    const off = Math.abs(e.dimOffset ?? 1.6)
    return [{ minX: b.minX - off, minY: b.minY - off, maxX: b.maxX + off, maxY: b.maxY + off, entityId: e.id, segIndex: 0 }]
  }
  const b = entityBBox(e)
  return [{ minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY, entityId: e.id, segIndex: 0 }]
}

export class CadSpatialIndex {
  private root: RTreeNode = createNode([], 1, true)
  private byEntity = new Map<string, SpatialItem[]>()
  private totalBoxes = 0
  private queries = 0
  private lastCandidates = 0

  clear(): void {
    this.root = createNode([], 1, true)
    this.byEntity.clear()
    this.totalBoxes = 0
  }

  // O(N log N) STR (Sort-Tile-Recursive) bulk packing for fast file load / rebuild
  bulkLoad(entities: CadEntity[]): void {
    this.clear()
    const items: SpatialItem[] = []
    for (const e of entities) {
      const boxes = extractSpatialItems(e)
      if (!boxes.length) continue
      this.byEntity.set(e.id, boxes)
      for (const b of boxes) items.push(b)
    }
    this.totalBoxes = items.length
    if (!items.length) {
      this.root = createNode([], 1, true)
      return
    }
    this.root = this.buildSTR(items, 0, items.length - 1, 0)
  }

  private buildSTR(items: SpatialItem[], left: number, right: number, height: number): RTreeNode {
    const n = right - left + 1
    let m = MAX_ENTRIES
    if (n <= m) {
      return createNode(items.slice(left, right + 1), 1, true)
    }
    const targetHeight = height === 0 ? Math.ceil(Math.log(n) / Math.log(m)) : height
    m = Math.ceil(n / Math.pow(m, targetHeight - 1))
    const n2 = Math.ceil(n / m)
    const n1 = n2 * Math.ceil(Math.sqrt(m))

    const slice = items.slice(left, right + 1)
    slice.sort((a, b) => a.minX - b.minX)
    for (let k = 0; k < slice.length; k++) items[left + k] = slice[k]

    const children: RTreeNode[] = []
    for (let i = left; i <= right; i += n1) {
      const right2 = Math.min(i + n1 - 1, right)
      const sub = items.slice(i, right2 + 1)
      sub.sort((a, b) => a.minY - b.minY)
      for (let k = 0; k < sub.length; k++) items[i + k] = sub[k]
      for (let j = i; j <= right2; j += n2) {
        const right3 = Math.min(j + n2 - 1, right2)
        children.push(this.buildSTR(items, j, right3, targetHeight - 1))
      }
    }
    return createNode(children, targetHeight, false)
  }

  insertEntity(e: CadEntity): void {
    this.removeEntity(e.id)
    const boxes = extractSpatialItems(e)
    if (!boxes.length) return
    this.byEntity.set(e.id, boxes)
    for (const item of boxes) {
      this.insertItem(item)
      this.totalBoxes++
    }
  }

  removeEntity(entityId: string): boolean {
    const boxes = this.byEntity.get(entityId)
    if (!boxes) return false
    for (const item of boxes) {
      if (this.removeItem(this.root, item)) this.totalBoxes--
    }
    this.byEntity.delete(entityId)
    if (!this.root.leaf && this.root.children.length === 1) {
      this.root = this.root.children[0] as RTreeNode
    } else if (this.root.children.length === 0) {
      this.root = createNode([], 1, true)
    }
    return true
  }

  // Incremental diff sync: keeps unchanged entities untouched in the R-Tree
  syncEntities(nextEntities: CadEntity[]): void {
    const nextIds = new Set<string>()
    for (const e of nextEntities) nextIds.add(e.id)
    for (const existingId of Array.from(this.byEntity.keys())) {
      if (!nextIds.has(existingId)) this.removeEntity(existingId)
    }
    for (const e of nextEntities) {
      if (!this.byEntity.has(e.id)) this.insertEntity(e)
    }
  }

  applyChanged(removedIds: string[], upserted: CadEntity[]): void {
    for (const id of removedIds) this.removeEntity(id)
    for (const e of upserted) this.insertEntity(e)
  }

  private insertItem(item: SpatialItem): void {
    const path: RTreeNode[] = []
    let node = this.root
    while (!node.leaf) {
      path.push(node)
      let bestChild = node.children[0] as RTreeNode
      let minEnlarge = Infinity
      let minArea = Infinity
      for (const c of node.children as RTreeNode[]) {
        const area = bboxArea(c)
        const enlarge = enlargedArea(c, item) - area
        if (enlarge < minEnlarge || (enlarge === minEnlarge && area < minArea)) {
          minEnlarge = enlarge
          minArea = area
          bestChild = c
        }
      }
      node = bestChild
    }
    node.children.push(item)
    calcNodeBBox(node)

    let current: RTreeNode | null = node
    while (current && current.children.length > MAX_ENTRIES) {
      const sibling = this.splitNode(current)
      const parent = path.pop() ?? null
      if (parent) {
        parent.children.push(sibling)
        calcNodeBBox(parent)
        current = parent
      } else {
        this.root = createNode([current, sibling], current.height + 1, false)
        current = null
      }
    }
    for (let i = path.length - 1; i >= 0; i--) {
      calcNodeBBox(path[i])
    }
  }

  // Quadratic-cost split minimizing overlap/enlarged area
  private splitNode(node: RTreeNode): RTreeNode {
    const items = node.children
    let seedA = 0
    let seedB = 1
    let worstWaste = -Infinity
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const waste = enlargedArea(items[i], items[j]) - bboxArea(items[i]) - bboxArea(items[j])
        if (waste > worstWaste) {
          worstWaste = waste
          seedA = i
          seedB = j
        }
      }
    }
    const groupA = [items[seedA]]
    const groupB = [items[seedB]]
    const boxA = createNode(groupA, node.height, node.leaf)
    const boxB = createNode(groupB, node.height, node.leaf)

    for (let i = 0; i < items.length; i++) {
      if (i === seedA || i === seedB) continue
      const remaining = items.length - i
      const it = items[i]
      if (groupA.length + remaining <= MIN_ENTRIES) {
        groupA.push(it)
        calcNodeBBox(boxA)
      } else if (groupB.length + remaining <= MIN_ENTRIES) {
        groupB.push(it)
        calcNodeBBox(boxB)
      } else {
        const dA = enlargedArea(boxA, it) - bboxArea(boxA)
        const dB = enlargedArea(boxB, it) - bboxArea(boxB)
        if (dA < dB || (dA === dB && bboxArea(boxA) <= bboxArea(boxB))) {
          groupA.push(it)
          calcNodeBBox(boxA)
        } else {
          groupB.push(it)
          calcNodeBBox(boxB)
        }
      }
    }
    node.children = boxA.children
    calcNodeBBox(node)
    return boxB
  }

  private removeItem(node: RTreeNode, item: SpatialItem): boolean {
    if (node.leaf) {
      const idx = node.children.indexOf(item)
      if (idx === -1) return false
      node.children.splice(idx, 1)
      if (node.children.length) calcNodeBBox(node)
      return true
    }
    for (let i = 0; i < node.children.length; i++) {
      const child = node.children[i] as RTreeNode
      if (!intersects(child, item)) continue
      if (this.removeItem(child, item)) {
        if (child.children.length === 0) node.children.splice(i, 1)
        if (node.children.length) calcNodeBBox(node)
        return true
      }
    }
    return false
  }

  search(box: BBox): SpatialItem[] {
    this.queries++
    const out: SpatialItem[] = []
    if (!this.root.children.length || !intersects(box, this.root)) {
      this.lastCandidates = 0
      return out
    }
    const stack: RTreeNode[] = [this.root]
    while (stack.length) {
      const node = stack.pop()!
      for (const c of node.children) {
        if (!intersects(box, c)) continue
        if (node.leaf) {
          out.push(c as SpatialItem)
        } else {
          const child = c as RTreeNode
          if (contains(box, child)) {
            this.collectAll(child, out)
          } else {
            stack.push(child)
          }
        }
      }
    }
    this.lastCandidates = out.length
    return out
  }

  private collectAll(node: RTreeNode, out: SpatialItem[]): void {
    if (node.leaf) {
      for (const c of node.children) out.push(c as SpatialItem)
      return
    }
    for (const c of node.children) this.collectAll(c as RTreeNode, out)
  }

  searchEntityIds(box: BBox): Set<string> {
    const ids = new Set<string>()
    for (const item of this.search(box)) ids.add(item.entityId)
    return ids
  }

  searchRadius(pt: Vec2, radius: number): Set<string> {
    return this.searchEntityIds({ minX: pt.x - radius, minY: pt.y - radius, maxX: pt.x + radius, maxY: pt.y + radius })
  }

  stats(): SpatialIndexStats {
    return {
      entities: this.byEntity.size,
      boxes: this.totalBoxes,
      height: this.root.height,
      queries: this.queries,
      lastCandidates: this.lastCandidates,
    }
  }
}
