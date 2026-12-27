import type { CadTool, Vec2 } from './types'

export const COMMAND_ALIASES: Record<string, { action: 'tool' | 'cmd'; tool?: CadTool; cmd?: string; label: string }> = {
  l: { action: 'tool', tool: 'line', label: 'LINE' },
  line: { action: 'tool', tool: 'line', label: 'LINE' },
  pl: { action: 'tool', tool: 'polyline', label: 'PLINE' },
  pline: { action: 'tool', tool: 'polyline', label: 'PLINE' },
  polyline: { action: 'tool', tool: 'polyline', label: 'PLINE' },
  c: { action: 'tool', tool: 'circle', label: 'CIRCLE' },
  circle: { action: 'tool', tool: 'circle', label: 'CIRCLE' },
  a: { action: 'tool', tool: 'arc', label: 'ARC' },
  arc: { action: 'tool', tool: 'arc', label: 'ARC' },
  rec: { action: 'tool', tool: 'rect', label: 'RECTANG' },
  rect: { action: 'tool', tool: 'rect', label: 'RECTANG' },
  rectang: { action: 'tool', tool: 'rect', label: 'RECTANG' },
  el: { action: 'tool', tool: 'ellipse', label: 'ELLIPSE' },
  ellipse: { action: 'tool', tool: 'ellipse', label: 'ELLIPSE' },
  pol: { action: 'tool', tool: 'polygon', label: 'POLYGON' },
  polygon: { action: 'tool', tool: 'polygon', label: 'POLYGON' },
  spl: { action: 'tool', tool: 'spline', label: 'SPLINE' },
  spline: { action: 'tool', tool: 'spline', label: 'SPLINE' },
  h: { action: 'tool', tool: 'hatch', label: 'HATCH' },
  hatch: { action: 'tool', tool: 'hatch', label: 'HATCH' },
  gd: { action: 'tool', tool: 'gradient', label: 'GRADIENT' },
  gradient: { action: 'tool', tool: 'gradient', label: 'GRADIENT' },
  reg: { action: 'tool', tool: 'region', label: 'REGION' },
  region: { action: 'tool', tool: 'region', label: 'REGION' },
  wi: { action: 'tool', tool: 'wipeout', label: 'WIPEOUT' },
  wipeout: { action: 'tool', tool: 'wipeout', label: 'WIPEOUT' },
  s: { action: 'tool', tool: 'stretch', label: 'STRETCH' },
  stretch: { action: 'tool', tool: 'stretch', label: 'STRETCH' },
  po: { action: 'tool', tool: 'point', label: 'POINT' },
  point: { action: 'tool', tool: 'point', label: 'POINT' },
  t: { action: 'tool', tool: 'text', label: 'MTEXT' },
  text: { action: 'tool', tool: 'text', label: 'MTEXT' },
  mtext: { action: 'tool', tool: 'text', label: 'MTEXT' },
  dim: { action: 'tool', tool: 'dimension', label: 'DIMLINEAR' },
  dli: { action: 'tool', tool: 'dimension', label: 'DIMLINEAR' },
  ma: { action: 'tool', tool: 'matchprop', label: 'MATCHPROP' },
  matchprop: { action: 'tool', tool: 'matchprop', label: 'MATCHPROP' },
  grp: { action: 'cmd', cmd: 'group', label: 'GROUP' },
  group: { action: 'cmd', cmd: 'group', label: 'GROUP' },
  d: { action: 'cmd', cmd: 'dimstyle', label: 'DIMSTYLE' },
  dst: { action: 'cmd', cmd: 'dimstyle', label: 'DIMSTYLE' },
  dimstyle: { action: 'cmd', cmd: 'dimstyle', label: 'DIMSTYLE' },
  hg: { action: 'cmd', cmd: 'hatch_dialog', label: 'HATCH' },
  dc: { action: 'cmd', cmd: 'design_center', label: 'ADCENTER' },
  adcenter: { action: 'cmd', cmd: 'design_center', label: 'ADCENTER' },
  i: { action: 'cmd', cmd: 'insert_dialog', label: 'INSERT' },
  dal: { action: 'tool', tool: 'dim_aligned', label: 'DIMALIGNED' },
  dimaligned: { action: 'tool', tool: 'dim_aligned', label: 'DIMALIGNED' },
  dan: { action: 'tool', tool: 'dim_angular', label: 'DIMANGULAR' },
  dimangular: { action: 'tool', tool: 'dim_angular', label: 'DIMANGULAR' },
  revcloud: { action: 'tool', tool: 'revcloud', label: 'REVCLOUD' },
  rc: { action: 'tool', tool: 'revcloud', label: 'REVCLOUD' },
  m: { action: 'tool', tool: 'move', label: 'MOVE' },
  move: { action: 'tool', tool: 'move', label: 'MOVE' },
  co: { action: 'tool', tool: 'copy', label: 'COPY' },
  cp: { action: 'tool', tool: 'copy', label: 'COPY' },
  copy: { action: 'tool', tool: 'copy', label: 'COPY' },
  ro: { action: 'tool', tool: 'rotate', label: 'ROTATE' },
  rotate: { action: 'tool', tool: 'rotate', label: 'ROTATE' },
  mi: { action: 'tool', tool: 'mirror', label: 'MIRROR' },
  mirror: { action: 'tool', tool: 'mirror', label: 'MIRROR' },
  sc: { action: 'tool', tool: 'scale', label: 'SCALE' },
  scale: { action: 'tool', tool: 'scale', label: 'SCALE' },
  o: { action: 'tool', tool: 'offset', label: 'OFFSET' },
  offset: { action: 'tool', tool: 'offset', label: 'OFFSET' },
  tr: { action: 'tool', tool: 'trim', label: 'TRIM' },
  trim: { action: 'tool', tool: 'trim', label: 'TRIM' },
  ex: { action: 'tool', tool: 'extend', label: 'EXTEND' },
  extend: { action: 'tool', tool: 'extend', label: 'EXTEND' },
  f: { action: 'tool', tool: 'fillet', label: 'FILLET' },
  fillet: { action: 'tool', tool: 'fillet', label: 'FILLET' },
  cha: { action: 'tool', tool: 'chamfer', label: 'CHAMFER' },
  chamfer: { action: 'tool', tool: 'chamfer', label: 'CHAMFER' },
  le: { action: 'tool', tool: 'leader', label: 'QLEADER' },
  leader: { action: 'tool', tool: 'leader', label: 'QLEADER' },
  tb: { action: 'tool', tool: 'table', label: 'TABLE' },
  table: { action: 'tool', tool: 'table', label: 'TABLE' },
  id: { action: 'tool', tool: 'id_point', label: 'ID' },
  ar: { action: 'tool', tool: 'array', label: 'ARRAY' },
  array: { action: 'tool', tool: 'array', label: 'ARRAY' },
  dist: { action: 'tool', tool: 'measure_dist', label: 'DIST' },
  di: { action: 'tool', tool: 'measure_dist', label: 'DIST' },
  area: { action: 'tool', tool: 'measure_area', label: 'AREA' },
  pan: { action: 'tool', tool: 'pan', label: 'PAN' },
  sel: { action: 'tool', tool: 'select', label: 'SELECT' },
  esc: { action: 'tool', tool: 'select', label: 'CANCEL' },
  e: { action: 'cmd', cmd: 'erase', label: 'ERASE' },
  erase: { action: 'cmd', cmd: 'erase', label: 'ERASE' },
  del: { action: 'cmd', cmd: 'erase', label: 'ERASE' },
  delete: { action: 'cmd', cmd: 'erase', label: 'ERASE' },
  x: { action: 'cmd', cmd: 'explode', label: 'EXPLODE' },
  explode: { action: 'cmd', cmd: 'explode', label: 'EXPLODE' },
  u: { action: 'cmd', cmd: 'undo', label: 'UNDO' },
  undo: { action: 'cmd', cmd: 'undo', label: 'UNDO' },
  redo: { action: 'cmd', cmd: 'redo', label: 'REDO' },
  z: { action: 'cmd', cmd: 'zoom_extents', label: 'ZOOM EXTENTS' },
  ze: { action: 'cmd', cmd: 'zoom_extents', label: 'ZOOM EXTENTS' },
  save: { action: 'cmd', cmd: 'save', label: 'QSAVE' },
  qsave: { action: 'cmd', cmd: 'save', label: 'QSAVE' },
  open: { action: 'cmd', cmd: 'open', label: 'OPEN' },
  new: { action: 'cmd', cmd: 'new', label: 'NEW' },
  plot: { action: 'cmd', cmd: 'plot', label: 'PLOT' },
  print: { action: 'cmd', cmd: 'plot', label: 'PLOT' },
  dxf: { action: 'cmd', cmd: 'export_dxf', label: 'DXFOUT' },
  la: { action: 'cmd', cmd: 'layers', label: 'LAYER' },
  layer: { action: 'cmd', cmd: 'layers', label: 'LAYER' },
  b: { action: 'cmd', cmd: 'blocks', label: 'BLOCK' },
  insert: { action: 'cmd', cmd: 'blocks', label: 'INSERT' },
  '3d': { action: 'cmd', cmd: 'toggle_3d', label: '3DVIEWS' },
  help: { action: 'cmd', cmd: 'help', label: 'HELP' },
}

// Parse AutoCAD coordinates: "10,5", "@5,0", "@5<45"
export function parseCoordInput(raw: string, lastPoint: Vec2 | null): Vec2 | null {
  const s = raw.trim()
  const polar = s.match(/^@?(-?\d+(?:\.\d+)?)<(-?\d+(?:\.\d+)?)$/)
  if (polar) {
    const r = Number(polar[1])
    const rad = (Number(polar[2]) * Math.PI) / 180
    const base = s.startsWith('@') && lastPoint ? lastPoint : { x: 0, y: 0 }
    return { x: base.x + Math.cos(rad) * r, y: base.y + Math.sin(rad) * r }
  }
  const cart = s.match(/^(@)?(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/)
  if (cart) {
    const dx = Number(cart[2])
    const dy = Number(cart[3])
    if (cart[1] && lastPoint) return { x: lastPoint.x + dx, y: lastPoint.y + dy }
    return { x: dx, y: dy }
  }
  return null
}

export const COMMAND_HELP =
  'Commands: L (Line), PL (Polyline), C (Circle), A (Arc), REC (Rect), EL (Ellipse), POL (Polygon), SPL (Spline), RC (RevCloud), H (Hatch), T (Text), DLI/DAL/DAN (Dim Linear/Aligned/Angular), LE (Leader), TB (Table), M (Move), CO (Copy), RO (Rotate), MI (Mirror), SC (Scale), O (Offset), F (Fillet), CHA (Chamfer), TR (Trim), EX (Extend), AR (Array), E (Erase), U (Undo), REDO, ZE (Zoom Extents), CHECK, LIST, ID, DIST, AREA, SAVE, PLOT, DXF, 3D, AI 3BHK 36x24. Coords: 10,5 | @5,0 | @5<45.'
