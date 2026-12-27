import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { blockArcPath, getBlockDef } from './blocks'
import BottomManagers from './BottomManagers'
import CadViewport3D from './CadViewport3D'
import { COMMAND_ALIASES, COMMAND_HELP, parseCoordInput } from './commands'
import { exportDocToDxf, exportDocToSvg, importDxfText } from './dxfIO'
import {
  applyOrthoPolar,
  auditDrawing,
  buildStarterFloorPlan,
  createDocument,
  dist,
  drawingBBox,
  entityArea,
  entityBBox,
  entityLength,
  explodeEntity,
  extendLineToNearest,
  findSnap,
  formatFeetInches,
  hitTestEntity,
  mirrorEntity,
  nextId,
  offsetEntity,
  polygonPoints,
  resolveColor,
  resolveLinetype,
  resolveLineweight,
  rotateEntity,
  scaleEntity,
  translateEntity,
  trimLineAtIntersections,
} from './geometry'
import {
  PAPER_SIZES_MM,
  PROJECT_SHEETS,
  VISUAL_STYLES,
  type CadDocument,
  type CadEntity,
  type CadLayer,
  type CadTool,
  type DraftingSettings,
  type Linetype,
  type PlotSettings,
  type RibbonTab,
  type SnapResult,
  type Vec2,
} from './types'

declare global {
  interface Window {
    cadDesktop?: {
      isDesktop: boolean
      version: string
      openFile: () => Promise<{ path: string; name: string; content: string } | null>
      saveFile: (opts: { path?: string | null; defaultName: string; content: string; filters?: { name: string; extensions: string[] }[] }) => Promise<{ path: string; name: string } | null>
      printToPdf: (opts: { paperSize: string; landscape: boolean; defaultName: string }) => Promise<{ path: string } | null>
      nativeInfo: () => Promise<{ rustParser: boolean; cppSidecar: boolean; platform: string }>
      minimize?: () => Promise<void>
      maximize?: () => Promise<boolean>
      close?: () => Promise<void>
    }
  }
}

export type ExternalCadTab = 'design' | 'review' | 'results' | 'perf' | 'collab' | 'interop' | 'verify'

interface Props {
  onOpenExternalTab?: (tab: ExternalCadTab) => void
  onBackToLanding?: () => void
  isDesktop?: boolean
}

const RIBBON_TABS: RibbonTab[] = [
  'Home',
  'Insert',
  'Annotate',
  'Parametric',
  'View',
  'Manage',
  'Output',
  'Add-ins',
  'Collaborate',
  'Express Tools',
  'Featured Apps',
]

export default function AutoCadWorkbench({ onOpenExternalTab, onBackToLanding, isDesktop }: Props) {
  const desktop = isDesktop ?? Boolean(window.cadDesktop?.isDesktop)

  const [docs, setDocs] = useState<CadDocument[]>(() => [createDocument('Drawing1', true)])
  const [activeDocId, setActiveDocId] = useState<string>(() => docs[0]?.id ?? '')
  const doc = useMemo(() => docs.find((d) => d.id === activeDocId) ?? docs[0], [docs, activeDocId])

  const [ribbonTab, setRibbonTab] = useState<RibbonTab>('Home')
  const [leftTab, setLeftTab] = useState<'Properties' | 'Design' | 'Object Viewer'>('Properties')
  const [rightTab, setRightTab] = useState<'Tool Palettes' | 'Sheet Set'>('Tool Palettes')
  const [showManagers, setShowManagers] = useState(true)
  const [showPlotModal, setShowPlotModal] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [annoScale, setAnnoScale] = useState('1:1')

  const [tool, setTool] = useState<CadTool>('select')
  const [activeBlock, setActiveBlock] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [draftPoints, setDraftPoints] = useState<Vec2[]>([])
  const [cursorWorld, setCursorWorld] = useState<Vec2>({ x: 15, y: 14 })
  const [snap, setSnap] = useState<SnapResult | null>(null)

  const [settings, setSettings] = useState<DraftingSettings>({
    grid: true,
    snap: false,
    ortho: false,
    polar: true,
    osnap: true,
    lwDisplay: true,
    gridStep: 2,
    snapStep: 0.5,
  })

  const [plot, setPlot] = useState<PlotSettings>({
    printer: 'pdf',
    paperSize: 'ISO A4',
    orientation: 'landscape',
    plotArea: 'Extents',
    fitToPaper: true,
    scale: '1:1',
    plotStyle: 'monochrome.ctb',
  })

  const [cam, setCam] = useState<{ cx: number; cy: number; scale: number }>({ cx: 14.5, cy: 14.8, scale: 11.2 })
  const panDragRef = useRef<{ startX: number; startY: number; cx: number; cy: number } | null>(null)
  const gripDragRef = useRef<{ entityId: string; grip: string } | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [cmdInput, setCmdInput] = useState('')
  const [cmdLog, setCmdLog] = useState<string[]>([
    'Command: LINE',
    'Specify first point:',
    'Specify next point or [Undo]: @200,0',
    'Specify next point or [Undo]: @0,150',
    'Cad-Lab 2026 ready · Drawing1 (30\'-0" × 28\'-0"). Type HELP or AI 3BHK 36x30.',
  ])
  const [agentPrompt, setAgentPrompt] = useState('')
  const [inlineEdit, setInlineEdit] = useState<{ id: string; text: string; x: number; y: number } | null>(null)
  const [nativeCaps, setNativeCaps] = useState<{ rustParser: boolean; cppSidecar: boolean } | null>(null)

  useEffect(() => {
    window.cadDesktop?.nativeInfo?.().then((c) => setNativeCaps({ rustParser: c.rustParser, cppSidecar: c.cppSidecar })).catch(() => {})
  }, [])

  const pushLog = useCallback((msg: string) => {
    setCmdLog((prev) => [...prev.slice(-30), msg])
  }, [])

  const updateDoc = useCallback(
    (updater: (d: CadDocument) => CadDocument) => {
      setDocs((prev) => prev.map((d) => (d.id === doc.id ? updater(d) : d)))
    },
    [doc.id],
  )

  const commitEntities = useCallback(
    (nextEntities: CadEntity[], logMsg?: string) => {
      updateDoc((d) => ({
        ...d,
        dirty: true,
        historyPast: [...d.historyPast.slice(-49), d.entities],
        historyFuture: [],
        entities: nextEntities,
      }))
      if (logMsg) pushLog(logMsg)
    },
    [updateDoc, pushLog],
  )

  const handleUndo = useCallback(() => {
    if (!doc.historyPast.length) return pushLog('Nothing to undo.')
    const prev = doc.historyPast[doc.historyPast.length - 1]
    updateDoc((d) => ({
      ...d,
      entities: prev,
      dirty: true,
      historyPast: d.historyPast.slice(0, -1),
      historyFuture: [d.entities, ...d.historyFuture.slice(0, 49)],
    }))
    pushLog('Command: UNDO')
  }, [doc.historyPast, updateDoc, pushLog])

  const handleRedo = useCallback(() => {
    if (!doc.historyFuture.length) return pushLog('Nothing to redo.')
    const next = doc.historyFuture[0]
    updateDoc((d) => ({
      ...d,
      entities: next,
      dirty: true,
      historyPast: [...d.historyPast, d.entities],
      historyFuture: d.historyFuture.slice(1),
    }))
    pushLog('Command: REDO')
  }, [doc.historyFuture, updateDoc, pushLog])

  const handleZoomExtents = useCallback(() => {
    const b = drawingBBox(doc.entities)
    const rect = svgRef.current?.getBoundingClientRect()
    const w = rect?.width ?? 760
    const h = rect?.height ?? 420
    const bw = Math.max(10, b.maxX - b.minX + 6)
    const bh = Math.max(10, b.maxY - b.minY + 6)
    setCam({
      cx: (b.minX + b.maxX) / 2,
      cy: (b.minY + b.maxY) / 2,
      scale: Math.max(4, Math.min(80, Math.min(w / bw, h / bh) * 0.88)),
    })
    pushLog('Command: ZOOM Extents')
  }, [doc.entities, pushLog])

  const handleNewDoc = useCallback(() => {
    const nd = createDocument(`Drawing${docs.length + 1}`, false)
    setDocs((prev) => [...prev, nd])
    setActiveDocId(nd.id)
    setSelectedIds(new Set())
    setDraftPoints([])
    setCam({ cx: 15, cy: 14, scale: 11.2 })
    pushLog(`Created ${nd.name}.`)
  }, [docs.length, pushLog])

  const handleSaveFile = useCallback(
    async (forceSaveAs = false) => {
      const content = JSON.stringify(
        { format: 'cadlab-2026-v3', name: doc.name, units: doc.units, layers: doc.layers, dimStyles: doc.dimStyles, entities: doc.entities },
        null,
        2,
      )
      if (window.cadDesktop?.saveFile) {
        const res = await window.cadDesktop.saveFile({
          path: forceSaveAs ? null : doc.filePath,
          defaultName: `${doc.name}.cadlab.json`,
          content,
          filters: [{ name: 'Cad-Lab Drawing', extensions: ['json'] }, { name: 'AutoCAD DXF R2000', extensions: ['dxf'] }],
        })
        if (res) {
          updateDoc((d) => ({ ...d, name: res.name.replace(/\.(cadlab\.json|json|dxf)$/i, ''), filePath: res.path, dirty: false }))
          pushLog(`Saved: ${res.path}`)
        }
        return
      }
      const blob = new Blob([content], { type: 'application/json' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${doc.name}.cadlab.json`
      a.click()
      URL.revokeObjectURL(a.href)
      updateDoc((d) => ({ ...d, dirty: false }))
      pushLog(`Saved ${doc.name}.cadlab.json`)
    },
    [doc, updateDoc, pushLog],
  )

  const handleExportDxf = useCallback(async () => {
    const dxf = exportDocToDxf(doc)
    if (window.cadDesktop?.saveFile) {
      const res = await window.cadDesktop.saveFile({ defaultName: `${doc.name}.dxf`, content: dxf, filters: [{ name: 'AutoCAD DXF R2000', extensions: ['dxf'] }] })
      if (res) pushLog(`Exported DXF R2000: ${res.path}`)
      return
    }
    const blob = new Blob([dxf], { type: 'application/dxf' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${doc.name}.dxf`
    a.click()
    URL.revokeObjectURL(a.href)
    pushLog(`Exported ${doc.name}.dxf (AC1015)`)
  }, [doc, pushLog])

  const loadOpenedText = useCallback(
    (name: string, content: string, path?: string) => {
      try {
        if (name.toLowerCase().endsWith('.dxf')) {
          const imported = importDxfText(content, doc.layers)
          const nd = createDocument(name.replace(/\.dxf$/i, ''), false)
          nd.entities = imported
          nd.filePath = path ?? null
          setDocs((prev) => [...prev, nd])
          setActiveDocId(nd.id)
          pushLog(`Opened DXF "${name}" (${imported.length} entities).`)
          return
        }
        const parsed = JSON.parse(content)
        if (Array.isArray(parsed.entities)) {
          const nd = createDocument(parsed.name || name.replace(/\.(cadlab\.)?json$/i, ''), false)
          nd.entities = parsed.entities
          if (Array.isArray(parsed.layers)) nd.layers = parsed.layers
          if (Array.isArray(parsed.dimStyles)) nd.dimStyles = parsed.dimStyles
          nd.filePath = path ?? null
          setDocs((prev) => [...prev, nd])
          setActiveDocId(nd.id)
          pushLog(`Opened "${name}" (${nd.entities.length} entities).`)
        }
      } catch {
        pushLog(`Error parsing "${name}". Expected .dxf or .cadlab.json.`)
      }
    },
    [doc.layers, pushLog],
  )

  const handleOpenFile = useCallback(async () => {
    if (window.cadDesktop?.openFile) {
      const res = await window.cadDesktop.openFile()
      if (res) loadOpenedText(res.name, res.content, res.path)
      return
    }
    fileInputRef.current?.click()
  }, [loadOpenedText])

  const handleExecutePlot = useCallback(async () => {
    if (plot.printer === 'dxf') return void handleExportDxf()
    if (plot.printer === 'svg') {
      const svg = exportDocToSvg(doc, plot.plotStyle === 'monochrome.ctb')
      if (window.cadDesktop?.saveFile) {
        const res = await window.cadDesktop.saveFile({ defaultName: `${doc.name}.svg`, content: svg, filters: [{ name: 'Vector SVG', extensions: ['svg'] }] })
        if (res) pushLog(`Plotted SVG: ${res.path}`)
      } else {
        const blob = new Blob([svg], { type: 'image/svg+xml' })
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = `${doc.name}.svg`
        a.click()
        URL.revokeObjectURL(a.href)
      }
      return
    }
    if (window.cadDesktop?.printToPdf) {
      const res = await window.cadDesktop.printToPdf({
        paperSize: plot.paperSize.replace('ISO ', ''),
        landscape: plot.orientation === 'landscape',
        defaultName: `${doc.name}.pdf`,
      })
      if (res) pushLog(`Plotted PDF: ${res.path}`)
      return
    }
    window.print()
  }, [doc, plot, handleExportDxf, pushLog])

  const handleEraseSelected = useCallback(() => {
    if (!selectedIds.size) return pushLog('Select objects first.')
    const lockedIds = new Set(doc.layers.filter((l) => l.locked).map((l) => l.id))
    const next = doc.entities.filter((e) => !selectedIds.has(e.id) || lockedIds.has(e.layerId))
    const diff = doc.entities.length - next.length
    setSelectedIds(new Set())
    commitEntities(next, `ERASE: removed ${diff} object(s).`)
  }, [selectedIds, doc.entities, doc.layers, commitEntities, pushLog])

  const applyAiPrompt = useCallback(
    (prompt: string) => {
      const txt = prompt.toLowerCase()
      const m = txt.match(/(\d+(?:\.\d+)?)\s*(?:ft|'|m)?\s*[x×by]+\s*(\d+(?:\.\d+)?)/)
      const bhkM = txt.match(/(\d)\s*bhk/)
      const w = m ? Math.max(18, Math.min(90, Number(m[1]))) : 30
      const d = m ? Math.max(16, Math.min(70, Number(m[2]))) : 28
      const bhk = bhkM ? Math.max(1, Math.min(5, Number(bhkM[1]))) : 2
      const generated = buildStarterFloorPlan(w, d, bhk)
      commitEntities(generated, `AI generated ${bhk}BHK plan (${w}' × ${d}', ${generated.length} entities).`)
      setTimeout(handleZoomExtents, 30)
    },
    [commitEntities, handleZoomExtents],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null
      const typing = el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)
      if (e.key === 'F8') { e.preventDefault(); setSettings((s) => ({ ...s, ortho: !s.ortho })); return }
      if (e.key === 'F3') { e.preventDefault(); setSettings((s) => ({ ...s, osnap: !s.osnap })); return }
      if (e.key === 'Escape') {
        setTool('select'); setDraftPoints([]); setActiveBlock(null); setInlineEdit(null); setShowPlotModal(false)
        return
      }
      if (typing) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); handleUndo() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); handleRedo() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void handleSaveFile(e.shiftKey) }
      else if (e.key === 'Delete' || e.key === 'Backspace') handleEraseSelected()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handleUndo, handleRedo, handleSaveFile, handleEraseSelected])

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): Vec2 => {
      const rect = svgRef.current?.getBoundingClientRect()
      if (!rect) return { x: 0, y: 0 }
      return {
        x: cam.cx + (clientX - rect.left - rect.width / 2) / cam.scale,
        y: cam.cy - (clientY - rect.top - rect.height / 2) / cam.scale,
      }
    },
    [cam],
  )

  const finishEntityAt = useCallback(
    (pt: Vec2) => {
      const layerId = doc.activeLayerId
      const base = {
        id: nextId(), layerId, color: 'ByLayer', linetype: 'ByLayer' as const,
        lineweight: 0, transparency: 0, material: 'ByLayer',
        thickness: layerId === 'walls' ? 9.5 : layerId === 'doors' ? 7 : 0,
      }

      if (tool === 'id_point') {
        pushLog(`ID: X = ${pt.x.toFixed(4)}, Y = ${pt.y.toFixed(4)}, Z = 0.0000`)
        return
      }
      if (tool === 'point') {
        commitEntities([...doc.entities, { ...base, type: 'point', x: pt.x, y: pt.y }], `POINT (${pt.x.toFixed(2)}, ${pt.y.toFixed(2)})`)
        return
      }
      if (tool === 'text') {
        const label = window.prompt('Enter text annotation:', 'Room Note')
        if (label) commitEntities([...doc.entities, { ...base, type: 'text', x: pt.x, y: pt.y, text: label, fontSize: 0.9, label }], `TEXT "${label}"`)
        return
      }
      if (tool === 'table') {
        const rows = 3, cols = 3, cw = 2.6, rh = 1.0
        const lines: CadEntity[] = [
          { ...base, id: nextId('tb'), type: 'rect', x: pt.x, y: pt.y, w: cols * cw, h: rows * rh, label: 'Schedule Table' },
          { ...base, id: nextId('tbt'), type: 'text', x: pt.x + 0.3, y: pt.y + rows * rh - 0.65, text: 'Door/Room Schedule', fontSize: 0.48 },
        ]
        for (let r = 1; r < rows; r++) lines.push({ ...base, id: nextId('tbl'), type: 'line', x: pt.x, y: pt.y + r * rh, x2: pt.x + cols * cw, y2: pt.y + r * rh })
        for (let c = 1; c < cols; c++) lines.push({ ...base, id: nextId('tbl'), type: 'line', x: pt.x + c * cw, y: pt.y, x2: pt.x + c * cw, y2: pt.y + rows * rh })
        commitEntities([...doc.entities, ...lines], 'TABLE 3×3 inserted.')
        return
      }
      if (tool === 'block_place' && activeBlock) {
        const def = getBlockDef(activeBlock)
        commitEntities(
          [...doc.entities, { ...base, type: 'block', layerId: def?.defaultLayer ?? layerId, blockName: activeBlock, x: pt.x, y: pt.y, rotation: 0, scale: 2.2, thickness: activeBlock === 'Door' ? 7 : 2.5, label: activeBlock }],
          `INSERT ${activeBlock} (${pt.x.toFixed(2)}, ${pt.y.toFixed(2)})`,
        )
        return
      }

      if (['offset', 'array', 'fillet', 'chamfer', 'trim', 'extend'].includes(tool)) {
        const hit = [...doc.entities].reverse().find((e) => hitTestEntity(e, pt, 14 / cam.scale))
        if (!hit) return pushLog(`${tool.toUpperCase()}: click an entity.`)
        if (tool === 'offset') {
          const off = offsetEntity(hit, 1.0)
          if (off) commitEntities([...doc.entities, off], 'OFFSET +1.0')
        } else if (tool === 'array') {
          const clones = [
            translateEntity({ ...hit, id: nextId() }, 4, 0),
            translateEntity({ ...hit, id: nextId() }, 8, 0),
            translateEntity({ ...hit, id: nextId() }, 0, 4),
          ]
          commitEntities([...doc.entities, ...clones], 'ARRAY 2×2 pattern.')
        } else if (tool === 'trim') {
          const trimmed = trimLineAtIntersections(hit, doc.entities, pt)
          if (trimmed !== null) commitEntities([...doc.entities.filter((e) => e.id !== hit.id), ...trimmed], 'TRIM segment at intersection.')
          else commitEntities(doc.entities.filter((e) => e.id !== hit.id), 'TRIM: removed segment.')
        } else if (tool === 'extend') {
          const ext = extendLineToNearest(hit, doc.entities, pt)
          if (ext) commitEntities(doc.entities.map((e) => (e.id === hit.id ? ext : e)), 'EXTEND line to boundary.')
          else pushLog('EXTEND: no boundary ahead of line.')
        } else if (tool === 'fillet' && hit.type === 'rect') {
          const r = Math.min(0.6, Math.min(Math.abs(hit.w ?? 2), Math.abs(hit.h ?? 2)) * 0.22)
          commitEntities(doc.entities.map((e) => (e.id === hit.id ? { ...e, cornerRadius: (e.cornerRadius ?? 0) > 0 ? 0 : r } : e)), `FILLET R=${r.toFixed(2)}`)
        } else if (tool === 'chamfer' && hit.type === 'rect') {
          const x = hit.x ?? 0, y = hit.y ?? 0, w = hit.w ?? 2, h = hit.h ?? 2
          const c = Math.min(0.5, Math.min(w, h) * 0.2)
          const poly: CadEntity = {
            ...hit,
            type: 'polyline',
            closed: true,
            points: [
              { x: x + c, y }, { x: x + w - c, y }, { x: x + w, y: y + c }, { x: x + w, y: y + h - c },
              { x: x + w - c, y: y + h }, { x: x + c, y: y + h }, { x, y: y + h - c }, { x, y: y + c },
            ],
          }
          commitEntities(doc.entities.map((e) => (e.id === hit.id ? poly : e)), `CHAMFER d=${c.toFixed(2)}`)
        }
        return
      }

      const pts = [...draftPoints, pt]
      if (tool === 'line' && pts.length === 2) {
        commitEntities([...doc.entities, { ...base, type: 'line', x: pts[0].x, y: pts[0].y, x2: pts[1].x, y2: pts[1].y }], `LINE len=${dist(pts[0], pts[1]).toFixed(2)}`)
        setDraftPoints([])
      } else if (tool === 'leader' && pts.length === 2) {
        const note = window.prompt('Leader callout:', 'Note') || 'Callout'
        commitEntities([...doc.entities, { ...base, type: 'leader', layerId: 'dimensions', x: pts[0].x, y: pts[0].y, x2: pts[1].x, y2: pts[1].y, text: note, fontSize: 0.6 }], `LEADER "${note}"`)
        setDraftPoints([])
      } else if (tool === 'rect' && pts.length === 2) {
        const x = Math.min(pts[0].x, pts[1].x), y = Math.min(pts[0].y, pts[1].y)
        const w = Math.abs(pts[1].x - pts[0].x), h = Math.abs(pts[1].y - pts[0].y)
        if (w > 0.1 && h > 0.1) commitEntities([...doc.entities, { ...base, type: 'rect', x, y, w, h }], `RECT ${w.toFixed(1)}×${h.toFixed(1)}`)
        setDraftPoints([])
      } else if (tool === 'circle' && pts.length === 2) {
        const r = Math.max(0.2, dist(pts[0], pts[1]))
        commitEntities([...doc.entities, { ...base, type: 'circle', x: pts[0].x, y: pts[0].y, r }], `CIRCLE r=${r.toFixed(2)}`)
        setDraftPoints([])
      } else if (tool === 'polygon' && pts.length === 2) {
        const r = Math.max(0.3, dist(pts[0], pts[1]))
        commitEntities([...doc.entities, { ...base, type: 'polygon', x: pts[0].x, y: pts[0].y, r, sides: 6, points: polygonPoints(pts[0].x, pts[0].y, r, 6), closed: true }], `POLYGON 6 sides r=${r.toFixed(2)}`)
        setDraftPoints([])
      } else if (tool === 'ellipse' && pts.length === 2) {
        commitEntities([...doc.entities, { ...base, type: 'ellipse', x: pts[0].x, y: pts[0].y, rx: Math.max(0.2, Math.abs(pts[1].x - pts[0].x)), ry: Math.max(0.2, Math.abs(pts[1].y - pts[0].y)) }], 'ELLIPSE created.')
        setDraftPoints([])
      } else if (tool === 'arc' && pts.length === 2) {
        const r = Math.max(0.3, dist(pts[0], pts[1]))
        const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x)
        commitEntities([...doc.entities, { ...base, type: 'arc', x: pts[0].x, y: pts[0].y, r, startAngle: ang, endAngle: ang + Math.PI / 2 }], `ARC r=${r.toFixed(2)}`)
        setDraftPoints([])
      } else if (tool === 'dimension' && pts.length === 2) {
        commitEntities([...doc.entities, { ...base, type: 'dimension', layerId: 'dimensions', color: '#f8fafc', x: pts[0].x, y: pts[0].y, x2: pts[1].x, y2: pts[1].y, dimStyleId: doc.activeDimStyleId, dimOffset: 2.0 }], `DIM ${dist(pts[0], pts[1]).toFixed(2)}`)
        setDraftPoints([])
      } else if (tool === 'measure_dist' && pts.length === 2) {
        const d = dist(pts[0], pts[1])
        pushLog(`DIST = ${doc.units === 'ft' ? formatFeetInches(d) : `${d.toFixed(3)} ${doc.units}`} (ΔX=${(pts[1].x - pts[0].x).toFixed(2)}, ΔY=${(pts[1].y - pts[0].y).toFixed(2)})`)
        setDraftPoints([])
      } else if ((tool === 'move' || tool === 'stretch') && pts.length === 2) {
        const dx = pts[1].x - pts[0].x, dy = pts[1].y - pts[0].y
        commitEntities(doc.entities.map((e) => (selectedIds.has(e.id) ? translateEntity(e, dx, dy) : e)), `${tool.toUpperCase()} Δ=(${dx.toFixed(2)}, ${dy.toFixed(2)})`)
        setDraftPoints([]); setTool('select')
      } else if (tool === 'copy' && pts.length === 2) {
        const dx = pts[1].x - pts[0].x, dy = pts[1].y - pts[0].y
        const clones = doc.entities.filter((e) => selectedIds.has(e.id)).map((e) => translateEntity({ ...e, id: nextId() }, dx, dy))
        commitEntities([...doc.entities, ...clones], `COPY ${clones.length} object(s).`)
        setDraftPoints([])
      } else if (tool === 'rotate' && pts.length === 2) {
        const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x)
        commitEntities(doc.entities.map((e) => (selectedIds.has(e.id) ? rotateEntity(e, pts[0], ang) : e)), `ROTATE ${((ang * 180) / Math.PI).toFixed(1)}°`)
        setDraftPoints([]); setTool('select')
      } else if (tool === 'mirror' && pts.length === 2) {
        const clones = doc.entities.filter((e) => selectedIds.has(e.id)).map((e) => mirrorEntity(e, pts[0], pts[1]))
        commitEntities([...doc.entities, ...clones], `MIRROR ${clones.length} object(s).`)
        setDraftPoints([])
      } else if (tool === 'scale' && pts.length === 2) {
        const factor = Math.max(0.25, Math.min(4, dist(pts[0], pts[1]) / 3))
        commitEntities(doc.entities.map((e) => (selectedIds.has(e.id) ? scaleEntity(e, pts[0], factor) : e)), `SCALE ×${factor.toFixed(2)}`)
        setDraftPoints([]); setTool('select')
      } else {
        setDraftPoints(pts)
      }
    },
    [tool, activeBlock, doc, draftPoints, selectedIds, cam.scale, commitEntities, pushLog],
  )

  const finishMultiPoint = () => {
    if (draftPoints.length < 2) return setDraftPoints([])
    const base = {
      id: nextId(), layerId: doc.activeLayerId, color: 'ByLayer', linetype: 'ByLayer' as const,
      lineweight: 0, transparency: 0, material: 'ByLayer', thickness: 0,
    }
    if (tool === 'polyline' || tool === 'spline') {
      commitEntities([...doc.entities, { ...base, type: tool, points: draftPoints, closed: false }], `${tool.toUpperCase()} (${draftPoints.length} pts)`)
    } else if (tool === 'measure_area' && draftPoints.length >= 3) {
      const a = entityArea({ ...base, type: 'hatch', points: draftPoints, closed: true })
      pushLog(`AREA = ${a.toFixed(2)} sq ${doc.units}`)
    }
    setDraftPoints([])
  }

  const runCommand = (raw: string) => {
    if (!raw) {
      if (['polyline', 'spline', 'measure_area'].includes(tool)) finishMultiPoint()
      return
    }
    if (/^ai\s+/i.test(raw)) return applyAiPrompt(raw.replace(/^ai\s+/i, ''))
    const coord = parseCoordInput(raw, draftPoints[draftPoints.length - 1] ?? null)
    if (coord && tool !== 'select') return finishEntityAt(coord)
    const entry = COMMAND_ALIASES[raw.toLowerCase().split(/\s+/)[0]]
    if (!entry) return pushLog(`Unknown command "${raw}". Type HELP.`)
    if (entry.action === 'tool' && entry.tool) {
      setTool(entry.tool); setDraftPoints([]); setActiveBlock(null); pushLog(`Command: ${entry.label}`)
      return
    }
    switch (entry.cmd) {
      case 'erase': handleEraseSelected(); break
      case 'explode': {
        const next: CadEntity[] = []
        doc.entities.forEach((e) => (selectedIds.has(e.id) ? next.push(...explodeEntity(e)) : next.push(e)))
        commitEntities(next, 'EXPLODE done.'); break
      }
      case 'undo': handleUndo(); break
      case 'redo': handleRedo(); break
      case 'zoom_extents': handleZoomExtents(); break
      case 'save': void handleSaveFile(); break
      case 'open': void handleOpenFile(); break
      case 'new': handleNewDoc(); break
      case 'plot': setShowPlotModal(true); break
      case 'export_dxf': void handleExportDxf(); break
      case 'toggle_3d': setLeftTab((t) => (t === 'Object Viewer' ? 'Properties' : 'Object Viewer')); break
      case 'help': pushLog(COMMAND_HELP); break
    }
  }

  const selectedEntity = useMemo(
    () => (selectedIds.size === 1 ? doc.entities.find((e) => selectedIds.has(e.id)) ?? null : null),
    [doc.entities, selectedIds],
  )

  const handleUtility = (action: 'measure' | 'id' | 'area' | 'distance' | 'list' | 'calc' | 'check' | 'compare') => {
    if (action === 'measure' || action === 'distance') { setTool('measure_dist'); setDraftPoints([]); pushLog('Command: DIST — pick 2 points.') }
    else if (action === 'id') { setTool('id_point'); pushLog('Command: ID — click a point.') }
    else if (action === 'area') { setTool('measure_area'); setDraftPoints([]); pushLog('Command: AREA — click polygon vertices, Enter to finish.') }
    else if (action === 'list') {
      if (selectedEntity) {
        const b = entityBBox(selectedEntity)
        pushLog(`LIST: ${selectedEntity.type.toUpperCase()} | Layer=${selectedEntity.layerId} | Len=${entityLength(selectedEntity).toFixed(2)} | Area=${entityArea(selectedEntity).toFixed(2)} | Min=(${b.minX.toFixed(2)},${b.minY.toFixed(2)})`)
      } else {
        pushLog(`LIST: ${doc.entities.length} objects across ${doc.layers.length} layers (select one for details).`)
      }
    } else if (action === 'calc') {
      setShowManagers(true)
      pushLog('QuickCalc active — compute & click "→ Cmd" to inject value.')
    } else if (action === 'check') {
      pushLog(auditDrawing(doc))
    } else if (action === 'compare') {
      const prevCount = doc.historyPast[doc.historyPast.length - 1]?.length ?? doc.entities.length
      pushLog(`COMPARE: current=${doc.entities.length} vs prev=${prevCount} (Δ=${doc.entities.length - prevCount >= 0 ? '+' : ''}${doc.entities.length - prevCount}).`)
    }
  }

  const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (gripDragRef.current) {
      const { entityId, grip } = gripDragRef.current
      const pt = screenToWorld(e.clientX, e.clientY)
      updateDoc((d) => ({
        ...d, dirty: true,
        entities: d.entities.map((ent) => {
          if (ent.id !== entityId) return ent
          if (ent.type === 'line') return grip === 'p1' ? { ...ent, x: pt.x, y: pt.y } : { ...ent, x2: pt.x, y2: pt.y }
          if (ent.type === 'rect') return { ...ent, w: Math.max(0.2, pt.x - (ent.x ?? 0)), h: Math.max(0.2, pt.y - (ent.y ?? 0)) }
          if (ent.type === 'circle') return { ...ent, r: Math.max(0.2, dist({ x: ent.x ?? 0, y: ent.y ?? 0 }, pt)) }
          return ent
        }),
      }))
      setCursorWorld(pt)
      return
    }
    if (panDragRef.current) {
      const p = panDragRef.current
      setCam((c) => ({ ...c, cx: p.cx - (e.clientX - p.startX) / c.scale, cy: p.cy + (e.clientY - p.startY) / c.scale }))
      return
    }
    let pt = screenToWorld(e.clientX, e.clientY)
    const found = findSnap(pt, doc.entities, doc.layers, settings, 16 / cam.scale)
    if (found) { setSnap(found); pt = found.point }
    else { setSnap(null); pt = applyOrthoPolar(pt, draftPoints[draftPoints.length - 1] ?? null, settings) }
    setCursorWorld(pt)
  }

  const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || tool === 'pan') {
      panDragRef.current = { startX: e.clientX, startY: e.clientY, cx: cam.cx, cy: cam.cy }
      return
    }
    if (e.button !== 0) return
    const pt = snap?.point ?? cursorWorld
    if (tool === 'select') {
      const visibleIds = new Set(doc.layers.filter((l) => l.visible && !l.frozen).map((l) => l.id))
      const hit = [...doc.entities].reverse().find((ent) => visibleIds.has(ent.layerId) && hitTestEntity(ent, pt, 14 / cam.scale))
      if (hit) {
        if (e.shiftKey) {
          const next = new Set(selectedIds)
          next.has(hit.id) ? next.delete(hit.id) : next.add(hit.id)
          setSelectedIds(next)
        } else setSelectedIds(new Set([hit.id]))
        pushLog(`Selected: ${hit.type.toUpperCase()} (${hit.label ?? hit.id})`)
      } else setSelectedIds(new Set())
      return
    }
    finishEntityAt(pt)
  }

  const patchSelected = (patch: Partial<CadEntity>) => {
    if (!selectedEntity) return
    commitEntities(doc.entities.map((e) => (e.id === selectedEntity.id ? { ...e, ...patch } : e)))
  }

  const visibleLayerIds = useMemo(() => new Set(doc.layers.filter((l) => l.visible && !l.frozen).map((l) => l.id)), [doc.layers])
  const dimStyle = doc.dimStyles.find((s) => s.id === doc.activeDimStyleId) ?? doc.dimStyles[0]
  const vb = useMemo(() => {
    const w = 720 / cam.scale
    const h = 410 / cam.scale
    return { x: cam.cx - w / 2, y: cam.cy - h / 2, w, h }
  }, [cam])

  const paletteBtn = (id: CadTool, label: string, icon: string) => (
    <button
      key={id}
      type="button"
      onClick={() => { setTool(id); setDraftPoints([]); setActiveBlock(null); pushLog(`Tool: ${label}`) }}
      className={`flex flex-col items-center justify-center rounded border py-1.5 text-[9px] transition ${
        tool === id ? 'border-[#3b82f6] bg-[#1e3a5f]/70 text-white' : 'border-transparent bg-[#0f141e] text-[#cbd5e1] hover:border-[#32405a]'
      }`}
    >
      <span className="text-sm leading-tight">{icon}</span>
      <span className="mt-0.5">{label}</span>
    </button>
  )

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#0c1017] text-[#dce2ec] select-none">
      <input
        ref={fileInputRef} type="file" accept=".dxf,.json" className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]; e.target.value = ''
          if (f) f.text().then((t) => loadOpenedText(f.name, t))
        }}
      />

      {/* 1. Titlebar */}
      <header
        className="flex h-9 shrink-0 items-center justify-between gap-3 border-b border-[#222938] bg-[#090c12] px-3 text-xs"
        style={desktop ? ({ WebkitAppRegion: 'drag' } as React.CSSProperties) : undefined}
      >
        <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          {onBackToLanding && !desktop && (
            <button type="button" onClick={onBackToLanding} className="rounded px-1.5 text-[#9aa6ba] hover:bg-[#1b2230] hover:text-white">‹</button>
          )}
          <span className="grid h-5 w-5 place-items-center rounded-[3px] bg-[#dc2626] text-[11px] font-bold text-white">C</span>
          <span className="font-semibold text-[#e8eef7]">Cad-Lab 2026 <span className="font-normal text-[#7c889e]">- {doc.name}{doc.dirty ? '*' : ''}.dxf</span></span>
          {desktop && <span className="rounded border border-[#22c55e]/40 bg-[#14532d]/40 px-1.5 text-[9px] text-[#86efac]">OFFLINE</span>}
        </div>

        <input
          type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && searchQuery.trim()) { runCommand(searchQuery.trim()); setSearchQuery('') }
          }}
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          placeholder="Type a keyword or command…"
          className="h-6 w-full max-w-sm rounded border border-[#2a3346] bg-[#131823] px-2.5 text-[11px] text-white outline-none focus:border-[#3b82f6]"
        />

        <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          <span className="flex items-center gap-1.5 rounded-full border border-[#2f3b52] bg-[#141a26] px-2.5 py-0.5 text-[10.5px] text-[#e2e8f0]">
            <span className="grid h-4 w-4 place-items-center rounded-full bg-[#34d399] text-[9px] font-bold text-[#052e16]">N</span>
            <span>Nissh Maurya</span>
          </span>
          {desktop && (
            <div className="flex items-center gap-0.5 pl-1">
              <button type="button" onClick={() => void window.cadDesktop?.minimize?.()} className="rounded px-2 py-0.5 hover:bg-[#1e2636]" title="Minimize">─</button>
              <button type="button" onClick={() => void window.cadDesktop?.maximize?.()} className="rounded px-2 py-0.5 hover:bg-[#1e2636]" title="Maximize">□</button>
              <button type="button" onClick={() => void window.cadDesktop?.close?.()} className="rounded px-2 py-0.5 hover:bg-[#dc2626] hover:text-white" title="Close">×</button>
            </div>
          )}
        </div>
      </header>

      {/* 2. Ribbon Tabs */}
      <nav aria-label="Ribbon tabs" className="flex h-7 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-[#252d3e] bg-[#111620] px-2 text-[11px]">
        {RIBBON_TABS.map((rt) => (
          <button key={rt} type="button" onClick={() => setRibbonTab(rt)} className={`shrink-0 rounded-t px-2.5 py-1 ${ribbonTab === rt ? 'border-b-2 border-[#3b82f6] bg-[#19202e] font-semibold text-white' : 'text-[#9aa6ba] hover:bg-[#161c28] hover:text-white'}`}>
            {rt}
          </button>
        ))}
      </nav>

      {/* 3. Ribbon Tools */}
      <div className="flex shrink-0 items-stretch gap-2 overflow-x-auto border-b border-[#273041] bg-[#171d29] px-2 py-1 text-[10px]">
        {ribbonTab === 'Home' ? (
          <>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-0.5">
                {paletteBtn('select', 'Select', '⌖')}
                {paletteBtn('line', 'Line', '╱')}
                {paletteBtn('polyline', 'Polyline', '⌇')}
                {paletteBtn('circle', 'Circle', '◯')}
                {paletteBtn('arc', 'Arc', '⌒')}
              </div>
              <span className="text-center text-[8.5px] text-[#7c889e]">Draw</span>
            </div>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-0.5">
                {paletteBtn('move', 'Move', '✛')}
                {paletteBtn('copy', 'Copy', '⧉')}
                {paletteBtn('stretch', 'Stretch', '⬌')}
                {paletteBtn('rotate', 'Rotate', '↻')}
                {paletteBtn('mirror', 'Mirror', '◫')}
                {paletteBtn('trim', 'Trim', '✂')}
                {paletteBtn('extend', 'Extend', '⇥')}
                {paletteBtn('fillet', 'Fillet', '╭')}
                {paletteBtn('chamfer', 'Chamfer', '⟋')}
              </div>
              <span className="text-center text-[8.5px] text-[#7c889e]">Modify</span>
            </div>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-0.5">
                {paletteBtn('text', 'Text', 'A')}
                {paletteBtn('dimension', 'Dimension', '⇹')}
              </div>
              <span className="text-center text-[8.5px] text-[#7c889e]">Annotation</span>
            </div>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-1 py-1.5">
                <select value={doc.activeLayerId} onChange={(e) => updateDoc((d) => ({ ...d, activeLayerId: e.target.value }))} className="rounded border border-[#323c52] bg-[#0c1017] px-2 py-0.5 text-white">
                  {doc.layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
                <button type="button" onClick={() => setShowManagers(true)} className="rounded border border-[#323c52] bg-[#11161f] px-2 py-0.5">Layers</button>
              </div>
              <span className="text-center text-[8.5px] text-[#7c889e]">Layers</span>
            </div>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-1 py-1.5">
                <button type="button" onClick={() => void handleSaveFile(false)} className="rounded border border-[#323c52] bg-[#11161f] px-2 py-0.5">Save</button>
                <button type="button" onClick={() => void handleOpenFile()} className="rounded border border-[#323c52] bg-[#11161f] px-2 py-0.5">Open</button>
                <button type="button" onClick={() => setShowPlotModal(true)} className="rounded bg-[#2563eb] px-2 py-0.5 text-white">Plot</button>
                <button type="button" onClick={() => void handleExportDxf()} className="rounded border border-[#323c52] bg-[#11161f] px-2 py-0.5">DXF</button>
              </div>
              <span className="text-center text-[8.5px] text-[#7c889e]">File / Export</span>
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-1 py-1.5">
                <button type="button" onClick={handleZoomExtents} className="rounded border border-[#323c52] bg-[#11161f] px-2 py-0.5">Fit</button>
                <button type="button" onClick={() => setLeftTab((t) => (t === 'Object Viewer' ? 'Properties' : 'Object Viewer'))} className="rounded border border-[#3b82f6]/50 bg-[#16253b] px-2 py-0.5 text-[#bfdbfe]">
                  {leftTab === 'Object Viewer' ? '2D View' : '3D Viewer'}
                </button>
              </div>
              <span className="text-center text-[8.5px] text-[#7c889e]">View</span>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2 py-1">
            <button type="button" onClick={() => applyAiPrompt('2BHK 30x28')} className="rounded bg-[#2563eb] px-3 py-1 font-semibold text-white">AI 30×28ft Plan</button>
            <button type="button" onClick={() => applyAiPrompt('3BHK 40x32')} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1">AI 3BHK 40×32ft</button>
            <button type="button" onClick={() => setShowPlotModal(true)} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1">Plot PDF / SVG</button>
            {onOpenExternalTab && (
              <>
                <button type="button" onClick={() => onOpenExternalTab('design')} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1 hover:border-[#3b82f6]">3D Mech</button>
                <button type="button" onClick={() => onOpenExternalTab('perf')} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1 hover:border-[#3b82f6]">Perf</button>
                <button type="button" onClick={() => onOpenExternalTab('collab')} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1 hover:border-[#3b82f6]">Collab</button>
                <button type="button" onClick={() => onOpenExternalTab('interop')} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1 hover:border-[#3b82f6]">Interop</button>
                <button type="button" onClick={() => onOpenExternalTab('verify')} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1 hover:border-[#3b82f6]">Verify</button>
              </>
            )}
            {nativeCaps && <span className="ml-1 text-[10px] text-[#86efac]">Rust:{nativeCaps.rustParser ? 'OK' : 'N/A'} · C++:{nativeCaps.cppSidecar ? 'OK' : 'N/A'}</span>}
          </div>
        )}
      </div>

      {/* 4. Middle Row: LEFT Properties | CENTER Viewport | RIGHT Tool Palettes */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="hidden shrink-0 border-r border-[#273041] bg-[#131823] lg:flex">
          <div className="flex w-[206px] flex-col text-[10.5px]">
            <div className="border-b border-[#242c3c] px-2.5 py-1.5 text-xs font-semibold text-[#e6ecf5]">{leftTab}</div>

            {leftTab === 'Properties' && (
              <div className="min-h-0 flex-1 overflow-y-auto p-2">
                <div className="mb-2 rounded border border-[#2f394e] bg-[#0c1017] px-2 py-1 font-medium text-[#93c5fd]">
                  {selectedEntity ? `${selectedEntity.type.toUpperCase()} (${selectedEntity.label ?? selectedEntity.id.slice(0, 6)})` : 'No selection'}
                </div>
                <div className="mb-1 text-[10px] font-semibold">▾ General</div>
                <div className="space-y-1 border-b border-[#232b3a] pb-2 text-[#b9c4d6]">
                  <label className="flex justify-between">Color {selectedEntity ? <input type="color" value={selectedEntity.color === 'ByLayer' ? resolveColor(selectedEntity, doc.layers) : selectedEntity.color} onChange={(e) => patchSelected({ color: e.target.value })} className="h-4 w-9 bg-transparent" /> : <span>ByLayer</span>}</label>
                  <label className="flex justify-between">Layer {selectedEntity ? <select value={selectedEntity.layerId} onChange={(e) => patchSelected({ layerId: e.target.value })} className="w-20 rounded border border-[#313b52] bg-[#0c1017] px-1 text-white">{doc.layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select> : <span>{doc.layers.find((l) => l.id === doc.activeLayerId)?.name}</span>}</label>
                  <label className="flex justify-between">Linetype {selectedEntity ? <select value={selectedEntity.linetype} onChange={(e) => patchSelected({ linetype: e.target.value as Linetype })} className="w-20 rounded border border-[#313b52] bg-[#0c1017] px-1 text-white">{(['ByLayer', 'Continuous', 'Dashed', 'Center', 'Hidden'] as Linetype[]).map((lt) => <option key={lt}>{lt}</option>)}</select> : <span>ByLayer</span>}</label>
                  <div className="flex justify-between"><span>Linetype scale</span><span className="num">1.0000</span></div>
                  <div className="flex justify-between"><span>Lineweight</span><span>ByLayer</span></div>
                  <div className="flex justify-between"><span>Transparency</span><span>{selectedEntity?.transparency ?? 0}%</span></div>
                  <div className="flex justify-between"><span>Thickness</span><span className="num">{(selectedEntity?.thickness ?? 0).toFixed(4)}</span></div>
                </div>
                <div className="my-1.5 text-[10px] font-semibold">▾ View</div>
                <div className="space-y-1 text-[#b9c4d6]">
                  <div className="flex justify-between"><span>Center X</span><span className="num">{cam.cx.toFixed(4)}</span></div>
                  <div className="flex justify-between"><span>Center Y</span><span className="num">{cam.cy.toFixed(4)}</span></div>
                  <div className="flex justify-between"><span>Center Z</span><span className="num">0.0000</span></div>
                </div>
              </div>
            )}

            {leftTab === 'Design' && (
              <div className="flex flex-1 flex-col gap-2 p-2.5">
                <p className="text-[10.5px] text-[#9aa6ba]">Generate editable architectural CAD plans straight onto Drawing1:</p>
                <form onSubmit={(ev) => { ev.preventDefault(); if (agentPrompt.trim()) { applyAiPrompt(agentPrompt); setAgentPrompt('') } }} className="flex flex-col gap-1.5">
                  <input value={agentPrompt} onChange={(ev) => setAgentPrompt(ev.target.value)} placeholder="e.g. 3BHK 36x30" className="rounded border border-[#323c52] bg-[#0c1017] px-2 py-1 text-white outline-none focus:border-[#3b82f6]" />
                  <button type="submit" className="rounded bg-[#2563eb] py-1 font-semibold text-white">Generate Plan</button>
                </form>
                <div className="flex flex-wrap gap-1 pt-1">
                  {['2BHK 30x28', '3BHK 38x30', '4BHK 46x36'].map((p) => (
                    <button key={p} type="button" onClick={() => applyAiPrompt(p)} className="rounded border border-[#2f394e] bg-[#19202e] px-2 py-0.5 text-[9.5px] hover:border-[#3b82f6]">{p}</button>
                  ))}
                </div>
              </div>
            )}

            {leftTab === 'Object Viewer' && (
              <div className="flex flex-1 flex-col gap-2 p-2.5 text-[10.5px] text-[#9aa6ba]">
                <p>Live 3D WebGL extrusion active in center viewport. Pick a visual style:</p>
                <div className="grid grid-cols-1 gap-1">
                  {VISUAL_STYLES.map((vs) => (
                    <button key={vs} type="button" onClick={() => updateDoc((d) => ({ ...d, visualStyle: vs }))} className={`rounded border px-2 py-1 text-left ${doc.visualStyle === vs ? 'border-[#3b82f6] bg-[#1e3a5f] text-white' : 'border-[#283244] bg-[#0f141e]'}`}>
                      {vs}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex w-6 flex-col items-center gap-3 border-l border-[#222937] bg-[#0e121a] py-3 text-[9.5px]">
            {(['Properties', 'Design', 'Object Viewer'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setLeftTab(t)} className={`rounded px-0.5 py-2 [writing-mode:vertical-rl] rotate-180 ${leftTab === t ? 'bg-[#1e3a5f] font-semibold text-white' : 'text-[#8e9ab0] hover:text-white'}`}>
                {t}
              </button>
            ))}
          </div>
        </aside>

        {/* CENTER Viewport */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1 overflow-hidden bg-[#090d14]">
            <div className="pointer-events-none absolute top-2 left-2.5 z-10 text-[10.5px] text-[#93c5fd]">
              [-][{doc.visualStyle === '2D Wireframe' && leftTab !== 'Object Viewer' ? 'Top' : '3D Iso'}][{doc.visualStyle}]
              {tool !== 'select' && <span className="ml-2 text-white">· {activeBlock ? `INSERT ${activeBlock}` : tool.toUpperCase()}</span>}
            </div>

            <div className="absolute top-2.5 right-3 z-10 flex flex-col items-center gap-1 text-[9.5px] text-[#cbd5e1]">
              <div className="relative grid h-[88px] w-[88px] place-items-center">
                <span className="absolute top-0 text-[9px] font-semibold">N</span>
                <span className="absolute bottom-0 text-[9px] font-semibold">S</span>
                <span className="absolute left-0.5 text-[9px] font-semibold">W</span>
                <span className="absolute right-0.5 text-[9px] font-semibold">E</span>
                <button type="button" onClick={() => updateDoc((d) => ({ ...d, visualStyle: d.visualStyle === '2D Wireframe' ? 'Shaded with Edges' : '2D Wireframe' }))} className="grid h-12 w-12 place-items-center rounded border border-[#4f5d78] bg-[#1e2636]/95 font-semibold shadow-lg hover:border-[#3b82f6] hover:text-white">
                  {doc.visualStyle === '2D Wireframe' && leftTab !== 'Object Viewer' ? 'TOP' : 'ISO'}
                </button>
              </div>
              <span className="rounded border border-[#334155] bg-[#121722] px-2 py-0.5 text-[8.5px]">WCS ▾</span>
            </div>

            {(doc.visualStyle !== '2D Wireframe' || leftTab === 'Object Viewer') && doc.layout === 'Model' ? (
              <CadViewport3D doc={{ ...doc, visualStyle: doc.visualStyle === '2D Wireframe' ? 'Shaded with Edges' : doc.visualStyle }} selectedIds={selectedIds} onSelect={(id) => setSelectedIds(id ? new Set([id]) : new Set())} />
            ) : (
              <svg
                ref={svgRef}
                viewBox={`${vb.x} ${-vb.y - vb.h} ${vb.w} ${vb.h}`}
                onPointerMove={handleCanvasPointerMove}
                onPointerDown={handleCanvasPointerDown}
                onPointerUp={() => { panDragRef.current = null; gripDragRef.current = null }}
                onPointerLeave={() => { panDragRef.current = null; gripDragRef.current = null }}
                onDoubleClick={(e) => {
                  if (['polyline', 'spline', 'measure_area'].includes(tool)) return finishMultiPoint()
                  const pt = screenToWorld(e.clientX, e.clientY)
                  const hit = [...doc.entities].reverse().find((ent) => hitTestEntity(ent, pt, 14 / cam.scale))
                  if (hit) {
                    setSelectedIds(new Set([hit.id]))
                    setInlineEdit({ id: hit.id, text: hit.type === 'text' ? hit.text ?? '' : hit.label ?? '', x: e.clientX, y: e.clientY })
                  }
                }}
                onWheel={(e) => {
                  e.preventDefault()
                  setCam((c) => ({ ...c, scale: Math.max(4, Math.min(120, c.scale * (e.deltaY < 0 ? 1.14 : 0.88))) }))
                }}
                className={`h-full w-full ${tool === 'pan' ? 'cursor-grab' : 'cursor-crosshair'}`}
              >
                <g transform="scale(1, -1)">
                  {settings.grid && (
                    <g opacity={0.55}>
                      {Array.from({ length: Math.ceil(vb.w / 2) + 2 }, (_, i) => Math.floor(vb.x / 2) * 2 + i * 2).map((gx) => (
                        <line key={`gx_${gx}`} x1={gx} y1={vb.y - 2} x2={gx} y2={vb.y + vb.h + 2} stroke={gx % 10 === 0 ? '#273144' : '#161e2b'} strokeWidth={gx % 10 === 0 ? 0.1 : 0.06} />
                      ))}
                      {Array.from({ length: Math.ceil(vb.h / 2) + 2 }, (_, i) => Math.floor(vb.y / 2) * 2 + i * 2).map((gy) => (
                        <line key={`gy_${gy}`} x1={vb.x - 2} y1={gy} x2={vb.x + vb.w + 2} y2={gy} stroke={gy % 10 === 0 ? '#273144' : '#161e2b'} strokeWidth={gy % 10 === 0 ? 0.1 : 0.06} />
                      ))}
                    </g>
                  )}

                  {doc.entities.filter((e) => visibleLayerIds.has(e.layerId)).map((e) => {
                    const isSel = selectedIds.has(e.id)
                    const c = isSel ? '#38bdf8' : resolveColor(e, doc.layers)
                    const dash = resolveLinetype(e, doc.layers)
                    const sw = isSel ? 0.18 : Math.max(0.08, (settings.lwDisplay ? resolveLineweight(e, doc.layers) : 0.2) * 0.26)

                    if (e.type === 'line') return <line key={e.id} x1={e.x} y1={e.y} x2={e.x2} y2={e.y2} stroke={c} strokeWidth={sw} strokeDasharray={dash} />
                    if (e.type === 'leader') return (
                      <g key={e.id}>
                        <line x1={e.x} y1={e.y} x2={e.x2} y2={e.y2} stroke={c} strokeWidth={0.1} />
                        <text x={(e.x2 ?? 0) + 0.3} y={-(e.y2 ?? 0)} transform="scale(1, -1)" fill={c} fontSize={e.fontSize ?? 0.6}>{e.text}</text>
                      </g>
                    )
                    if (e.type === 'rect') return <rect key={e.id} x={e.x} y={e.y} width={e.w} height={e.h} rx={e.cornerRadius ?? 0} ry={e.cornerRadius ?? 0} fill={e.layerId === 'walls' ? 'rgba(226,232,240,0.1)' : 'none'} stroke={c} strokeWidth={sw} strokeDasharray={dash} />
                    if (e.type === 'circle') return <circle key={e.id} cx={e.x} cy={e.y} r={e.r} fill="none" stroke={c} strokeWidth={sw} />
                    if (e.type === 'ellipse') return <ellipse key={e.id} cx={e.x} cy={e.y} rx={e.rx} ry={e.ry} fill="none" stroke={c} strokeWidth={sw} />
                    if (e.type === 'arc') {
                      const r = e.r ?? 2, sa = e.startAngle ?? 0, ea = e.endAngle ?? Math.PI / 2
                      return <path key={e.id} d={`M ${(e.x ?? 0) + r * Math.cos(sa)} ${(e.y ?? 0) + r * Math.sin(sa)} A ${r} ${r} 0 0 1 ${(e.x ?? 0) + r * Math.cos(ea)} ${(e.y ?? 0) + r * Math.sin(ea)}`} fill="none" stroke={c} strokeWidth={sw} />
                    }
                    if ((e.type === 'polyline' || e.type === 'polygon' || e.type === 'spline') && e.points?.length) {
                      const dStr = e.points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + (e.closed ? ' Z' : '')
                      return <path key={e.id} d={dStr} fill="none" stroke={c} strokeWidth={sw} />
                    }
                    if (e.type === 'point') return <circle key={e.id} cx={e.x} cy={e.y} r={0.22} fill={c} />
                    if (e.type === 'text') return <text key={e.id} x={e.x} y={-(e.y ?? 0)} transform="scale(1, -1)" fill={c} fontSize={e.fontSize ?? 0.9} fontFamily="Inter, Arial, sans-serif">{e.text}</text>
                    if (e.type === 'dimension') {
                      const x1 = e.x ?? 0, y1 = e.y ?? 0, x2 = e.x2 ?? x1, y2 = e.y2 ?? y1
                      const len = Math.hypot(x2 - x1, y2 - y1) || 1
                      const nx = -(y2 - y1) / len, ny = (x2 - x1) / len
                      const off = e.dimOffset ?? 2.2
                      const ax = x1 + nx * off, ay = y1 + ny * off, bx = x2 + nx * off, by = y2 + ny * off
                      const mx = (ax + bx) / 2, my = (ay + by) / 2
                      const dc = isSel ? '#38bdf8' : dimStyle.color
                      const label = doc.units === 'ft' ? formatFeetInches(len) : `${len.toFixed(dimStyle.precision)} ${doc.units}`
                      return (
                        <g key={e.id}>
                          <line x1={x1} y1={y1} x2={ax} y2={ay} stroke={dc} strokeWidth={0.07} opacity={0.75} />
                          <line x1={x2} y1={y2} x2={bx} y2={by} stroke={dc} strokeWidth={0.07} opacity={0.75} />
                          <line x1={ax} y1={ay} x2={bx} y2={by} stroke={dc} strokeWidth={0.09} />
                          <circle cx={ax} cy={ay} r={0.2} fill={dc} />
                          <circle cx={bx} cy={by} r={0.2} fill={dc} />
                          <text x={mx} y={-(my + 0.55)} transform="scale(1, -1)" textAnchor="middle" fill={dc} fontSize={1.05} fontWeight="600">{label}</text>
                        </g>
                      )
                    }
                    if (e.type === 'block') {
                      const def = getBlockDef(e.blockName)
                      if (!def) return null
                      const sc = e.scale ?? 1
                      return (
                        <g key={e.id} transform={`translate(${e.x ?? 0}, ${e.y ?? 0}) rotate(${((e.rotation ?? 0) * 180) / Math.PI}) scale(${sc})`}>
                          {def.shapes.map((s, idx) =>
                            s.kind === 'rect' ? <rect key={idx} x={s.x} y={s.y} width={s.w} height={s.h} fill={s.fill ?? 'none'} stroke={c} strokeWidth={0.09 / sc} />
                              : s.kind === 'circle' ? <circle key={idx} cx={s.cx} cy={s.cy} r={s.r} fill={s.fill ?? 'none'} stroke={c} strokeWidth={0.09 / sc} />
                                : s.kind === 'line' ? <line key={idx} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={c} strokeWidth={0.08 / sc} strokeDasharray={s.dashed ? '0.1 0.08' : undefined} />
                                  : <path key={idx} d={blockArcPath(s.cx, s.cy, s.r, s.startDeg, s.endDeg)} fill="none" stroke={c} strokeWidth={0.08 / sc} />,
                          )}
                        </g>
                      )
                    }
                    return null
                  })}

                  {selectedEntity && (
                    <g>
                      {selectedEntity.type === 'line' && (
                        <>
                          <rect x={(selectedEntity.x ?? 0) - 0.35} y={(selectedEntity.y ?? 0) - 0.35} width={0.7} height={0.7} fill="#38bdf8" stroke="#fff" strokeWidth={0.08} className="cursor-move" onPointerDown={(ev) => { ev.stopPropagation(); gripDragRef.current = { entityId: selectedEntity.id, grip: 'p1' } }} />
                          <rect x={(selectedEntity.x2 ?? 0) - 0.35} y={(selectedEntity.y2 ?? 0) - 0.35} width={0.7} height={0.7} fill="#38bdf8" stroke="#fff" strokeWidth={0.08} className="cursor-move" onPointerDown={(ev) => { ev.stopPropagation(); gripDragRef.current = { entityId: selectedEntity.id, grip: 'p2' } }} />
                        </>
                      )}
                      {selectedEntity.type === 'rect' && (
                        <rect x={(selectedEntity.x ?? 0) + (selectedEntity.w ?? 0) - 0.35} y={(selectedEntity.y ?? 0) + (selectedEntity.h ?? 0) - 0.35} width={0.7} height={0.7} fill="#38bdf8" stroke="#fff" strokeWidth={0.08} className="cursor-nwse-resize" onPointerDown={(ev) => { ev.stopPropagation(); gripDragRef.current = { entityId: selectedEntity.id, grip: 'br' } }} />
                      )}
                      {selectedEntity.type === 'circle' && (
                        <rect x={(selectedEntity.x ?? 0) + (selectedEntity.r ?? 1) - 0.35} y={(selectedEntity.y ?? 0) - 0.35} width={0.7} height={0.7} fill="#38bdf8" stroke="#fff" strokeWidth={0.08} className="cursor-ew-resize" onPointerDown={(ev) => { ev.stopPropagation(); gripDragRef.current = { entityId: selectedEntity.id, grip: 'r' } }} />
                      )}
                    </g>
                  )}

                  {draftPoints.length > 0 && (
                    <g opacity={0.85}>
                      {['line', 'leader', 'dimension', 'measure_dist', 'move', 'copy', 'stretch', 'rotate', 'mirror', 'scale'].includes(tool) && (
                        <line x1={draftPoints[0].x} y1={draftPoints[0].y} x2={cursorWorld.x} y2={cursorWorld.y} stroke="#38bdf8" strokeWidth={0.12} strokeDasharray="0.5 0.35" />
                      )}
                      {tool === 'rect' && <rect x={Math.min(draftPoints[0].x, cursorWorld.x)} y={Math.min(draftPoints[0].y, cursorWorld.y)} width={Math.abs(cursorWorld.x - draftPoints[0].x)} height={Math.abs(cursorWorld.y - draftPoints[0].y)} fill="rgba(56,189,248,0.08)" stroke="#38bdf8" strokeWidth={0.12} />}
                      {(tool === 'circle' || tool === 'polygon' || tool === 'arc') && <circle cx={draftPoints[0].x} cy={draftPoints[0].y} r={Math.max(0.2, dist(draftPoints[0], cursorWorld))} fill="none" stroke="#38bdf8" strokeWidth={0.12} />}
                    </g>
                  )}

                  {snap && snap.kind !== 'grid' && <rect x={snap.point.x - 0.38} y={snap.point.y - 0.38} width={0.76} height={0.76} fill="none" stroke="#4ade80" strokeWidth={0.12} />}

                  <g transform={`translate(${vb.x + 2.2}, ${vb.y + 2.2})`}>
                    <line x1={0} y1={0} x2={3.2} y2={0} stroke="#e2e8f0" strokeWidth={0.12} />
                    <line x1={0} y1={0} x2={0} y2={3.2} stroke="#e2e8f0" strokeWidth={0.12} />
                    <text x={3.8} y={0.3} transform="scale(1, -1)" fill="#e2e8f0" fontSize={0.95}>X</text>
                    <text x={-0.3} y={-3.9} transform="scale(1, -1)" fill="#e2e8f0" fontSize={0.95}>Y</text>
                  </g>
                </g>
              </svg>
            )}

            {inlineEdit && (
              <div className="fixed z-40 w-60 rounded border border-[#3b82f6] bg-[#141923]/95 p-2 text-xs shadow-2xl" style={{ left: Math.min(inlineEdit.x, window.innerWidth - 260), top: Math.min(inlineEdit.y, window.innerHeight - 100) }}>
                <form onSubmit={(ev) => {
                  ev.preventDefault()
                  commitEntities(doc.entities.map((e) => e.id === inlineEdit.id ? (e.type === 'text' ? { ...e, text: inlineEdit.text, label: inlineEdit.text } : { ...e, label: inlineEdit.text }) : e), `Updated → "${inlineEdit.text}"`)
                  setInlineEdit(null)
                }} className="flex gap-1">
                  <input autoFocus value={inlineEdit.text} onChange={(ev) => setInlineEdit({ ...inlineEdit, text: ev.target.value })} className="flex-1 rounded border border-[#323c52] bg-[#0b0e14] px-2 py-1 text-white outline-none" />
                  <button type="submit" className="rounded bg-[#2563eb] px-2 text-white">OK</button>
                </form>
              </div>
            )}

            {showPlotModal && (
              <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-6" onClick={() => setShowPlotModal(false)}>
                <div className="flex h-[78vh] w-[min(92vw,760px)] flex-col rounded-lg border border-[#3b475f] bg-[#141923] p-4 text-xs shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <div className="mb-3 flex items-center justify-between font-semibold text-white">
                    <span>Plot - Model ({doc.name})</span>
                    <button type="button" onClick={() => setShowPlotModal(false)}>×</button>
                  </div>
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <select value={plot.printer} onChange={(e) => setPlot({ ...plot, printer: e.target.value as PlotSettings['printer'] })} className="rounded border border-[#323c52] bg-[#0c1017] px-2 py-1 text-white">
                      <option value="pdf">Microsoft Print to PDF</option>
                      <option value="svg">Vector SVG</option>
                      <option value="dxf">AutoCAD DXF R2000</option>
                    </select>
                    <select value={plot.paperSize} onChange={(e) => setPlot({ ...plot, paperSize: e.target.value as PlotSettings['paperSize'] })} className="rounded border border-[#323c52] bg-[#0c1017] px-2 py-1 text-white">
                      {Object.keys(PAPER_SIZES_MM).map((k) => <option key={k}>{k}</option>)}
                    </select>
                    <select value={plot.plotStyle} onChange={(e) => setPlot({ ...plot, plotStyle: e.target.value as PlotSettings['plotStyle'] })} className="rounded border border-[#323c52] bg-[#0c1017] px-2 py-1 text-white">
                      <option value="monochrome.ctb">monochrome.ctb</option>
                      <option value="acad.ctb">acad.ctb</option>
                    </select>
                    <button type="button" onClick={() => { setShowPlotModal(false); void handleExecutePlot() }} className="ml-auto rounded bg-[#2563eb] px-4 py-1 font-semibold text-white">Plot / Export</button>
                  </div>
                  <div className="min-h-0 flex-1 overflow-hidden rounded border border-[#323c52] bg-white p-2 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: exportDocToSvg(doc, plot.plotStyle === 'monochrome.ctb') }} />
                </div>
              </div>
            )}
          </div>

          {/* Model / Layout Strip + Status */}
          <div className="flex h-6 shrink-0 items-center justify-between border-t border-[#242c3c] bg-[#0c1017] px-2 text-[10.5px]">
            <div className="flex items-center gap-1">
              {(['Model', 'Layout1', 'Layout2'] as const).map((lt) => (
                <button key={lt} type="button" onClick={() => updateDoc((d) => ({ ...d, layout: lt }))} className={`rounded px-2 py-0.5 ${doc.layout === lt ? 'bg-[#1e3a5f] font-semibold text-white' : 'text-[#8892a6] hover:text-white'}`}>
                  {lt}
                </button>
              ))}
              <button type="button" onClick={handleNewDoc} className="px-1.5 text-[#8892a6] hover:text-white">+</button>
            </div>
            <div className="flex items-center gap-2 text-[10px]">
              <span className="num text-[#cbd5e1]">{cursorWorld.x.toFixed(4)}, {cursorWorld.y.toFixed(4)}, 0.0000</span>
              <span className="rounded bg-[#1e2636] px-1.5 text-[#93c5fd]">{doc.layout.toUpperCase()}</span>
              {([['grid', '⊞'], ['ortho', '∟'], ['osnap', '⌖']] as [keyof DraftingSettings, string][]).map(([k, ic]) => (
                <button key={k} type="button" onClick={() => setSettings((s) => ({ ...s, [k]: !s[k] }))} className={`rounded px-1 ${settings[k] ? 'bg-[#1e3a5f] text-[#93c5fd]' : 'text-[#64748b]'}`} title={k.toUpperCase()}>
                  {ic}
                </button>
              ))}
              <select value={annoScale} onChange={(e) => setAnnoScale(e.target.value)} className="rounded border border-[#2a3346] bg-[#131823] px-1 text-[9.5px] text-white">
                {['1:1', '1:25', '1:50', '1:100'].map((sc) => <option key={sc}>{sc}</option>)}
              </select>
              <button type="button" onClick={() => setShowManagers((v) => !v)} className="rounded px-1 text-[#93c5fd]" title="Toggle Bottom Dock">▾</button>
            </div>
          </div>
        </div>

        {/* RIGHT Docked: Tool Palettes */}
        <aside className="hidden shrink-0 border-l border-[#273041] bg-[#131823] md:flex">
          <div className="flex w-[196px] flex-col overflow-y-auto p-2 text-[10.5px]">
            <div className="mb-1.5 flex items-center justify-between border-b border-[#242c3c] pb-1 text-xs font-semibold text-[#e6ecf5]">
              <span>{rightTab}</span>
              <button type="button" onClick={() => setShowPlotModal(true)} className="text-[9.5px] font-normal text-[#93c5fd] hover:underline">Plot</button>
            </div>

            {rightTab === 'Tool Palettes' ? (
              <div className="space-y-2.5">
                <div>
                  <div className="mb-1 text-[9.5px] font-semibold text-[#9aa6ba]">Draw</div>
                  <div className="grid grid-cols-4 gap-1">
                    {paletteBtn('line', 'Line', '╱')}
                    {paletteBtn('polyline', 'Pline', '⌇')}
                    {paletteBtn('circle', 'Circle', '◯')}
                    {paletteBtn('arc', 'Arc', '⌒')}
                    {paletteBtn('rect', 'Rect', '▭')}
                    {paletteBtn('ellipse', 'Ellipse', '⬭')}
                    {paletteBtn('polygon', 'Poly', '⬡')}
                    {paletteBtn('spline', 'Spline', '〜')}
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-[9.5px] font-semibold text-[#9aa6ba]">Modify</div>
                  <div className="grid grid-cols-4 gap-1">
                    {paletteBtn('move', 'Move', '✛')}
                    {paletteBtn('copy', 'Copy', '⧉')}
                    {paletteBtn('rotate', 'Rotate', '↻')}
                    {paletteBtn('mirror', 'Mirror', '◫')}
                    {paletteBtn('trim', 'Trim', '✂')}
                    {paletteBtn('extend', 'Extend', '⇥')}
                    {paletteBtn('fillet', 'Fillet', '╭')}
                    {paletteBtn('chamfer', 'Chamf', '⟋')}
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-[9.5px] font-semibold text-[#9aa6ba]">Annotation</div>
                  <div className="grid grid-cols-4 gap-1">
                    {paletteBtn('text', 'Text', 'A')}
                    {paletteBtn('dimension', 'Dim', '⇹')}
                    {paletteBtn('leader', 'Leader', '↗')}
                    {paletteBtn('table', 'Table', '▦')}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-1 text-[10.5px]">
                {PROJECT_SHEETS.map((sh) => (
                  <button key={sh.id} type="button" onClick={() => { updateDoc((d) => ({ ...d, activeSheetId: sh.id })); setShowPlotModal(true) }} className={`flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left ${doc.activeSheetId === sh.id ? 'bg-[#1e3a5f] text-white' : 'bg-[#0f141e] hover:bg-[#1a2230]'}`}>
                    <span>📄</span><span>{sh.code} - {sh.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex w-6 flex-col items-center gap-3 border-l border-[#222937] bg-[#0e121a] py-3 text-[9.5px]">
            {(['Tool Palettes', 'Sheet Set'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setRightTab(t)} className={`rounded px-0.5 py-2 [writing-mode:vertical-rl] ${rightTab === t ? 'bg-[#1e3a5f] font-semibold text-white' : 'text-[#8e9ab0] hover:text-white'}`}>
                {t}
              </button>
            ))}
          </div>
        </aside>
      </div>

      {/* 5. Bottom 5-Panel Dock */}
      {showManagers && (
        <BottomManagers
          doc={doc}
          activeBlock={activeBlock}
          onSelectBlock={(name) => { setActiveBlock(name); setTool('block_place'); pushLog(`INSERT "${name}": click canvas to place.`) }}
          onSelectLayer={(id) => updateDoc((d) => ({ ...d, activeLayerId: id }))}
          onPatchLayer={(id, patch) => updateDoc((d) => ({ ...d, dirty: true, layers: d.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) }))}
          onAddLayer={() => {
            const nl: CadLayer = { id: nextId('lay'), name: `Layer${doc.layers.length}`, color: '#fbbf24', visible: true, frozen: false, locked: false, linetype: 'Continuous', lineweight: 0.25 }
            updateDoc((d) => ({ ...d, layers: [...d.layers, nl], activeLayerId: nl.id, dirty: true }))
            pushLog(`Created layer "${nl.name}".`)
          }}
          cmdLog={cmdLog}
          cmdInput={cmdInput}
          onCmdInputChange={setCmdInput}
          onCmdSubmit={(e) => { e.preventDefault(); const v = cmdInput.trim(); setCmdInput(''); runCommand(v) }}
          onUtility={handleUtility}
          onSendCalcToCmd={(v) => setCmdInput((prev) => `${prev}${v}`)}
          onCloseTray={() => setShowManagers(false)}
        />
      )}
    </div>
  )
}
