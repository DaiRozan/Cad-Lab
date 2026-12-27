export type CadTool =
  | 'select'
  | 'line'
  | 'polyline'
  | 'circle'
  | 'arc'
  | 'rect'
  | 'ellipse'
  | 'polygon'
  | 'spline'
  | 'hatch'
  | 'gradient'
  | 'region'
  | 'wipeout'
  | 'point'
  | 'text'
  | 'dimension'
  | 'dim_aligned'
  | 'dim_angular'
  | 'revcloud'
  | 'move'
  | 'copy'
  | 'stretch'
  | 'rotate'
  | 'mirror'
  | 'scale'
  | 'offset'
  | 'trim'
  | 'extend'
  | 'fillet'
  | 'chamfer'
  | 'array'
  | 'leader'
  | 'table'
  | 'id_point'
  | 'measure_dist'
  | 'measure_area'
  | 'block_place'
  | 'matchprop'
  | 'group'
  | 'pan'

export type EntityType =
  | 'line'
  | 'polyline'
  | 'circle'
  | 'arc'
  | 'rect'
  | 'ellipse'
  | 'polygon'
  | 'spline'
  | 'hatch'
  | 'gradient'
  | 'region'
  | 'wipeout'
  | 'point'
  | 'text'
  | 'dimension'
  | 'angular_dim'
  | 'revcloud'
  | 'leader'
  | 'table'
  | 'block'

export type Linetype = 'ByLayer' | 'Continuous' | 'Dashed' | 'Center' | 'Hidden'

export type VisualStyle =
  | '2D Wireframe'
  | 'Conceptual'
  | 'Realistic'
  | 'Shaded'
  | 'Shaded with Edges'
  | 'Wireframe'

export type RibbonTab =
  | 'Home'
  | 'Insert'
  | 'Annotate'
  | 'Parametric'
  | 'View'
  | 'Manage'
  | 'Output'
  | 'Add-ins'
  | 'Collaborate'
  | 'Express Tools'
  | 'Featured Apps'

export interface Vec2 {
  x: number
  y: number
}

export interface CadLayer {
  id: string
  name: string
  color: string
  visible: boolean
  frozen: boolean
  locked: boolean
  linetype: Exclude<Linetype, 'ByLayer'>
  lineweight: number
}

export interface DimensionStyle {
  id: string
  name: string
  textHeight: number
  arrowSize: number
  precision: number
  color: string
  unitSuffix: string
  extOffset: number
}

export interface CadEntity {
  id: string
  type: EntityType
  layerId: string
  color: string // 'ByLayer' or hex
  linetype: Linetype
  lineweight: number // 0 = ByLayer, else px/mm representation
  transparency: number // 0..90
  material: string
  thickness: number // 3D extrusion height in meters
  groupId?: string
  // Geometry (world coordinates in meters)
  x?: number
  y?: number
  x2?: number
  y2?: number
  x3?: number
  y3?: number
  w?: number
  h?: number
  r?: number
  rx?: number
  ry?: number
  sides?: number
  startAngle?: number // radians
  endAngle?: number // radians
  points?: Vec2[]
  closed?: boolean
  text?: string
  fontSize?: number
  dimStyleId?: string
  dimOffset?: number
  blockName?: string
  rotation?: number // radians
  scale?: number
  hatchPattern?: 'solid' | 'angle' | 'ansi31' | 'ansi32' | 'ansi33' | 'ansi34' | 'grid' | 'dots' | 'concrete' | 'brick' | 'steel' | 'gradient'
  hatchAngle?: number
  hatchScale?: number
  hatchColor?: string
  hatchColor2?: string
  cornerRadius?: number
  label?: string
}

export interface SnapResult {
  point: Vec2
  kind: 'endpoint' | 'midpoint' | 'center' | 'quadrant' | 'intersection' | 'grid'
}

export interface XRefItem {
  id: string
  name: string
  path: string
  visible: boolean
  entityCount: number
  opacity: number
}

export interface CadDocument {
  id: string
  name: string
  filePath?: string | null
  dirty: boolean
  units: 'm' | 'mm' | 'ft'
  entities: CadEntity[]
  layers: CadLayer[]
  activeLayerId: string
  dimStyles: DimensionStyle[]
  activeDimStyleId: string
  visualStyle: VisualStyle
  layout: 'Model' | 'Layout1' | 'Layout2'
  activeSheetId: string
  xrefs: XRefItem[]
  historyPast: CadEntity[][]
  historyFuture: CadEntity[][]
}

export interface DraftingSettings {
  grid: boolean
  snap: boolean
  ortho: boolean
  polar: boolean
  osnap: boolean
  lwDisplay: boolean
  gridStep: number
  snapStep: number
}

export interface PlotSettings {
  printer: 'pdf' | 'svg' | 'dxf'
  paperSize: 'ISO A4' | 'ISO A3' | 'ISO A2' | 'ISO A1'
  orientation: 'landscape' | 'portrait'
  plotArea: 'Extents' | 'Display'
  fitToPaper: boolean
  scale: string
  plotStyle: 'monochrome.ctb' | 'acad.ctb'
}

export interface SheetInfo {
  id: string
  code: string
  title: string
}

export const PAPER_SIZES_MM: Record<PlotSettings['paperSize'], { w: number; h: number }> = {
  'ISO A4': { w: 297, h: 210 },
  'ISO A3': { w: 420, h: 297 },
  'ISO A2': { w: 594, h: 420 },
  'ISO A1': { w: 841, h: 594 },
}

export const PROJECT_SHEETS: SheetInfo[] = [
  { id: 'A01', code: 'A01', title: 'Floor Plan' },
  { id: 'A02', code: 'A02', title: 'Elevation' },
  { id: 'A03', code: 'A03', title: 'Section' },
  { id: 'A04', code: 'A04', title: 'Details' },
  { id: 'A05', code: 'A05', title: 'Site Plan' },
]

export const DEFAULT_LAYERS: CadLayer[] = [
  { id: '0', name: '0', color: '#f8fafc', visible: true, frozen: false, locked: false, linetype: 'Continuous', lineweight: 0.25 },
  { id: 'defpoints', name: 'Defpoints', color: '#64748b', visible: true, frozen: false, locked: false, linetype: 'Continuous', lineweight: 0.13 },
  { id: 'walls', name: 'Walls', color: '#e2e8f0', visible: true, frozen: false, locked: false, linetype: 'Continuous', lineweight: 0.5 },
  { id: 'doors', name: 'Doors', color: '#3b82f6', visible: true, frozen: false, locked: false, linetype: 'Continuous', lineweight: 0.25 },
  { id: 'windows', name: 'Windows', color: '#38bdf8', visible: true, frozen: false, locked: false, linetype: 'Continuous', lineweight: 0.25 },
  { id: 'furniture', name: 'Furniture', color: '#fde047', visible: true, frozen: false, locked: false, linetype: 'Continuous', lineweight: 0.18 },
  { id: 'dimensions', name: 'Dimensions', color: '#4ade80', visible: true, frozen: false, locked: false, linetype: 'Continuous', lineweight: 0.15 },
  { id: 'hatch', name: 'Hatch', color: '#94a3b8', visible: true, frozen: false, locked: false, linetype: 'Continuous', lineweight: 0.13 },
  { id: 'text', name: 'Text', color: '#f1f5f9', visible: true, frozen: false, locked: false, linetype: 'Continuous', lineweight: 0.18 },
  { id: 'centerline', name: 'Centerline', color: '#e879f9', visible: true, frozen: false, locked: false, linetype: 'Center', lineweight: 0.13 },
]

export const DEFAULT_DIM_STYLES: DimensionStyle[] = [
  { id: 'standard', name: 'Standard', textHeight: 0.85, arrowSize: 0.45, precision: 2, color: '#f8fafc', unitSuffix: '', extOffset: 0.35 },
  { id: 'arch-ft', name: 'Architectural', textHeight: 0.82, arrowSize: 0.45, precision: 0, color: '#f8fafc', unitSuffix: '', extOffset: 0.35 },
  { id: 'engineering', name: 'Engineering', textHeight: 0.78, arrowSize: 0.4, precision: 3, color: '#fde047', unitSuffix: ' ft', extOffset: 0.35 },
  { id: 'iso25', name: 'ISO-25', textHeight: 0.72, arrowSize: 0.4, precision: 1, color: '#93c5fd', unitSuffix: ' m', extOffset: 0.3 },
  { id: 'metric', name: 'Metric (mm)', textHeight: 0.8, arrowSize: 0.42, precision: 0, color: '#4ade80', unitSuffix: ' mm', extOffset: 0.35 },
]

export const VISUAL_STYLES: VisualStyle[] = [
  '2D Wireframe',
  'Conceptual',
  'Realistic',
  'Shaded',
  'Shaded with Edges',
  'Wireframe',
]
