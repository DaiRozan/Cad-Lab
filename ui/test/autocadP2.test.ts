// Comprehensive unit tests for P2: MouseGestures, CopyGuided, CTB/STB plot styles, PaperSpace MVIEW, Annotative Scale, Batch Publish
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const jiti = require('jiti')(import.meta.url)

const { createDocument } = jiti('../src/autocad/geometry.ts')
const { resolveGestureIndex, DEFAULT_GESTURES } = jiti('../src/autocad/mouseGestureLogic.ts')
const { extractGuideForSources, computeGuidedPlacement, applyGuidedCopyWithBreak } = jiti('../src/autocad/copyGuided.ts')
const { BUILTIN_PLOT_TABLES, getPlotTable, resolvePen, updatePenInTable } = jiti('../src/autocad/ctb.ts')
const { defaultSheetMeta, annotativeWorldTextHeight, computeViewportWorldBox, buildBatchPublishHtml } = jiti('../src/autocad/paperSpace.ts')
const { exportDocToSvg } = jiti('../src/autocad/dxfIO.ts')

const base = {
  color: 'ByLayer',
  linetype: 'ByLayer',
  lineweight: 0,
  transparency: 0,
  material: 'ByLayer',
  thickness: 0,
}

test('MouseGestures maps 8 drag directions and cancels inside dead-zone', () => {
  assert.equal(resolveGestureIndex(0, 0), null)
  assert.equal(resolveGestureIndex(10, 5), null)
  assert.equal(DEFAULT_GESTURES[resolveGestureIndex(60, 0)].label, 'Circle')
  assert.equal(DEFAULT_GESTURES[resolveGestureIndex(0, -60)].label, 'Line')
  assert.equal(DEFAULT_GESTURES[resolveGestureIndex(-60, 0)].label, 'Undo')
  assert.equal(DEFAULT_GESTURES[resolveGestureIndex(0, 60)].label, 'Move')
  assert.equal(DEFAULT_GESTURES[resolveGestureIndex(50, -50)].label, 'Rect')
  assert.equal(DEFAULT_GESTURES[resolveGestureIndex(50, 50)].label, 'Trim')
  assert.equal(DEFAULT_GESTURES[resolveGestureIndex(-50, 50)].label, 'Copy')
  assert.equal(DEFAULT_GESTURES[resolveGestureIndex(-50, -50)].label, 'Fit')
})

test('CopyGuided aligns rotated wall copy and auto-breaks destination wall cleanly', () => {
  const horizWall = { ...base, id: 'w_h', type: 'line', layerId: 'walls', x: 0, y: 0, x2: 12, y2: 0 }
  const vertWall = { ...base, id: 'w_v', type: 'line', layerId: 'walls', x: 20, y: 0, x2: 20, y2: 14 }
  const door = { ...base, id: 'd1', type: 'rect', layerId: 'doors', x: 4, y: -0.25, w: 2, h: 0.5 }
  const all = [horizWall, vertWall, door]

  const { guide, sourceAngle } = extractGuideForSources([door], all)
  assert.equal(guide?.entityId, 'w_h')
  assert.ok(Math.abs(sourceAngle) < 1e-6)

  const placement = computeGuidedPlacement([door], sourceAngle, { x: 19.6, y: 7 }, all, 2.8)
  assert.equal(placement.guide?.entityId, 'w_v')
  // Rotated 90 degrees to match vertical wall!
  assert.ok(Math.abs(placement.deltaAngle - Math.PI / 2) < 1e-4)
  assert.ok(Math.abs(placement.targetPoint.x - 20) < 1e-4)

  const res = applyGuidedCopyWithBreak(all, placement, new Set(), true)
  assert.equal(res.brokeWall, true)
  assert.equal(res.nextEntities.some((e) => e.id === 'w_v'), false)
  // Vertical wall split into 2 segments + original horiz wall + original door + 1 guided copy = 5
  assert.equal(res.nextEntities.length, 5)
})

test('CTB/STB plot style engine maps pens, lineweights, screening %, and feeds exportDocToSvg', () => {
  const doc = createDocument('PlotTest', false)
  const wall = { ...base, id: 'w1', type: 'line', layerId: 'walls', x: 0, y: 0, x2: 10, y2: 0 }
  const furn = { ...base, id: 'f1', type: 'line', layerId: 'furniture', x: 0, y: 2, x2: 4, y2: 2 }
  doc.entities = [wall, furn]

  const bold = getPlotTable('arch-bold.ctb')
  assert.equal(resolvePen(wall, doc.layers, bold).lineweightMm, 0.6)
  assert.equal(resolvePen(furn, doc.layers, bold).opacity, 0.45)

  const stb = BUILTIN_PLOT_TABLES['iso-named.stb']
  assert.equal(resolvePen(wall, doc.layers, stb).lineweightMm, 0.55)
  assert.equal(resolvePen(furn, doc.layers, stb).opacity, 0.45)

  const edited = updatePenInTable(bold, '7', { plotColor: '#0000ff', lineweightMm: 0.75 })
  assert.equal(resolvePen(wall, doc.layers, edited).stroke, '#0000ff')
  assert.equal(resolvePen(wall, doc.layers, edited).lineweightMm, 0.75)

  const svg = exportDocToSvg(doc, false, { plotTable: edited })
  assert.match(svg, /stroke="#0000ff"/)
  assert.match(svg, /stroke-opacity="0\.45"/)
})

test('PaperSpace MVIEW, Annotative Scale & Batch Publish produce consistent multi-scale outputs', () => {
  const doc = createDocument('SheetTest', true)
  const meta1 = defaultSheetMeta(doc, 'Layout1')
  const meta2 = defaultSheetMeta(doc, 'Layout2')
  assert.equal(meta1.viewports.length, 1)
  assert.equal(meta2.viewports.length, 2)
  assert.equal(meta2.viewports[0].scaleDenom, 100)
  assert.equal(meta2.viewports[1].scaleDenom, 25)

  // Annotative 2.5mm text in mm units: 1:100 -> 250mm world, 1:25 -> 62.5mm world (exact 4x ratio!)
  const h100 = annotativeWorldTextHeight(2.5, 100, 'mm')
  const h25 = annotativeWorldTextHeight(2.5, 25, 'mm')
  assert.equal(h100, 250)
  assert.equal(h25, 62.5)
  assert.equal(h100 / h25, 4)

  // Frozen layer inside viewport hides hatch entities in that viewport SVG only
  doc.entities.push({ ...base, id: 't_anno', type: 'text', layerId: 'text', x: 5, y: 5, text: 'ANNO', fontSize: 1.0, annotative: true })
  const vb = computeViewportWorldBox(meta2.viewports[0], doc.units)
  const svg1 = exportDocToSvg(doc, false, { plotTable: BUILTIN_PLOT_TABLES['monochrome.ctb'], frozenLayerIds: ['hatch'], viewBox: vb, vpScaleDenom: 100 })
  const svg2 = exportDocToSvg(doc, false, { plotTable: BUILTIN_PLOT_TABLES['monochrome.ctb'], frozenLayerIds: [], viewBox: vb, vpScaleDenom: 25 })
  assert.ok(svg1.includes('ANNO') && svg2.includes('ANNO'))
  const m1 = svg1.match(/font-size="([0-9.]+)"[^>]*>ANNO</)
  const m2 = svg2.match(/font-size="([0-9.]+)"[^>]*>ANNO</)
  assert.ok(m1 && m2 && Math.abs(Number(m1[1]) / Number(m2[1]) - 4) < 1e-3, `Expected 4x annotative scale ratio, got ${m1?.[1]} vs ${m2?.[1]}`)

  const html = buildBatchPublishHtml(doc, [{ meta: meta1, svgByViewport: { [meta1.viewports[0].id]: svg1 } }, { meta: meta2, svgByViewport: { [meta2.viewports[0].id]: svg1, [meta2.viewports[1].id]: svg2 } }], BUILTIN_PLOT_TABLES['monochrome.ctb'])
  assert.match(html, /A01 — Overall Floor Plan/)
  assert.match(html, /A02 — Plan &amp; Enlarged Detail/)
  assert.match(html, /SCALE 1:25/)
})
