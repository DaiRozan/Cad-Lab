// Pure direction-sector math for DraftSight-style 8-sector Mouse Gestures wheel

import type { CadTool } from './types'

export interface GestureItem {
  label: string
  short: string
  angleDeg: number // 0=East, -90=North, 90=South, 180=West
  action: { kind: 'tool'; tool: CadTool } | { kind: 'cmd'; cmd: 'undo' | 'zoom_extents' }
}

export const DEFAULT_GESTURES: GestureItem[] = [
  { label: 'Circle', short: 'C', angleDeg: 0, action: { kind: 'tool', tool: 'circle' } },
  { label: 'Trim', short: 'TR', angleDeg: 45, action: { kind: 'tool', tool: 'trim' } },
  { label: 'Move', short: 'M', angleDeg: 90, action: { kind: 'tool', tool: 'move' } },
  { label: 'Copy', short: 'CO', angleDeg: 135, action: { kind: 'tool', tool: 'copy' } },
  { label: 'Undo', short: 'U', angleDeg: 180, action: { kind: 'cmd', cmd: 'undo' } },
  { label: 'Fit', short: 'ZE', angleDeg: -135, action: { kind: 'cmd', cmd: 'zoom_extents' } },
  { label: 'Line', short: 'L', angleDeg: -90, action: { kind: 'tool', tool: 'line' } },
  { label: 'Rect', short: 'REC', angleDeg: -45, action: { kind: 'tool', tool: 'rect' } },
]

export const GESTURE_DEAD_ZONE_PX = 20

export function resolveGestureIndex(dx: number, dy: number): number | null {
  if (Math.hypot(dx, dy) < GESTURE_DEAD_ZONE_PX) return null
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI
  let bestIdx = 0
  let bestDiff = Infinity
  for (let i = 0; i < DEFAULT_GESTURES.length; i++) {
    let diff = Math.abs(deg - DEFAULT_GESTURES[i].angleDeg)
    if (diff > 180) diff = 360 - diff
    if (diff < bestDiff) {
      bestDiff = diff
      bestIdx = i
    }
  }
  return bestIdx
}
