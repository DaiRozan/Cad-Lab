import { Edges, Grid } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Component, useMemo, useRef, type ReactNode } from 'react'
import { AdditiveBlending, Color, Group, MathUtils, type Mesh, type Points } from 'three'

interface HeroSceneProps {
  bhk: number
  isMechanical: boolean
}

class WebGLBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

interface RoomBlock {
  pos: [number, number, number]
  size: [number, number, number]
  accent?: string
}

function getLayout(bhk: number, isMechanical: boolean): { baseW: number; baseD: number; rooms: RoomBlock[] } {
  if (isMechanical) {
    // Precision angled monitor stand wireframe silhouette
    return {
      baseW: 4.8,
      baseD: 3.2,
      rooms: [
        { pos: [0, 0.18, 0.1], size: [4.2, 0.14, 2.4], accent: '#8ab4f8' },
        { pos: [-1.45, 0.95, 0.1], size: [0.22, 1.5, 1.9], accent: '#81c995' },
        { pos: [1.45, 0.95, 0.1], size: [0.22, 1.5, 1.9], accent: '#81c995' },
        { pos: [0, 1.25, -0.58], size: [3.2, 0.85, 0.16], accent: '#8ab4f8' },
        { pos: [0, 0.45, 0.6], size: [2.8, 0.35, 0.2], accent: '#93c5fd' },
      ],
    }
  }
  const n = Math.max(1, Math.min(5, bhk || 3))
  if (n === 1) {
    return {
      baseW: 4.4,
      baseD: 3.6,
      rooms: [
        { pos: [-0.95, 0.55, 0], size: [2.1, 0.92, 2.8], accent: '#8ab4f8' },
        { pos: [1.1, 0.45, -0.65], size: [1.7, 0.72, 1.5], accent: '#81c995' },
        { pos: [1.1, 0.38, 0.78], size: [1.7, 0.56, 1.15], accent: '#8ab4f8' },
      ],
    }
  }
  if (n === 2) {
    return {
      baseW: 5.4,
      baseD: 4.0,
      rooms: [
        { pos: [-1.25, 0.52, 0.82], size: [2.35, 0.88, 1.75], accent: '#8ab4f8' },
        { pos: [1.25, 0.52, 0.82], size: [2.35, 0.88, 1.75], accent: '#8ab4f8' },
        { pos: [-1.55, 0.46, -0.92], size: [1.75, 0.76, 1.45], accent: '#81c995' },
        { pos: [0.1, 0.42, -0.92], size: [1.25, 0.68, 1.45], accent: '#8ab4f8' },
        { pos: [1.62, 0.58, -0.92], size: [1.6, 1.0, 1.45], accent: '#aecbfa' },
      ],
    }
  }
  // 3BHK–5BHK architectural massing
  const extra = n >= 4 ? 0.8 : 0
  return {
    baseW: 6.2 + extra,
    baseD: 4.6,
    rooms: [
      { pos: [-1.6 - extra * 0.15, 0.48, 1.0], size: [2.5, 0.78, 1.95], accent: '#8ab4f8' },
      { pos: [0.95, 0.62, 1.0], size: [2.35, 1.08, 1.95], accent: '#aecbfa' },
      { pos: [-1.95 - extra * 0.15, 0.56, -1.05], size: [1.8, 0.94, 1.75], accent: '#81c995' },
      { pos: [-0.2, 0.42, -1.05], size: [1.45, 0.66, 1.75], accent: '#8ab4f8' },
      { pos: [1.48, 0.68, -1.05], size: [1.7, 1.18, 1.75], accent: '#8ab4f8' },
      ...(n >= 4
        ? [{ pos: [2.85, 0.58, -0.05] as [number, number, number], size: [1.2, 0.98, 3.85] as [number, number, number], accent: '#81c995' }]
        : [{ pos: [2.58, 0.42, 0.05] as [number, number, number], size: [0.72, 0.62, 3.65] as [number, number, number], accent: '#81c995' }]),
    ],
  }
}

function DraftingParticles() {
  const ref = useRef<Points>(null)
  const positions = useMemo(() => {
    const arr = new Float32Array(72 * 3)
    for (let i = 0; i < 72; i++) {
      const a = (i * 2.39996) % (Math.PI * 2)
      const r = 3.2 + ((i * 17) % 100) / 14
      arr[i * 3] = Math.cos(a) * r
      arr[i * 3 + 1] = 0.25 + ((i * 31) % 100) / 28
      arr[i * 3 + 2] = Math.sin(a) * r
    }
    return arr
  }, [])

  useFrame((state) => {
    if (!ref.current) return
    ref.current.rotation.y = state.clock.elapsedTime * 0.025
  })

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color="#8ab4f8"
        size={0.045}
        transparent
        opacity={0.45}
        depthWrite={false}
        blending={AdditiveBlending}
      />
    </points>
  )
}

function ArchitecturalAssembly({ bhk, isMechanical }: HeroSceneProps) {
  const groupRef = useRef<Group>(null)
  const scanRef = useRef<Mesh>(null)
  const ringRef = useRef<Mesh>(null)
  const blockRefs = useRef<(Group | null)[]>([])
  const { pointer } = useThree()

  const layout = useMemo(() => getLayout(bhk, isMechanical), [bhk, isMechanical])

  const columns = useMemo<[number, number, number][]>(() => {
    const hx = layout.baseW / 2 - 0.14
    const hz = layout.baseD / 2 - 0.14
    return [
      [-hx, 0.72, -hz],
      [0, 0.72, -hz],
      [hx, 0.72, -hz],
      [-hx, 0.72, hz],
      [0, 0.72, hz],
      [hx, 0.72, hz],
    ]
  }, [layout.baseW, layout.baseD])

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime
    const dt = Math.min(delta, 0.05)

    // Smooth ambient turntable + gentle cursor parallax
    if (groupRef.current) {
      const targetY = t * 0.085 + pointer.x * 0.35
      const targetX = 0.06 + pointer.y * -0.14
      groupRef.current.rotation.y = MathUtils.lerp(groupRef.current.rotation.y, targetY, dt * 3)
      groupRef.current.rotation.x = MathUtils.lerp(groupRef.current.rotation.x, targetX, dt * 3)
      groupRef.current.position.y = Math.sin(t * 0.45) * 0.08 - 0.48
    }

    // Subtle vertical CAD scan plane sweeping through the structure
    if (scanRef.current) {
      const phase = (Math.sin(t * 0.65) + 1) / 2
      scanRef.current.position.y = 0.1 + phase * 1.45
    }

    // Slow precision datum ring
    if (ringRef.current) {
      ringRef.current.rotation.z = -t * 0.06
    }

    // Gentle staggered breathing elevation on room masses
    blockRefs.current.forEach((b, i) => {
      if (!b) return
      const lift = Math.sin(t * 0.7 + i * 0.85) * 0.035
      b.position.y = layout.rooms[i]?.pos[1] + lift
    })
  })

  return (
    <group ref={groupRef} position={[0, -0.48, 0]}>
      {/* Ground datum slab */}
      <mesh position={[0, 0.04, 0]}>
        <boxGeometry args={[layout.baseW, 0.08, layout.baseD]} />
        <meshStandardMaterial color="#181a22" metalness={0.6} roughness={0.35} transparent opacity={0.72} />
        <Edges color="#8ab4f8" lineWidth={1} threshold={15} transparent opacity={0.38} />
      </mesh>

      {/* Extruded glass blueprint rooms */}
      {layout.rooms.map((r, i) => (
        <group
          key={`${isMechanical}-${bhk}-${i}`}
          ref={(el) => {
            blockRefs.current[i] = el
          }}
          position={[r.pos[0], r.pos[1], r.pos[2]]}
        >
          <mesh>
            <boxGeometry args={r.size} />
            <meshPhysicalMaterial
              color="#222a3e"
              metalness={0.25}
              roughness={0.24}
              transparent
              opacity={0.44}
              depthWrite={false}
            />
            <Edges color={r.accent ?? '#8ab4f8'} lineWidth={1.3} threshold={15} transparent opacity={0.82} />
          </mesh>
          {/* Floating roof drafting outline */}
          <mesh position={[0, r.size[1] / 2 + 0.09, 0]}>
            <boxGeometry args={[r.size[0] * 0.96, 0.008, r.size[2] * 0.96]} />
            <meshBasicMaterial color={r.accent ?? '#8ab4f8'} transparent opacity={0.1} />
          </mesh>
        </group>
      ))}

      {/* Structural corner pins / columns */}
      {columns.map((c, idx) => (
        <mesh key={idx} position={c}>
          <boxGeometry args={[0.09, 1.38, 0.09]} />
          <meshBasicMaterial color="#8ab4f8" transparent opacity={0.28} />
          <Edges color="#aecbfa" lineWidth={1} transparent opacity={0.5} />
        </mesh>
      ))}

      {/* Horizontal laser drafting slice */}
      <mesh ref={scanRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.5, 0]}>
        <planeGeometry args={[layout.baseW + 0.65, layout.baseD + 0.65]} />
        <meshBasicMaterial
          color="#8ab4f8"
          transparent
          opacity={0.07}
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </mesh>

      {/* Outer precision compass ring */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[Math.max(layout.baseW, layout.baseD) * 0.66, Math.max(layout.baseW, layout.baseD) * 0.668, 96]} />
        <meshBasicMaterial color="#8ab4f8" transparent opacity={0.22} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
        <ringGeometry args={[Math.max(layout.baseW, layout.baseD) * 0.78, Math.max(layout.baseW, layout.baseD) * 0.784, 96]} />
        <meshBasicMaterial color="#81c995" transparent opacity={0.14} depthWrite={false} />
      </mesh>
    </group>
  )
}

export default function CadHero3D({ bhk, isMechanical }: HeroSceneProps) {
  const prefersReduced =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const fallback = (
    <div
      className="pointer-events-none absolute inset-0"
      style={{
        backgroundImage:
          'radial-gradient(50% 42% at 50% 48%, rgba(138,180,248,0.14), transparent 72%), linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)',
        backgroundSize: '100% 100%, 48px 48px, 48px 48px',
      }}
    />
  )

  if (prefersReduced) return fallback

  return (
    <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
      <WebGLBoundary fallback={fallback}>
        <Canvas
          dpr={[1, 1.75]}
          camera={{ position: [6.4, 4.35, 7.2], fov: 36, near: 0.1, far: 60 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
          onCreated={({ scene }) => {
            scene.background = new Color('#111216')
          }}
        >
          <fog attach="fog" args={['#111216', 9.5, 24]} />
          <ambientLight intensity={0.45} />
          <directionalLight position={[6, 10, 5]} intensity={1.1} color="#dce8ff" />
          <pointLight position={[-6, 4, -4]} intensity={0.75} color="#81c995" distance={16} />
          <pointLight position={[5, 3, 4]} intensity={0.8} color="#8ab4f8" distance={14} />

          <ArchitecturalAssembly bhk={bhk} isMechanical={isMechanical} />
          <DraftingParticles />

          <Grid
            position={[0, -0.58, 0]}
            args={[36, 36]}
            cellSize={0.6}
            cellThickness={0.5}
            cellColor="#262934"
            sectionSize={3}
            sectionThickness={0.9}
            sectionColor="#343b4c"
            fadeDistance={18}
            fadeStrength={1.6}
            infiniteGrid
          />
        </Canvas>
      </WebGLBoundary>
    </div>
  )
}
