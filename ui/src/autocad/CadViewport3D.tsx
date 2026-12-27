import { Edges, Grid, OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { Component, useMemo, type ReactNode } from 'react'
import { Color } from 'three'
import { getBlockDef } from './blocks'
import { drawingBBox, resolveColor } from './geometry'
import type { CadDocument, VisualStyle } from './types'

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

function ExtrudedDoc({ doc, selectedIds, onSelect }: Props) {
  const style: VisualStyle = doc.visualStyle
  const wireframe = style === 'Wireframe'
  const showEdges = style === 'Shaded with Edges' || style === 'Conceptual' || style === 'Wireframe'
  const realistic = style === 'Realistic'
  const conceptual = style === 'Conceptual'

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
          color={conceptual ? '#1e2a3d' : realistic ? '#232730' : '#181c24'}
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
          const rawColor = isSel ? '#38bdf8' : resolveColor(e, doc.layers)
          const h = Math.max(0.03, e.thickness || (e.layerId === 'walls' ? 2.85 : e.layerId === 'doors' ? 2.1 : 0.08))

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
                  color={conceptual ? (e.layerId === 'walls' ? '#6b85a8' : rawColor) : realistic ? (e.layerId === 'walls' ? '#b8bdc7' : rawColor) : rawColor}
                  wireframe={wireframe}
                  roughness={realistic ? 0.55 : 0.65}
                  metalness={realistic ? 0.12 : 0.2}
                  transparent={style === 'Conceptual' && e.layerId === 'walls'}
                  opacity={style === 'Conceptual' && e.layerId === 'walls' ? 0.84 : 1}
                />
                {showEdges && <Edges color={isSel ? '#ffffff' : wireframe ? rawColor : '#1f2937'} lineWidth={isSel ? 1.5 : 0.9} />}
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
                <meshStandardMaterial color={rawColor} wireframe={wireframe} roughness={0.5} />
                {showEdges && <Edges color={isSel ? '#fff' : '#334155'} />}
              </mesh>
            )
          }

          if (e.type === 'block') {
            const def = getBlockDef(e.blockName)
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
                  color={e.blockName === 'Window' ? '#60a5fa' : rawColor}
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
            const ang = Math.atan2(-(y2 - y1), x2 - x1)
            return (
              <mesh
                key={e.id}
                position={[(x1 + x2) / 2, h / 2, -((y1 + y2) / 2)]}
                rotation={[0, -ang, 0]}
              >
                <boxGeometry args={[Math.max(0.05, len), Math.max(0.05, h), 0.12]} />
                <meshStandardMaterial color={rawColor} wireframe={wireframe} />
              </mesh>
            )
          }

          return null
        })}
    </group>
  )
}

export default function CadViewport3D(props: Props) {
  const bbox = useMemo(() => drawingBBox(props.doc.entities), [props.doc.entities])
  const maxSpan = Math.max(12, bbox.maxX - bbox.minX, bbox.maxY - bbox.minY)
  const bg = props.doc.visualStyle === 'Conceptual' ? '#101520' : props.doc.visualStyle === 'Realistic' ? '#161922' : '#0d1016'

  return (
    <div className="h-full w-full">
      <SceneBoundary>
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [maxSpan * 0.72, maxSpan * 0.66, maxSpan * 0.85], fov: 38, near: 0.1, far: 250 }}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          onCreated={({ scene }) => {
            scene.background = new Color(bg)
          }}
        >
          <fog attach="fog" args={[bg, maxSpan * 2.5, maxSpan * 6]} />
          <ambientLight intensity={props.doc.visualStyle === 'Realistic' ? 0.75 : 0.9} />
          <hemisphereLight args={['#e2e8f0', '#1e293b', 0.7]} />
          <directionalLight position={[18, 28, 16]} intensity={props.doc.visualStyle === 'Realistic' ? 1.65 : 1.2} color="#f8fafc" />
          <pointLight position={[-12, 10, -10]} intensity={0.6} color="#60a5fa" />

          <ExtrudedDoc {...props} />

          <Grid
            position={[0, -0.17, 0]}
            args={[80, 80]}
            cellSize={1}
            cellThickness={0.5}
            cellColor="#1e2433"
            sectionSize={5}
            sectionThickness={0.9}
            sectionColor="#2d3748"
            fadeDistance={48}
            infiniteGrid
          />
          <OrbitControls makeDefault enableDamping dampingFactor={0.08} maxPolarAngle={Math.PI / 2 - 0.03} />
        </Canvas>
      </SceneBoundary>
    </div>
  )
}
