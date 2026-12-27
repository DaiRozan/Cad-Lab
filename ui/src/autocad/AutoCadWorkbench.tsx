import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BLOCK_LIBRARY, blockArcPath, getBlockDef } from './blocks'
import BottomManagers from './BottomManagers'
import CadViewport3D from './CadViewport3D'
import { COMMAND_ALIASES, COMMAND_HELP, parseCoordInput } from './commands'
import { exportDocToDxf, exportDocToSvg, importDxfText } from './dxfIO'
import {
  applyOrthoPolar,
  buildStarterFloorPlan,
  createDocument,
  dist,
  drawingBBox,
  entityArea,
  entityBBox,
  entityLength,
  explodeEntity,
  findSnap,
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
} from './geometry'
import {
  type CadDocument,
  type CadEntity,
  type CadLayer,
  type CadTool,
  type DimensionStyle,
  type DraftingSettings,
  type Linetype,
  type PlotSettings,
  type RibbonTab,
  type SnapResult,
  type Vec2,
  type VisualStyle,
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
  const [leftTab, setLeftTab] = useState<'palettes' | 'xrefs' | 'none'>('palettes')
  const [showRightPanel, setShowRightPanel] = useState(true)
  const [showManagers, setShowManagers] = useState(true)
  const [showAgent, setShowAgent] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [layerSearch, setLayerSearch] = useState('')

  const [tool, setTool] = useState<CadTool>('select')
  const [activeBlock, setActiveBlock] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [draftPoints, setDraftPoints] = useState<Vec2[]>([])
  const [cursorWorld, setCursorWorld] = useState<Vec2>({ x: 0, y: 0 })
  const [snap, setSnap] = useState<SnapResult | null>(null)

  const [settings, setSettings] = useState<DraftingSettings>({
    grid: true,
    snap: false,
    ortho: false,
    polar: true,
    osnap: true,
    lwDisplay: true,
    gridStep: 1,
    snapStep: 0.25,
  })

  const [plot, setPlot] = useState<PlotSettings>({
    printer: 'pdf',
    paperSize: 'ISO A3',
    orientation: 'landscape',
    plotArea: 'Extents',
    fitToPaper: true,
    scale: '1:50',
    plotStyle: 'monochrome.ctb',
  })

  // Viewport camera (world center + pixels per meter)
  const [cam, setCam] = useState<{ cx: number; cy: number; scale: number }>({ cx: 7.5, cy: 5.5, scale: 36 })
  const panDragRef = useRef<{ startX: number; startY: number; cx: number; cy: number } | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // Command line
  const [cmdInput, setCmdInput] = useState('')
  const [cmdLog, setCmdLog] = useState<string[]>([
    'Cad-Lab Desktop 2026 ready. Loaded Drawing1 (15.00m × 11.00m). Type HELP for aliases or AI 3BHK 16x12m.',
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
    if (!doc.historyPast.length) {
      pushLog('Nothing to undo.')
      return
    }
    const prev = doc.historyPast[doc.historyPast.length - 1]
    updateDoc((d) => ({
      ...d,
      entities: prev,
      dirty: true,
      historyPast: d.historyPast.slice(0, -1),
      historyFuture: [d.entities, ...d.historyFuture.slice(0, 49)],
    }))
    pushLog('UNDO')
  }, [doc.historyPast, updateDoc, pushLog])

  const handleRedo = useCallback(() => {
    if (!doc.historyFuture.length) {
      pushLog('Nothing to redo.')
      return
    }
    const next = doc.historyFuture[0]
    updateDoc((d) => ({
      ...d,
      entities: next,
      dirty: true,
      historyPast: [...d.historyPast, d.entities],
      historyFuture: d.historyFuture.slice(1),
    }))
    pushLog('REDO')
  }, [doc.historyFuture, updateDoc, pushLog])

  const handleZoomExtents = useCallback(() => {
    const b = drawingBBox(doc.entities)
    const rect = svgRef.current?.getBoundingClientRect()
    const w = rect?.width ?? 760
    const h = rect?.height ?? 420
    const bw = Math.max(4, b.maxX - b.minX + 3)
    const bh = Math.max(4, b.maxY - b.minY + 3)
    setCam({
      cx: (b.minX + b.maxX) / 2,
      cy: (b.minY + b.maxY) / 2,
      scale: Math.max(8, Math.min(200, Math.min(w / bw, h / bh) * 0.9)),
    })
    pushLog('ZOOM Extents')
  }, [doc.entities, pushLog])

  const handleNewDoc = useCallback(() => {
    const nd = createDocument(`Drawing${docs.length + 1}`, false)
    setDocs((prev) => [...prev, nd])
    setActiveDocId(nd.id)
    setSelectedIds(new Set())
    setDraftPoints([])
    setCam({ cx: 7.5, cy: 5.5, scale: 36 })
    pushLog(`Created ${nd.name}.`)
  }, [docs.length, pushLog])

  const handleSaveFile = useCallback(
    async (forceSaveAs = false) => {
      const content = JSON.stringify(
        {
          format: 'cadlab-desktop-v1',
          name: doc.name,
          units: doc.units,
          layers: doc.layers,
          dimStyles: doc.dimStyles,
          entities: doc.entities,
        },
        null,
        2,
      )
      if (window.cadDesktop?.saveFile) {
        const res = await window.cadDesktop.saveFile({
          path: forceSaveAs ? null : doc.filePath,
          defaultName: `${doc.name}.cadlab.json`,
          content,
          filters: [
            { name: 'Cad-Lab Drawing', extensions: ['cadlab.json', 'json'] },
            { name: 'AutoCAD DXF R2000', extensions: ['dxf'] },
          ],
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
      pushLog(`Downloaded ${doc.name}.cadlab.json`)
    },
    [doc, updateDoc, pushLog],
  )

  const handleExportDxf = useCallback(async () => {
    const dxf = exportDocToDxf(doc)
    if (window.cadDesktop?.saveFile) {
      const res = await window.cadDesktop.saveFile({
        defaultName: `${doc.name}.dxf`,
        content: dxf,
        filters: [{ name: 'AutoCAD DXF R2000', extensions: ['dxf'] }],
      })
      if (res) pushLog(`Exported DXF R2000: ${res.path}`)
      return
    }
    const blob = new Blob([dxf], { type: 'application/dxf' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${doc.name}.dxf`
    a.click()
    URL.revokeObjectURL(a.href)
    pushLog(`Exported ${doc.name}.dxf (AC1015 R2000)`)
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
          return
        }
      } catch {
        pushLog(`Could not parse "${name}". Expected .dxf or .cadlab.json.`)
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
    if (plot.printer === 'dxf') {
      await handleExportDxf()
      return
    }
    if (plot.printer === 'svg') {
      const svg = exportDocToSvg(doc, plot.plotStyle === 'monochrome.ctb')
      if (window.cadDesktop?.saveFile) {
        const res = await window.cadDesktop.saveFile({
          defaultName: `${doc.name}.svg`,
          content: svg,
          filters: [{ name: 'Vector SVG', extensions: ['svg'] }],
        })
        if (res) pushLog(`Plotted SVG: ${res.path}`)
      } else {
        const blob = new Blob([svg], { type: 'image/svg+xml' })
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = `${doc.name}.svg`
        a.click()
        URL.revokeObjectURL(a.href)
        pushLog(`Plotted ${doc.name}.svg (${plot.paperSize})`)
      }
      return
    }
    // PDF Plot
    if (window.cadDesktop?.printToPdf) {
      const res = await window.cadDesktop.printToPdf({
        paperSize: plot.paperSize.replace('ISO ', ''),
        landscape: plot.orientation === 'landscape',
        defaultName: `${doc.name}_${doc.activeSheetId}.pdf`,
      })
      if (res) pushLog(`Plotted PDF: ${res.path}`)
      return
    }
    pushLog(`Opening print dialog for ${plot.paperSize} (${plot.plotStyle}). Choose "Save as PDF".`)
    window.print()
  }, [doc, plot, handleExportDxf, pushLog])

  const handleEraseSelected = useCallback(() => {
    if (!selectedIds.size) {
      pushLog('Select one or more entities first.')
      return
    }
    const lockedIds = new Set(doc.layers.filter((l) => l.locked).map((l) => l.id))
    const next = doc.entities.filter((e) => !selectedIds.has(e.id) || lockedIds.has(e.layerId))
    const removed = doc.entities.length - next.length
    setSelectedIds(new Set())
    commitEntities(next, `ERASE: removed ${removed} object(s).`)
  }, [selectedIds, doc.entities, doc.layers, commitEntities, pushLog])

  const handleExplodeSelected = useCallback(() => {
    if (!selectedIds.size) {
      pushLog('Select a Rectangle or Polyline to explode.')
      return
    }
    const next: CadEntity[] = []
    let count = 0
    for (const e of doc.entities) {
      if (selectedIds.has(e.id)) {
        const parts = explodeEntity(e)
        if (parts.length > 1) count++
        next.push(...parts)
      } else {
        next.push(e)
      }
    }
    setSelectedIds(new Set())
    commitEntities(next, `EXPLODE: broke ${count} object(s) into line segments.`)
  }, [selectedIds, doc.entities, commitEntities, pushLog])

  const applyAiPrompt = useCallback(
    (prompt: string) => {
      const txt = prompt.toLowerCase()
      const m = txt.match(/(\d+(?:\.\d+)?)\s*(?:m)?\s*[x×by]+\s*(\d+(?:\.\d+)?)/)
      const bhkM = txt.match(/(\d)\s*bhk/)
      const w = m ? Math.max(8, Math.min(40, Number(m[1]))) : 15
      const d = m ? Math.max(6, Math.min(30, Number(m[2]))) : 11
      const bhk = bhkM ? Math.max(1, Math.min(5, Number(bhkM[1]))) : 3
      const generated = buildStarterFloorPlan(w, d, bhk)
      commitEntities(generated, `AI generated ${bhk}BHK plan (${w.toFixed(1)}m × ${d.toFixed(1)}m, ${generated.length} entities).`)
      setTimeout(handleZoomExtents, 30)
    },
    [commitEntities, handleZoomExtents],
  )

  // Global keyboard shortcuts (Ctrl+Z, Ctrl+Y, Ctrl+S, Delete, F8 Ortho, F3 OSnap, Escape)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null
      const typing = el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)
      if (e.key === 'F8') {
        e.preventDefault()
        setSettings((s) => ({ ...s, ortho: !s.ortho }))
        return
      }
      if (e.key === 'F3') {
        e.preventDefault()
        setSettings((s) => ({ ...s, osnap: !s.osnap }))
        return
      }
      if (e.key === 'Escape') {
        setTool('select')
        setDraftPoints([])
        setActiveBlock(null)
        setInlineEdit(null)
        return
      }
      if (typing) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        handleUndo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        handleRedo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void handleSaveFile(e.shiftKey)
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        handleEraseSelected()
      }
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
        id: nextId(),
        layerId,
        color: 'ByLayer',
        linetype: 'ByLayer' as const,
        lineweight: 0,
        transparency: 0,
        material: 'ByLayer',
        thickness: layerId === 'walls' ? 2.85 : layerId === 'doors' ? 2.1 : 0,
      }

      if (tool === 'point') {
        commitEntities([...doc.entities, { ...base, type: 'point', x: pt.x, y: pt.y }], `POINT (${pt.x.toFixed(2)}, ${pt.y.toFixed(2)})`)
        return
      }
      if (tool === 'text') {
        const label = window.prompt('Enter text annotation:', 'Room Label')
        if (label) {
          commitEntities([...doc.entities, { ...base, type: 'text', layerId: 'text', x: pt.x, y: pt.y, text: label, fontSize: 0.4, label }], `MTEXT "${label}"`)
        }
        return
      }
      if (tool === 'block_place' && activeBlock) {
        const def = getBlockDef(activeBlock)
        commitEntities(
          [...doc.entities, { ...base, type: 'block', layerId: def?.defaultLayer ?? layerId, blockName: activeBlock, x: pt.x, y: pt.y, rotation: 0, scale: 1, thickness: activeBlock === 'Door' ? 2.1 : 0.75, label: activeBlock }],
          `INSERT ${activeBlock} at (${pt.x.toFixed(2)}, ${pt.y.toFixed(2)})`,
        )
        return
      }

      // Single-step click tools on selected entity
      if (['offset', 'array', 'fillet', 'trim'].includes(tool)) {
        const hit = [...doc.entities].reverse().find((e) => hitTestEntity(e, pt, 10 / cam.scale))
        if (!hit) {
          pushLog(`${tool.toUpperCase()}: click an entity.`)
          return
        }
        if (tool === 'offset') {
          const off = offsetEntity(hit, 0.5)
          if (off) commitEntities([...doc.entities, off], 'OFFSET +0.50 m')
          else pushLog('OFFSET supports Line, Circle, and Rectangle.')
        } else if (tool === 'array') {
          const clones = [
            translateEntity({ ...hit, id: nextId() }, 2, 0),
            translateEntity({ ...hit, id: nextId() }, 4, 0),
            translateEntity({ ...hit, id: nextId() }, 0, 2),
          ]
          commitEntities([...doc.entities, ...clones], 'ARRAY rectangular (2×2 pattern +2m).')
        } else if (tool === 'trim') {
          commitEntities(doc.entities.filter((e) => e.id !== hit.id), 'TRIM/ERASE segment.')
        } else if (tool === 'fillet') {
          if (hit.type === 'rect') {
            commitEntities([...doc.entities.filter((e) => e.id !== hit.id), { ...hit, label: `${hit.label ?? 'Rect'} (Fillet)` }], 'FILLET corner mark applied.')
          } else {
            pushLog('FILLET applied conceptually on selected profile.')
          }
        }
        return
      }

      const pts = [...draftPoints, pt]

      if (tool === 'line' && pts.length === 2) {
        commitEntities([...doc.entities, { ...base, type: 'line', x: pts[0].x, y: pts[0].y, x2: pts[1].x, y2: pts[1].y }], `LINE len=${dist(pts[0], pts[1]).toFixed(2)}m`)
        setDraftPoints([])
      } else if (tool === 'rect' && pts.length === 2) {
        const x = Math.min(pts[0].x, pts[1].x)
        const y = Math.min(pts[0].y, pts[1].y)
        const w = Math.abs(pts[1].x - pts[0].x)
        const h = Math.abs(pts[1].y - pts[0].y)
        if (w > 0.02 && h > 0.02) commitEntities([...doc.entities, { ...base, type: 'rect', x, y, w, h }], `RECTANG ${w.toFixed(2)}×${h.toFixed(2)}m`)
        setDraftPoints([])
      } else if (tool === 'circle' && pts.length === 2) {
        const r = Math.max(0.05, dist(pts[0], pts[1]))
        commitEntities([...doc.entities, { ...base, type: 'circle', x: pts[0].x, y: pts[0].y, r }], `CIRCLE r=${r.toFixed(2)}m`)
        setDraftPoints([])
      } else if (tool === 'polygon' && pts.length === 2) {
        const r = Math.max(0.1, dist(pts[0], pts[1]))
        commitEntities([...doc.entities, { ...base, type: 'polygon', x: pts[0].x, y: pts[0].y, r, sides: 6, points: polygonPoints(pts[0].x, pts[0].y, r, 6), closed: true }], `POLYGON 6 sides r=${r.toFixed(2)}m`)
        setDraftPoints([])
      } else if (tool === 'ellipse' && pts.length === 2) {
        const rx = Math.max(0.1, Math.abs(pts[1].x - pts[0].x))
        const ry = Math.max(0.1, Math.abs(pts[1].y - pts[0].y))
        commitEntities([...doc.entities, { ...base, type: 'ellipse', x: pts[0].x, y: pts[0].y, rx, ry }], `ELLIPSE ${rx.toFixed(2)}×${ry.toFixed(2)}m`)
        setDraftPoints([])
      } else if (tool === 'arc' && pts.length === 2) {
        const r = Math.max(0.1, dist(pts[0], pts[1]))
        const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x)
        commitEntities([...doc.entities, { ...base, type: 'arc', x: pts[0].x, y: pts[0].y, r, startAngle: ang, endAngle: ang + Math.PI / 2 }], `ARC r=${r.toFixed(2)}m`)
        setDraftPoints([])
      } else if (tool === 'dimension' && pts.length === 2) {
        commitEntities([...doc.entities, { ...base, type: 'dimension', layerId: 'dimensions', x: pts[0].x, y: pts[0].y, x2: pts[1].x, y2: pts[1].y, dimStyleId: doc.activeDimStyleId, dimOffset: 0.75 }], `DIMLINEAR ${dist(pts[0], pts[1]).toFixed(2)}m`)
        setDraftPoints([])
      } else if (tool === 'measure_dist' && pts.length === 2) {
        pushLog(`DIST = ${dist(pts[0], pts[1]).toFixed(3)} ${doc.units} (ΔX=${(pts[1].x - pts[0].x).toFixed(3)}, ΔY=${(pts[1].y - pts[0].y).toFixed(3)})`)
        setDraftPoints([])
      } else if (tool === 'move' && pts.length === 2) {
        const dx = pts[1].x - pts[0].x
        const dy = pts[1].y - pts[0].y
        commitEntities(doc.entities.map((e) => (selectedIds.has(e.id) ? translateEntity(e, dx, dy) : e)), `MOVE Δ=(${dx.toFixed(2)}, ${dy.toFixed(2)})`)
        setDraftPoints([])
        setTool('select')
      } else if (tool === 'copy' && pts.length === 2) {
        const dx = pts[1].x - pts[0].x
        const dy = pts[1].y - pts[0].y
        const clones = doc.entities.filter((e) => selectedIds.has(e.id)).map((e) => translateEntity({ ...e, id: nextId() }, dx, dy))
        commitEntities([...doc.entities, ...clones], `COPY ${clones.length} object(s).`)
        setDraftPoints([])
      } else if (tool === 'rotate' && pts.length === 2) {
        const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x)
        commitEntities(doc.entities.map((e) => (selectedIds.has(e.id) ? rotateEntity(e, pts[0], ang) : e)), `ROTATE ${((ang * 180) / Math.PI).toFixed(1)}°`)
        setDraftPoints([])
        setTool('select')
      } else if (tool === 'mirror' && pts.length === 2) {
        const clones = doc.entities.filter((e) => selectedIds.has(e.id)).map((e) => mirrorEntity(e, pts[0], pts[1]))
        commitEntities([...doc.entities, ...clones], `MIRROR ${clones.length} object(s).`)
        setDraftPoints([])
        setTool('select')
      } else if (tool === 'scale' && pts.length === 2) {
        const factor = Math.max(0.2, Math.min(5, dist(pts[0], pts[1]) / 2))
        commitEntities(doc.entities.map((e) => (selectedIds.has(e.id) ? scaleEntity(e, pts[0], factor) : e)), `SCALE ×${factor.toFixed(2)}`)
        setDraftPoints([])
        setTool('select')
      } else {
        setDraftPoints(pts)
      }
    },
    [tool, activeBlock, doc, draftPoints, selectedIds, cam.scale, commitEntities, pushLog],
  )

  const finishMultiPoint = () => {
    if (draftPoints.length < 2) {
      setDraftPoints([])
      return
    }
    const base = {
      id: nextId(),
      layerId: tool === 'hatch' ? 'hatch' : doc.activeLayerId,
      color: 'ByLayer',
      linetype: 'ByLayer' as const,
      lineweight: 0,
      transparency: 0,
      material: 'ByLayer',
      thickness: 0,
    }
    if (tool === 'polyline' || tool === 'spline') {
      commitEntities([...doc.entities, { ...base, type: tool, points: draftPoints, closed: false }], `${tool.toUpperCase()} (${draftPoints.length} vertices)`)
    } else if (tool === 'hatch' && draftPoints.length >= 3) {
      commitEntities([...doc.entities, { ...base, type: 'hatch', points: draftPoints, closed: true, hatchPattern: 'grid' }], `HATCH area=${entityArea({ ...base, type: 'hatch', points: draftPoints, closed: true }).toFixed(2)}m²`)
    } else if (tool === 'measure_area' && draftPoints.length >= 3) {
      const a = entityArea({ ...base, type: 'hatch', points: draftPoints, closed: true })
      pushLog(`AREA = ${a.toFixed(3)} m² (${(a * 10.7639).toFixed(1)} ft²)`)
    }
    setDraftPoints([])
  }

  const handleCommandSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const raw = cmdInput.trim()
    setCmdInput('')
    if (!raw) {
      if (['polyline', 'spline', 'hatch', 'measure_area'].includes(tool)) finishMultiPoint()
      return
    }
    // AI prompt straight inside AutoCAD Command Line!
    if (/^ai\s+/i.test(raw)) {
      applyAiPrompt(raw.replace(/^ai\s+/i, ''))
      return
    }
    // Coordinate entry while drawing
    const coord = parseCoordInput(raw, draftPoints[draftPoints.length - 1] ?? null)
    if (coord && tool !== 'select') {
      finishEntityAt(coord)
      return
    }
    const key = raw.toLowerCase().split(/\s+/)[0]
    const entry = COMMAND_ALIASES[key]
    if (!entry) {
      pushLog(`Unknown command "${raw}". Type HELP for list, or "AI 3BHK 15x11m".`)
      return
    }
    if (entry.action === 'tool' && entry.tool) {
      setTool(entry.tool)
      setDraftPoints([])
      setActiveBlock(null)
      pushLog(`Command: ${entry.label}`)
      return
    }
    switch (entry.cmd) {
      case 'erase': handleEraseSelected(); break
      case 'explode': handleExplodeSelected(); break
      case 'undo': handleUndo(); break
      case 'redo': handleRedo(); break
      case 'zoom_extents': handleZoomExtents(); break
      case 'save': void handleSaveFile(); break
      case 'open': void handleOpenFile(); break
      case 'new': handleNewDoc(); break
      case 'plot': void handleExecutePlot(); break
      case 'export_dxf': void handleExportDxf(); break
      case 'layers': setShowRightPanel(true); break
      case 'blocks': setShowManagers(true); break
      case 'toggle_3d':
        updateDoc((d) => ({ ...d, visualStyle: d.visualStyle === '2D Wireframe' ? 'Shaded with Edges' : '2D Wireframe' }))
        break
      case 'help': pushLog(COMMAND_HELP); break
    }
  }

  const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (panDragRef.current) {
      const p = panDragRef.current
      setCam((c) => ({
        ...c,
        cx: p.cx - (e.clientX - p.startX) / c.scale,
        cy: p.cy + (e.clientY - p.startY) / c.scale,
      }))
      return
    }
    let pt = screenToWorld(e.clientX, e.clientY)
    const found = findSnap(pt, doc.entities, doc.layers, settings, 12 / cam.scale)
    if (found) {
      setSnap(found)
      pt = found.point
    } else {
      setSnap(null)
      pt = applyOrthoPolar(pt, draftPoints[draftPoints.length - 1] ?? null, settings)
    }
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
      const hit = [...doc.entities].reverse().find((ent) => visibleIds.has(ent.layerId) && hitTestEntity(ent, pt, 10 / cam.scale))
      if (hit) {
        if (e.shiftKey) {
          const next = new Set(selectedIds)
          if (next.has(hit.id)) next.delete(hit.id)
          else next.add(hit.id)
          setSelectedIds(next)
        } else {
          setSelectedIds(new Set([hit.id]))
        }
        pushLog(`Selected: ${hit.type.toUpperCase()} (${hit.label ?? hit.id})`)
      } else {
        setSelectedIds(new Set())
      }
      return
    }
    finishEntityAt(pt)
  }

  const handleCanvasDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (['polyline', 'spline', 'hatch', 'measure_area'].includes(tool)) {
      finishMultiPoint()
      return
    }
    const pt = screenToWorld(e.clientX, e.clientY)
    const hit = [...doc.entities].reverse().find((ent) => hitTestEntity(ent, pt, 10 / cam.scale))
    if (hit) {
      setSelectedIds(new Set([hit.id]))
      setInlineEdit({ id: hit.id, text: hit.type === 'text' ? hit.text ?? '' : hit.label ?? '', x: e.clientX, y: e.clientY })
    }
  }

  const selectedEntity = useMemo(
    () => (selectedIds.size === 1 ? doc.entities.find((e) => selectedIds.has(e.id)) ?? null : null),
    [doc.entities, selectedIds],
  )

  const patchSelected = (patch: Partial<CadEntity>) => {
    if (!selectedEntity) return
    commitEntities(doc.entities.map((e) => (e.id === selectedEntity.id ? { ...e, ...patch } : e)))
  }

  const patchLayer = (id: string, patch: Partial<CadLayer>) => {
    updateDoc((d) => ({ ...d, dirty: true, layers: d.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) }))
  }

  const visibleLayerIds = useMemo(
    () => new Set(doc.layers.filter((l) => l.visible && !l.frozen).map((l) => l.id)),
    [doc.layers],
  )
  const dimStyle = doc.dimStyles.find((s) => s.id === doc.activeDimStyleId) ?? doc.dimStyles[0]

  const vb = useMemo(() => {
    const w = 900 / cam.scale
    const h = 520 / cam.scale
    return { x: cam.cx - w / 2, y: cam.cy - h / 2, w, h }
  }, [cam])

  const filteredLayers = doc.layers.filter((l) => l.name.toLowerCase().includes(layerSearch.trim().toLowerCase()))

  const toolBtn = (id: CadTool, label: string, icon: string) => (
    <button
      key={id}
      type="button"
      onClick={() => {
        setTool(id)
        setDraftPoints([])
        setActiveBlock(null)
        pushLog(`Tool: ${label}`)
      }}
      className={`flex flex-col items-center justify-center rounded border px-1.5 py-1 text-[10px] transition ${
        tool === id
          ? 'border-[#3b82f6] bg-[#1e3a5f]/70 text-white'
          : 'border-transparent text-[#cbd5e1] hover:border-[#323c52] hover:bg-[#1e2534]'
      }`}
    >
      <span className="text-sm leading-none">{icon}</span>
      <span className="mt-0.5 leading-tight">{label}</span>
    </button>
  )

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#0e1117] text-[#dce2ec] select-none">
      {/* Hidden browser open fallback */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".dxf,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          f.text().then((t) => loadOpenedText(f.name, t))
        }}
      />

      {/* 1. Titlebar & Quick Access Toolbar */}
      <header className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[#222836] bg-[#0b0e14] px-2.5 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="grid h-6 w-6 place-items-center rounded bg-[#dc2626] text-[12px] font-bold text-white">C</span>
          <button type="button" onClick={handleNewDoc} title="New Drawing" className="rounded px-1.5 py-1 hover:bg-[#1e2534]">📄</button>
          <button type="button" onClick={handleOpenFile} title="Open DXF / Cad-Lab file" className="rounded px-1.5 py-1 hover:bg-[#1e2534]">📂</button>
          <button type="button" onClick={() => void handleSaveFile(false)} title="Save (Ctrl+S)" className="rounded px-1.5 py-1 hover:bg-[#1e2534]">💾</button>
          <button type="button" onClick={handleUndo} title="Undo (Ctrl+Z)" className="rounded px-1.5 py-1 hover:bg-[#1e2534]">↩</button>
          <button type="button" onClick={handleRedo} title="Redo (Ctrl+Y)" className="rounded px-1.5 py-1 hover:bg-[#1e2534]">↪</button>
          <button type="button" onClick={() => void handleExecutePlot()} title="Plot / Print PDF" className="rounded px-1.5 py-1 hover:bg-[#1e2534]">🖨</button>
          <span className="ml-2 font-medium text-[#e2e8f0]">
            Cad-Lab Desktop 2026 <span className="text-[#64748b]">— {doc.name}{doc.dirty ? '*' : ''}.dxf</span>
          </span>
          {desktop && (
            <span className="ml-1 rounded border border-[#22c55e]/40 bg-[#14532d]/40 px-1.5 py-0.5 text-[9.5px] text-[#86efac]">
              OFFLINE LOCAL
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchQuery.trim()) {
                setCmdInput(searchQuery)
                setSearchQuery('')
                const entry = COMMAND_ALIASES[searchQuery.trim().toLowerCase()]
                if (entry?.tool) setTool(entry.tool)
              }
            }}
            placeholder="Type a command or phrase…"
            className="hidden h-6 w-48 rounded border border-[#2d3548] bg-[#141923] px-2 text-[11px] text-white outline-none focus:border-[#3b82f6] md:block"
          />
          <button
            type="button"
            onClick={() => setShowAgent((v) => !v)}
            className={`rounded border px-2.5 py-0.5 text-[11px] font-medium transition ${
              showAgent ? 'border-[#3b82f6] bg-[#1e3a5f] text-white' : 'border-[#2f394e] bg-[#161b26] text-[#93c5fd] hover:border-[#3b82f6]'
            }`}
          >
            AI Agent
          </button>
          {onBackToLanding && !desktop && (
            <button
              type="button"
              onClick={onBackToLanding}
              className="rounded border border-[#2f394e] bg-[#161b26] px-2 py-0.5 text-[11px] text-[#cbd5e1] hover:text-white"
            >
              Web Home
            </button>
          )}
        </div>
      </header>

      {/* 2. Ribbon Tabs */}
      <nav aria-label="Ribbon tabs" className="flex h-7 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-[#252c3b] bg-[#131720] px-2 text-[11px]">
        {RIBBON_TABS.map((rt) => (
          <button
            key={rt}
            type="button"
            onClick={() => setRibbonTab(rt)}
            className={`shrink-0 rounded-t px-2.5 py-1 transition ${
              ribbonTab === rt
                ? 'border-b-2 border-[#3b82f6] bg-[#1b2230] font-semibold text-white'
                : 'text-[#9aa6ba] hover:bg-[#181e2a] hover:text-white'
            }`}
          >
            {rt}
          </button>
        ))}
      </nav>

      {/* 3. Ribbon Tools Bar */}
      <div className="flex shrink-0 items-stretch gap-2 overflow-x-auto border-b border-[#283040] bg-[#191f2b] px-2 py-1 text-[10px]">
        {ribbonTab === 'Home' && (
          <>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-0.5">
                {toolBtn('select', 'Select', '⌖')}
                {toolBtn('line', 'Line', '╱')}
                {toolBtn('polyline', 'Polyline', '⌇')}
                {toolBtn('circle', 'Circle', '◯')}
                {toolBtn('arc', 'Arc', '⌒')}
                {toolBtn('rect', 'Rect', '▭')}
              </div>
              <span className="mt-0.5 text-center text-[9px] text-[#7c889e]">Draw</span>
            </div>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-0.5">
                {toolBtn('move', 'Move', '✛')}
                {toolBtn('copy', 'Copy', '⧉')}
                {toolBtn('rotate', 'Rotate', '↻')}
                {toolBtn('mirror', 'Mirror', '◫')}
                {toolBtn('scale', 'Scale', '⤢')}
                {toolBtn('offset', 'Offset', '▤')}
                {toolBtn('trim', 'Trim', '✂')}
                {toolBtn('fillet', 'Fillet', '╭')}
                {toolBtn('array', 'Array', '▦')}
                <button type="button" onClick={handleEraseSelected} className="flex flex-col items-center rounded px-1.5 py-1 text-[10px] text-[#fca5a5] hover:bg-[#2a1a1d]">
                  <span className="text-sm leading-none">⌫</span>
                  <span className="mt-0.5">Erase</span>
                </button>
                <button type="button" onClick={handleExplodeSelected} className="flex flex-col items-center rounded px-1.5 py-1 text-[10px] text-[#cbd5e1] hover:bg-[#1e2534]">
                  <span className="text-sm leading-none">💥</span>
                  <span className="mt-0.5">Explode</span>
                </button>
              </div>
              <span className="mt-0.5 text-center text-[9px] text-[#7c889e]">Modify</span>
            </div>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-0.5">
                {toolBtn('text', 'Text', 'A')}
                {toolBtn('dimension', 'Dimension', '⇹')}
                {toolBtn('hatch', 'Hatch', '▤')}
              </div>
              <span className="mt-0.5 text-center text-[9px] text-[#7c889e]">Annotation</span>
            </div>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-1.5 py-1">
                <button
                  type="button"
                  onClick={() => setShowRightPanel((v) => !v)}
                  className="rounded border border-[#323c52] bg-[#12161f] px-2 py-1 text-[10px] hover:border-[#3b82f6]"
                >
                  Layers
                </button>
                <select
                  value={doc.activeLayerId}
                  onChange={(e) => updateDoc((d) => ({ ...d, activeLayerId: e.target.value }))}
                  className="rounded border border-[#323c52] bg-[#0f131b] px-1.5 py-1 text-[10.5px] text-white"
                >
                  {doc.layers.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </div>
              <span className="mt-0.5 text-center text-[9px] text-[#7c889e]">Layers</span>
            </div>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setShowManagers(true)}
                  className="flex flex-col items-center rounded px-2 py-1 hover:bg-[#1e2534]"
                >
                  <span className="text-sm leading-none">⊞</span>
                  <span className="mt-0.5">Insert</span>
                </button>
                {toolBtn('measure_dist', 'Dist', '📏')}
                {toolBtn('measure_area', 'Area', '⬡')}
              </div>
              <span className="mt-0.5 text-center text-[9px] text-[#7c889e]">Block / Measure</span>
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-1 py-1">
                <button type="button" onClick={handleZoomExtents} className="rounded border border-[#323c52] bg-[#12161f] px-2 py-1 hover:border-[#3b82f6]">Zoom Fit</button>
                <button
                  type="button"
                  onClick={() => updateDoc((d) => ({ ...d, visualStyle: d.visualStyle === '2D Wireframe' ? 'Shaded with Edges' : '2D Wireframe' }))}
                  className="rounded border border-[#3b82f6]/50 bg-[#1e3a5f]/50 px-2 py-1 text-[#bfdbfe] hover:bg-[#1e3a5f]"
                >
                  {doc.visualStyle === '2D Wireframe' ? '3D View' : '2D View'}
                </button>
              </div>
              <span className="mt-0.5 text-center text-[9px] text-[#7c889e]">View</span>
            </div>
          </>
        )}

        {ribbonTab === 'Insert' && (
          <div className="flex items-center gap-1.5 py-1">
            {BLOCK_LIBRARY.map((b) => (
              <button
                key={b.name}
                type="button"
                onClick={() => {
                  setActiveBlock(b.name)
                  setTool('block_place')
                  pushLog(`INSERT block "${b.name}": click in viewport to place.`)
                }}
                className="rounded border border-[#2f394e] bg-[#12161f] px-2.5 py-1 hover:border-[#3b82f6]"
              >
                + {b.name}
              </button>
            ))}
            <button type="button" onClick={handleOpenFile} className="rounded bg-[#2563eb] px-3 py-1 text-white">Attach DXF / JSON</button>
          </div>
        )}

        {ribbonTab === 'Annotate' && (
          <div className="flex items-center gap-1.5 py-1">
            {toolBtn('text', 'MText', 'A')}
            {toolBtn('dimension', 'Dim Linear', '⇹')}
            {toolBtn('measure_dist', 'Measure', '📏')}
            <button type="button" onClick={() => setShowManagers(true)} className="rounded border border-[#2f394e] bg-[#12161f] px-2.5 py-1">Open Dim Style Manager</button>
          </div>
        )}

        {ribbonTab === 'Output' && (
          <div className="flex items-center gap-2 py-1">
            <button type="button" onClick={() => { setPlot((p) => ({ ...p, printer: 'pdf' })); void handleExecutePlot() }} className="rounded bg-[#2563eb] px-3 py-1 font-semibold text-white">Plot PDF</button>
            <button type="button" onClick={() => void handleExportDxf()} className="rounded border border-[#323c52] bg-[#12161f] px-3 py-1">Export DXF R2000</button>
            <button type="button" onClick={() => { setPlot((p) => ({ ...p, printer: 'svg' })); void handleExecutePlot() }} className="rounded border border-[#323c52] bg-[#12161f] px-3 py-1">Export SVG</button>
            <button type="button" onClick={() => setShowManagers(true)} className="rounded border border-[#323c52] bg-[#12161f] px-3 py-1">Plot Settings</button>
          </div>
        )}

        {ribbonTab === 'View' && (
          <div className="flex items-center gap-1.5 py-1">
            <button type="button" onClick={() => setLeftTab((t) => (t === 'none' ? 'palettes' : 'none'))} className="rounded border border-[#323c52] bg-[#12161f] px-2.5 py-1">Toggle Palettes</button>
            <button type="button" onClick={() => setShowRightPanel((v) => !v)} className="rounded border border-[#323c52] bg-[#12161f] px-2.5 py-1">Toggle Properties/Layers</button>
            <button type="button" onClick={() => setShowManagers((v) => !v)} className="rounded border border-[#323c52] bg-[#12161f] px-2.5 py-1">Toggle Bottom Managers</button>
            <button type="button" onClick={handleZoomExtents} className="rounded border border-[#323c52] bg-[#12161f] px-2.5 py-1">Zoom Extents</button>
          </div>
        )}

        {(ribbonTab === 'Parametric' || ribbonTab === 'Manage' || ribbonTab === 'Add-ins' || ribbonTab === 'Collaborate' || ribbonTab === 'Express Tools' || ribbonTab === 'Featured Apps') && (
          <div className="flex items-center gap-2 py-1">
            <button type="button" onClick={() => applyAiPrompt('3BHK 15x11m')} className="rounded bg-[#2563eb] px-3 py-1 font-semibold text-white">AI Generate 3BHK</button>
            <button type="button" onClick={() => applyAiPrompt('2BHK 12x9m')} className="rounded border border-[#323c52] bg-[#12161f] px-2.5 py-1">AI 2BHK</button>
            {onOpenExternalTab && (
              <>
                <button type="button" onClick={() => onOpenExternalTab('design')} className="rounded border border-[#323c52] bg-[#12161f] px-2.5 py-1 hover:border-[#3b82f6]">3D Mech Design</button>
                <button type="button" onClick={() => onOpenExternalTab('review')} className="rounded border border-[#323c52] bg-[#12161f] px-2.5 py-1 hover:border-[#3b82f6]">Review</button>
                <button type="button" onClick={() => onOpenExternalTab('perf')} className="rounded border border-[#323c52] bg-[#12161f] px-2.5 py-1 hover:border-[#3b82f6]">Perf Profiler</button>
                <button type="button" onClick={() => onOpenExternalTab('collab')} className="rounded border border-[#323c52] bg-[#12161f] px-2.5 py-1 hover:border-[#3b82f6]">Collab</button>
                <button type="button" onClick={() => onOpenExternalTab('interop')} className="rounded border border-[#323c52] bg-[#12161f] px-2.5 py-1 hover:border-[#3b82f6]">Interop</button>
                <button type="button" onClick={() => onOpenExternalTab('verify')} className="rounded border border-[#323c52] bg-[#12161f] px-2.5 py-1 hover:border-[#3b82f6]">Zero-Defect Verify</button>
              </>
            )}
            {nativeCaps && (
              <span className="ml-2 text-[10px] text-[#86efac]">
                Rust Parser: {nativeCaps.rustParser ? 'OK' : 'N/A'} · C++ Sidecar: {nativeCaps.cppSidecar ? 'OK' : 'N/A'}
              </span>
            )}
          </div>
        )}
      </div>

      {/* 4. Middle Workspace: Left Tool Palettes | Central Viewport + CmdLine | Right Inspectors */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Vertical Tab Strip + Tool Palettes */}
        <aside className="flex shrink-0 border-r border-[#272e3d] bg-[#12161f]">
          <div className="flex w-7 flex-col items-center gap-2 border-r border-[#222937] bg-[#0e121a] py-2 text-[10px]">
            <button
              type="button"
              onClick={() => setLeftTab(leftTab === 'palettes' ? 'none' : 'palettes')}
              className={`rounded px-0.5 py-2 [writing-mode:vertical-rl] rotate-180 ${leftTab === 'palettes' ? 'bg-[#1e3a5f] text-white' : 'text-[#9aa6ba] hover:text-white'}`}
            >
              Tool Palettes
            </button>
            <button
              type="button"
              onClick={() => setLeftTab(leftTab === 'xrefs' ? 'none' : 'xrefs')}
              className={`rounded px-0.5 py-2 [writing-mode:vertical-rl] rotate-180 ${leftTab === 'xrefs' ? 'bg-[#1e3a5f] text-white' : 'text-[#9aa6ba] hover:text-white'}`}
            >
              External Refs
            </button>
          </div>

          {leftTab === 'palettes' && (
            <div className="flex w-[142px] flex-col overflow-y-auto p-1.5 text-[11px]">
              <div className="mb-1.5 flex items-center justify-between border-b border-[#252c3b] pb-1 font-semibold text-[#e2e8f0]">
                <span>Tool Palettes</span>
                <button type="button" onClick={() => setLeftTab('none')} className="text-[#8892a6] hover:text-white">×</button>
              </div>
              {([
                ['line', 'Line', '╱'],
                ['polyline', 'Polyline', '⌇'],
                ['circle', 'Circle', '◯'],
                ['arc', 'Arc', '⌒'],
                ['rect', 'Rectangle', '▭'],
                ['ellipse', 'Ellipse', '⬭'],
                ['polygon', 'Polygon', '⬡'],
                ['spline', 'Spline', '〜'],
                ['hatch', 'Hatch', '▤'],
                ['point', 'Point', '•'],
                ['text', 'Text', 'A'],
                ['dimension', 'Dimension', '⇹'],
              ] as [CadTool, string, string][]).map(([id, label, icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTool(id)
                    setDraftPoints([])
                    setActiveBlock(null)
                  }}
                  className={`mb-0.5 flex items-center gap-2 rounded px-2 py-1 text-left transition ${
                    tool === id ? 'bg-[#1e3a5f] text-white' : 'text-[#b7c0cf] hover:bg-[#1a2130]'
                  }`}
                >
                  <span className="w-4 text-center text-xs">{icon}</span>
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}

          {leftTab === 'xrefs' && (
            <div className="flex w-[160px] flex-col p-2 text-[11px]">
              <div className="mb-2 flex items-center justify-between border-b border-[#252c3b] pb-1 font-semibold">
                <span>External Refs</span>
                <button type="button" onClick={() => setLeftTab('none')}>×</button>
              </div>
              <button type="button" onClick={handleOpenFile} className="mb-2 rounded border border-[#323c52] bg-[#1a2232] py-1 text-[10.5px] hover:border-[#3b82f6]">
                + Attach DXF / JSON
              </button>
              {doc.xrefs.length === 0 ? (
                <p className="text-[10px] text-[#7c889e]">No external references attached. Use Attach to import overlays.</p>
              ) : (
                doc.xrefs.map((xr) => <div key={xr.id} className="truncate py-1">{xr.name}</div>)
              )}
            </div>
          )}
        </aside>

        {/* Central Viewport Stack */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Document Tabs */}
          <div className="flex h-7 shrink-0 items-center gap-1 border-b border-[#242b3a] bg-[#0f131b] px-2 text-[11px]">
            {docs.map((d) => (
              <div
                key={d.id}
                onClick={() => {
                  setActiveDocId(d.id)
                  setSelectedIds(new Set())
                  setDraftPoints([])
                }}
                className={`flex cursor-pointer items-center gap-1.5 rounded-t border px-2.5 py-0.5 ${
                  d.id === doc.id
                    ? 'border-[#2f394e] border-b-0 bg-[#171d29] font-medium text-white'
                    : 'border-transparent text-[#8e9ab0] hover:bg-[#141a24]'
                }`}
              >
                <span>{d.name}{d.dirty ? '*' : ''}</span>
                {docs.length > 1 && (
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation()
                      const rest = docs.filter((x) => x.id !== d.id)
                      setDocs(rest)
                      if (d.id === doc.id && rest[0]) setActiveDocId(rest[0].id)
                    }}
                    className="text-[#64748b] hover:text-white"
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            <button type="button" onClick={handleNewDoc} title="New Drawing" className="rounded px-2 text-[#9aa6ba] hover:bg-[#1a2232] hover:text-white">
              +
            </button>
          </div>

          {/* Main Canvas (2D SVG OR 3D Visual Style Viewport OR Paper Layout) */}
          <div className="relative min-h-0 flex-1 overflow-hidden bg-[#0a0d12]">
            {/* Viewport HUD label */}
            <div className="pointer-events-none absolute top-2 left-2 z-10 rounded bg-[#0a0d12]/70 px-1.5 py-0.5 text-[10.5px] text-[#93c5fd]">
              [-][{doc.visualStyle === '2D Wireframe' ? 'Top' : '3D Iso'}][{doc.visualStyle}] · Tool: <span className="text-white">{activeBlock ? `INSERT ${activeBlock}` : tool.toUpperCase()}</span>
            </div>

            {/* ViewCube */}
            <div className="absolute top-2.5 right-3 z-10 flex flex-col items-center gap-1 text-[9px] text-[#cbd5e1]">
              <button
                type="button"
                onClick={() => updateDoc((d) => ({ ...d, visualStyle: d.visualStyle === '2D Wireframe' ? 'Shaded with Edges' : '2D Wireframe' }))}
                title="Click to toggle 2D TOP / 3D ISO"
                className="grid h-12 w-12 place-items-center rounded border border-[#475569] bg-[#1e2636]/90 font-semibold shadow-lg transition hover:border-[#3b82f6] hover:text-white"
              >
                {doc.visualStyle === '2D Wireframe' ? 'TOP' : 'ISO'}
              </button>
              <span className="rounded border border-[#334155] bg-[#111620] px-1.5 py-0.5 text-[8.5px]">WCS</span>
            </div>

            {doc.visualStyle !== '2D Wireframe' && doc.layout === 'Model' ? (
              <CadViewport3D
                doc={doc}
                selectedIds={selectedIds}
                onSelect={(id) => setSelectedIds(id ? new Set([id]) : new Set())}
              />
            ) : (
              <svg
                ref={svgRef}
                viewBox={`${vb.x} ${-vb.y - vb.h} ${vb.w} ${vb.h}`}
                onPointerMove={handleCanvasPointerMove}
                onPointerDown={handleCanvasPointerDown}
                onPointerUp={() => {
                  panDragRef.current = null
                }}
                onPointerLeave={() => {
                  panDragRef.current = null
                }}
                onDoubleClick={handleCanvasDoubleClick}
                onWheel={(e) => {
                  e.preventDefault()
                  const factor = e.deltaY < 0 ? 1.14 : 0.88
                  setCam((c) => ({ ...c, scale: Math.max(6, Math.min(220, c.scale * factor)) }))
                }}
                className={`h-full w-full ${tool === 'pan' ? 'cursor-grab' : 'cursor-crosshair'}`}
              >
                <defs>
                  <pattern id="cad-hatch-grid" width="0.5" height="0.5" patternUnits="userSpaceOnUse">
                    <path d="M 0.5 0 L 0 0 0 0.5" fill="none" stroke="#475569" strokeWidth="0.025" />
                  </pattern>
                </defs>

                <g transform="scale(1, -1)">
                  {/* Grid lines */}
                  {settings.grid && (
                    <g opacity={0.55}>
                      {Array.from({ length: Math.ceil(vb.w) + 2 }, (_, i) => Math.floor(vb.x) + i).map((gx) => (
                        <line key={`gx_${gx}`} x1={gx} y1={vb.y - 1} x2={gx} y2={vb.y + vb.h + 1} stroke={gx % 5 === 0 ? '#273144' : '#181f2c'} strokeWidth={gx % 5 === 0 ? 0.035 : 0.02} />
                      ))}
                      {Array.from({ length: Math.ceil(vb.h) + 2 }, (_, i) => Math.floor(vb.y) + i).map((gy) => (
                        <line key={`gy_${gy}`} x1={vb.x - 1} y1={gy} x2={vb.x + vb.w + 1} y2={gy} stroke={gy % 5 === 0 ? '#273144' : '#181f2c'} strokeWidth={gy % 5 === 0 ? 0.035 : 0.02} />
                      ))}
                    </g>
                  )}

                  {/* Paper Space Title Block Border when Layout1 / Layout2 active */}
                  {doc.layout !== 'Model' && (
                    <g>
                      <rect x={-1.6} y={-1.8} width={18.2} height={14.6} fill="none" stroke="#f8fafc" strokeWidth={0.09} />
                      <rect x={-1.2} y={-1.4} width={17.4} height={13.8} fill="none" stroke="#94a3b8" strokeWidth={0.03} />
                      <rect x={11.8} y={-1.4} width={4.4} height={1.4} fill="#111827" stroke="#f8fafc" strokeWidth={0.04} />
                      <text x={12.05} y={0.8} transform="scale(1, -1)" fill="#f8fafc" fontSize={0.28}>
                        {doc.name} · {doc.layout} · {doc.activeSheetId}
                      </text>
                    </g>
                  )}

                  {/* Render all visible entities */}
                  {doc.entities
                    .filter((e) => visibleLayerIds.has(e.layerId))
                    .map((e) => {
                      const isSel = selectedIds.has(e.id)
                      const c = isSel ? '#38bdf8' : resolveColor(e, doc.layers)
                      const dash = resolveLinetype(e, doc.layers)
                      const lwBase = settings.lwDisplay ? resolveLineweight(e, doc.layers) * 0.14 : 0.04
                      const sw = isSel ? Math.max(0.08, lwBase * 1.45) : Math.max(0.03, lwBase)
                      const op = 1 - (e.transparency ?? 0) / 100

                      if (e.type === 'line') {
                        return <line key={e.id} x1={e.x} y1={e.y} x2={e.x2} y2={e.y2} stroke={c} strokeWidth={sw} strokeDasharray={dash} opacity={op} />
                      }
                      if (e.type === 'rect') {
                        return (
                          <rect
                            key={e.id}
                            x={e.x}
                            y={e.y}
                            width={e.w}
                            height={e.h}
                            fill={e.layerId === 'walls' ? 'rgba(226,232,240,0.08)' : 'none'}
                            stroke={c}
                            strokeWidth={sw}
                            strokeDasharray={dash}
                            opacity={op}
                          />
                        )
                      }
                      if (e.type === 'circle') {
                        return <circle key={e.id} cx={e.x} cy={e.y} r={e.r} fill="none" stroke={c} strokeWidth={sw} strokeDasharray={dash} opacity={op} />
                      }
                      if (e.type === 'ellipse') {
                        return <ellipse key={e.id} cx={e.x} cy={e.y} rx={e.rx} ry={e.ry} fill="none" stroke={c} strokeWidth={sw} strokeDasharray={dash} opacity={op} />
                      }
                      if (e.type === 'arc') {
                        const r = e.r ?? 1
                        const sa = e.startAngle ?? 0
                        const ea = e.endAngle ?? Math.PI / 2
                        const x1 = (e.x ?? 0) + r * Math.cos(sa)
                        const y1 = (e.y ?? 0) + r * Math.sin(sa)
                        const x2 = (e.x ?? 0) + r * Math.cos(ea)
                        const y2 = (e.y ?? 0) + r * Math.sin(ea)
                        return <path key={e.id} d={`M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`} fill="none" stroke={c} strokeWidth={sw} opacity={op} />
                      }
                      if ((e.type === 'polyline' || e.type === 'polygon' || e.type === 'spline') && e.points?.length) {
                        const dStr = e.points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + (e.closed ? ' Z' : '')
                        return <path key={e.id} d={dStr} fill="none" stroke={c} strokeWidth={sw} strokeDasharray={dash} opacity={op} />
                      }
                      if (e.type === 'hatch' && e.points?.length) {
                        const dStr = e.points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + ' Z'
                        return <path key={e.id} d={dStr} fill="url(#cad-hatch-grid)" stroke={c} strokeWidth={0.025} opacity={0.65} />
                      }
                      if (e.type === 'point') {
                        return <circle key={e.id} cx={e.x} cy={e.y} r={0.08} fill={c} />
                      }
                      if (e.type === 'text') {
                        return (
                          <text
                            key={e.id}
                            x={e.x}
                            y={-(e.y ?? 0)}
                            transform="scale(1, -1)"
                            fill={c}
                            fontSize={e.fontSize ?? 0.36}
                            fontFamily="Inter, Arial, sans-serif"
                          >
                            {e.text}
                          </text>
                        )
                      }
                      if (e.type === 'dimension') {
                        const x1 = e.x ?? 0
                        const y1 = e.y ?? 0
                        const x2 = e.x2 ?? x1
                        const y2 = e.y2 ?? y1
                        const length = Math.hypot(x2 - x1, y2 - y1) || 1
                        const nx = -(y2 - y1) / length
                        const ny = (x2 - x1) / length
                        const off = e.dimOffset ?? 0.85
                        const ax = x1 + nx * off
                        const ay = y1 + ny * off
                        const bx = x2 + nx * off
                        const by = y2 + ny * off
                        const mx = (ax + bx) / 2
                        const my = (ay + by) / 2
                        const dc = isSel ? '#38bdf8' : dimStyle.color
                        return (
                          <g key={e.id}>
                            <line x1={x1} y1={y1} x2={ax} y2={ay} stroke={dc} strokeWidth={0.02} opacity={0.7} />
                            <line x1={x2} y1={y2} x2={bx} y2={by} stroke={dc} strokeWidth={0.02} opacity={0.7} />
                            <line x1={ax} y1={ay} x2={bx} y2={by} stroke={dc} strokeWidth={0.03} />
                            <circle cx={ax} cy={ay} r={dimStyle.arrowSize * 0.25} fill={dc} />
                            <circle cx={bx} cy={by} r={dimStyle.arrowSize * 0.25} fill={dc} />
                            <text
                              x={mx}
                              y={-(my + dimStyle.textHeight * 0.38)}
                              transform="scale(1, -1)"
                              textAnchor="middle"
                              fill={dc}
                              fontSize={dimStyle.textHeight}
                              fontWeight="500"
                            >
                              {length.toFixed(dimStyle.precision)}{dimStyle.unitSuffix}
                            </text>
                          </g>
                        )
                      }
                      if (e.type === 'block') {
                        const def = getBlockDef(e.blockName)
                        if (!def) return null
                        const sc = e.scale ?? 1
                        const deg = ((e.rotation ?? 0) * 180) / Math.PI
                        return (
                          <g key={e.id} transform={`translate(${e.x ?? 0}, ${e.y ?? 0}) rotate(${deg}) scale(${sc})`}>
                            {def.shapes.map((s, idx) =>
                              s.kind === 'rect' ? (
                                <rect key={idx} x={s.x} y={s.y} width={s.w} height={s.h} fill={s.fill ?? 'none'} stroke={c} strokeWidth={0.035 / sc} />
                              ) : s.kind === 'circle' ? (
                                <circle key={idx} cx={s.cx} cy={s.cy} r={s.r} fill={s.fill ?? 'none'} stroke={c} strokeWidth={0.035 / sc} />
                              ) : s.kind === 'line' ? (
                                <line key={idx} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={c} strokeWidth={0.03 / sc} strokeDasharray={s.dashed ? '0.09 0.06' : undefined} />
                              ) : (
                                <path key={idx} d={blockArcPath(s.cx, s.cy, s.r, s.startDeg, s.endDeg)} fill="none" stroke={c} strokeWidth={0.03 / sc} />
                              ),
                            )}
                          </g>
                        )
                      }
                      return null
                    })}

                  {/* Active Rubber-band Preview */}
                  {draftPoints.length > 0 && (
                    <g opacity={0.85}>
                      {(tool === 'line' || tool === 'dimension' || tool === 'measure_dist' || tool === 'move' || tool === 'copy' || tool === 'rotate' || tool === 'mirror' || tool === 'scale') && (
                        <line x1={draftPoints[0].x} y1={draftPoints[0].y} x2={cursorWorld.x} y2={cursorWorld.y} stroke="#38bdf8" strokeWidth={0.04} strokeDasharray="0.18 0.12" />
                      )}
                      {tool === 'rect' && (
                        <rect
                          x={Math.min(draftPoints[0].x, cursorWorld.x)}
                          y={Math.min(draftPoints[0].y, cursorWorld.y)}
                          width={Math.abs(cursorWorld.x - draftPoints[0].x)}
                          height={Math.abs(cursorWorld.y - draftPoints[0].y)}
                          fill="rgba(56,189,248,0.08)"
                          stroke="#38bdf8"
                          strokeWidth={0.04}
                        />
                      )}
                      {(tool === 'circle' || tool === 'polygon' || tool === 'arc') && (
                        <circle cx={draftPoints[0].x} cy={draftPoints[0].y} r={Math.max(0.05, dist(draftPoints[0], cursorWorld))} fill="none" stroke="#38bdf8" strokeWidth={0.04} strokeDasharray="0.18 0.1" />
                      )}
                      {(tool === 'polyline' || tool === 'spline' || tool === 'hatch' || tool === 'measure_area') && (
                        <path
                          d={[...draftPoints, cursorWorld].map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')}
                          fill="none"
                          stroke="#38bdf8"
                          strokeWidth={0.04}
                        />
                      )}
                    </g>
                  )}

                  {/* OSNAP Marker */}
                  {snap && (
                    <g>
                      {snap.kind === 'endpoint' && <rect x={snap.point.x - 0.16} y={snap.point.y - 0.16} width={0.32} height={0.32} fill="none" stroke="#4ade80" strokeWidth={0.045} />}
                      {snap.kind === 'midpoint' && <polygon points={`${snap.point.x},${snap.point.y + 0.18} ${snap.point.x - 0.16},${snap.point.y - 0.14} ${snap.point.x + 0.16},${snap.point.y - 0.14}`} fill="none" stroke="#4ade80" strokeWidth={0.045} />}
                      {(snap.kind === 'center' || snap.kind === 'quadrant') && <circle cx={snap.point.x} cy={snap.point.y} r={0.16} fill="none" stroke="#4ade80" strokeWidth={0.045} />}
                      {snap.kind === 'grid' && <circle cx={snap.point.x} cy={snap.point.y} r={0.08} fill="#fde047" />}
                    </g>
                  )}

                  {/* UCS Icon */}
                  <g transform={`translate(${vb.x + 0.8}, ${vb.y + 0.7})`}>
                    <line x1={0} y1={0} x2={1.1} y2={0} stroke="#e2e8f0" strokeWidth={0.04} />
                    <line x1={0} y1={0} x2={0} y2={1.1} stroke="#e2e8f0" strokeWidth={0.04} />
                    <text x={1.25} y={0.08} transform="scale(1, -1)" fill="#e2e8f0" fontSize={0.3}>X</text>
                    <text x={-0.08} y={-1.25} transform="scale(1, -1)" fill="#e2e8f0" fontSize={0.3}>Y</text>
                  </g>
                </g>
              </svg>
            )}

            {/* Inline double-click AI edit popover */}
            {inlineEdit && (
              <div
                className="fixed z-40 w-64 rounded-lg border border-[#3b82f6] bg-[#141923]/95 p-2.5 text-xs shadow-2xl backdrop-blur-md"
                style={{ left: Math.min(inlineEdit.x, window.innerWidth - 280), top: Math.min(inlineEdit.y, window.innerHeight - 120) }}
              >
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold">
                  <span>Quick Edit / AI Fix</span>
                  <button type="button" onClick={() => setInlineEdit(null)}>×</button>
                </div>
                <form
                  onSubmit={(ev) => {
                    ev.preventDefault()
                    const ent = doc.entities.find((e) => e.id === inlineEdit.id)
                    if (ent) {
                      commitEntities(
                        doc.entities.map((e) =>
                          e.id === ent.id ? (e.type === 'text' ? { ...e, text: inlineEdit.text, label: inlineEdit.text } : { ...e, label: inlineEdit.text }) : e,
                        ),
                        `Updated label → "${inlineEdit.text}"`,
                      )
                    }
                    setInlineEdit(null)
                  }}
                  className="flex gap-1"
                >
                  <input
                    autoFocus
                    value={inlineEdit.text}
                    onChange={(ev) => setInlineEdit({ ...inlineEdit, text: ev.target.value })}
                    className="flex-1 rounded border border-[#323c52] bg-[#0b0e14] px-2 py-1 text-white outline-none focus:border-[#3b82f6]"
                  />
                  <button type="submit" className="rounded bg-[#2563eb] px-2.5 py-1 text-white">OK</button>
                </form>
              </div>
            )}

            {/* Slide-over AI Architect Agent */}
            {showAgent && (
              <div className="absolute top-2 right-16 z-30 flex w-72 flex-col gap-2 rounded-lg border border-[#32405a] bg-[#131823]/95 p-3 text-xs shadow-2xl backdrop-blur-md">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">AI Architect Agent</span>
                  <button type="button" onClick={() => setShowAgent(false)}>×</button>
                </div>
                <p className="text-[11px] text-[#9aa6ba]">Generate editable AutoCAD walls, blocks, doors, hatches &amp; dimensions straight onto this canvas.</p>
                <form
                  onSubmit={(ev) => {
                    ev.preventDefault()
                    if (!agentPrompt.trim()) return
                    applyAiPrompt(agentPrompt)
                    setAgentPrompt('')
                  }}
                  className="flex gap-1.5"
                >
                  <input
                    type="text"
                    value={agentPrompt}
                    onChange={(ev) => setAgentPrompt(ev.target.value)}
                    placeholder="e.g. 3BHK 16x12m"
                    className="min-w-0 flex-1 rounded border border-[#323c52] bg-[#0b0e14] px-2 py-1 text-white outline-none focus:border-[#3b82f6]"
                  />
                  <button type="submit" className="rounded bg-[#2563eb] px-2.5 py-1 font-medium text-white">Run</button>
                </form>
                <div className="flex flex-wrap gap-1">
                  {['2BHK 15x11m', '3BHK 16x12m', '4BHK 18x12m'].map((p) => (
                    <button key={p} type="button" onClick={() => applyAiPrompt(p)} className="rounded border border-[#2f394e] bg-[#19202e] px-2 py-0.5 text-[10px] hover:border-[#3b82f6]">
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Command Line */}
          <div className="shrink-0 border-t border-[#272e3d] bg-[#10141c] px-2 py-1 font-mono text-[11px]">
            <div className="max-h-9 overflow-y-auto text-[10px] text-[#8e9ab0]">
              {cmdLog.slice(-2).map((line, i) => (
                <div key={i} className="truncate">{line}</div>
              ))}
            </div>
            <form onSubmit={handleCommandSubmit} className="mt-0.5 flex items-center gap-1.5">
              <span className="font-semibold text-[#93c5fd]">Command:</span>
              <input
                type="text"
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                placeholder="Type a command (L, PL, C, REC, M, CO, RO, E, U, ZE, AI 3BHK 15x11m)…"
                className="min-w-0 flex-1 bg-transparent text-white outline-none placeholder-[#566176]"
              />
            </form>
          </div>

          {/* Model / Layout Tabs + Drafting Status Bar */}
          <div className="flex h-7 shrink-0 items-center justify-between gap-2 border-t border-[#242b3a] bg-[#0d1118] px-2 text-[10.5px]">
            <div className="flex items-center gap-1">
              {(['Model', 'Layout1', 'Layout2'] as const).map((lt) => (
                <button
                  key={lt}
                  type="button"
                  onClick={() => updateDoc((d) => ({ ...d, layout: lt, visualStyle: lt === 'Model' ? d.visualStyle : '2D Wireframe' }))}
                  className={`rounded px-2 py-0.5 ${doc.layout === lt ? 'bg-[#1e2636] font-semibold text-white' : 'text-[#8892a6] hover:text-white'}`}
                >
                  {lt}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto">
              <span className="num mr-2 text-[#cbd5e1]">
                {cursorWorld.x.toFixed(4)}, {cursorWorld.y.toFixed(4)}, 0.0000
              </span>
              {([
                ['grid', 'GRID'],
                ['snap', 'SNAP'],
                ['ortho', 'ORTHO'],
                ['polar', 'POLAR'],
                ['osnap', 'OSNAP'],
                ['lwDisplay', 'LW'],
              ] as [keyof DraftingSettings, string][]).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSettings((s) => ({ ...s, [k]: !s[k] }))}
                  className={`rounded px-1.5 py-0.5 text-[9.5px] font-medium ${
                    settings[k] ? 'bg-[#1e3a5f] text-[#93c5fd]' : 'text-[#64748b] hover:text-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowManagers((v) => !v)}
                className={`ml-1 rounded px-1.5 py-0.5 text-[9.5px] ${showManagers ? 'bg-[#1e3a5f] text-[#93c5fd]' : 'text-[#64748b]'}`}
              >
                MANAGERS
              </button>
              <select
                value={doc.units}
                onChange={(e) => updateDoc((d) => ({ ...d, units: e.target.value as CadDocument['units'] }))}
                className="rounded border border-[#2a3346] bg-[#141923] px-1 py-0 text-[9.5px] text-white"
              >
                <option value="m">m</option>
                <option value="mm">mm</option>
                <option value="ft">ft</option>
              </select>
            </div>
          </div>
        </div>

        {/* Right Docked Inspectors: Properties + Layer Properties Manager */}
        {showRightPanel && (
          <aside className="hidden w-[390px] shrink-0 grid-cols-[175px_minmax(0,1fr)] gap-1.5 border-l border-[#272e3d] bg-[#12161f] p-1.5 text-[11px] xl:grid">
            {/* Properties Palette */}
            <div className="flex min-h-0 flex-col rounded border border-[#2a3140] bg-[#171c26]">
              <div className="flex items-center justify-between border-b border-[#252c3b] px-2 py-1.5 font-semibold text-[#e2e8f0]">
                <span>Properties</span>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-2 text-[10.5px]">
                <div className="mb-2 rounded border border-[#2f394e] bg-[#0f131b] px-2 py-1 font-medium text-[#93c5fd]">
                  {selectedEntity ? `${selectedEntity.type.toUpperCase()} (${selectedEntity.label ?? selectedEntity.id.slice(0, 6)})` : selectedIds.size > 1 ? `${selectedIds.size} objects` : 'No selection'}
                </div>

                {selectedEntity ? (
                  <div className="space-y-1.5">
                    <div className="text-[9.5px] font-semibold uppercase text-[#7c889e]">General</div>
                    <label className="flex items-center justify-between">
                      Layer
                      <select
                        value={selectedEntity.layerId}
                        onChange={(e) => patchSelected({ layerId: e.target.value })}
                        className="w-20 rounded border border-[#323c52] bg-[#0f131b] px-1 py-0.5 text-white"
                      >
                        {doc.layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                      </select>
                    </label>
                    <label className="flex items-center justify-between">
                      Color
                      <input
                        type="color"
                        value={selectedEntity.color === 'ByLayer' ? resolveColor(selectedEntity, doc.layers) : selectedEntity.color}
                        onChange={(e) => patchSelected({ color: e.target.value })}
                        className="h-5 w-10 bg-transparent"
                      />
                    </label>
                    <label className="flex items-center justify-between">
                      Linetype
                      <select
                        value={selectedEntity.linetype}
                        onChange={(e) => patchSelected({ linetype: e.target.value as Linetype })}
                        className="w-20 rounded border border-[#323c52] bg-[#0f131b] px-1 py-0.5 text-white"
                      >
                        {(['ByLayer', 'Continuous', 'Dashed', 'Center', 'Hidden'] as Linetype[]).map((lt) => <option key={lt}>{lt}</option>)}
                      </select>
                    </label>
                    <label className="flex items-center justify-between">
                      3D Ht (m)
                      <input
                        type="number"
                        step="0.1"
                        value={selectedEntity.thickness}
                        onChange={(e) => patchSelected({ thickness: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-16 rounded border border-[#323c52] bg-[#0f131b] px-1 py-0.5 text-right text-white"
                      />
                    </label>
                    <label className="flex items-center justify-between">
                      Opacity
                      <input
                        type="number"
                        min="0"
                        max="90"
                        value={selectedEntity.transparency}
                        onChange={(e) => patchSelected({ transparency: Math.max(0, Math.min(90, Number(e.target.value) || 0)) })}
                        className="w-16 rounded border border-[#323c52] bg-[#0f131b] px-1 py-0.5 text-right text-white"
                      />
                    </label>
                    {selectedEntity.type === 'rect' && (
                      <>
                        <div className="pt-1 text-[9.5px] font-semibold uppercase text-[#7c889e]">Geometry</div>
                        <label className="flex items-center justify-between">
                          Width
                          <input type="number" step="0.1" value={Number((selectedEntity.w ?? 0).toFixed(2))} onChange={(e) => patchSelected({ w: Number(e.target.value) || 0.1 })} className="w-16 rounded border border-[#323c52] bg-[#0f131b] px-1 py-0.5 text-right text-white" />
                        </label>
                        <label className="flex items-center justify-between">
                          Height
                          <input type="number" step="0.1" value={Number((selectedEntity.h ?? 0).toFixed(2))} onChange={(e) => patchSelected({ h: Number(e.target.value) || 0.1 })} className="w-16 rounded border border-[#323c52] bg-[#0f131b] px-1 py-0.5 text-right text-white" />
                        </label>
                      </>
                    )}
                    {selectedEntity.type === 'text' && (
                      <label className="flex flex-col gap-0.5">
                        Text
                        <input value={selectedEntity.text ?? ''} onChange={(e) => patchSelected({ text: e.target.value, label: e.target.value })} className="rounded border border-[#323c52] bg-[#0f131b] px-1.5 py-0.5 text-white" />
                      </label>
                    )}
                    <div className="pt-1 text-[10px] text-[#8e9ab0]">
                      <div>Length: {entityLength(selectedEntity).toFixed(2)} m</div>
                      <div>Area: {entityArea(selectedEntity).toFixed(2)} m²</div>
                      <div>Bounds: {entityBBox(selectedEntity).minX.toFixed(1)}, {entityBBox(selectedEntity).minY.toFixed(1)}</div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5 text-[#aeb7c6]">
                    <div className="text-[9.5px] font-semibold uppercase text-[#7c889e]">General</div>
                    <div className="flex justify-between"><span>Color</span><span>ByLayer</span></div>
                    <div className="flex justify-between"><span>Linetype</span><span>ByLayer</span></div>
                    <div className="flex justify-between"><span>Entities</span><span>{doc.entities.length}</span></div>
                    <div className="pt-2 text-[9.5px] font-semibold uppercase text-[#7c889e]">View</div>
                    <div className="flex justify-between"><span>Center X</span><span className="num">{cam.cx.toFixed(3)}</span></div>
                    <div className="flex justify-between"><span>Center Y</span><span className="num">{cam.cy.toFixed(3)}</span></div>
                    <div className="flex justify-between"><span>Scale</span><span className="num">{cam.scale.toFixed(1)} px/m</span></div>
                    <div className="flex justify-between"><span>Style</span><span className="truncate">{doc.visualStyle}</span></div>
                  </div>
                )}
              </div>
            </div>

            {/* Layer Properties Manager */}
            <div className="flex min-h-0 flex-col rounded border border-[#2a3140] bg-[#171c26]">
              <div className="flex items-center justify-between border-b border-[#252c3b] px-2 py-1.5 font-semibold text-[#e2e8f0]">
                <span>Layer Properties</span>
                <button
                  type="button"
                  title="New Layer"
                  onClick={() => {
                    const nl: CadLayer = {
                      id: nextId('lay'),
                      name: `Layer${doc.layers.length}`,
                      color: '#fbbf24',
                      visible: true,
                      frozen: false,
                      locked: false,
                      linetype: 'Continuous',
                      lineweight: 0.25,
                    }
                    updateDoc((d) => ({ ...d, layers: [...d.layers, nl], activeLayerId: nl.id, dirty: true }))
                    pushLog(`Created layer "${nl.name}".`)
                  }}
                  className="rounded border border-[#323c52] bg-[#12161f] px-1.5 py-0.5 text-[10px] hover:border-[#3b82f6]"
                >
                  + Layer
                </button>
              </div>
              <div className="p-1.5">
                <input
                  type="text"
                  value={layerSearch}
                  onChange={(e) => setLayerSearch(e.target.value)}
                  placeholder="Search for layer…"
                  className="w-full rounded border border-[#2f394e] bg-[#0f131b] px-2 py-1 text-[10px] text-white outline-none focus:border-[#3b82f6]"
                />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-1">
                <table className="w-full text-left text-[10px]">
                  <thead className="sticky top-0 bg-[#171c26] text-[#7c889e]">
                    <tr>
                      <th className="py-1 pl-1">On</th>
                      <th>F</th>
                      <th>L</th>
                      <th>Name</th>
                      <th className="pr-1">Col</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLayers.map((l) => (
                      <tr
                        key={l.id}
                        onClick={() => updateDoc((d) => ({ ...d, activeLayerId: l.id }))}
                        className={`cursor-pointer border-t border-[#222937] ${l.id === doc.activeLayerId ? 'bg-[#1e3a5f]/50 text-white' : 'text-[#cbd5e1] hover:bg-[#1d2433]'}`}
                      >
                        <td className="py-1 pl-1">
                          <button type="button" onClick={(ev) => { ev.stopPropagation(); patchLayer(l.id, { visible: !l.visible }) }} title="Toggle visibility">
                            {l.visible ? '💡' : '○'}
                          </button>
                        </td>
                        <td>
                          <button type="button" onClick={(ev) => { ev.stopPropagation(); patchLayer(l.id, { frozen: !l.frozen }) }} title="Freeze layer">
                            {l.frozen ? '❄' : '·'}
                          </button>
                        </td>
                        <td>
                          <button type="button" onClick={(ev) => { ev.stopPropagation(); patchLayer(l.id, { locked: !l.locked }) }} title="Lock layer">
                            {l.locked ? '🔒' : '·'}
                          </button>
                        </td>
                        <td className="max-w-[78px] truncate font-medium">{l.name}</td>
                        <td className="pr-1">
                          <input
                            type="color"
                            value={l.color}
                            onClick={(ev) => ev.stopPropagation()}
                            onChange={(ev) => patchLayer(l.id, { color: ev.target.value })}
                            className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="border-t border-[#222937] px-2 py-1 text-[9.5px] text-[#7c889e]">
                All: {doc.layers.length} layers displayed
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* 5. Bottom 5-Panel Dockable Manager Strip */}
      {showManagers && (
        <BottomManagers
          doc={doc}
          activeBlock={activeBlock}
          onSelectBlock={(name) => {
            setActiveBlock(name)
            setTool('block_place')
            pushLog(`INSERT "${name}": click inside viewport to place.`)
          }}
          onChangeDimStyle={(id) => {
            updateDoc((d) => ({ ...d, activeDimStyleId: id }))
            pushLog(`DimStyle set current: ${id}`)
          }}
          onAddDimStyle={(name) => {
            const ns: DimensionStyle = {
              id: nextId('ds'),
              name,
              textHeight: 0.3,
              arrowSize: 0.2,
              precision: 2,
              color: '#86efac',
              unitSuffix: ` ${doc.units}`,
              extOffset: 0.12,
            }
            updateDoc((d) => ({ ...d, dimStyles: [...d.dimStyles, ns], activeDimStyleId: ns.id }))
          }}
          onUpdateDimStyle={(id, patch) => {
            updateDoc((d) => ({ ...d, dimStyles: d.dimStyles.map((s) => (s.id === id ? { ...s, ...patch } : s)) }))
          }}
          onChangeVisualStyle={(style: VisualStyle) => {
            updateDoc((d) => ({ ...d, visualStyle: style }))
            pushLog(`VISUALSTYLE: ${style}`)
          }}
          onSelectSheet={(sheetId) => {
            updateDoc((d) => ({ ...d, activeSheetId: sheetId }))
            pushLog(`Sheet selected: ${sheetId}`)
          }}
          plot={plot}
          onPlotChange={setPlot}
          onExecutePlot={() => void handleExecutePlot()}
          onCloseTray={() => setShowManagers(false)}
        />
      )}
    </div>
  )
}
