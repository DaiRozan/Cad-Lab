// Comprehensive unit tests for P1: patParser, hatchEngine, DXF R2000 round-trip (bulge/BLOCKS/HATCH/ATTRIB/ELLIPSE/SPLINE/DIMENSION), Blockify
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const jiti = require('jiti')(import.meta.url)

const { createDocument } = jiti('../src/autocad/geometry.ts')
const { getBlockDef } = jiti('../src/autocad/blocks.ts')
const { parsePatText, scalePatLines, generateClippedHatchLines, BUILTIN_PAT_LIBRARY, IMPERIAL_SCALE_FACTOR } = jiti('../src/autocad/patParser.ts')
const { computeLoopMoments, computeCompositeMoments, findClosedLoopAtPoint, dedupeLoops, createHatchAtPoint } = jiti('../src/autocad/hatchEngine.ts')
const { arcToBulge, bulgeToArc, bulge3Points, bulgeRadius, exportDocToDxf, exportDocToSvg, importDxfFull } = jiti('../src/autocad/dxfIO.ts')
const { runBlockify } = jiti('../src/autocad/blockify.ts')

const base = {
  color: 'ByLayer',
  linetype: 'ByLayer',
  lineweight: 0,
  transparency: 0,
  material: 'ByLayer',
  thickness: 0,
}

const mkLine = (id, x, y, x2, y2, layerId = '0') => ({ ...base, id, type: 'line', layerId, x, y, x2, y2 })
const mkRect = (id, x, y, w, h, layerId = '0', extra = {}) => ({ ...base, id, type: 'rect', layerId, x, y, w, h, ...extra })

test('patParser compiles .pat definitions, rotates offset vectors by angle, scales ISO/imperial, and clips islands', () => {
  const custom = parsePatText(`
    ; comment line
    *DIAG45,Test diagonal hatch
    45, 0,0, 0,1.0, 0.5,-0.25
  `)
  assert.ok(custom.DIAG45)
  const pl = custom.DIAG45.lines[0]
  assert.equal(pl.angleDeg, 45)
  // (0, 1) rotated by 45 deg = (-sqrt(2)/2, sqrt(2)/2)
  assert.ok(Math.abs(pl.offset[0] - -Math.SQRT1_2) < 1e-6)
  assert.ok(Math.abs(pl.offset[1] - Math.SQRT1_2) < 1e-6)
  assert.deepEqual(pl.dashes, [0.5, -0.25])

  const imp = scalePatLines(custom.DIAG45.lines, 1, 0, 0)
  assert.ok(Math.abs(imp[0].dashes[0] - 0.5 * IMPERIAL_SCALE_FACTOR) < 1e-6)

  // Clip horizontal lines across a 10x10 outer square with a 4x4 island hole at [3..7]x[3..7]
  const outer = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]
  const hole = [{ x: 3, y: 3 }, { x: 7, y: 3 }, { x: 7, y: 7 }, { x: 3, y: 7 }]
  const pat = parsePatText('*HORIZ,H\n0, 0,0.5, 0,1.0').HORIZ.lines
  const clipped = generateClippedHatchLines([outer, hole], pat, 1, 0, 500)
  assert.equal(clipped.ok, true)
  // Scanlines passing y=4.5 must split into 2 segments ([0..3] and [7..10]) leaving hole empty!
  const midRow = clipped.segments.filter((s) => Math.abs(s.y1 - 4.5) < 1e-4)
  assert.equal(midRow.length, 2)
  assert.ok(midRow[0].x2 <= 3.01 && midRow[1].x1 >= 6.99)

  // HATCH_TOO_DENSE guard stops tiny scale
  const dense = generateClippedHatchLines([outer], BUILTIN_PAT_LIBRARY.ANSI31.lines, 0.001, 0, 200)
  assert.equal(dense.ok, false)
  assert.equal(dense.code, 'HATCH_TOO_DENSE')
})

test('hatchEngine computes exact Green moments, composite island MOI, detects loose-line rooms & islands', () => {
  // 10 x 6 rect: Area = 60, Centroid = (5, 3), Ixx = 10*6^3/12 = 180, Iyy = 6*10^3/12 = 500
  const r = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 6 }, { x: 0, y: 6 }]
  const m = computeLoopMoments(r)
  assert.ok(Math.abs(m.area - 60) < 1e-6)
  assert.ok(Math.abs(m.centroid.x - 5) < 1e-6 && Math.abs(m.centroid.y - 3) < 1e-6)
  assert.ok(Math.abs(m.inertia.ixx - 180) < 1e-5)
  assert.ok(Math.abs(m.inertia.iyy - 500) < 1e-5)
  assert.ok(Math.abs(m.inertia.ixy) < 1e-5)

  // Outer 10x10 minus centered 4x4 hole: Area=84, Ixx = 10^4/12 - 4^4/12 = 812
  const outer = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]
  const hole = [{ x: 3, y: 3 }, { x: 7, y: 3 }, { x: 7, y: 7 }, { x: 3, y: 7 }]
  const cm = computeCompositeMoments(outer, [hole])
  assert.ok(Math.abs(cm.area - 84) < 1e-6)
  assert.ok(Math.abs(cm.inertia.ixx - (10000 - 256) / 12) < 1e-4)

  // Dedupe catches identical loop copies
  const dd = dedupeLoops([outer, [...outer].reverse()])
  assert.equal(dd.unique.length, 1)
  assert.equal(dd.duplicateCount, 1)

  // Pick-point inside 4 over-extended intersecting loose lines + an inner column island rect
  const doc = createDocument('HatchTest', false)
  const roomLines = [
    mkLine('b', -2, 0, 12, 0, 'walls'),
    mkLine('t', -2, 10, 12, 10, 'walls'),
    mkLine('l', 0, -2, 0, 12, 'walls'),
    mkLine('r', 10, -2, 10, 12, 'walls'),
    mkRect('col', 4, 4, 2, 2, 'walls'),
  ]
  const found = findClosedLoopAtPoint({ x: 1.5, y: 1.5 }, roomLines, doc.layers)
  assert.ok(found.outer)
  assert.equal(found.holes.length, 1)

  const hRes = createHatchAtPoint({ x: 1.5, y: 1.5 }, roomLines, doc.layers, { pattern: 'ansi31', scale: 1.0, layerId: 'hatch' })
  assert.equal(hRes.status, 'HATCH_OK')
  assert.ok(Math.abs(hRes.entity.hatchArea - 96) < 1e-3)
  assert.ok(hRes.entity.hatchLines.length > 0)

  // Outside room returns HATCH_INVALID_CONTOUR
  const miss = createHatchAtPoint({ x: 50, y: 50 }, roomLines, doc.layers, { pattern: 'ansi31' })
  assert.equal(miss.status, 'HATCH_INVALID_CONTOUR')
})

test('DXF R2000 bulge math & full round-trip (BLOCKS, INSERT+ATTRIB, HATCH, ELLIPSE, SPLINE, DIMENSION)', () => {
  // Exact bulge round-trip for 90° quarter arc
  const ab = arcToBulge({ x: 0, y: 0 }, 0, Math.PI / 2, 5)
  assert.ok(Math.abs(ab.bulge - Math.tan(Math.PI / 8)) < 1e-9)
  const back = bulgeToArc(ab.start, ab.end, ab.bulge)
  assert.ok(Math.abs(back.radius - 5) < 1e-6)
  assert.ok(Math.abs(back.center.x) < 1e-6 && Math.abs(back.center.y) < 1e-6)
  assert.ok(Math.abs(bulgeRadius(ab.start, ab.end, ab.bulge) - 5) < 1e-6)
  assert.ok(Math.abs(bulge3Points({ x: 5, y: 0 }, { x: 0, y: 5 }, { x: 5 * Math.SQRT1_2, y: 5 * Math.SQRT1_2 }) - ab.bulge) < 1e-6)

  const doc = createDocument('RoundTrip', false)
  doc.units = 'm'
  doc.customBlocks = {
    MY_DESK: {
      name: 'MY_DESK',
      category: 'Blockify',
      defaultLayer: '0',
      defaultColor: '#e2e8f0',
      w: 2,
      h: 1,
      shapes: [{ kind: 'line', x1: -1, y1: 0, x2: 1, y2: 0 }, { kind: 'circle', cx: 0, cy: 0, r: 0.4 }],
    },
  }
  doc.entities = [
    mkRect('r_round', 0, 0, 10, 6, 'walls', { cornerRadius: 1.0 }),
    { ...base, id: 'h1', type: 'hatch', layerId: 'hatch', points: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 8 }, { x: 0, y: 8 }], holes: [[{ x: 3, y: 3 }, { x: 5, y: 3 }, { x: 5, y: 5 }, { x: 3, y: 5 }]], hatchPattern: 'ansi31', hatchScale: 1, hatchAngle: 0 },
    { ...base, id: 'b1', type: 'block', layerId: 'furniture', blockName: 'MY_DESK', x: 5, y: 5, scale: 1.5, rotation: Math.PI / 4, attribs: { TAG: 'D-01', DEPT: 'R&D' } },
    { ...base, id: 'el1', type: 'ellipse', layerId: '0', x: 2, y: 2, rx: 4, ry: 2 },
    { ...base, id: 'sp1', type: 'spline', layerId: '0', points: [{ x: 0, y: 0 }, { x: 2, y: 4 }, { x: 6, y: 2 }] },
    { ...base, id: 'dm1', type: 'dimension', layerId: 'dimensions', x: 0, y: 0, x2: 10, y2: 0, dimOffset: 2 },
  ]

  const dxf = exportDocToDxf(doc)
  assert.match(dxf, /\$ACADVER\n1\nAC1015/)
  assert.match(dxf, /\$MEASUREMENT\n70\n1/)
  assert.match(dxf, /\nBLOCK\n8\n0\n2\nMY_DESK\n/)
  assert.match(dxf, /\nBLOCK\n8\n0\n2\n\*D1\n/)
  assert.match(dxf, /\n42\n0\.414214\n/) // exact tan(pi/8) bulge!
  assert.match(dxf, /\nATTRIB\n/)
  assert.match(dxf, /\nHATCH\n/)
  assert.match(dxf, /\nELLIPSE\n/)
  assert.match(dxf, /\nSPLINE\n/)
  assert.match(dxf, /\nDIMENSION\n/)

  const parsed = importDxfFull(dxf, doc.layers)
  assert.equal(parsed.units, 'm')
  assert.ok(parsed.customBlocks.MY_DESK, 'Custom block definition preserved across round-trip')
  const poly = parsed.entities.find((e) => e.type === 'polyline')
  assert.ok(poly && poly.bulges?.some((b) => Math.abs(b - Math.tan(Math.PI / 8)) < 1e-4))
  const blk = parsed.entities.find((e) => e.type === 'block')
  assert.equal(blk?.blockName, 'MY_DESK')
  assert.equal(blk?.attribs?.TAG, 'D-01')
  const ht = parsed.entities.find((e) => e.type === 'hatch')
  assert.ok(ht && ht.holes?.length === 1 && Math.abs(ht.hatchArea - 60) < 1e-3)
  assert.ok(parsed.entities.some((e) => e.type === 'ellipse'))
  assert.ok(parsed.entities.some((e) => e.type === 'spline'))

  const svg = exportDocToSvg(doc, false)
  assert.match(svg, /fill-rule="evenodd"/)
})

test('Blockify collapses repeated congruent clusters (incl. rotated copy), skips locked & unique shapes', () => {
  const mkDeskCluster = (prefix, tx, ty, rot = 0) => {
    const cos = Math.cos(rot), sin = Math.sin(rot)
    const pt = (lx, ly) => ({ x: tx + lx * cos - ly * sin, y: ty + lx * sin + ly * cos })
    const p1 = pt(-1, -0.5), p2 = pt(1, -0.5)
    const p3 = pt(-1, 0.5), p4 = pt(1, 0.5)
    const c = pt(0, 0)
    return [
      mkLine(`${prefix}_a`, p1.x, p1.y, p2.x, p2.y),
      mkLine(`${prefix}_b`, p3.x, p3.y, p4.x, p4.y),
      { ...base, id: `${prefix}_c`, type: 'circle', layerId: '0', x: c.x, y: c.y, r: 0.35 },
    ]
  }

  const ents = [
    ...mkDeskCluster('d1', 0, 0, 0),
    ...mkDeskCluster('d2', 10, 0, 0),
    ...mkDeskCluster('d3', 20, 0, Math.PI / 2), // rotated 90°!
    ...mkDeskCluster('d4', 30, 0, 0),
    ...mkDeskCluster('lk', 40, 0, 0).map((e) => ({ ...e, layerId: 'locked_layer' })),
    mkRect('unique', 0, 20, 5, 3),
  ]

  const res = runBlockify(ents, new Set(['locked_layer']))
  assert.equal(res.blocksCreated, 1)
  assert.equal(res.instancesReplaced, 4)
  assert.equal(res.entitiesBefore, 16)
  assert.equal(res.entitiesAfter, 8) // 4 block inserts + 3 locked + 1 unique rect
  assert.ok(getBlockDef('BFY_BLK_1', res.newBlocks))
  assert.ok(res.entities.some((e) => e.id === 'unique'))
})
