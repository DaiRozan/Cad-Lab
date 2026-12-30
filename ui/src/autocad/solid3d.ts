// Pure headless 3D geometry & scene graph kernel (zero DOM, React, or Three.js dependencies).
// Shared base for CadViewport3D, cad-lab-core, and contributor PRs (#47-#58).

import { getBlockDef } from './blocks'
import { resolveColor } from './geometry'
import type { CadDocument, CadEntity, EntityType, Solid3DSpec, SolidPrimitiveKind, Vec2, VisualStyle } from './types'

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface BBox3D {
  minX: number
  minY: number
  minZ: number
  maxX: number
  maxY: number
  maxZ: number
}

export interface TriangleMesh {
  /** Flat vertex buffer [x0, y0, z0, x1, y1, z1, ...] */
  positions: number[]
  /** Triangle index buffer [i0, i1, i2, ...] */
  indices: number[]
}

export interface MaterialPreset3D {
  color: string
  roughness: number
  metalness: number
  opacity: number
  transparent: boolean
}

export interface SolidNodeTransform {
  position: Vec3
  rotation: Vec3 // Euler XYZ radians (Three.js Y-up space)
  scale: Vec3
}

export type SceneNodeKind = SolidPrimitiveKind | 'extruded_polygon' | 'revolve' | 'sweep' | 'segment'

export interface SceneNode3D {
  id: string
  entityId: string
  kind: SceneNodeKind
  layerId: string
  transform: SolidNodeTransform
  size: { width: number; height: number; depth: number }
  solid3d?: Solid3DSpec
  material: MaterialPreset3D
  wireframe: boolean
  castShadow: boolean
  receiveShadow: boolean
  mesh?: TriangleMesh
  bbox3d: BBox3D
  volume: number
  surfaceArea: number
}

export interface Scene3DReport {
  nodes: SceneNode3D[]
  bounds: BBox3D
  center: Vec3
  span: Vec3
  totalVolume: number
  totalSurfaceArea: number
  nodeCount: number
  skippedEntityIds: string[]
}

export type CustomSolidNodeBuilder = (
  entity: CadEntity,
  doc: CadDocument,
  height: number,
  material: MaterialPreset3D,
) => SceneNode3D[] | null

const customMaterialPresets = new Map<string, Partial<MaterialPreset3D>>()
const customNodeBuilders = new Map<EntityType, CustomSolidNodeBuilder>()

const DEFAULT_MATERIAL_PRESETS: Record<string, Partial<MaterialPreset3D>> = {
  concrete: { color: '#94a3b8', roughness: 0.9, metalness: 0.04 },
  brick: { color: '#b45348', roughness: 0.88, metalness: 0.02 },
  wood: { color: '#a16f45', roughness: 0.72, metalness: 0.03 },
  glass: { color: '#60a5fa', roughness: 0.12, metalness: 0.1, opacity: 0.45, transparent: true },
  steel: { color: '#cbd5e1', roughness: 0.28, metalness: 0.85 },
  aluminum: { color: '#d1d5db', roughness: 0.32, metalness: 0.78 },
  pla: { color: '#38bdf8', roughness: 0.55, metalness: 0.05 },
}

export function registerMaterialPreset(name: string, preset: Partial<MaterialPreset3D>): void {
  const key = name.trim().toLowerCase()
  if (!key) return
  customMaterialPresets.set(key, { ...preset })
}

export function clearCustomMaterialPresets(): void {
  customMaterialPresets.clear()
}

export function registerSolidNodeBuilder(type: EntityType, builder: CustomSolidNodeBuilder): void {
  customNodeBuilders.set(type, builder)
}

export function clearCustomSolidNodeBuilders(): void {
  customNodeBuilders.clear()
}

export function convertLengthUnit(value: number, from: CadDocument['units'], to: CadDocument['units']): number {
  if (from === to) return value
  const toMeters = (v: number, u: CadDocument['units']) => (u === 'mm' ? v / 1000 : u === 'ft' ? v * 0.3048 : v)
  const fromMeters = (v: number, u: CadDocument['units']) => (u === 'mm' ? v * 1000 : u === 'ft' ? v / 0.3048 : v)
  return fromMeters(toMeters(value, from), to)
}

export function resolveDefaultEntityHeight(entity: CadEntity, units: CadDocument['units']): number {
  if (entity.solid3d && Number.isFinite(entity.solid3d.height) && entity.solid3d.height > 0) {
    return entity.solid3d.height
  }
  if (Number.isFinite(entity.thickness) && entity.thickness > 0) return entity.thickness
  const wallH = units === 'mm' ? 2850 : units === 'ft' ? 9 : 2.85
  const doorH = units === 'mm' ? 2100 : units === 'ft' ? 7 : 2.1
  const winH = units === 'mm' ? 1200 : units === 'ft' ? 4 : 1.2
  const minSlab = units === 'mm' ? 80 : units === 'ft' ? 0.25 : 0.12
  if (entity.layerId === 'walls') return wallH
  if (entity.layerId === 'doors' || (entity.type === 'block' && entity.blockName === 'Door')) return doorH
  if (entity.layerId === 'windows' || (entity.type === 'block' && entity.blockName === 'Window')) return winH
  return minSlab
}

export function getBaseMaterialParams(
  materialName: string,
  style: VisualStyle,
  fallbackColor: string,
  layerId?: string,
  isSelected = false,
): MaterialPreset3D {
  const key = materialName.trim().toLowerCase()
  const override = customMaterialPresets.get(key) ?? DEFAULT_MATERIAL_PRESETS[key]
  const conceptual = style === 'Conceptual'
  const realistic = style === 'Realistic'

  let color = fallbackColor
  if (!isSelected && override?.color) {
    color = override.color
  } else if (!isSelected && layerId === 'walls') {
    if (conceptual) color = '#6b85a8'
    else if (realistic) color = '#b8bdc7'
  }

  const baseTransparent = override?.transparent ?? (conceptual && layerId === 'walls')
  const baseOpacity = override?.opacity ?? (conceptual && layerId === 'walls' ? 0.84 : 1)

  return {
    color: isSelected ? '#38bdf8' : color,
    roughness: override?.roughness ?? (realistic ? 0.55 : 0.65),
    metalness: override?.metalness ?? (realistic ? 0.12 : 0.2),
    opacity: baseOpacity,
    transparent: baseTransparent || baseOpacity < 1,
  }
}

function emptyBBox3D(): BBox3D {
  return {
    minX: Infinity,
    minY: Infinity,
    minZ: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
    maxZ: -Infinity,
  }
}

export function mergeBBox3D(a: BBox3D, b: BBox3D): BBox3D {
  if (!Number.isFinite(a.minX)) return { ...b }
  if (!Number.isFinite(b.minX)) return { ...a }
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    minZ: Math.min(a.minZ, b.minZ),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
    maxZ: Math.max(a.maxZ, b.maxZ),
  }
}

export function computeMeshBBox3D(mesh: TriangleMesh): BBox3D {
  const b = emptyBBox3D()
  for (let i = 0; i + 2 < mesh.positions.length; i += 3) {
    const x = mesh.positions[i]
    const y = mesh.positions[i + 1]
    const z = mesh.positions[i + 2]
    if (x < b.minX) b.minX = x
    if (y < b.minY) b.minY = y
    if (z < b.minZ) b.minZ = z
    if (x > b.maxX) b.maxX = x
    if (y > b.maxY) b.maxY = y
    if (z > b.maxZ) b.maxZ = z
  }
  return Number.isFinite(b.minX) ? b : { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 }
}

export function translateBBox3D(bbox: BBox3D, t: Vec3): BBox3D {
  return {
    minX: bbox.minX + t.x,
    minY: bbox.minY + t.y,
    minZ: bbox.minZ + t.z,
    maxX: bbox.maxX + t.x,
    maxY: bbox.maxY + t.y,
    maxZ: bbox.maxZ + t.z,
  }
}

function getVertex(positions: number[], idx: number): Vec3 {
  const o = idx * 3
  return { x: positions[o], y: positions[o + 1], z: positions[o + 2] }
}

/** Flat per-triangle unit normals [nx0, ny0, nz0, ...] matching indices.length / 3. */
export function computeFaceNormals(mesh: TriangleMesh): number[] {
  const normals: number[] = []
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const a = getVertex(mesh.positions, mesh.indices[i])
    const b = getVertex(mesh.positions, mesh.indices[i + 1])
    const c = getVertex(mesh.positions, mesh.indices[i + 2])
    const abx = b.x - a.x
    const aby = b.y - a.y
    const abz = b.z - a.z
    const acx = c.x - a.x
    const acy = c.y - a.y
    const acz = c.z - a.z
    const nx = aby * acz - abz * acy
    const ny = abz * acx - abx * acz
    const nz = abx * acy - aby * acx
    const len = Math.hypot(nx, ny, nz)
    if (len > 1e-12) normals.push(nx / len, ny / len, nz / len)
    else normals.push(0, 1, 0)
  }
  return normals
}

export function computeMeshSurfaceArea(mesh: TriangleMesh): number {
  let area = 0
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const a = getVertex(mesh.positions, mesh.indices[i])
    const b = getVertex(mesh.positions, mesh.indices[i + 1])
    const c = getVertex(mesh.positions, mesh.indices[i + 2])
    const abx = b.x - a.x
    const aby = b.y - a.y
    const abz = b.z - a.z
    const acx = c.x - a.x
    const acy = c.y - a.y
    const acz = c.z - a.z
    const cx = aby * acz - abz * acy
    const cy = abz * acx - abx * acz
    const cz = abx * acy - aby * acx
    area += 0.5 * Math.hypot(cx, cy, cz)
  }
  return area
}

/** Signed divergence-theorem volume (positive for outward-wound closed manifold meshes). */
export function computeMeshVolume(mesh: TriangleMesh): number {
  let vol6 = 0
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const a = getVertex(mesh.positions, mesh.indices[i])
    const b = getVertex(mesh.positions, mesh.indices[i + 1])
    const c = getVertex(mesh.positions, mesh.indices[i + 2])
    vol6 +=
      a.x * (b.y * c.z - b.z * c.y) +
      a.y * (b.z * c.x - b.x * c.z) +
      a.z * (b.x * c.y - b.y * c.x)
  }
  return Math.abs(vol6) / 6
}

export interface ManifoldReport {
  ok: boolean
  vertexCount: number
  triangleCount: number
  boundaryEdges: number
  nonManifoldEdges: number
  degenerateTriangles: number
}

export function validateManifoldMesh(mesh: TriangleMesh): ManifoldReport {
  const edgeCounts = new Map<string, number>()
  const vertexMap = new Map<string, number>()
  const canonicalId = (idx: number): number => {
    const p = getVertex(mesh.positions, idx)
    const key = `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)},${Math.round(p.z * 1e5)}`
    const existing = vertexMap.get(key)
    if (existing !== undefined) return existing
    vertexMap.set(key, idx)
    return idx
  }

  let degenerateTriangles = 0
  let triangleCount = 0
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    triangleCount++
    const a = canonicalId(mesh.indices[i])
    const b = canonicalId(mesh.indices[i + 1])
    const c = canonicalId(mesh.indices[i + 2])
    if (a === b || b === c || c === a) {
      degenerateTriangles++
      continue
    }
    const edges: [number, number][] = [
      [a, b],
      [b, c],
      [c, a],
    ]
    for (const [u, v] of edges) {
      const k = u < v ? `${u}:${v}` : `${v}:${u}`
      edgeCounts.set(k, (edgeCounts.get(k) ?? 0) + 1)
    }
  }

  let boundaryEdges = 0
  let nonManifoldEdges = 0
  for (const count of edgeCounts.values()) {
    if (count === 1) boundaryEdges++
    else if (count > 2) nonManifoldEdges++
  }

  return {
    ok: triangleCount > 0 && boundaryEdges === 0 && nonManifoldEdges === 0 && degenerateTriangles === 0,
    vertexCount: Math.floor(mesh.positions.length / 3),
    triangleCount,
    boundaryEdges,
    nonManifoldEdges,
    degenerateTriangles,
  }
}

/** Centered box mesh in Y-up coordinates (matches Three.js BoxGeometry args [w, h, d]). */
export function buildBoxMesh(width: number, height: number, depth: number): TriangleMesh {
  const hw = Math.max(1e-4, Math.abs(width)) / 2
  const hh = Math.max(1e-4, Math.abs(height)) / 2
  const hd = Math.max(1e-4, Math.abs(depth)) / 2
  const positions = [
    -hw, -hh,  hd, // 0 front-bl
     hw, -hh,  hd, // 1 front-br
     hw,  hh,  hd, // 2 front-tr
    -hw,  hh,  hd, // 3 front-tl
    -hw, -hh, -hd, // 4 back-bl
     hw, -hh, -hd, // 5 back-br
     hw,  hh, -hd, // 6 back-tr
    -hw,  hh, -hd, // 7 back-tl
  ]
  const indices = [
    0, 1, 2, 0, 2, 3, // front (+Z)
    5, 4, 7, 5, 7, 6, // back (-Z)
    4, 0, 3, 4, 3, 7, // left (-X)
    1, 5, 6, 1, 6, 2, // right (+X)
    3, 2, 6, 3, 6, 7, // top (+Y)
    4, 5, 1, 4, 1, 0, // bottom (-Y)
  ]
  return { positions, indices }
}

/** Centered cylinder or cone mesh in Y-up coordinates (radiusTop = 0 produces a closed cone). */
export function buildCylinderMesh(
  radiusBottom: number,
  radiusTop: number,
  height: number,
  segments = 24,
): TriangleMesh {
  const rb = Math.max(0, Math.abs(radiusBottom))
  const rt = Math.max(0, Math.abs(radiusTop))
  const hh = Math.max(1e-4, Math.abs(height)) / 2
  const segs = Math.max(6, Math.min(96, Math.round(segments)))

  const positions: number[] = []
  const indices: number[] = []

  const hasBottom = rb > 1e-6
  const hasTop = rt > 1e-6
  if (!hasBottom && !hasTop) return buildBoxMesh(0.1, height, 0.1)

  if (hasBottom && hasTop) {
    // Bottom ring (0..segs-1) and top ring (segs..2*segs-1)
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2
      positions.push(Math.cos(a) * rb, -hh, Math.sin(a) * rb)
    }
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2
      positions.push(Math.cos(a) * rt, hh, Math.sin(a) * rt)
    }
    const botCenter = positions.length / 3
    positions.push(0, -hh, 0)
    const topCenter = positions.length / 3
    positions.push(0, hh, 0)

    for (let i = 0; i < segs; i++) {
      const n = (i + 1) % segs
      const b0 = i
      const b1 = n
      const t0 = segs + i
      const t1 = segs + n
      // Outward side faces (counter-clockwise looking from outside)
      indices.push(b0, t0, t1, b0, t1, b1)
      // Bottom cap (-Y outward)
      indices.push(botCenter, b0, b1)
      // Top cap (+Y outward)
      indices.push(topCenter, t1, t0)
    }
  } else {
    // Cone (single apex)
    const r = hasBottom ? rb : rt
    const ringY = hasBottom ? -hh : hh
    const apexY = hasBottom ? hh : -hh
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2
      positions.push(Math.cos(a) * r, ringY, Math.sin(a) * r)
    }
    const baseCenter = positions.length / 3
    positions.push(0, ringY, 0)
    const apex = positions.length / 3
    positions.push(0, apexY, 0)

    for (let i = 0; i < segs; i++) {
      const n = (i + 1) % segs
      if (hasBottom) {
        indices.push(i, apex, n)
        indices.push(baseCenter, i, n)
      } else {
        indices.push(i, n, apex)
        indices.push(baseCenter, n, i)
      }
    }
  }

  return { positions, indices }
}

/** Closed UV sphere mesh centered at origin (shared poles keep manifold topology). */
export function buildSphereMesh(radius: number, widthSegments = 20, heightSegments = 12): TriangleMesh {
  const r = Math.max(1e-4, Math.abs(radius))
  const wSegs = Math.max(8, Math.min(64, Math.round(widthSegments)))
  const hSegs = Math.max(6, Math.min(48, Math.round(heightSegments)))
  const positions: number[] = []
  const indices: number[] = []

  const northPole = 0
  positions.push(0, r, 0)
  for (let lat = 1; lat < hSegs; lat++) {
    const phi = (lat / hSegs) * Math.PI
    const y = r * Math.cos(phi)
    const ringR = r * Math.sin(phi)
    for (let lon = 0; lon < wSegs; lon++) {
      const theta = (lon / wSegs) * Math.PI * 2
      positions.push(Math.cos(theta) * ringR, y, Math.sin(theta) * ringR)
    }
  }
  const southPole = positions.length / 3
  positions.push(0, -r, 0)

  const ringStart = (lat: number) => 1 + (lat - 1) * wSegs
  // North cap
  for (let lon = 0; lon < wSegs; lon++) {
    const next = (lon + 1) % wSegs
    indices.push(northPole, ringStart(1) + next, ringStart(1) + lon)
  }
  // Middle bands
  for (let lat = 1; lat < hSegs - 1; lat++) {
    const r0 = ringStart(lat)
    const r1 = ringStart(lat + 1)
    for (let lon = 0; lon < wSegs; lon++) {
      const next = (lon + 1) % wSegs
      indices.push(r0 + lon, r0 + next, r1 + next)
      indices.push(r0 + lon, r1 + next, r1 + lon)
    }
  }
  // South cap
  const lastRing = ringStart(hSegs - 1)
  for (let lon = 0; lon < wSegs; lon++) {
    const next = (lon + 1) % wSegs
    indices.push(southPole, lastRing + lon, lastRing + next)
  }

  return { positions, indices }
}

/** Closed right-triangular wedge (sloped roof / ramp / mechanical gusset). */
export function buildWedgeMesh(width: number, height: number, depth: number): TriangleMesh {
  const hw = Math.max(1e-4, Math.abs(width)) / 2
  const hh = Math.max(1e-4, Math.abs(height)) / 2
  const hd = Math.max(1e-4, Math.abs(depth)) / 2
  const positions = [
    -hw, -hh,  hd, // 0 front-bl
     hw, -hh,  hd, // 1 front-br
    -hw,  hh,  hd, // 2 front-tl
    -hw, -hh, -hd, // 3 back-bl
     hw, -hh, -hd, // 4 back-br
    -hw,  hh, -hd, // 5 back-tl
  ]
  const indices = [
    0, 1, 2, // front tri (+Z)
    4, 3, 5, // back tri (-Z)
    3, 0, 2, 3, 2, 5, // vertical back-left (-X)
    3, 4, 1, 3, 1, 0, // bottom (-Y)
    1, 4, 5, 1, 5, 2, // sloped ramp (+X/+Y)
  ]
  return { positions, indices }
}

function signedArea2D(pts: Vec2[]): number {
  let s = 0
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    s += a.x * b.y - b.x * a.y
  }
  return s * 0.5
}

function pointInTriangle2D(p: Vec2, a: Vec2, b: Vec2, c: Vec2): boolean {
  const cross = (u: Vec2, v: Vec2, w: Vec2) => (v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x)
  const d1 = cross(p, a, b)
  const d2 = cross(p, b, c)
  const d3 = cross(p, c, a)
  const hasNeg = d1 < -1e-9 || d2 < -1e-9 || d3 < -1e-9
  const hasPos = d1 > 1e-9 || d2 > 1e-9 || d3 > 1e-9
  return !(hasNeg && hasPos)
}

/** Ear-clipping triangulation for a simple CCW 2D polygon. Returns index triples. */
export function triangulatePolygon2D(rawPoints: Vec2[]): number[] {
  const n = rawPoints.length
  if (n < 3) return []
  const ccw = signedArea2D(rawPoints) >= 0
  const idx = Array.from({ length: n }, (_, i) => (ccw ? i : n - 1 - i))
  const tris: number[] = []
  let guard = 0

  while (idx.length > 3 && guard < n * n + 8) {
    guard++
    let clipped = false
    for (let i = 0; i < idx.length; i++) {
      const prev = idx[(i + idx.length - 1) % idx.length]
      const curr = idx[i]
      const next = idx[(i + 1) % idx.length]
      const a = rawPoints[prev]
      const b = rawPoints[curr]
      const c = rawPoints[next]
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
      if (cross <= 1e-9) continue

      let hasInside = false
      for (let j = 0; j < idx.length; j++) {
        const test = idx[j]
        if (test === prev || test === curr || test === next) continue
        if (pointInTriangle2D(rawPoints[test], a, b, c)) {
          hasInside = true
          break
        }
      }
      if (!hasInside) {
        if (ccw) tris.push(prev, curr, next)
        else tris.push(prev, next, curr)
        idx.splice(i, 1)
        clipped = true
        break
      }
    }
    if (!clipped) break
  }

  if (idx.length === 3) {
    if (ccw) tris.push(idx[0], idx[1], idx[2])
    else tris.push(idx[0], idx[2], idx[1])
  }
  return tris
}

/** Extrudes a closed 2D CAD polygon (x, y) upward along Y (0..height), mapped to Three.js (x, y, -z). */
export function buildExtrudedPolygonMesh(rawPoints: Vec2[], height: number): TriangleMesh {
  const pts = rawPoints.filter((p, i) => {
    const prev = rawPoints[(i + rawPoints.length - 1) % rawPoints.length]
    return rawPoints.length <= 3 || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-6
  })
  if (pts.length < 3) return buildBoxMesh(0.1, height, 0.1)

  const h = Math.max(1e-4, Math.abs(height))
  const area = signedArea2D(pts)
  const ccwPts = area >= 0 ? pts : [...pts].reverse()
  const capTris = triangulatePolygon2D(ccwPts)
  const n = ccwPts.length

  const positions: number[] = []
  const indices: number[] = []
  // Bottom ring (0..n-1) at y=0, top ring (n..2n-1) at y=h
  for (const p of ccwPts) positions.push(p.x, 0, -p.y)
  for (const p of ccwPts) positions.push(p.x, h, -p.y)

  // Note: mapping CAD (x, y) -> Three.js (x, y_up, -y) reflects handedness,
  // so 2D CCW triples (a, b, c) orient toward +Y when kept as (n+a, n+b, n+c).
  // Bottom cap (-Y outward) & top cap (+Y outward)
  for (let i = 0; i + 2 < capTris.length; i += 3) {
    const a = capTris[i]
    const b = capTris[i + 1]
    const c = capTris[i + 2]
    indices.push(a, c, b)
    indices.push(n + a, n + b, n + c)
  }

  // Side walls (outward normals after y -> -z handedness flip)
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n
    indices.push(i, next, n + next)
    indices.push(i, n + next, n + i)
  }

  return { positions, indices }
}

/** Revolves a 2D (r, y) profile around the Y axis (base geometry kernel for issue #56). */
export function buildRevolveProfileMesh(
  profile: { r: number; y: number }[],
  angleRad = Math.PI * 2,
  segments = 24,
): TriangleMesh {
  if (profile.length < 2) return buildBoxMesh(0.1, 0.1, 0.1)
  const clampedAngle = Math.max(Math.PI / 18, Math.min(Math.PI * 2, Math.abs(angleRad)))
  const full = Math.abs(clampedAngle - Math.PI * 2) < 1e-4
  const segs = Math.max(6, Math.min(72, Math.round(segments)))
  const ringCols = full ? segs : segs + 1
  const m = profile.length

  const positions: number[] = []
  const indices: number[] = []
  for (let s = 0; s < ringCols; s++) {
    const theta = (s / segs) * clampedAngle
    const ct = Math.cos(theta)
    const st = Math.sin(theta)
    for (let k = 0; k < m; k++) {
      const r = Math.max(0, profile[k].r)
      positions.push(r * ct, profile[k].y, r * st)
    }
  }

  for (let s = 0; s < segs; s++) {
    const ns = full ? (s + 1) % segs : s + 1
    for (let k = 0; k < m - 1; k++) {
      const a = s * m + k
      const b = ns * m + k
      const c = ns * m + k + 1
      const d = s * m + k + 1
      indices.push(a, c, b, a, d, c)
    }
  }

  return { positions, indices }
}

function normalizeVec3(v: Vec3): Vec3 {
  const l = Math.hypot(v.x, v.y, v.z)
  return l > 1e-9 ? { x: v.x / l, y: v.y / l, z: v.z / l } : { x: 0, y: 1, z: 0 }
}

function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }
}

/** Sweeps a circular cross-section along a 3D path (base geometry kernel for issue #56). */
export function buildSweepPathMesh(path: Vec3[], radius: number, radialSegments = 12): TriangleMesh {
  if (path.length < 2) return buildCylinderMesh(radius, radius, radius * 2, radialSegments)
  const r = Math.max(1e-4, Math.abs(radius))
  const segs = Math.max(6, Math.min(36, Math.round(radialSegments)))
  const positions: number[] = []
  const indices: number[] = []

  for (let i = 0; i < path.length; i++) {
    const p = path[i]
    const prev = path[Math.max(0, i - 1)]
    const next = path[Math.min(path.length - 1, i + 1)]
    const tangent = normalizeVec3({ x: next.x - prev.x, y: next.y - prev.y, z: next.z - prev.z })
    const ref = Math.abs(tangent.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 }
    const normal = normalizeVec3(crossVec3(tangent, ref))
    const binormal = normalizeVec3(crossVec3(tangent, normal))

    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2
      const ca = Math.cos(a) * r
      const sa = Math.sin(a) * r
      positions.push(
        p.x + normal.x * ca + binormal.x * sa,
        p.y + normal.y * ca + binormal.y * sa,
        p.z + normal.z * ca + binormal.z * sa,
      )
    }
  }

  for (let i = 0; i < path.length - 1; i++) {
    const r0 = i * segs
    const r1 = (i + 1) * segs
    for (let s = 0; s < segs; s++) {
      const ns = (s + 1) % segs
      indices.push(r0 + s, r0 + ns, r1 + ns)
      indices.push(r0 + s, r1 + ns, r1 + s)
    }
  }

  // End caps
  const startCenter = positions.length / 3
  positions.push(path[0].x, path[0].y, path[0].z)
  const endIdx = (path.length - 1) * segs
  const endCenter = positions.length / 3
  const last = path[path.length - 1]
  positions.push(last.x, last.y, last.z)
  for (let s = 0; s < segs; s++) {
    const ns = (s + 1) % segs
    indices.push(startCenter, ns, s)
    indices.push(endCenter, endIdx + s, endIdx + ns)
  }

  return { positions, indices }
}

function buildNodeFromMesh(
  id: string,
  entity: CadEntity,
  kind: SceneNodeKind,
  transform: SolidNodeTransform,
  size: { width: number; height: number; depth: number },
  material: MaterialPreset3D,
  wireframe: boolean,
  mesh: TriangleMesh,
): SceneNode3D {
  const localBox = computeMeshBBox3D(mesh)
  return {
    id,
    entityId: entity.id,
    kind,
    layerId: entity.layerId,
    transform,
    size,
    solid3d: entity.solid3d,
    material,
    wireframe,
    castShadow: true,
    receiveShadow: true,
    mesh,
    bbox3d: translateBBox3D(localBox, transform.position),
    volume: computeMeshVolume(mesh),
    surfaceArea: computeMeshSurfaceArea(mesh),
  }
}

export function buildSolid3DMesh(spec: Solid3DSpec): TriangleMesh {
  const h = Math.max(0.05, Math.abs(spec.height))
  const segs = spec.segments ?? 24
  if (spec.kind === 'cylinder') {
    const r = Math.max(0.05, spec.radius ?? (spec.width ? spec.width / 2 : 1))
    return buildCylinderMesh(r, spec.radiusTop ?? r, h, segs)
  }
  if (spec.kind === 'cone') {
    const r = Math.max(0.05, spec.radius ?? (spec.width ? spec.width / 2 : 1))
    return buildCylinderMesh(r, spec.radiusTop ?? 0, h, segs)
  }
  if (spec.kind === 'sphere') {
    const r = Math.max(0.05, spec.radius ?? h / 2)
    return buildSphereMesh(r, segs, Math.max(8, Math.round(segs * 0.6)))
  }
  if (spec.kind === 'wedge') {
    const w = Math.max(0.05, spec.width ?? 2)
    const d = Math.max(0.05, spec.depth ?? 2)
    return buildWedgeMesh(w, h, d)
  }
  const w = Math.max(0.05, spec.width ?? 2)
  const d = Math.max(0.05, spec.depth ?? w)
  return buildBoxMesh(w, h, d)
}

/**
 * Compiles all visible (non-frozen) entities in a CadDocument into a headless Scene3DReport.
 * Coordinates map CAD (x, y) -> Three.js Y-up (x, elevation + h/2, -y).
 */
export function compileDocToScene3D(doc: CadDocument, selectedIds?: Set<string>): Scene3DReport {
  const wireframe = doc.visualStyle === 'Wireframe'
  const visibleLayers = new Set(doc.layers.filter((l) => l.visible && !l.frozen).map((l) => l.id))
  const nodes: SceneNode3D[] = []
  const skippedEntityIds: string[] = []
  let bounds = emptyBBox3D()
  let totalVolume = 0
  let totalSurfaceArea = 0

  const addNode = (node: SceneNode3D) => {
    nodes.push(node)
    bounds = mergeBBox3D(bounds, node.bbox3d)
    totalVolume += node.volume
    totalSurfaceArea += node.surfaceArea
  }

  for (const e of doc.entities) {
    if (!visibleLayers.has(e.layerId)) continue
    const isSel = selectedIds?.has(e.id) ?? false
    const rawColor = resolveColor(e, doc.layers)
    const h = resolveDefaultEntityHeight(e, doc.units)
    const material = getBaseMaterialParams(e.material, doc.visualStyle, rawColor, e.layerId, isSel)

    const customBuilder = customNodeBuilders.get(e.type)
    if (customBuilder) {
      const custom = customBuilder(e, doc, h, material)
      if (custom) {
        for (const n of custom) addNode(n)
        continue
      }
    }

    // Explicit solid3d primitive takes precedence (used by Prompt-to-3D & Primitive Palette #50)
    if (e.solid3d) {
      const spec = e.solid3d
      const baseZ = spec.z ?? 0
      const w = Math.max(0.05, Math.abs(spec.width ?? e.w ?? (spec.radius ?? e.r ?? 1) * 2))
      const d = Math.max(0.05, Math.abs(spec.depth ?? e.h ?? (spec.radius ?? e.r ?? 1) * 2))
      const solidH = spec.kind === 'sphere' ? Math.max(0.05, (spec.radius ?? e.r ?? spec.height / 2) * 2) : Math.max(0.05, spec.height)
      const cx = e.type === 'rect' ? (e.x ?? 0) + (e.w ?? 0) / 2 : (e.x ?? 0)
      const cy = e.type === 'rect' ? (e.y ?? 0) + (e.h ?? 0) / 2 : (e.y ?? 0)
      const mesh = buildSolid3DMesh({ ...spec, width: w, depth: d, height: solidH })
      addNode(
        buildNodeFromMesh(
          e.id,
          e,
          spec.kind,
          { position: { x: cx, y: baseZ + solidH / 2, z: -cy }, rotation: { x: 0, y: e.rotation ?? 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } },
          { width: w, height: solidH, depth: d },
          material,
          wireframe,
          mesh,
        ),
      )
      continue
    }

    if (e.type === 'rect') {
      const w = Math.max(0.04, Math.abs(e.w ?? 0.2))
      const d = Math.max(0.04, Math.abs(e.h ?? 0.2))
      const x = (e.x ?? 0) + (e.w ?? 0) / 2
      const z = -((e.y ?? 0) + (e.h ?? 0) / 2)
      const mesh = buildBoxMesh(w, h, d)
      addNode(
        buildNodeFromMesh(
          e.id,
          e,
          'box',
          { position: { x, y: h / 2, z }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } },
          { width: w, height: h, depth: d },
          material,
          wireframe,
          mesh,
        ),
      )
      continue
    }

    if (e.type === 'circle') {
      const r = Math.max(0.05, Math.abs(e.r ?? 0.5))
      const mesh = buildCylinderMesh(r, r, h, 24)
      addNode(
        buildNodeFromMesh(
          e.id,
          e,
          'cylinder',
          { position: { x: e.x ?? 0, y: h / 2, z: -(e.y ?? 0) }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } },
          { width: r * 2, height: h, depth: r * 2 },
          material,
          wireframe,
          mesh,
        ),
      )
      continue
    }

    if (e.type === 'block') {
      const def = getBlockDef(e.blockName, doc.customBlocks)
      const sc = e.scale ?? 1
      const w = Math.max(0.15, (def?.w ?? 0.8) * sc)
      const d = Math.max(0.15, (def?.h ?? 0.8) * sc)
      const scaleM = doc.units === 'mm' ? 1000 : doc.units === 'ft' ? 3.28084 : 1
      const bh =
        e.blockName === 'Door'
          ? 2.1 * scaleM
          : e.blockName === 'Window'
            ? 1.2 * scaleM
            : e.blockName === 'Plant'
              ? 1.1 * scaleM
              : e.blockName === 'Car'
                ? 1.45 * scaleM
                : 0.72 * scaleM
      const by = e.blockName === 'Window' ? 1.0 * scaleM + bh / 2 : bh / 2
      const mat =
        e.blockName === 'Window' && !isSel
          ? getBaseMaterialParams('glass', doc.visualStyle, '#60a5fa', e.layerId, false)
          : material
      const mesh = buildBoxMesh(w, bh, d)
      addNode(
        buildNodeFromMesh(
          e.id,
          e,
          'box',
          { position: { x: e.x ?? 0, y: by, z: -(e.y ?? 0) }, rotation: { x: 0, y: e.rotation ?? 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } },
          { width: w, height: bh, depth: d },
          mat,
          wireframe,
          mesh,
        ),
      )
      continue
    }

    if (e.type === 'line') {
      const x1 = e.x ?? 0
      const y1 = e.y ?? 0
      const x2 = e.x2 ?? x1
      const y2 = e.y2 ?? y1
      const len = Math.max(0.05, Math.hypot(x2 - x1, y2 - y1))
      const ang = Math.atan2(y2 - y1, x2 - x1)
      const wallThick = doc.units === 'mm' ? 120 : doc.units === 'ft' ? 0.4 : 0.12
      const mesh = buildBoxMesh(len, h, wallThick)
      addNode(
        buildNodeFromMesh(
          e.id,
          e,
          'segment',
          { position: { x: (x1 + x2) / 2, y: h / 2, z: -((y1 + y2) / 2) }, rotation: { x: 0, y: ang, z: 0 }, scale: { x: 1, y: 1, z: 1 } },
          { width: len, height: h, depth: wallThick },
          material,
          wireframe,
          mesh,
        ),
      )
      continue
    }

    if ((e.type === 'polygon' || e.type === 'polyline') && e.points && e.points.length >= 3 && (e.closed || e.type === 'polygon')) {
      const mesh = buildExtrudedPolygonMesh(e.points, h)
      const localBox = computeMeshBBox3D(mesh)
      addNode({
        id: e.id,
        entityId: e.id,
        kind: 'extruded_polygon',
        layerId: e.layerId,
        transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } },
        size: {
          width: localBox.maxX - localBox.minX,
          height: localBox.maxY - localBox.minY,
          depth: localBox.maxZ - localBox.minZ,
        },
        material,
        wireframe,
        castShadow: true,
        receiveShadow: true,
        mesh,
        bbox3d: localBox,
        volume: computeMeshVolume(mesh),
        surfaceArea: computeMeshSurfaceArea(mesh),
      })
      continue
    }

    skippedEntityIds.push(e.id)
  }

  const finalBounds = Number.isFinite(bounds.minX) ? bounds : { minX: 0, minY: 0, minZ: 0, maxX: 16, maxY: 3, maxZ: 12 }
  return {
    nodes,
    bounds: finalBounds,
    center: {
      x: (finalBounds.minX + finalBounds.maxX) / 2,
      y: (finalBounds.minY + finalBounds.maxY) / 2,
      z: (finalBounds.minZ + finalBounds.maxZ) / 2,
    },
    span: {
      x: Math.max(0, finalBounds.maxX - finalBounds.minX),
      y: Math.max(0, finalBounds.maxY - finalBounds.minY),
      z: Math.max(0, finalBounds.maxZ - finalBounds.minZ),
    },
    totalVolume,
    totalSurfaceArea,
    nodeCount: nodes.length,
    skippedEntityIds,
  }
}
