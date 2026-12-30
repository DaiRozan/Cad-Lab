import { Edges, Grid, OrbitControls } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { Component, useEffect, useMemo, type ReactNode } from 'react'
import { BufferAttribute, BufferGeometry, Color } from 'three'
import { getBlockDef } from './blocks'
import { drawingBBox, resolveColor } from './geometry'
import { buildSolid3DMesh, getBaseMaterialParams, resolveDefaultEntityHeight } from './solid3d'
import type { CadDocument, Solid3DSpec, VisualStyle } from './types'

interface Props {
  doc: CadDocument
  selectedIds: Set<string>
  onSelect: (id: string | null) => void
}

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <div className="grid h-full place-items-center text-xs text-[#9aa0a6]">
        3D WebGL viewport unavailable — switch Visual Style back to 2D Wireframe.
      </div>
    ) : (
      this.props.children
    )
  }
}

function SolidMeshGeometry({ spec }: { spec: Solid3DSpec }) {
  const geometry = useMemo(() => {
    const mesh = buildSolid3DMesh(spec)
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(mesh.positions), 3))
    g.setIndex(mesh.indices)
    const out = spec.kind === 'box' || spec.kind === 'wedge' ? g.toNonIndexed() : g
    if (out !== g) g.dispose()
    out.computeVertexNormals()
    return out
  }, [spec])

  useEffect(() => () => geometry.dispose(), [geometry])
  return <primitive object={geometry} attach="geometry" />
}

function ExtrudedDoc({ doc, selectedIds, onSelect }: Props) {
  const style: VisualStyle = doc.visualStyle
  const wireframe = style === 'Wireframe'
  const showEdges = style === 'Shaded with Edges' || style === 'Conceptual' || style === 'Wireframe'

  const visibleLayerIds = useMemo(
    () => new Set(doc.layers.filter((l) => l.visible && !l.frozen).map((l) => l.id)),
    [doc.layers],
  )
  const bbox = useMemo(() => drawingBBox(doc.entities), [doc.entities])
  const cx = (bbox.minX + bbox.maxX) / 2
  const cy = (bbox.minY + bbox.maxY) / 2
  const spanW = Math.max(8, bbox.maxX - bbox.minX)
  const spanD = Math.max(6, bbox.maxY - bbox.minY)

  return (
    <group position={[-cx, 0, cy]}>
      {/* Ground slab */}
      <mesh position={[cx, -0.08, -cy]} onClick={() => onSelect(null)} receiveShadow>
        <boxGeometry args={[spanW + 2.4, 0.16, spanD + 2.4]} />
        <meshStandardMaterial
          color={style === 'Conceptual' ? '#1e2a3d' : style === 'Realistic' ? '#232730' : '#181c24'}
          wireframe={wireframe}
          roughness={0.85}
          metalness={0.1}
        />
        {showEdges && <Edges color="#3b4860" lineWidth={0.9} />}
      </mesh>

      {doc.entities
        .filter((e) => visibleLayerIds.has(e.layerId))
        .map((e) => {
          const isSel = selectedIds.has(e.id)
          const rawColor = resolveColor(e, doc.layers)
          const mat = getBaseMaterialParams(e.material, style, rawColor, e.layerId, isSel)
          const h = resolveDefaultEntityHeight(e, doc.units)

          if (e.solid3d) {
            const spec = e.solid3d
            const solidH = spec.kind === 'sphere' ? Math.max(0.05, (spec.radius ?? e.r ?? spec.height / 2) * 2) : Math.max(0.05, spec.height)
            const x = e.type === 'rect' ? (e.x ?? 0) + (e.w ?? 0) / 2 : (e.x ?? 0)
            const z = e.type === 'rect' ? -((e.y ?? 0) + (e.h ?? 0) / 2) : -(e.y ?? 0)
            const baseZ = spec.z ?? 0
            return (
              <mesh
                key={e.id}
                position={[x, baseZ + solidH / 2, z]}
                rotation={[0, e.rotation ?? 0, 0]}
                castShadow
                receiveShadow
                onClick={(ev) => {
                  ev.stopPropagation()
                  onSelect(e.id)
                }}
              >
                <SolidMeshGeometry spec={spec} />
                <meshStandardMaterial
                  color={mat.color}
                  wireframe={wireframe}
                  roughness={mat.roughness}
                  metalness={mat.metalness}
                  transparent={mat.transparent}
                  opacity={mat.opacity}
                />
                {showEdges && <Edges color={isSel ? '#ffffff' : wireframe ? mat.color : '#1f2937'} lineWidth={isSel ? 1.5 : 0.9} />}
              </mesh>
            )
          }

          if (e.type === 'rect') {
            const w = Math.max(0.04, Math.abs(e.w ?? 0.2))
            const d = Math.max(0.04, Math.abs(e.h ?? 0.2))
            const x = (e.x ?? 0) + (e.w ?? 0) / 2
            const z = -((e.y ?? 0) + (e.h ?? 0) / 2)
            return (
              <mesh
                key={e.id}
                position={[x, h / 2, z]}
                castShadow
                receiveShadow
                onClick={(ev) => {
                  ev.stopPropagation()
                  onSelect(e.id)
                }}
              >
                <boxGeometry args={[w, h, d]} />
                <meshStandardMaterial
                  color={mat.color}
                  wireframe={wireframe}
                  roughness={mat.roughness}
                  metalness={mat.metalness}
                  transparent={mat.transparent}
                  opacity={mat.opacity}
                />
                {showEdges && <Edges color={isSel ? '#ffffff' : wireframe ? mat.color : '#1f2937'} lineWidth={isSel ? 1.5 : 0.9} />}
              </mesh>
            )
          }

          if (e.type === 'circle') {
            const r = Math.max(0.05, e.r ?? 0.5)
            return (
              <mesh
                key={e.id}
                position={[e.x ?? 0, Math.max(0.05, h) / 2, -(e.y ?? 0)]}
                onClick={(ev) => {
                  ev.stopPropagation()
                  onSelect(e.id)
                }}
              >
                <cylinderGeometry args={[r, r, Math.max(0.08, h), 24]} />
                <meshStandardMaterial color={mat.color} wireframe={wireframe} roughness={mat.roughness} metalness={mat.metalness} />
                {showEdges && <Edges color={isSel ? '#fff' : '#334155'} />}
              </mesh>
            )
          }

          if (e.type === 'block') {
            const def = getBlockDef(e.blockName, doc.customBlocks)
            const sc = e.scale ?? 1
            const w = Math.max(0.15, (def?.w ?? 0.8) * sc)
            const d = Math.max(0.15, (def?.h ?? 0.8) * sc)
            const bh = e.blockName === 'Door' ? 2.1 : e.blockName === 'Window' ? 1.2 : e.blockName === 'Plant' ? 1.1 : e.blockName === 'Car' ? 1.45 : 0.72
            const by = e.blockName === 'Window' ? 1.0 + bh / 2 : bh / 2
            return (
              <mesh
                key={e.id}
                position={[e.x ?? 0, by, -(e.y ?? 0)]}
                rotation={[0, e.rotation ?? 0, 0]}
                castShadow
                onClick={(ev) => {
                  ev.stopPropagation()
                  onSelect(e.id)
                }}
              >
                <boxGeometry args={[w, bh, d]} />
                <meshStandardMaterial
                  color={e.blockName === 'Window' && !isSel ? '#60a5fa' : mat.color}
                  wireframe={wireframe}
                  transparent={e.blockName === 'Window'}
                  opacity={e.blockName === 'Window' ? 0.5 : 0.92}
                  roughness={e.blockName === 'Window' ? 0.15 : 0.6}
                />
                {showEdges && <Edges color={isSel ? '#fff' : '#0f172a'} />}
              </mesh>
            )
          }

          if (e.type === 'line') {
            const x1 = e.x ?? 0
            const y1 = e.y ?? 0
            const x2 = e.x2 ?? x1
            const y2 = e.y2 ?? y1
            const len = Math.hypot(x2 - x1, y2 - y1)
            const ang = Math.atan2(y2 - y1, x2 - x1)
            return (
              <mesh
                key={e.id}
                position={[(x1 + x2) / 2, h / 2, -((y1 + y2) / 2)]}
                rotation={[0, ang, 0]}
                onClick={(ev) => {
                  ev.stopPropagation()
                  onSelect(e.id)
                }}
              >
                <boxGeometry args={[Math.max(0.05, len), Math.max(0.05, h), 0.12]} />
                <meshStandardMaterial color={mat.color} wireframe={wireframe} />
              </mesh>
            )
          }

          if (e.type === 'arc') {
            const cxA = e.x ?? 0
            const cyA = e.y ?? 0
            const r = Math.max(0.05, e.r ?? 1)
            const sa = e.startAngle ?? 0
            const ea = e.endAngle ?? Math.PI / 2
            const tau = Math.PI * 2
            const span = (((ea - sa) % tau) + tau) % tau || tau
            const segs = Math.max(8, Math.min(36, Math.ceil((span / Math.PI) * 16)))
            return (
              <group key={e.id}>
                {Array.from({ length: segs }, (_, idx) => {
                  const a0 = sa + (span * idx) / segs
                  const a1 = sa + (span * (idx + 1)) / segs
                  const x1 = cxA + r * Math.cos(a0)
                  const y1 = cyA + r * Math.sin(a0)
                  const x2 = cxA + r * Math.cos(a1)
                  const y2 = cyA + r * Math.sin(a1)
                  const len = Math.hypot(x2 - x1, y2 - y1)
                  const ang = Math.atan2(y2 - y1, x2 - x1)
                  return (
                    <mesh
                      key={idx}
                      position={[(x1 + x2) / 2, h / 2, -((y1 + y2) / 2)]}
                      rotation={[0, ang, 0]}
                      onClick={(ev) => {
                        ev.stopPropagation()
                        onSelect(e.id)
                      }}
                    >
                      <boxGeometry args={[Math.max(0.04, len + 0.04), Math.max(0.05, h), 0.12]} />
                      <meshStandardMaterial color={mat.color} wireframe={wireframe} />
                    </mesh>
                  )
                })}
              </group>
            )
          }

          if ((e.type === 'polyline' || e.type === 'polygon' || e.type === 'spline') && e.points && e.points.length >= 2) {
            const pts = e.points
            const count = e.closed || e.type === 'polygon' ? pts.length : pts.length - 1
            return (
              <group key={e.id}>
                {Array.from({ length: count }, (_, idx) => {
                  const p1 = pts[idx]
                  const p2 = pts[(idx + 1) % pts.length]
                  const len = Math.hypot(p2.x - p1.x, p2.y - p1.y)
                  const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x)
                  return (
                    <mesh
                      key={idx}
                      position={[(p1.x + p2.x) / 2, h / 2, -((p1.y + p2.y) / 2)]}
                      rotation={[0, ang, 0]}
                      onClick={(ev) => {
                        ev.stopPropagation()
                        onSelect(e.id)
                      }}
                    >
                      <boxGeometry args={[Math.max(0.04, len + 0.03), Math.max(0.05, h), 0.12]} />
                      <meshStandardMaterial color={mat.color} wireframe={wireframe} />
                    </mesh>
                  )
                })}
              </group>
            )
          }

          return null
        })}
    </group>
  )
}

function CameraAutoFit({ span, bg }: { span: number; bg: string }) {
  const { camera, scene, gl, invalidate, controls, size } = useThree()
  useEffect(() => {
    if (size.width <= 0 || size.height <= 0) return
    const dist = Math.max(span * 1.48, 22)
    camera.position.set(dist * 0.72, dist * 0.66, dist * 0.88)
    camera.near = 0.1
    camera.far = Math.max(400, span * 14)
    camera.updateProjectionMatrix()
    if (controls && 'target' in controls) {
      const target = (controls as { target: { set: (x: number, y: number, z: number) => void }; update?: () => void }).target
      target.set(0, 0, 0)
      ;(controls as { update?: () => void }).update?.()
    } else {
      camera.lookAt(0, 0, 0)
    }
    scene.background = new Color(bg)
    const raf = requestAnimationFrame(() => {
      gl.render(scene, camera)
      invalidate()
    })
    return () => cancelAnimationFrame(raf)
  }, [span, bg, camera, scene, gl, invalidate, controls, size.width, size.height])
  return null
}

export default function CadViewport3D(props: Props) {
  const bbox = useMemo(() => drawingBBox(props.doc.entities), [props.doc.entities])
  const maxSpan = Math.max(12, bbox.maxX - bbox.minX, bbox.maxY - bbox.minY)
  const initDist = Math.max(maxSpan * 1.48, 22)
  const bg = props.doc.visualStyle === 'Conceptual' ? '#101520' : props.doc.visualStyle === 'Realistic' ? '#161922' : '#0d1016'

  return (
    <div className="h-full w-full">
      <SceneBoundary>
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [initDist * 0.72, initDist * 0.66, initDist * 0.88], fov: 38, near: 0.1, far: Math.max(400, maxSpan * 14) }}
          gl={{ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
          onCreated={({ scene, camera, gl }) => {
            scene.background = new Color(bg)
            camera.lookAt(0, 0, 0)
            gl.render(scene, camera)
          }}
        >
          <CameraAutoFit span={maxSpan} bg={bg} />
          <fog attach="fog" args={[bg, maxSpan * 3, maxSpan * 8]} />
          <ambientLight intensity={props.doc.visualStyle === 'Realistic' ? 0.8 : 0.95} />
          <hemisphereLight args={['#e2e8f0', '#1e293b', 0.75]} />
          <directionalLight position={[maxSpan * 0.8, maxSpan * 1.2, maxSpan * 0.7]} intensity={props.doc.visualStyle === 'Realistic' ? 1.65 : 1.2} color="#f8fafc" />
          <pointLight position={[-maxSpan * 0.5, maxSpan * 0.5, -maxSpan * 0.5]} intensity={0.65} color="#60a5fa" />

          <ExtrudedDoc {...props} />

          <Grid
            position={[0, -0.17, 0]}
            args={[Math.max(80, maxSpan * 3), Math.max(80, maxSpan * 3)]}
            cellSize={1}
            cellThickness={0.5}
            cellColor="#1e2433"
            sectionSize={5}
            sectionThickness={0.9}
            sectionColor="#2d3748"
            fadeDistance={Math.max(60, maxSpan * 3)}
            infiniteGrid
          />
          <OrbitControls makeDefault enableDamping dampingFactor={0.08} maxPolarAngle={Math.PI / 2 - 0.03} />
        </Canvas>
      </SceneBoundary>
    </div>
  )
}
