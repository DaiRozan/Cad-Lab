import assert from 'node:assert/strict'
import {
  CadSpatialIndex,
  computeDrawingDiff,
  createDocument,
  exportDocToDxf,
  importDxfFull,
  solveSketchConstraints,
  traceBitmapToEntities,
} from './dist/index.js'

const doc = createDocument('Smoke', false)
const line = {
  id: 'l1',
  type: 'line',
  layerId: '0',
  color: 'ByLayer',
  linetype: 'ByLayer',
  lineweight: 0,
  transparency: 0,
  material: 'ByLayer',
  thickness: 0,
  x: 0,
  y: 0,
  x2: 10,
  y2: 2,
}
doc.entities = [line]

const idx = new CadSpatialIndex()
idx.bulkLoad(doc.entities)
assert.equal(idx.searchEntityIds({ minX: 4, minY: 0, maxX: 6, maxY: 2 }).has('l1'), true)

const solved = solveSketchConstraints(doc.entities, [
  { id: 'c1', type: 'fix', a: 'l1', fixPoint: { x: 0, y: 0 } },
  { id: 'c2', type: 'horizontal', a: 'l1' },
  { id: 'c3', type: 'distance', a: 'l1', value: 12 },
])
assert.equal(solved.status, 'fully')
assert.ok(solved.residual < 1e-3)

const conflict = solveSketchConstraints(doc.entities, [
  { id: 'h', type: 'horizontal', a: 'l1' },
  { id: 'd1', type: 'distance', a: 'l1', value: 10 },
  { id: 'd2', type: 'distance', a: 'l1', value: 15 },
])
assert.equal(conflict.status, 'conflict')
assert.deepEqual(conflict.mucIds.sort(), ['d1', 'd2'])

const dxf = exportDocToDxf({ ...doc, entities: solved.updatedEntities })
const parsed = importDxfFull(dxf, doc.layers)
assert.equal(parsed.entities.length, 1)

const diff = computeDrawingDiff(doc.entities, solved.updatedEntities)
assert.equal(diff.moved.length, 1)

const bmp = { width: 40, height: 30, rgba: new Uint8ClampedArray(40 * 30 * 4).fill(255) }
for (let x = 5; x <= 35; x++) {
  for (let y = 13; y <= 16; y++) {
    const o = (y * 40 + x) * 4
    bmp.rgba[o] = bmp.rgba[o + 1] = bmp.rgba[o + 2] = 10
  }
}
const traced = traceBitmapToEntities(bmp, { worldWidth: 10, minLenPx: 6 })
assert.ok(traced.entities.length >= 1)

console.log('cad-lab-core smoke test PASS')
