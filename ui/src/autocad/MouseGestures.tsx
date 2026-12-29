// DraftSight-style 8-sector right-drag Mouse Gestures radial wheel

import { DEFAULT_GESTURES, GESTURE_DEAD_ZONE_PX, resolveGestureIndex } from './mouseGestureLogic'

export { DEFAULT_GESTURES, GESTURE_DEAD_ZONE_PX, resolveGestureIndex }

export default function MouseGestures({
  originX,
  originY,
  cursorX,
  cursorY,
}: {
  originX: number
  originY: number
  cursorX: number
  cursorY: number
}) {
  const dx = cursorX - originX
  const dy = cursorY - originY
  const activeIdx = resolveGestureIndex(dx, dy)
  const rOuter = 88
  const rInner = 24
  const rLabel = 58

  return (
    <div
      role="menu"
      aria-label="Mouse Gestures Wheel"
      className="pointer-events-none fixed z-50"
      style={{ left: originX - rOuter - 8, top: originY - rOuter - 8 }}
    >
      <svg width={(rOuter + 8) * 2} height={(rOuter + 8) * 2} viewBox={`${-rOuter - 8} ${-rOuter - 8} ${(rOuter + 8) * 2} ${(rOuter + 8) * 2}`}>
        <circle cx={0} cy={0} r={rOuter + 2} fill="rgba(11,15,23,0.92)" stroke="#334155" strokeWidth={1.5} />
        {DEFAULT_GESTURES.map((g, i) => {
          const a0 = ((g.angleDeg - 22.5) * Math.PI) / 180
          const a1 = ((g.angleDeg + 22.5) * Math.PI) / 180
          const x0o = Math.cos(a0) * rOuter
          const y0o = Math.sin(a0) * rOuter
          const x1o = Math.cos(a1) * rOuter
          const y1o = Math.sin(a1) * rOuter
          const x1i = Math.cos(a1) * rInner
          const y1i = Math.sin(a1) * rInner
          const x0i = Math.cos(a0) * rInner
          const y0i = Math.sin(a0) * rInner
          const isOn = activeIdx === i
          const lx = Math.cos((g.angleDeg * Math.PI) / 180) * rLabel
          const ly = Math.sin((g.angleDeg * Math.PI) / 180) * rLabel
          const pathD = `M ${x0o} ${y0o} A ${rOuter} ${rOuter} 0 0 1 ${x1o} ${y1o} L ${x1i} ${y1i} A ${rInner} ${rInner} 0 0 0 ${x0i} ${y0i} Z`
          return (
            <g key={g.label}>
              <path
                d={pathD}
                fill={isOn ? 'rgba(37,99,235,0.85)' : 'rgba(30,41,59,0.5)'}
                stroke={isOn ? '#60a5fa' : '#334155'}
                strokeWidth={isOn ? 1.5 : 0.8}
              />
              <text x={lx} y={ly - 2} textAnchor="middle" fill={isOn ? '#fff' : '#cbd5e1'} fontSize="10" fontWeight="700" fontFamily="Inter, Arial, sans-serif">
                {g.short}
              </text>
              <text x={lx} y={ly + 9} textAnchor="middle" fill={isOn ? '#dbeafe' : '#94a3b8'} fontSize="7.5" fontFamily="Inter, Arial, sans-serif">
                {g.label}
              </text>
            </g>
          )
        })}
        <circle cx={0} cy={0} r={rInner - 2} fill="#0b0f17" stroke={activeIdx === null ? '#f59e0b' : '#475569'} strokeWidth={1.2} />
        <text x={0} y={3} textAnchor="middle" fill={activeIdx === null ? '#fcd34d' : '#94a3b8'} fontSize="7" fontWeight="600">
          {activeIdx === null ? 'CANCEL' : DEFAULT_GESTURES[activeIdx].short}
        </text>
        <line x1={0} y1={0} x2={Math.max(-rOuter, Math.min(rOuter, dx))} y2={Math.max(-rOuter, Math.min(rOuter, dy))} stroke="#38bdf8" strokeWidth={1.5} strokeDasharray="3 2" opacity={0.85} />
      </svg>
    </div>
  )
}
