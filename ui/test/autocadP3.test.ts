import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { describe, it } from 'node:test'

const require = createRequire(import.meta.url)
const jiti = require('jiti')(import.meta.url)

const { solveSketchConstraints, constraintAnchorPoint } = jiti('../src/autocad/constraintSolver.ts')
const {
  BLOCK_DESIGN_TABLES,
  applyDesignPreset,
  buildBomSchedule,
  exportBomCsv,
} = jiti('../src/autocad/dynamicBlocks.ts')
const { SAMPLE_MACROS, runJsMacro, runLispLite } = jiti('../src/autocad/cadScript.ts')
const {
  parseXrefFileContent,
  toggleXrefVisibility,
  setXrefOpacity,
  detachXref,
} = jiti('../src/autocad/xrefEngine.ts')
const { createDocument } = jiti('../src/autocad/geometry.ts')
const { exportDocToDxf } = jiti('../src/autocad/dxfIO.ts')
const { COMMAND_ALIASES } = jiti('../src/autocad/commands.ts')

function makeLine(id: string, x: number, y: number, x2: number, y2: number) {
  return {
    id,
    type: 'line',
    layerId: '0',
    color: 'ByLayer',
    linetype: 'ByLayer',
    lineweight: 0,
    transparency: 0,
    material: 'ByLayer',
    thickness: 0,
    x,
    y,
    x2,
    y2,
  }
}

describe('P3 Parametric 2D Constraint Solver & MUC', () => {
  it('converges on fix + horizontal + distance with zero residual', () => {
    const l1 = makeLine('l1', 0.2, 0.3, 7.5, 2.4)
    const constraints = [
      { id: 'c1', type: 'fix', a: 'l1', fixPoint: { x: 0, y: 0 } },
      { id: 'c2', type: 'horizontal', a: 'l1' },
      { id: 'c3', type: 'distance', a: 'l1', value: 12 },
    ]
    const res = solveSketchConstraints([l1], constraints)
    assert.equal(res.status, 'fully')
    assert.equal(res.dof, 0)
    assert.equal(res.rank, 4)
    assert.ok(res.residual < 1e-3, `expected residual < 1e-3, got ${res.residual}`)
    const out = res.updatedEntities[0]
    assert.ok(Math.abs(out.x) < 1e-3 && Math.abs(out.y) < 1e-3)
    assert.ok(Math.abs(out.y2 - out.y) < 1e-3)
    assert.ok(Math.abs(Math.hypot(out.x2 - out.x, out.y2 - out.y) - 12) < 1e-3)
    assert.equal(res.entityStatus.l1, 'fully')
  })

  it('solves coincident + perpendicular + parallel + equal + radius + angle', () => {
    const l1 = makeLine('l1', 0, 0, 8, 0.5)
    const l2 = makeLine('l2', 7.2, 1.0, 9.5, 6.0)
    const l3 = makeLine('l3', 0, 10, 6, 11)
    const c1 = {
      id: 'ci1',
      type: 'circle',
      layerId: '0',
      color: 'ByLayer',
      linetype: 'ByLayer',
      lineweight: 0,
      transparency: 0,
      material: 'ByLayer',
      thickness: 0,
      x: 2,
      y: 2,
      r: 1.5,
    }
    const constraints = [
      { id: 'fx', type: 'fix', a: 'l1', fixPoint: { x: 0, y: 0 } },
      { id: 'hz', type: 'horizontal', a: 'l1' },
      { id: 'co', type: 'coincident', a: 'l1', aEnd: 'end', b: 'l2', bEnd: 'start' },
      { id: 'pe', type: 'perpendicular', a: 'l1', b: 'l2' },
      { id: 'pa', type: 'parallel', a: 'l1', b: 'l3' },
      { id: 'eq', type: 'equal', a: 'l1', b: 'l2' },
      { id: 'ra', type: 'radius', a: 'ci1', value: 4.5 },
    ]
    const res = solveSketchConstraints([l1, l2, l3, c1], constraints)
    assert.ok(res.status === 'under' || res.status === 'fully')
    assert.ok(res.residual < 1e-3, `residual too high: ${res.residual}`)
    const out1 = res.updatedEntities.find((e: { id: string }) => e.id === 'l1')
    const out2 = res.updatedEntities.find((e: { id: string }) => e.id === 'l2')
    const out3 = res.updatedEntities.find((e: { id: string }) => e.id === 'l3')
    const outC = res.updatedEntities.find((e: { id: string }) => e.id === 'ci1')
    assert.ok(Math.abs(out1.x2 - out2.x) < 1e-2 && Math.abs(out1.y2 - out2.y) < 1e-2)
    assert.ok(Math.abs(out2.x2 - out2.x) < 1e-2, 'l2 should be perpendicular to horizontal l1')
    assert.ok(Math.abs(out3.y2 - out3.y) < 1e-2, 'l3 should be parallel to horizontal l1')
    const len1 = Math.hypot(out1.x2 - out1.x, out1.y2 - out1.y)
    const len2 = Math.hypot(out2.x2 - out2.x, out2.y2 - out2.y)
    assert.ok(Math.abs(len1 - len2) < 1e-2, 'l1 and l2 lengths should match')
    assert.ok(Math.abs(outC.r - 4.5) < 1e-3)

    const la = makeLine('la', 0, 0, 10, 0)
    const angRes = solveSketchConstraints([la], [
      { id: 'afx', type: 'fix', a: 'la', fixPoint: { x: 0, y: 0 } },
      { id: 'aan', type: 'angle', a: 'la', value: 45 },
    ])
    assert.ok(angRes.residual < 1e-3)
    const outA = angRes.updatedEntities[0]
    const deg = (Math.atan2(outA.y2 - outA.y, outA.x2 - outA.x) * 180) / Math.PI
    assert.ok(Math.abs(deg - 45) < 0.2, `expected 45 deg, got ${deg}`)
  })

  it('detects redundant over-constrained rules', () => {
    const l1 = makeLine('l1', 0, 0, 10, 0)
    const res = solveSketchConstraints([l1], [
      { id: 'c1', type: 'horizontal', a: 'l1' },
      { id: 'c2', type: 'horizontal', a: 'l1' },
    ])
    assert.equal(res.status, 'over')
    assert.equal(res.rank, 1)
    assert.equal(res.equationCount, 2)
  })

  it('isolates exact Minimal Unsatisfiable Core (MUC) and preserves geometry', () => {
    const l1 = makeLine('l1', 1, 2, 11, 2)
    const constraints = [
      { id: 'hz', type: 'horizontal', a: 'l1' },
      { id: 'd10', type: 'distance', a: 'l1', value: 10 },
      { id: 'd15', type: 'distance', a: 'l1', value: 15 },
    ]
    const res = solveSketchConstraints([l1], constraints)
    assert.equal(res.status, 'conflict')
    assert.deepEqual(res.mucIds.sort(), ['d10', 'd15'])
    assert.equal(res.entityStatus.l1, 'conflict')
    // Must NOT mangle input geometry on conflict
    assert.equal(res.updatedEntities[0].x2, 11)
    assert.ok(constraintAnchorPoint(constraints[0], [l1]))
  })
})

describe('P3 Dynamic Blocks & BOM Schedule', () => {
  it('applies design table presets and exports escaped BOM CSV', () => {
    const doc = createDocument('BomTest', false)
    const d1 = {
      id: 'b1',
      type: 'block',
      layerId: 'doors',
      color: 'ByLayer',
      linetype: 'ByLayer',
      lineweight: 0,
      transparency: 0,
      material: 'ByLayer',
      thickness: 7,
      blockName: 'Door',
      x: 1,
      y: 2,
      scale: 1,
    }
    const patch = applyDesignPreset(d1, BLOCK_DESIGN_TABLES.Door[0])
    const updatedDoor = { ...d1, ...patch }
    const d2 = { ...updatedDoor, id: 'b2', x: 5 }
    const w1 = {
      ...d1,
      id: 'b3',
      layerId: 'windows',
      blockName: 'Window',
      attribs: { MARK: 'W1', SIZE: '1500,1200', TYPE: 'UPVC "Slide"' },
    }
    doc.entities = [updatedDoor, d2, w1]
    const rows = buildBomSchedule(doc)
    assert.equal(rows.length, 2)
    const doorRow = rows.find((r: { blockName: string }) => r.blockName === 'Door')
    assert.equal(doorRow.count, 2)
    assert.equal(doorRow.mark, 'D1')
    const csv = exportBomCsv(rows)
    assert.match(csv, /Block,Mark,Layer,Qty,Size\/Spec,Notes/)
    assert.match(csv, /"1500,1200"/)
    assert.match(csv, /"UPVC ""Slide"""/)
  })
})

describe('P3 Sandboxed Macro Console & AutoLISP-lite', () => {
  it('runs built-in JS and AutoLISP-lite sample macros accurately', () => {
    const doc = createDocument('ScriptTest', false)
    const bolt = SAMPLE_MACROS.find((m: { id: string }) => m.id === 'bolt_circle')
    const stair = SAMPLE_MACROS.find((m: { id: string }) => m.id === 'stair_run')
    const grid = SAMPLE_MACROS.find((m: { id: string }) => m.id === 'lisp_grid')

    const r1 = runJsMacro(doc, bolt.code)
    assert.equal(r1.ok, true)
    assert.equal(r1.addedCount, 11) // 2 rings + 8 bolts + 1 text

    const r2 = runJsMacro(doc, stair.code)
    assert.equal(r2.ok, true)
    assert.equal(r2.addedCount, 13) // 11 lines + 1 rect + 1 text

    const r3 = runLispLite(doc, grid.code)
    assert.equal(r3.ok, true)
    assert.equal(r3.addedCount, 9) // 5 verticals + 3 horizontals + 1 text
  })

  it('blocks DOM/network globals and runaway entity loops', () => {
    const doc = createDocument('SecTest', false)
    const leak = runJsMacro(doc, 'if (typeof fetch !== "undefined" || typeof window !== "undefined" || typeof document !== "undefined" || typeof localStorage !== "undefined" || typeof globalThis !== "undefined") throw new Error("LEAK"); cad.print("safe");')
    assert.equal(leak.ok, true)
    assert.deepEqual(leak.logs.slice(0, 1), ['safe'])

    const flood = runJsMacro(doc, 'for (let i = 0; i < 600; i++) cad.circle(i, 0, 1);')
    assert.equal(flood.ok, false)
    assert.match(flood.error, /max 500/i)

    const lispFlood = runLispLite(doc, '(repeat 200 (repeat 200 (setq x 1)))')
    assert.equal(lispFlood.ok, false)
    assert.match(lispFlood.error, /step limit/i)
  })
})

describe('P3 XREF Underlay Manager & Aliases', () => {
  it('parses DXF and JSON underlays, toggles visibility, clamps opacity, detaches', () => {
    const host = createDocument('Host', false)
    const src = createDocument('Ref', false)
    src.entities = [makeLine('rl1', 0, 0, 10, 5)]
    const dxf = exportDocToDxf(src)

    const xDxf = parseXrefFileContent('grid.dxf', dxf, host.layers, 0.02)
    assert.equal(xDxf.opacity, 0.1) // clamped min
    assert.equal(xDxf.entityCount, 1)
    assert.equal(xDxf.visible, true)

    const xJson = parseXrefFileContent('site.cadlab.json', JSON.stringify({ entities: [makeLine('j1', 1, 1, 4, 4)] }), host.layers, 2.5)
    assert.equal(xJson.opacity, 1) // clamped max
    assert.equal(xJson.entityCount, 1)

    let list = [xDxf, xJson]
    list = toggleXrefVisibility(list, xDxf.id)
    assert.equal(list[0].visible, false)
    list = setXrefOpacity(list, xJson.id, 0.35)
    assert.equal(list[1].opacity, 0.35)
    list = detachXref(list, xDxf.id)
    assert.equal(list.length, 1)
    assert.equal(list[0].id, xJson.id)
  })

  it('registers all P3 command line aliases', () => {
    for (const k of ['csolve', 'solve', 'cons', 'muc', 'macro', 'lisp', 'xref', 'bom', 'schedule', 'attrib']) {
      assert.ok(COMMAND_ALIASES[k], `Missing alias: ${k}`)
    }
  })
})
