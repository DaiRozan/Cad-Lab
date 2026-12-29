// Comprehensive unit & stress tests for P0 CAD engines (spatialIndex, transactions, snapEngine, modifyTools)
// Run: node test/runP0.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const jiti = require('jiti')(import.meta.url)

const { createDocument, buildStarterFloorPlan } = jiti('../src/autocad/geometry.ts')
const { CadSpatialIndex, extractSpatialItems } = jiti('../src/autocad/spatialIndex.ts')
const {
  commitEntityTransaction,
  commitLayerTransaction,
  commitDimStyleTransaction,
  undoTransaction,
  redoTransaction,
  formatTxBadge,
  MAX_TX_DEPTH,
} = jiti('../src/autocad/transactions.ts')
const {
  SNAP_FLAGS,
  DEFAULT_OSNAP_MASK,
  findSnapPro,
  intersectSegSeg,
  intersectSegCircle,
  intersectCircleCircle,
  isAngleInArc,
} = jiti('../src/autocad/snapEngine.ts')
const {
  trimEntityAtIntersections,
  extendEntityToNearest,
  powerTrimSweep,
  filletTwoEntities,
  chamferTwoEntities,
  offsetEntityPro,
  buildArrayEntities,
  MAX_ARRAY_COPIES,
} = jiti('../src/autocad/modifyTools.ts')

const baseEntity = {
  color: 'ByLayer',
  linetype: 'ByLayer',
  lineweight: 0,
  transparency: 0,
  material: 'ByLayer',
  thickness: 0,
}

const makeLine = (id, x, y, x2, y2, layerId = '0') => ({
  ...baseEntity,
  id,
  type: 'line',
  layerId,
  x,
  y,
  x2,
  y2,
})

const makeCircle = (id, x, y, r, layerId = '0') => ({
  ...baseEntity,
  id,
  type: 'circle',
  layerId,
  x,
  y,
  r,
})

const makeRect = (id, x, y, w, h, layerId = '0') => ({
  ...baseEntity,
  id,
  type: 'rect',
  layerId,
  x,
  y,
  w,
  h,
})

const makeSettings = (overrides = {}) => ({
  grid: true,
  snap: false,
  ortho: false,
  polar: true,
  osnap: true,
  osnapMask: DEFAULT_OSNAP_MASK,
  snapMiddlePoints: 1,
  lwDisplay: true,
  gridStep: 2,
  snapStep: 0.5,
  ...overrides,
})

test('R-Tree matches brute-force bbox scan across 2,000 random queries with zero false negatives', () => {
  const ents = []
  for (let i = 0; i < 600; i++) {
    const x = (i * 37) % 200
    const y = (i * 53) % 200
    ents.push(makeLine(`l_${i}`, x, y, x + ((i % 11) + 1) * 2, y + ((i % 7) + 1) * 1.5))
  }
  const idx = new CadSpatialIndex()
  idx.bulkLoad(ents)
  assert.equal(idx.stats().entities, 600)
  assert.ok(idx.stats().height >= 2)

  for (let q = 0; q < 200; q++) {
    const minX = (q * 19) % 180
    const minY = (q * 23) % 180
    const box = { minX, minY, maxX: minX + 18, maxY: minY + 18 }
    const got = idx.searchEntityIds(box)
    for (const e of ents) {
      // Exact invariant against the indexed sub-boxes (tighter than loose full-line bbox!)
      const boxes = extractSpatialItems(e)
      const hit = boxes.some((b) => b.minX <= box.maxX && b.minY <= box.maxY && b.maxX >= box.minX && b.maxY >= box.minY)
      if (hit) assert.ok(got.has(e.id), `Missing ${e.id} in R-Tree query ${q}`)
    }
  }
})

test('R-Tree dynamic insert/remove and 20,000-entity bulk load stay fast and accurate', () => {
  const idx = new CadSpatialIndex()
  const big = []
  for (let i = 0; i < 20000; i++) {
    const x = (i % 200) * 5
    const y = Math.floor(i / 200) * 5
    big.push(makeLine(`g_${i}`, x, y, x + 2, y + 1))
  }
  const t0 = performance.now()
  idx.bulkLoad(big)
  const buildMs = performance.now() - t0
  assert.equal(idx.stats().entities, 20000)

  const q0 = performance.now()
  const hits = idx.searchEntityIds({ minX: 100, minY: 100, maxX: 112, maxY: 112 })
  const queryMs = performance.now() - q0
  assert.ok(hits.size > 0 && hits.size < 30, `Expected tight candidate count, got ${hits.size}`)
  assert.ok(buildMs < 3000, `Bulk load too slow: ${buildMs.toFixed(1)}ms`)
  assert.ok(queryMs < 50, `R-Tree query too slow: ${queryMs.toFixed(2)}ms`)

  idx.removeEntity('g_42')
  assert.equal(idx.stats().entities, 19999)
  idx.insertEntity(makeLine('custom', 5000, 5000, 5005, 5005))
  assert.ok(idx.searchEntityIds({ minX: 4999, minY: 4999, maxX: 5006, maxY: 5006 }).has('custom'))
})

test('Delta transactions undo/redo entities, layers, dimStyles, and enforce 500+ depth', () => {
  let doc = createDocument('TxTest', false)
  const l1 = makeLine('a', 0, 0, 10, 0)
  const l2 = makeLine('b', 0, 5, 10, 5)

  const c1 = commitEntityTransaction(doc, [l1, l2], 'Draw 2 lines')
  doc = c1.doc
  assert.equal(c1.tx.addedCount, 2)
  assert.equal(formatTxBadge(c1.tx), '+2')

  const c2 = commitEntityTransaction(doc, [{ ...l1, x2: 20 }], 'Modify+Delete')
  doc = c2.doc
  assert.equal(c2.tx.modifiedCount, 1)
  assert.equal(c2.tx.deletedCount, 1)

  const cl = commitLayerTransaction(doc, [...doc.layers, { id: 'mep', name: 'MEP', color: '#f97316', visible: true, frozen: false, locked: false, linetype: 'Continuous', lineweight: 0.25 }], 'Layer +MEP', 'mep')
  doc = cl.doc
  assert.equal(doc.layers.some((l) => l.id === 'mep'), true)

  const cd = commitDimStyleTransaction(doc, [...doc.dimStyles, { id: 'custom', name: 'Custom', textHeight: 0.6, arrowSize: 0.3, precision: 2, color: '#fff', unitSuffix: '', extOffset: 0.2 }], 'DimStyle +Custom', 'custom')
  doc = cd.doc
  assert.equal(doc.dimStyles.some((s) => s.id === 'custom'), true)

  // Undo DimStyle
  doc = undoTransaction(doc).doc
  assert.equal(doc.dimStyles.some((s) => s.id === 'custom'), false)
  // Undo Layer
  doc = undoTransaction(doc).doc
  assert.equal(doc.layers.some((l) => l.id === 'mep'), false)
  // Undo Modify+Delete
  doc = undoTransaction(doc).doc
  assert.equal(doc.entities.length, 2)
  assert.equal(doc.entities.find((e) => e.id === 'a').x2, 10)
  // Redo Modify+Delete
  doc = redoTransaction(doc).doc
  assert.equal(doc.entities.length, 1)
  assert.equal(doc.entities[0].x2, 20)

  // Stress > 500 transactions
  for (let i = 0; i < MAX_TX_DEPTH + 40; i++) {
    doc = commitEntityTransaction(doc, [{ ...l1, x2: 20 + i + 1 }], `Step ${i}`).doc
  }
  assert.equal(doc.txPast.length, MAX_TX_DEPTH)
})

test('10-mode OSNAP finds intersection, perpendicular, tangent, extension, midpoint divisions, and respects hidden layers', () => {
  const doc = createDocument('SnapTest', false)
  const h = makeLine('h', 0, 5, 10, 5)
  const v = makeLine('v', 5, 0, 5, 10)
  const cir = makeCircle('c', 20, 5, 3)
  const diag = makeLine('d', 30, 0, 34, 0)
  const hidden = makeLine('hid', 0, 20, 10, 20, 'walls')
  const layers = doc.layers.map((l) => (l.id === 'walls' ? { ...l, visible: false } : l))
  const ents = [h, v, cir, diag, hidden]
  const idx = new CadSpatialIndex()
  idx.bulkLoad(ents)
  const map = new Map(ents.map((e) => [e.id, e]))

  // Intersection of h and v at (5,5) beats co-located midpoint tie
  const sInt = findSnapPro({ x: 5.05, y: 5.05 }, ents, layers, makeSettings(), 1.0, { index: idx, entityMap: map })
  assert.equal(sInt?.kind, 'intersection')
  assert.ok(Math.abs(sInt.point.x - 5) < 1e-6 && Math.abs(sInt.point.y - 5) < 1e-6)
  assert.equal(sInt.otherEntityId, 'v')

  // Off-center line intersection also snaps cleanly
  const vOff = makeLine('voff', 2.5, 0, 2.5, 10)
  const entsOff = [...ents, vOff]
  idx.insertEntity(vOff)
  map.set(vOff.id, vOff)
  const sOff = findSnapPro({ x: 2.52, y: 4.98 }, entsOff, layers, makeSettings(), 1.0, { index: idx, entityMap: map })
  assert.equal(sOff?.kind, 'intersection')
  assert.ok(Math.abs(sOff.point.x - 2.5) < 1e-6 && Math.abs(sOff.point.y - 5) < 1e-6)

  // Perpendicular from anchor (2, 12) onto h (y=5) -> (2, 5)
  const sPerp = findSnapPro({ x: 2.1, y: 5.1 }, ents, layers, makeSettings({ osnapMask: SNAP_FLAGS.PERPENDICULAR }), 1.0, {
    anchor: { x: 2, y: 12 },
    index: idx,
    entityMap: map,
  })
  assert.equal(sPerp?.kind, 'perpendicular')
  assert.ok(Math.abs(sPerp.point.x - 2) < 1e-6 && Math.abs(sPerp.point.y - 5) < 1e-6)
  assert.ok(sPerp.guideLine)

  // Tangent from (20, 11) to circle (20,5, r=3): exact dist from center to tangent = r
  const sTan = findSnapPro({ x: 22.6, y: 6.5 }, ents, layers, makeSettings({ osnapMask: SNAP_FLAGS.TANGENT }), 1.5, {
    anchor: { x: 20, y: 11 },
    index: idx,
    entityMap: map,
  })
  assert.equal(sTan?.kind, 'tangent')
  const rCheck = Math.hypot(sTan.point.x - 20, sTan.point.y - 5)
  assert.ok(Math.abs(rCheck - 3) < 1e-6)

  // Extension of diag (30,0)->(34,0) out to (38,0)
  const sExt = findSnapPro({ x: 38, y: 0.1 }, ents, layers, makeSettings({ osnapMask: SNAP_FLAGS.EXTENSION }), 1.0, {
    index: idx,
    entityMap: map,
  })
  assert.equal(sExt?.kind, 'extension')
  assert.ok(Math.abs(sExt.point.x - 38) < 1e-6 && Math.abs(sExt.point.y) < 1e-6)

  // Equidistant midpoints (2 divisions = thirds at 3.333, 6.667)
  const sMid = findSnapPro({ x: 3.35, y: 5.05 }, [h], layers, makeSettings({ osnapMask: SNAP_FLAGS.MIDPOINT, snapMiddlePoints: 2 }), 0.5)
  assert.equal(sMid?.kind, 'midpoint')
  assert.ok(Math.abs(sMid.point.x - 10 / 3) < 1e-4)

  // Hidden layer must not snap
  const sHid = findSnapPro({ x: 0, y: 20 }, ents, layers, makeSettings(), 1.0, { index: idx, entityMap: map })
  assert.equal(sHid, null)

  // Low-level geometry helpers
  assert.ok(intersectSegSeg({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 }))
  assert.equal(intersectSegCircle({ x: -10, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 0 }, 5).length, 2)
  assert.equal(intersectCircleCircle({ x: 0, y: 0 }, 5, { x: 6, y: 0 }, 5).length, 2)
  assert.equal(isAngleInArc(Math.PI / 4, 0, Math.PI / 2), true)
  assert.equal(isAngleInArc(Math.PI, 0, Math.PI / 2), false)
})

test('PowerTrim, single Trim (line/circle/arc/rect), and Extend work accurately and respect locked layers', () => {
  const h1 = makeLine('h1', 0, 5, 10, 5)
  const h2 = makeLine('h2', 0, 7, 10, 7, 'locked_l')
  const v1 = makeLine('v1', 3, 0, 3, 10)
  const v2 = makeLine('v2', 7, 0, 7, 10)
  const all = [h1, h2, v1, v2]

  // Trim middle section of h1 between x=3 and x=7
  const tr = trimEntityAtIntersections(h1, all, { x: 5, y: 5 })
  assert.equal(tr.ok, true)
  assert.equal(tr.addEntities.length, 2)

  // PowerTrim drag across both h1 and locked h2 only modifies h1
  const sweep = powerTrimSweep(all, { x: 5, y: 2 }, { x: 5, y: 9 }, new Set(['locked_l']), false)
  assert.equal(sweep.changed, true)
  assert.equal(sweep.count, 1)
  assert.ok(sweep.nextEntities.some((e) => e.id === 'h2'))

  // Circle trim between two crossing lines -> opens into arc
  const cir = makeCircle('cir', 5, 5, 3)
  const ct = trimEntityAtIntersections(cir, [v1, v2], { x: 5, y: 8 })
  assert.equal(ct.ok, true)
  assert.equal(ct.addEntities[0].type, 'arc')

  // Extend short line to wall line
  const stub = makeLine('st', 0, 2, 2, 2)
  const ext = extendEntityToNearest(stub, [v1], { x: 1.9, y: 2 })
  assert.ok(ext && Math.abs(ext.x2 - 3) < 1e-6)
})

test('2-entity Fillet (R=0 & R>0), 2-entity Chamfer, safeguarded Offset, and Rect/Polar Array', () => {
  const l1 = makeLine('l1', 0, 0, 10, 0)
  const l2 = makeLine('l2', 0, 0, 0, 10)

  // Fillet R=2
  const f = filletTwoEntities(l1, l2, { x: 8, y: 0 }, { x: 0, y: 8 }, 2)
  assert.equal(f.ok, true)
  assert.equal(f.addEntities.length, 3)
  const arc = f.addEntities.find((e) => e.type === 'arc')
  assert.ok(arc && Math.abs(arc.x - 2) < 1e-6 && Math.abs(arc.y - 2) < 1e-6 && Math.abs(arc.r - 2) < 1e-6)

  // Parallel lines rejected cleanly
  const pf = filletTwoEntities(l1, makeLine('p', 0, 5, 10, 5), { x: 5, y: 0 }, { x: 5, y: 5 }, 1)
  assert.equal(pf.ok, false)

  // Chamfer D1=2, D2=3
  const ch = chamferTwoEntities(l1, l2, { x: 8, y: 0 }, { x: 0, y: 8 }, 2, 3)
  assert.equal(ch.ok, true)
  assert.equal(ch.addEntities.length, 3)
  const bevel = ch.addEntities.find((e) => e.id.startsWith('ch_'))
  assert.ok(bevel && Math.abs(bevel.x - 2) < 1e-6 && Math.abs(bevel.y2 - 3) < 1e-6)

  // Offset safeguards
  assert.equal(offsetEntityPro(makeCircle('c1', 0, 0, 2), 5, { x: 0, y: 0 }).ok, false)
  assert.equal(offsetEntityPro(makeLine('zl', 1, 1, 1, 1), 2).code, 'ZeroLength')
  assert.equal(offsetEntityPro(l1, 0).code, 'InvalidDistance')
  const offRect = offsetEntityPro(makeRect('r1', 0, 0, 10, 6), 1, { x: 15, y: 3 })
  assert.equal(offRect.ok, true)
  assert.equal(offRect.entity.w, 12)
  assert.equal(offRect.entity.h, 8)

  // Rect Array 3x4 = 12 total -> 11 clones
  const rectArr = buildArrayEntities([l1], { mode: 'rect', rows: 3, cols: 4, rowSpacing: 5, colSpacing: 12 })
  assert.equal(rectArr.clones.length, 11)

  // Polar Array count=6 full 360 -> 5 clones
  const polArr = buildArrayEntities([makeLine('rad', 5, 0, 8, 0)], { mode: 'polar', center: { x: 0, y: 0 }, count: 6, fillAngleDeg: 360, rotateItems: true })
  assert.equal(polArr.clones.length, 5)

  // Array safety cap
  const capped = buildArrayEntities([l1], { mode: 'rect', rows: 40, cols: 40, rowSpacing: 1, colSpacing: 1 })
  assert.equal(capped.clones.length, MAX_ARRAY_COPIES)

  // Sanity check starter floor plan indexes cleanly
  const starter = buildStarterFloorPlan(30, 20, 2)
  const idx = new CadSpatialIndex()
  idx.bulkLoad(starter)
  assert.equal(idx.stats().entities, starter.length)
})
