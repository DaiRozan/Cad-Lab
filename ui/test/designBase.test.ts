import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { describe, it } from 'node:test'
import type { CadEntity } from '../src/autocad/types.ts'

const require = createRequire(import.meta.url)
const jiti = require('jiti')(import.meta.url)

const {
  buildBoxMesh,
  buildCylinderMesh,
  buildExtrudedPolygonMesh,
  buildRevolveProfileMesh,
  buildSphereMesh,
  buildSweepPathMesh,
  buildWedgeMesh,
  clearCustomMaterialPresets,
  clearCustomSolidNodeBuilders,
  compileDocToScene3D,
  computeFaceNormals,
  computeMeshBBox3D,
  computeMeshSurfaceArea,
  computeMeshVolume,
  convertLengthUnit,
  getBaseMaterialParams,
  registerMaterialPreset,
  registerSolidNodeBuilder,
  resolveDefaultEntityHeight,
  validateManifoldMesh,
} = jiti('../src/autocad/solid3d.ts')
const {
  compileDesignIRTo2D,
  compileDesignIRTo3D,
  computeDesignIRMetrics,
  validateDesignIR,
} = jiti('../src/autocad/designIR.ts')
const {
  classifyDesignPrompt,
  compilePromptToDesignIR,
  summarizeDocForAi,
} = jiti('../src/autocad/promptEngine.ts')
const { createDocument } = jiti('../src/autocad/geometry.ts')
const {
  clearPipelinePostProcessors,
  listPipelinePostProcessors,
  registerPipelinePostProcessor,
  runPromptDesignPipeline,
  unregisterPipelinePostProcessor,
} = jiti('../src/ai/designPipeline.ts')

function baseEntity(overrides: Partial<CadEntity> & Pick<CadEntity, 'id' | 'type'>): CadEntity {
  return {
    layerId: '0',
    color: 'ByLayer',
    linetype: 'ByLayer',
    lineweight: 0,
    transparency: 0,
    material: 'ByLayer',
    thickness: 0,
    ...overrides,
  }
}

describe('solid3d pure kernel', () => {
  it('builds manifold Box with exact volume, surface area, and bbox', () => {
    const mesh = buildBoxMesh(4, 3, 2)
    assert.equal(validateManifoldMesh(mesh).ok, true)
    assert.ok(Math.abs(computeMeshVolume(mesh) - 24) < 1e-6)
    assert.ok(Math.abs(computeMeshSurfaceArea(mesh) - 52) < 1e-6)
    const bb = computeMeshBBox3D(mesh)
    assert.deepEqual(bb, { minX: -2, minY: -1.5, minZ: -1, maxX: 2, maxY: 1.5, maxZ: 1 })
    assert.equal(computeFaceNormals(mesh).length, mesh.indices.length)
  })

  it('builds manifold Cylinder, Cone, Sphere, and Wedge close to analytic volumes', () => {
    const cyl = buildCylinderMesh(2, 2, 5, 48)
    assert.equal(validateManifoldMesh(cyl).ok, true)
    assert.ok(Math.abs(computeMeshVolume(cyl) - Math.PI * 4 * 5) < 0.3)

    const cone = buildCylinderMesh(3, 0, 6, 48)
    assert.equal(validateManifoldMesh(cone).ok, true)
    assert.ok(Math.abs(computeMeshVolume(cone) - (Math.PI * 9 * 6) / 3) < 0.25)

    const sphere = buildSphereMesh(2, 32, 24)
    assert.equal(validateManifoldMesh(sphere).ok, true)
    assert.ok(Math.abs(computeMeshVolume(sphere) - (4 / 3) * Math.PI * 8) < 0.5)

    const wedge = buildWedgeMesh(4, 3, 2)
    assert.equal(validateManifoldMesh(wedge).ok, true)
    assert.ok(Math.abs(computeMeshVolume(wedge) - 12) < 1e-6)
  })

  it('extrudes concave L-shape polygon with accurate volume and manifold mesh', () => {
    const lShape = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 1 },
      { x: 1, y: 1 },
      { x: 1, y: 4 },
      { x: 0, y: 4 },
    ]
    const mesh = buildExtrudedPolygonMesh(lShape, 2)
    // Area = 4*1 + 1*3 = 7 -> Volume = 14
    assert.equal(validateManifoldMesh(mesh).ok, true)
    assert.ok(Math.abs(computeMeshVolume(mesh) - 14) < 1e-5)
  })

  it('generates revolve and sweep meshes with positive volume and valid normals', () => {
    const rev = buildRevolveProfileMesh(
      [
        { r: 1, y: 0 },
        { r: 2, y: 0 },
        { r: 2, y: 3 },
        { r: 1, y: 3 },
        { r: 1, y: 0 },
      ],
      Math.PI * 2,
      24,
    )
    assert.ok(rev.indices.length > 0)
    assert.ok(computeMeshSurfaceArea(rev) > 20)

    const sweep = buildSweepPathMesh(
      [
        { x: 0, y: 0, z: 0 },
        { x: 5, y: 0, z: 0 },
        { x: 5, y: 3, z: 0 },
      ],
      0.5,
      12,
    )
    assert.ok(validateManifoldMesh(sweep).boundaryEdges === 0)
    assert.ok(computeMeshVolume(sweep) > 4)
  })

  it('resolves unit conversions, entity heights, and material registry hooks', () => {
    assert.ok(Math.abs(convertLengthUnit(1, 'm', 'mm') - 1000) < 1e-6)
    assert.ok(Math.abs(convertLengthUnit(1, 'ft', 'm') - 0.3048) < 1e-6)

    const wall = baseEntity({ id: 'w1', type: 'rect', layerId: 'walls' })
    assert.equal(resolveDefaultEntityHeight(wall, 'mm'), 2850)
    assert.equal(resolveDefaultEntityHeight(wall, 'ft'), 9)
    assert.equal(resolveDefaultEntityHeight(wall, 'm'), 2.85)

    registerMaterialPreset('titanium', { color: '#9ca3af', metalness: 0.92, roughness: 0.2 })
    const mat = getBaseMaterialParams('titanium', 'Realistic', '#fff')
    assert.equal(mat.metalness, 0.92)
    assert.equal(mat.color, '#9ca3af')
    clearCustomMaterialPresets()
  })

  it('compiles CadDocument to Scene3DReport and supports custom builder hooks', () => {
    const doc = createDocument('SceneTest', false)
    doc.units = 'm'
    doc.entities = [
      baseEntity({ id: 'r1', type: 'rect', layerId: 'walls', x: 0, y: 0, w: 4, h: 0.2, thickness: 3 }),
      baseEntity({
        id: 's1',
        type: 'circle',
        x: 6,
        y: 2,
        r: 1,
        solid3d: { kind: 'cone', radius: 1, radiusTop: 0, height: 3, segments: 24 },
      }),
      baseEntity({ id: 't1', type: 'text', layerId: 'text', x: 0, y: 0, text: 'Note' }),
    ]
    const scene = compileDocToScene3D(doc)
    assert.equal(scene.nodeCount, 2)
    assert.deepEqual(scene.skippedEntityIds, ['t1'])
    assert.ok(scene.totalVolume > 5)

    registerSolidNodeBuilder('text', (e, _d, _h, m) => [
      {
        id: `${e.id}_custom`,
        entityId: e.id,
        kind: 'box',
        layerId: e.layerId,
        transform: { position: { x: 0, y: 0.5, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } },
        size: { width: 1, height: 1, depth: 1 },
        material: m,
        wireframe: false,
        castShadow: false,
        receiveShadow: false,
        bbox3d: { minX: -0.5, minY: 0, minZ: -0.5, maxX: 0.5, maxY: 1, maxZ: 0.5 },
        volume: 1,
        surfaceArea: 6,
      },
    ])
    assert.equal(compileDocToScene3D(doc).nodeCount, 3)
    clearCustomSolidNodeBuilders()
  })
})

describe('designIR & promptEngine base', () => {
  it('validates DesignIR, clamps bad bounds, and rejects empty payloads', () => {
    assert.equal(validateDesignIR(null).ok, false)
    assert.equal(validateDesignIR({ title: 'Empty', mode: '2d-plan', units: 'ft', rooms: [], walls: [], solids: [] }).ok, false)

    const res = validateDesignIR({
      title: 'Test Box',
      mode: '3d-solid',
      units: 'm',
      footprint: { w: 4, d: 4 },
      solids: [{ kind: 'box', x: 0, y: 0, z: 0, width: 2, depth: 3, height: 4 }],
    })
    assert.equal(res.ok, true)
    if (res.ok) {
      const m = computeDesignIRMetrics(res.ir)
      assert.equal(m.solidCount, 1)
      assert.ok(Math.abs(m.totalSolidVolume - 24) < 0.01)
    }
  })

  it('classifies 2D, 3D primitive, and hybrid prompts across units', () => {
    const p2d = classifyDesignPrompt('3BHK 36x24 ft floor plan')
    assert.equal(p2d.mode, '2d-plan')
    assert.equal(p2d.units, 'ft')
    assert.equal(p2d.bhk, 3)
    assert.equal(p2d.width, 36)
    assert.equal(p2d.depth, 24)

    const p3d = classifyDesignPrompt('3D steel cylinder r=2 h=8 m')
    assert.equal(p3d.mode, '3d-solid')
    assert.equal(p3d.primitive, 'cylinder')
    assert.equal(p3d.units, 'm')
    assert.equal(p3d.radius, 2)
    assert.equal(p3d.height, 8)
    assert.equal(p3d.material, 'steel')

    const pCube = classifyDesignPrompt('cube 5 mm')
    assert.equal(pCube.mode, '3d-solid')
    assert.equal(pCube.units, 'mm')
    assert.equal(pCube.width, 5)
    assert.equal(pCube.height, 5)

    const pBoxM = classifyDesignPrompt('box 10x6x4 m', 'ft')
    assert.equal(pBoxM.mode, '3d-solid')
    assert.equal(pBoxM.units, 'm')
    assert.equal(pBoxM.width, 10)
    assert.equal(pBoxM.depth, 6)
    assert.equal(pBoxM.height, 4)

    const pBoxCompactM = classifyDesignPrompt('box 10x6x4m', 'ft')
    assert.equal(pBoxCompactM.units, 'm')

    const pHybrid = classifyDesignPrompt('2BHK 30x20 plan with concrete cylinder r=1 h=9')
    assert.equal(pHybrid.mode, 'hybrid')
    assert.equal(pHybrid.primitive, 'cylinder')
  })

  it('compiles prompts into both 2D entities and 3D scene reports from one IR', () => {
    const irBox = compilePromptToDesignIR('box 10x6x4 m')
    const entsBox = compileDesignIRTo2D(irBox)
    const sceneBox = compileDesignIRTo3D(irBox)
    assert.ok(entsBox.some((e) => e.solid3d?.kind === 'box'))
    assert.ok(sceneBox.nodes.some((n) => n.kind === 'box' && Math.abs(n.volume - 240) < 1e-3))

    const irPlan = compilePromptToDesignIR('2BHK 30x20 ft')
    const entsPlan = compileDesignIRTo2D(irPlan)
    const scenePlan = compileDesignIRTo3D(irPlan)
    assert.ok(entsPlan.some((e) => e.layerId === 'walls'))
    assert.ok(entsPlan.some((e) => e.type === 'block' && e.attribs?.TAG))
    assert.ok(entsPlan.some((e) => e.type === 'dimension'))
    assert.ok(scenePlan.nodeCount >= 8)
  })

  it('summarizes CadDocument compactly for AI editing context', () => {
    const doc = createDocument('Office', false)
    doc.entities = [
      baseEntity({ id: 'w1', type: 'rect', layerId: 'walls', x: 0, y: 0, w: 12, h: 0.3 }),
      baseEntity({ id: 't1', type: 'text', layerId: 'text', x: 2, y: 2, text: 'Reception' }),
    ]
    const summary = summarizeDocForAi(doc)
    assert.match(summary, /Doc="Office"/)
    assert.match(summary, /entities=2/)
    assert.match(summary, /Reception/)
  })
})

describe('designPipeline orchestrator', () => {
  it('never mutates input doc and returns valid 2D/3D output in local mode', async () => {
    const doc = createDocument('PipeTest', false)
    const before = baseEntity({ id: 'orig', type: 'line', x: 0, y: 0, x2: 5, y2: 0 })
    doc.entities = [before]
    const res = await runPromptDesignPipeline({
      cfg: { provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', apiKey: '', model: 'openai/gpt-4o-mini' },
      doc,
      prompt: '3D cone r=3 h=6 m',
      forceLocal: true,
    })
    assert.equal(res.ok, true)
    assert.equal(res.source, 'local-engine')
    assert.equal(res.mode, '3d-solid')
    assert.equal(res.usedFallback, false)
    assert.equal(doc.entities.length, 1)
    assert.equal(doc.entities[0].id, 'orig')
    assert.ok(res.proposedEntities.some((e: CadEntity) => e.solid3d?.kind === 'cone'))
    assert.ok(res.scene3d.totalVolume > 50)
  })

  it('runs registered post-processor hooks and isolates hook errors safely', async () => {
    clearPipelinePostProcessors()
    registerPipelinePostProcessor('tag_summary', ({ result }) => ({
      ...result,
      summary: `${result.summary} [HOOKED]`,
    }))
    registerPipelinePostProcessor('faulty_hook', () => {
      throw new Error('boom')
    })
    assert.deepEqual(listPipelinePostProcessors(), ['tag_summary', 'faulty_hook'])

    const doc = createDocument('HookTest', false)
    const res = await runPromptDesignPipeline({
      cfg: { provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', apiKey: '', model: 'openai/gpt-4o-mini' },
      doc,
      prompt: '2BHK 30x20 ft',
      forceLocal: true,
    })
    assert.equal(res.ok, true)
    assert.match(res.summary, /\[HOOKED\]/)
    assert.ok(res.warnings.some((w: string) => w.includes('faulty_hook')))

    unregisterPipelinePostProcessor('faulty_hook')
    clearPipelinePostProcessors()
    assert.equal(listPipelinePostProcessors().length, 0)
  })
})
