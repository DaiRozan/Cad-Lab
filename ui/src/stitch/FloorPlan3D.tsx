import { Edges, Grid, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber'
import { Component, useMemo, useRef, type ReactNode } from 'react'
import { Color, Group, MathUtils } from 'three'
import type { FloorPlanModel, PlanElement } from './floorplanEngine'

interface Props {
  model: FloorPlanModel
  selectedId: string | null
  onSelect: (id: string | null) => void
  onDoubleClickElement: (el: PlanElement, clientX: number, clientY: number) => void
}

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="grid h-full place-items-center text-xs text-[#9aa0a6]">
          3D preview unavailable in this browser — switch back to 2D.
        </div>
      )
    }
    return this.props.children
  }
}

const HEIGHT_BY_KIND: Record<PlanElement['kind'], number> = {
  room: 0.04,
  wall: 2.85,
  column: 2.95,
  door: 2.1,
  window: 1.25,
  furniture: 0.62,
}

const Y_OFFSET_BY_KIND: Record<PlanElement['kind'], number> = {
  room: 0.02,
  wall: 0,
  column: 0,
  door: 0,
  window: 0.95,
  furniture: 0.04,
}

function ExtrudedPlan({ model, selectedId, onSelect, onDoubleClickElement }: Props) {
  const rootRef = useRef<Group>(null)
  const growRef = useRef(0.05)

  // Scale millimetres -> metres, centered around world origin
  const scale = 0.001
  const halfW = (model.widthMm * scale) / 2
  const halfD = (model.depthMm * scale) / 2

  const elements = useMemo(() => model.elements, [model.elements])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    if (rootRef.current && growRef.current < 0.999) {
      growRef.current = MathUtils.lerp(growRef.current, 1, dt * 6)
      rootRef.current.scale.y = growRef.current
    }
  })

  const handleClick = (el: PlanElement, ev: ThreeEvent<MouseEvent>) => {
    ev.stopPropagation()
    onSelect(el.id)
  }

  const handleDblClick = (el: PlanElement, ev: ThreeEvent<MouseEvent>) => {
    ev.stopPropagation()
    onDoubleClickElement(el, ev.nativeEvent.clientX, ev.nativeEvent.clientY)
  }

  return (
    <group>
      {/* Concrete base plinth */}
      <mesh position={[0, -0.09, 0]} onClick={() => onSelect(null)}>
        <boxGeometry args={[model.widthMm * scale + 0.6, 0.18, model.depthMm * scale + 0.6]} />
        <meshStandardMaterial color="#181a20" roughness={0.65} metalness={0.2} />
        <Edges color="#353a47" lineWidth={1} />
      </mesh>

      <group ref={rootRef}>
        {elements.map((el) => {
          const isSel = el.id === selectedId
          const w = Math.max(0.06, el.w * scale)
          const d = Math.max(0.06, el.h * scale)
          const h = HEIGHT_BY_KIND[el.kind]
          const cx = (el.x + el.w / 2) * scale - halfW
          const cz = halfD - (el.y + el.h / 2) * scale
          const cy = Y_OFFSET_BY_KIND[el.kind] + h / 2

          const color =
            isSel
              ? '#8ab4f8'
              : el.kind === 'wall'
                ? '#454e63'
                : el.kind === 'column'
                  ? '#8a5259'
                  : el.kind === 'door'
                    ? '#348c6a'
                    : el.kind === 'window'
                      ? '#5da4e8'
                      : el.kind === 'furniture'
                        ? '#384661'
                        : '#252a36'

          const isGlass = el.kind === 'window'
          const opacity = isGlass ? 0.56 : el.kind === 'room' ? 0.96 : el.kind === 'wall' ? 0.92 : 0.98

          return (
            <mesh
              key={el.id}
              position={[cx, cy, cz]}
              castShadow={el.kind !== 'room'}
              receiveShadow
              onClick={(ev) => handleClick(el, ev)}
              onDoubleClick={(ev) => handleDblClick(el, ev)}
            >
              <boxGeometry args={[w, h, d]} />
              <meshStandardMaterial
                color={color}
                roughness={isGlass ? 0.14 : 0.5}
                metalness={isGlass ? 0.35 : 0.22}
                transparent={opacity < 1}
                opacity={opacity}
              />
              <Edges
                color={isSel ? '#e8f0fe' : el.kind === 'window' ? '#bae6fd' : el.kind === 'door' ? '#81c995' : el.kind === 'column' ? '#f28b82' : el.kind === 'wall' ? '#8ab4f8' : '#58627a'}
                lineWidth={isSel ? 1.8 : 1.0}
                threshold={15}
                transparent
                opacity={isSel ? 1 : el.kind === 'wall' ? 0.5 : 0.8}
              />
            </mesh>
          )
        })}
      </group>
    </group>
  )
}

export default function FloorPlan3D(props: Props) {
  const maxSpan = Math.max(props.model.widthMm, props.model.depthMm) * 0.001
  const dist = Math.max(12, maxSpan * 1.15)

  return (
    <div className="relative h-full w-full">
      <SceneBoundary>
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [dist * 0.78, dist * 0.68, dist * 0.85], fov: 38, near: 0.1, far: 160 }}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          onCreated={({ scene }) => {
            scene.background = new Color('#111216')
          }}
        >
          <fog attach="fog" args={['#111216', dist * 2.4, dist * 5.6]} />
          <ambientLight intensity={0.95} />
          <hemisphereLight args={['#dce8ff', '#1a1d28', 0.8]} />
          <directionalLight position={[14, 24, 12]} intensity={1.5} color="#f5f8ff" />
          <pointLight position={[-12, 9, -10]} intensity={0.85} color="#8ab4f8" />
          <pointLight position={[10, 6, 8]} intensity={0.55} color="#81c995" />

          <ExtrudedPlan {...props} />

          <Grid
            position={[0, -0.19, 0]}
            args={[60, 60]}
            cellSize={1}
            cellThickness={0.5}
            cellColor="#20232d"
            sectionSize={5}
            sectionThickness={0.85}
            sectionColor="#2f3545"
            fadeDistance={36}
            fadeStrength={1.6}
            infiniteGrid
          />
          <OrbitControls
            makeDefault
            enableDamping
            dampingFactor={0.07}
            minDistance={4}
            maxDistance={50}
            maxPolarAngle={Math.PI / 2 - 0.04}
          />
        </Canvas>
      </SceneBoundary>

      <div className="pointer-events-none absolute bottom-3 left-3 rounded-full border border-white/10 bg-[#141519]/75 px-3 py-1 text-[11px] text-[#9aa0a6] backdrop-blur-md">
        Drag to orbit · Scroll to zoom · Double-click any 3D element to edit
      </div>
    </div>
  )
}
