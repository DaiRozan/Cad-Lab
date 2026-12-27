import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BLOCK_LIBRARY, PRIMARY_BLOCK_NAMES, blockArcPath, getBlockDef } from './blocks'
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
  trimLineAtIntersections,
} from './geometry'
import {
  VISUAL_STYLES,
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
  const [blockTab, setBlockTab] = useState<'Blocks' | 'Details' | 'Libraries'>('Blocks')
  const [blockSearch, setBlockSearch] = useState('')
  const [showManagers, setShowManagers] = useState(true)
  const [showCmdLine, setShowCmdLine] = useState(true)
  const [showAgent, setShowAgent] = useState(false)
  const [showPlotPreview, setShowPlotPreview] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [annoScale, setAnnoScale] = useState('1:100')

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
    paperSize: 'ISO A4',
    orientation: 'landscape',
    plotArea: 'Display',
    fitToPaper: true,
    scale: '1:1',
    plotStyle: 'monochrome.ctb',
  })

  // Centered camera framed cleanly on 9.0 m x 6.0 m starter floor plan (including top 9.0 m dim)
  const [cam, setCam] = useState<{ cx: number; cy: number; scale: number }>({ cx: 4.5, cy: 3.3, scale: 52 })
  const panDragRef = useRef<{ startX: number; startY: number; cx: number; cy: number } | null>(null)
  const gripDragRef = useRef<{ entityId: string; grip: string } | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [cmdInput, setCmdInput] = useState('')
  const [cmdLog, setCmdLog] = useState<string[]>([
    'Cad-Lab Pro 2026 ready · Drawing1 (9.0m × 6.0m). Aliases: L, PL, C, REC, TR, F, S (Stretch), M, CO, U, ZE, AI 3BHK 15x11m.',
  ])
  const [agentPrompt, setAgentPrompt] = useState('')
  const [inlineEdit, setInlineEdit] = useState<{ id: string; text: string; x: number; y: number } | null>(null)
  const [nativeCaps, setNativeCaps] = useState<{ rustParser: boolean; cppSidecar: boolean } | null>(null)

  useEffect(() => {
    window.cadDesktop?.nativeInfo?.().then((c) => setNativeCaps({ rustParser: c.rustParser, cppSidecar: c.cppSidecar })).catch(() => {})
  }, [])

  const pushLog = useCallback((msg: string) => {
    setCmdLog((prev) => [...prev.slice(-24), msg])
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
    pushLog('UNDO')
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
    pushLog('REDO')
  }, [doc.historyFuture, updateDoc, pushLog])

  const handleZoomExtents = useCallback(() => {
    const b = drawingBBox(doc.entities)
    const rect = svgRef.current?.getBoundingClientRect()
    const w = rect?.width ?? 760
    const h = rect?.height ?? 420
    const bw = Math.max(4, b.maxX - b.minX + 2.4)
    const bh = Math.max(3, b.maxY - b.minY + 2.4)
    setCam({
      cx: (b.minX + b.maxX) / 2,
      cy: (b.minY + b.maxY) / 2,
      scale: Math.max(10, Math.min(180, Math.min(w / bw, h / bh) * 0.88)),
    })
    pushLog('ZOOM Extents')
  }, [doc.entities, pushLog])

  const handleNewDoc = useCallback(() => {
    const nd = createDocument(`Drawing${docs.length + 1}`, false)
    setDocs((prev) => [...prev, nd])
    setActiveDocId(nd.id)
    setSelectedIds(new Set())
    setDraftPoints([])
    setCam({ cx: 4.5, cy: 3.0, scale: 62 })
    pushLog(`Created ${nd.name}.`)
  }, [docs.length, pushLog])

  const handleSaveFile = useCallback(
    async (forceSaveAs = false) => {
      const content = JSON.stringify(
        { format: 'cadlab-pro-v2', name: doc.name, units: doc.units, layers: doc.layers, dimStyles: doc.dimStyles, entities: doc.entities },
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

  const handleExplodeSelected = useCallback(() => {
    if (!selectedIds.size) return pushLog('Select a Rect or Polyline to explode.')
    const next: CadEntity[] = []
    let count = 0
    for (const e of doc.entities) {
      if (selectedIds.has(e.id)) {
        const parts = explodeEntity(e)
        if (parts.length > 1) count++
        next.push(...parts)
      } else next.push(e)
    }
    setSelectedIds(new Set())
    commitEntities(next, `EXPLODE: broke ${count} object(s).`)
  }, [selectedIds, doc.entities, commitEntities, pushLog])

  const applyAiPrompt = useCallback(
    (prompt: string) => {
      const txt = prompt.toLowerCase()
      const m = txt.match(/(\d+(?:\.\d+)?)\s*(?:m)?\s*[x×by]+\s*(\d+(?:\.\d+)?)/)
      const bhkM = txt.match(/(\d)\s*bhk/)
      const w = m ? Math.max(6, Math.min(40, Number(m[1]))) : 9
      const d = m ? Math.max(5, Math.min(30, Number(m[2]))) : 6
      const bhk = bhkM ? Math.max(1, Math.min(5, Number(bhkM[1]))) : 2
      const generated = buildStarterFloorPlan(w, d, bhk)
      commitEntities(generated, `AI generated ${bhk}BHK plan (${w.toFixed(1)}m × ${d.toFixed(1)}m, ${generated.length} entities).`)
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
      if ((e.ctrlKey || e.metaKey) && e.key === '9') { e.preventDefault(); setShowCmdLine((v) => !v); return }
      if (e.key === 'Escape') {
        setTool('select'); setDraftPoints([]); setActiveBlock(null); setInlineEdit(null); setShowPlotPreview(false)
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
        thickness: layerId === 'walls' ? 2.85 : layerId === 'doors' ? 2.1 : 0,
      }

      if (tool === 'point') {
        commitEntities([...doc.entities, { ...base, type: 'point', x: pt.x, y: pt.y }], `POINT (${pt.x.toFixed(2)}, ${pt.y.toFixed(2)})`)
        return
      }
      if (tool === 'text') {
        const label = window.prompt('Enter text:', 'Room Label')
        if (label) commitEntities([...doc.entities, { ...base, type: 'text', x: pt.x, y: pt.y, text: label, fontSize: 0.3, label }], `TEXT "${label}"`)
        return
      }
      if (tool === 'block_place' && activeBlock) {
        const def = getBlockDef(activeBlock)
        commitEntities(
          [...doc.entities, { ...base, type: 'block', layerId: def?.defaultLayer ?? layerId, blockName: activeBlock, x: pt.x, y: pt.y, rotation: 0, scale: 1, thickness: activeBlock === 'Door' ? 2.1 : 0.75, label: activeBlock }],
          `INSERT ${activeBlock} (${pt.x.toFixed(2)}, ${pt.y.toFixed(2)})`,
        )
        return
      }

      if (['offset', 'array', 'fillet', 'trim'].includes(tool)) {
        const hit = [...doc.entities].reverse().find((e) => hitTestEntity(e, pt, 10 / cam.scale))
        if (!hit) return pushLog(`${tool.toUpperCase()}: click an entity.`)
        if (tool === 'offset') {
          const off = offsetEntity(hit, 0.4)
          if (off) commitEntities([...doc.entities, off], 'OFFSET +0.40 m')
          else pushLog('OFFSET works on Line, Circle, Rectangle.')
        } else if (tool === 'array') {
          const clones = [
            translateEntity({ ...hit, id: nextId() }, 1.5, 0),
            translateEntity({ ...hit, id: nextId() }, 3.0, 0),
            translateEntity({ ...hit, id: nextId() }, 0, 1.5),
          ]
          commitEntities([...doc.entities, ...clones], 'ARRAY 2×2 pattern (+1.5m).')
        } else if (tool === 'trim') {
          const trimmed = trimLineAtIntersections(hit, doc.entities, pt)
          if (trimmed !== null) {
            commitEntities([...doc.entities.filter((e) => e.id !== hit.id), ...trimmed], 'TRIM segment at intersection.')
          } else {
            commitEntities(doc.entities.filter((e) => e.id !== hit.id), 'TRIM: no crossing edge — erased entity.')
          }
        } else if (tool === 'fillet') {
          if (hit.type === 'rect') {
            const rad = Math.min(0.25, Math.min(Math.abs(hit.w ?? 0.5), Math.abs(hit.h ?? 0.5)) * 0.25)
            commitEntities(
              doc.entities.map((e) => (e.id === hit.id ? { ...e, cornerRadius: (e.cornerRadius ?? 0) > 0 ? 0 : rad } : e)),
              `FILLET radius=${rad.toFixed(2)} m applied.`,
            )
          } else {
            pushLog('FILLET supports Rectangle corners (select/click a Rect).')
          }
        }
        return
      }

      const pts = [...draftPoints, pt]
      if (tool === 'line' && pts.length === 2) {
        commitEntities([...doc.entities, { ...base, type: 'line', x: pts[0].x, y: pts[0].y, x2: pts[1].x, y2: pts[1].y }], `LINE len=${dist(pts[0], pts[1]).toFixed(2)}m`)
        setDraftPoints([])
      } else if (tool === 'rect' && pts.length === 2) {
        const x = Math.min(pts[0].x, pts[1].x), y = Math.min(pts[0].y, pts[1].y)
        const w = Math.abs(pts[1].x - pts[0].x), h = Math.abs(pts[1].y - pts[0].y)
        if (w > 0.02 && h > 0.02) commitEntities([...doc.entities, { ...base, type: 'rect', x, y, w, h }], `RECT ${w.toFixed(2)}×${h.toFixed(2)}m`)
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
        const rx = Math.max(0.1, Math.abs(pts[1].x - pts[0].x)), ry = Math.max(0.1, Math.abs(pts[1].y - pts[0].y))
        commitEntities([...doc.entities, { ...base, type: 'ellipse', x: pts[0].x, y: pts[0].y, rx, ry }], `ELLIPSE ${rx.toFixed(2)}×${ry.toFixed(2)}m`)
        setDraftPoints([])
      } else if (tool === 'arc' && pts.length === 2) {
        const r = Math.max(0.1, dist(pts[0], pts[1]))
        const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x)
        commitEntities([...doc.entities, { ...base, type: 'arc', x: pts[0].x, y: pts[0].y, r, startAngle: ang, endAngle: ang + Math.PI / 2 }], `ARC r=${r.toFixed(2)}m`)
        setDraftPoints([])
      } else if (tool === 'dimension' && pts.length === 2) {
        commitEntities([...doc.entities, { ...base, type: 'dimension', layerId: 'dimensions', color: '#f8fafc', x: pts[0].x, y: pts[0].y, x2: pts[1].x, y2: pts[1].y, dimStyleId: doc.activeDimStyleId, dimOffset: 0.6 }], `DIM ${dist(pts[0], pts[1]).toFixed(2)}m`)
        setDraftPoints([])
      } else if (tool === 'measure_dist' && pts.length === 2) {
        pushLog(`DIST = ${dist(pts[0], pts[1]).toFixed(3)} ${doc.units}`)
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
        setDraftPoints([]); setTool('select')
      } else if (tool === 'scale' && pts.length === 2) {
        const factor = Math.max(0.2, Math.min(5, dist(pts[0], pts[1]) / 1.5))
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
    } else if ((tool === 'hatch' || tool === 'gradient' || tool === 'region' || tool === 'wipeout') && draftPoints.length >= 3) {
      commitEntities([...doc.entities, { ...base, type: tool, points: draftPoints, closed: true, hatchPattern: tool === 'gradient' ? 'solid' : 'grid' }], `${tool.toUpperCase()} created (${entityArea({ ...base, type: 'hatch', points: draftPoints, closed: true }).toFixed(2)} m²)`)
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
      if (['polyline', 'spline', 'hatch', 'gradient', 'region', 'wipeout', 'measure_area'].includes(tool)) finishMultiPoint()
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
      case 'explode': handleExplodeSelected(); break
      case 'undo': handleUndo(); break
      case 'redo': handleRedo(); break
      case 'zoom_extents': handleZoomExtents(); break
      case 'save': void handleSaveFile(); break
      case 'open': void handleOpenFile(); break
      case 'new': handleNewDoc(); break
      case 'plot': void handleExecutePlot(); break
      case 'export_dxf': void handleExportDxf(); break
      case 'blocks': setBlockTab('Blocks'); break
      case 'toggle_3d': updateDoc((d) => ({ ...d, visualStyle: d.visualStyle === '2D Wireframe' ? 'Shaded with Edges' : '2D Wireframe' })); break
      case 'help': pushLog(COMMAND_HELP); break
    }
  }

  const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (gripDragRef.current) {
      const { entityId, grip } = gripDragRef.current
      const pt = screenToWorld(e.clientX, e.clientY)
      const snapped = findSnap(pt, doc.entities.filter((x) => x.id !== entityId), doc.layers, settings, 8 / cam.scale)?.point ?? pt
      updateDoc((d) => ({
        ...d,
        dirty: true,
        entities: d.entities.map((ent) => {
          if (ent.id !== entityId) return ent
          if (ent.type === 'line') {
            return grip === 'p1' ? { ...ent, x: snapped.x, y: snapped.y } : { ...ent, x2: snapped.x, y2: snapped.y }
          }
          if (ent.type === 'rect') {
            const x = ent.x ?? 0, y = ent.y ?? 0
            return grip === 'br'
              ? { ...ent, w: Math.max(0.1, snapped.x - x), h: Math.max(0.1, snapped.y - y) }
              : { ...ent, x: snapped.x, y: snapped.y }
          }
          if (ent.type === 'circle') {
            return { ...ent, r: Math.max(0.08, dist({ x: ent.x ?? 0, y: ent.y ?? 0 }, snapped)) }
          }
          return ent
        }),
      }))
      setCursorWorld(snapped)
      return
    }
    if (panDragRef.current) {
      const p = panDragRef.current
      setCam((c) => ({ ...c, cx: p.cx - (e.clientX - p.startX) / c.scale, cy: p.cy + (e.clientY - p.startY) / c.scale }))
      return
    }
    let pt = screenToWorld(e.clientX, e.clientY)
    const found = findSnap(pt, doc.entities, doc.layers, settings, 12 / cam.scale)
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
      const hit = [...doc.entities].reverse().find((ent) => visibleIds.has(ent.layerId) && hitTestEntity(ent, pt, 10 / cam.scale))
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
    const w = 780 / cam.scale
    const h = 440 / cam.scale
    return { x: cam.cx - w / 2, y: cam.cy - h / 2, w, h }
  }, [cam])

  const shownBlocks = useMemo(() => {
    const list = blockTab === 'Blocks'
      ? PRIMARY_BLOCK_NAMES.map((n) => BLOCK_LIBRARY.find((b) => b.name === n)!).filter(Boolean)
      : BLOCK_LIBRARY
    return list.filter((b) => b.name.toLowerCase().includes(blockSearch.trim().toLowerCase()))
  }, [blockTab, blockSearch])

  const ribbonBtn = (id: CadTool, label: string, icon: string) => (
    <button
      key={id}
      type="button"
      onClick={() => { setTool(id); setDraftPoints([]); setActiveBlock(null); pushLog(`Tool: ${label}`) }}
      className={`flex flex-col items-center justify-center rounded border px-1.5 py-0.5 text-[9.5px] transition ${
        tool === id ? 'border-[#3b82f6] bg-[#1e3a5f]/70 text-white' : 'border-transparent text-[#cbd5e1] hover:border-[#323c52] hover:bg-[#1e2534]'
      }`}
    >
      <span className="text-[13px] leading-tight">{icon}</span>
      <span>{label}</span>
    </button>
  )

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#0c1017] text-[#dce2ec] select-none">
      <input
        ref={fileInputRef}
        type="file"
        accept=".dxf,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]; e.target.value = ''
          if (f) f.text().then((t) => loadOpenedText(f.name, t))
        }}
      />

      {/* 1. Titlebar matching screenshot */}
      <header
        className="flex h-9 shrink-0 items-center justify-between gap-3 border-b border-[#222938] bg-[#090c12] px-3 text-xs"
        style={desktop ? ({ WebkitAppRegion: 'drag' } as React.CSSProperties) : undefined}
      >
        <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          {onBackToLanding && !desktop && (
            <button type="button" onClick={onBackToLanding} className="rounded px-1.5 text-[#9aa6ba] hover:bg-[#1b2230] hover:text-white" title="Back">
              ‹
            </button>
          )}
          <span className="grid h-5 w-5 place-items-center rounded-[3px] bg-[#dc2626] text-[11px] font-bold text-white">C</span>
          <span className="font-semibold text-[#e8eef7]">Cad-Lab Pro 2026</span>
          {desktop && <span className="rounded border border-[#22c55e]/40 bg-[#14532d]/40 px-1.5 py-0 text-[9px] text-[#86efac]">LOCAL</span>}
        </div>

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && searchQuery.trim()) {
              const entry = COMMAND_ALIASES[searchQuery.trim().toLowerCase()]
              if (entry?.tool) setTool(entry.tool)
              else if (/^ai\s+/i.test(searchQuery)) applyAiPrompt(searchQuery.replace(/^ai\s+/i, ''))
              setSearchQuery('')
            }
          }}
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          placeholder="Type a keyword or command…"
          className="h-6 w-full max-w-sm rounded border border-[#2a3346] bg-[#131823] px-2.5 text-[11px] text-white outline-none focus:border-[#3b82f6]"
        />

        <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          <button
            type="button"
            onClick={() => setShowAgent((v) => !v)}
            className="flex items-center gap-1.5 rounded-full border border-[#2f3b52] bg-[#141a26] px-2.5 py-0.5 text-[10.5px] text-[#e2e8f0] hover:border-[#3b82f6]"
          >
            <span className="grid h-4 w-4 place-items-center rounded-full bg-[#3b82f6] text-[9px] font-bold text-white">N</span>
            <span>Niss54</span>
          </button>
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
          <button
            key={rt}
            type="button"
            onClick={() => setRibbonTab(rt)}
            className={`shrink-0 rounded-t px-2.5 py-1 transition ${
              ribbonTab === rt ? 'border-b-2 border-[#3b82f6] bg-[#19202e] font-semibold text-white' : 'text-[#9aa6ba] hover:bg-[#161c28] hover:text-white'
            }`}
          >
            {rt}
          </button>
        ))}
      </nav>

      {/* 3. Ribbon Tools Bar */}
      <div className="flex shrink-0 items-stretch gap-2 overflow-x-auto border-b border-[#273041] bg-[#171d29] px-2 py-1 text-[10px]">
        {ribbonTab === 'Home' && (
          <>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-0.5">
                {ribbonBtn('select', 'Select', '⌖')}
                {ribbonBtn('line', 'Line', '╱')}
                {ribbonBtn('polyline', 'Polyline', '⌇')}
                {ribbonBtn('circle', 'Circle', '◯')}
                {ribbonBtn('arc', 'Arc', '⌒')}
                {ribbonBtn('rect', 'Rect', '▭')}
              </div>
              <span className="mt-0.5 text-center text-[8.5px] text-[#7c889e]">Draw</span>
            </div>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-0.5">
                {ribbonBtn('move', 'Move', '✛')}
                {ribbonBtn('copy', 'Copy', '⧉')}
                {ribbonBtn('stretch', 'Stretch', '⬌')}
                {ribbonBtn('rotate', 'Rotate', '↻')}
                {ribbonBtn('mirror', 'Mirror', '◫')}
                {ribbonBtn('scale', 'Scale', '⤢')}
                {ribbonBtn('trim', 'Trim', '✂')}
                {ribbonBtn('fillet', 'Fillet', '╭')}
                {ribbonBtn('array', 'Array', '▦')}
                <button type="button" onClick={handleEraseSelected} className="flex flex-col items-center rounded px-1.5 py-0.5 text-[9.5px] text-[#fca5a5] hover:bg-[#2a1a1d]">
                  <span className="text-[13px] leading-tight">⌫</span><span>Erase</span>
                </button>
                <button type="button" onClick={handleExplodeSelected} className="flex flex-col items-center rounded px-1.5 py-0.5 text-[9.5px] hover:bg-[#1e2534]">
                  <span className="text-[13px] leading-tight">💥</span><span>Explode</span>
                </button>
              </div>
              <span className="mt-0.5 text-center text-[8.5px] text-[#7c889e]">Modify</span>
            </div>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-0.5">
                {ribbonBtn('text', 'Text', 'A')}
                {ribbonBtn('dimension', 'Dimension', '⇹')}
              </div>
              <span className="mt-0.5 text-center text-[8.5px] text-[#7c889e]">Annotation</span>
            </div>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-1 py-1">
                <button type="button" onClick={() => setShowManagers(true)} className="rounded border border-[#323c52] bg-[#11161f] px-2 py-0.5 hover:border-[#3b82f6]">Layers</button>
                <select
                  value={doc.activeLayerId}
                  onChange={(e) => updateDoc((d) => ({ ...d, activeLayerId: e.target.value }))}
                  className="rounded border border-[#323c52] bg-[#0c1017] px-1.5 py-0.5 text-white"
                >
                  {doc.layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </div>
              <span className="mt-0.5 text-center text-[8.5px] text-[#7c889e]">Layers</span>
            </div>
            <div className="flex flex-col border-r border-[#2b3446] pr-2">
              <div className="flex items-center gap-1 py-1">
                <button type="button" onClick={() => setBlockTab('Blocks')} className="rounded border border-[#323c52] bg-[#11161f] px-2 py-0.5">Insert</button>
                <button type="button" onClick={() => setTool('measure_dist')} className="rounded border border-[#323c52] bg-[#11161f] px-2 py-0.5">Measure</button>
              </div>
              <span className="mt-0.5 text-center text-[8.5px] text-[#7c889e]">Block / Utils</span>
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-1 py-1">
                <button type="button" onClick={handleZoomExtents} className="rounded border border-[#323c52] bg-[#11161f] px-2 py-0.5">Fit</button>
                <select
                  value={doc.visualStyle}
                  onChange={(e) => updateDoc((d) => ({ ...d, visualStyle: e.target.value as CadDocument['visualStyle'] }))}
                  className="rounded border border-[#3b82f6]/40 bg-[#16253b] px-1.5 py-0.5 text-[#bfdbfe]"
                >
                  {VISUAL_STYLES.map((vs) => <option key={vs} value={vs}>{vs}</option>)}
                </select>
              </div>
              <span className="mt-0.5 text-center text-[8.5px] text-[#7c889e]">View</span>
            </div>
          </>
        )}

        {ribbonTab !== 'Home' && (
          <div className="flex items-center gap-2 py-1">
            <button type="button" onClick={() => applyAiPrompt('2BHK 9x6m')} className="rounded bg-[#2563eb] px-3 py-1 font-semibold text-white">AI 9×6m Plan</button>
            <button type="button" onClick={() => applyAiPrompt('3BHK 15x11m')} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1">AI 3BHK 15×11m</button>
            <button type="button" onClick={() => void handleExportDxf()} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1">Export DXF R2000</button>
            <button type="button" onClick={() => void handleExecutePlot()} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1">Plot PDF</button>
            {onOpenExternalTab && (
              <>
                <button type="button" onClick={() => onOpenExternalTab('design')} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1 hover:border-[#3b82f6]">3D Mech</button>
                <button type="button" onClick={() => onOpenExternalTab('perf')} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1 hover:border-[#3b82f6]">Perf</button>
                <button type="button" onClick={() => onOpenExternalTab('collab')} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1 hover:border-[#3b82f6]">Collab</button>
                <button type="button" onClick={() => onOpenExternalTab('interop')} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1 hover:border-[#3b82f6]">Interop</button>
                <button type="button" onClick={() => onOpenExternalTab('verify')} className="rounded border border-[#323c52] bg-[#11161f] px-2.5 py-1 hover:border-[#3b82f6]">Verify</button>
              </>
            )}
            {nativeCaps && (
              <span className="ml-1 text-[10px] text-[#86efac]">
                Rust:{nativeCaps.rustParser ? 'OK' : 'N/A'} · C++:{nativeCaps.cppSidecar ? 'OK' : 'N/A'}
              </span>
            )}
          </div>
        )}
      </div>

      {/* 4. Middle Row: LEFT Blocks | CENTER Viewport | RIGHT Properties */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT: Blocks Panel (3x3 grid matching screenshot) */}
        <aside className="hidden w-[212px] shrink-0 flex-col border-r border-[#273041] bg-[#131823] md:flex">
          <div className="flex items-center justify-between border-b border-[#242c3c] px-2.5 py-1.5 text-xs font-semibold text-[#e6ecf5]">
            <span>Blocks</span>
            <button type="button" onClick={() => setBlockSearch('')} className="text-[#7f8ba3] hover:text-white" title="Clear">×</button>
          </div>
          <div className="p-2">
            <input
              type="text"
              value={blockSearch}
              onChange={(e) => setBlockSearch(e.target.value)}
              placeholder="Search blocks…"
              className="w-full rounded border border-[#2e374b] bg-[#0c1017] px-2 py-1 text-[11px] text-white outline-none focus:border-[#3b82f6]"
            />
          </div>
          <div className="grid flex-1 grid-cols-3 content-start gap-1.5 overflow-y-auto px-2 pb-2">
            {shownBlocks.map((b) => {
              const active = activeBlock === b.name
              return (
                <button
                  key={b.name}
                  type="button"
                  onClick={() => {
                    setActiveBlock(b.name)
                    setTool('block_place')
                    pushLog(`INSERT "${b.name}": click on canvas to place.`)
                  }}
                  title={`Insert ${b.name} (${b.w}×${b.h}m)`}
                  className={`flex flex-col items-center justify-center rounded border py-2 transition ${
                    active ? 'border-[#3b82f6] bg-[#1e3a5f]/50 text-white' : 'border-[#252e40] bg-[#0e131c] text-[#cbd5e1] hover:border-[#3b82f6]/60'
                  }`}
                >
                  <svg viewBox="-1.35 -1.35 2.7 2.7" className="h-9 w-9">
                    <g transform="scale(1, -1)">
                      {b.shapes.map((s, idx) =>
                        s.kind === 'rect' ? (
                          <rect key={idx} x={s.x} y={s.y} width={s.w} height={s.h} fill="none" stroke="#dbeafe" strokeWidth={0.09} />
                        ) : s.kind === 'circle' ? (
                          <circle key={idx} cx={s.cx} cy={s.cy} r={s.r} fill="none" stroke="#dbeafe" strokeWidth={0.09} />
                        ) : s.kind === 'line' ? (
                          <line key={idx} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="#dbeafe" strokeWidth={0.09} />
                        ) : (
                          <path key={idx} d={blockArcPath(s.cx, s.cy, s.r, s.startDeg, s.endDeg)} fill="none" stroke="#dbeafe" strokeWidth={0.09} />
                        ),
                      )}
                    </g>
                  </svg>
                  <span className="mt-1 text-[9.5px]">{b.name}</span>
                </button>
              )
            })}
          </div>
          <div className="grid grid-cols-3 border-t border-[#242c3c] bg-[#0e131c] text-[10px]">
            {(['Blocks', 'Details', 'Libraries'] as const).map((bt) => (
              <button
                key={bt}
                type="button"
                onClick={() => setBlockTab(bt)}
                className={`py-1.5 ${blockTab === bt ? 'border-b-2 border-[#3b82f6] bg-[#162033] font-semibold text-white' : 'text-[#8e9ab0] hover:text-white'}`}
              >
                {bt}
              </button>
            ))}
          </div>
        </aside>

        {/* CENTER: Viewport + Model/Layout + Command + Status */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Doc Tabs */}
          <div className="flex h-7 shrink-0 items-center gap-1 border-b border-[#242b3a] bg-[#0d1118] px-2 text-[11px]">
            {docs.map((d) => (
              <div
                key={d.id}
                onClick={() => { setActiveDocId(d.id); setSelectedIds(new Set()); setDraftPoints([]) }}
                className={`flex cursor-pointer items-center gap-1.5 rounded-t border px-2.5 py-0.5 ${
                  d.id === doc.id ? 'border-[#2f394e] border-b-0 bg-[#151b26] font-medium text-white' : 'border-transparent text-[#8e9ab0]'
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
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            <button type="button" onClick={handleNewDoc} className="rounded px-2 text-[#9aa6ba] hover:bg-[#1a2232] hover:text-white">+</button>
          </div>

          {/* Canvas */}
          <div className="relative min-h-0 flex-1 overflow-hidden bg-[#090d14]">
            <div className="pointer-events-none absolute top-2 left-2.5 z-10 text-[10.5px] text-[#93c5fd]">
              [-][{doc.visualStyle === '2D Wireframe' ? 'Top' : '3D Iso'}][{doc.visualStyle}]
              {tool !== 'select' && <span className="ml-2 text-white">· {activeBlock ? `INSERT ${activeBlock}` : tool.toUpperCase()}</span>}
            </div>

            {/* Full N/E/S/W/TOP Compass ViewCube */}
            <div className="absolute top-2.5 right-3 z-10 flex flex-col items-center gap-1 text-[9.5px] text-[#cbd5e1]">
              <div className="relative grid h-[88px] w-[88px] place-items-center">
                <span className="absolute top-0 text-[9px] font-semibold">N</span>
                <span className="absolute bottom-0 text-[9px] font-semibold">S</span>
                <span className="absolute left-0.5 text-[9px] font-semibold">W</span>
                <span className="absolute right-0.5 text-[9px] font-semibold">E</span>
                <button
                  type="button"
                  onClick={() => updateDoc((d) => ({ ...d, visualStyle: d.visualStyle === '2D Wireframe' ? 'Shaded with Edges' : '2D Wireframe' }))}
                  title="Toggle 2D TOP / 3D ISO"
                  className="grid h-12 w-12 place-items-center rounded border border-[#4f5d78] bg-[#1e2636]/95 font-semibold shadow-lg hover:border-[#3b82f6] hover:text-white"
                >
                  {doc.visualStyle === '2D Wireframe' ? 'TOP' : 'ISO'}
                </button>
              </div>
              <span className="rounded border border-[#334155] bg-[#121722] px-2 py-0.5 text-[8.5px]">WCS ▾</span>
            </div>

            {doc.visualStyle !== '2D Wireframe' && doc.layout === 'Model' ? (
              <CadViewport3D doc={doc} selectedIds={selectedIds} onSelect={(id) => setSelectedIds(id ? new Set([id]) : new Set())} />
            ) : (
              <svg
                ref={svgRef}
                viewBox={`${vb.x} ${-vb.y - vb.h} ${vb.w} ${vb.h}`}
                onPointerMove={handleCanvasPointerMove}
                onPointerDown={handleCanvasPointerDown}
                onPointerUp={() => { panDragRef.current = null; gripDragRef.current = null }}
                onPointerLeave={() => { panDragRef.current = null; gripDragRef.current = null }}
                onDoubleClick={(e) => {
                  if (['polyline', 'spline', 'hatch', 'gradient', 'region', 'wipeout', 'measure_area'].includes(tool)) return finishMultiPoint()
                  const pt = screenToWorld(e.clientX, e.clientY)
                  const hit = [...doc.entities].reverse().find((ent) => hitTestEntity(ent, pt, 10 / cam.scale))
                  if (hit) {
                    setSelectedIds(new Set([hit.id]))
                    setInlineEdit({ id: hit.id, text: hit.type === 'text' ? hit.text ?? '' : hit.label ?? '', x: e.clientX, y: e.clientY })
                  }
                }}
                onWheel={(e) => {
                  e.preventDefault()
                  setCam((c) => ({ ...c, scale: Math.max(8, Math.min(220, c.scale * (e.deltaY < 0 ? 1.14 : 0.88))) }))
                }}
                className={`h-full w-full ${tool === 'pan' ? 'cursor-grab' : 'cursor-crosshair'}`}
              >
                <defs>
                  <pattern id="pro-hatch-grid" width="0.4" height="0.4" patternUnits="userSpaceOnUse">
                    <path d="M 0.4 0 L 0 0 0 0.4" fill="none" stroke="#475569" strokeWidth="0.02" />
                  </pattern>
                  <linearGradient id="pro-grad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="#1e3a8a" stopOpacity="0.1" />
                  </linearGradient>
                </defs>
                <g transform="scale(1, -1)">
                  {settings.grid && (
                    <g opacity={0.55}>
                      {Array.from({ length: Math.ceil(vb.w) + 2 }, (_, i) => Math.floor(vb.x) + i).map((gx) => (
                        <line key={`gx_${gx}`} x1={gx} y1={vb.y - 1} x2={gx} y2={vb.y + vb.h + 1} stroke={gx % 5 === 0 ? '#273144' : '#161e2b'} strokeWidth={gx % 5 === 0 ? 0.026 : 0.015} />
                      ))}
                      {Array.from({ length: Math.ceil(vb.h) + 2 }, (_, i) => Math.floor(vb.y) + i).map((gy) => (
                        <line key={`gy_${gy}`} x1={vb.x - 1} y1={gy} x2={vb.x + vb.w + 1} y2={gy} stroke={gy % 5 === 0 ? '#273144' : '#161e2b'} strokeWidth={gy % 5 === 0 ? 0.026 : 0.015} />
                      ))}
                    </g>
                  )}

                  {doc.layout !== 'Model' && (
                    <g>
                      <rect x={-1.1} y={-1.2} width={11.2} height={8.4} fill="none" stroke="#f8fafc" strokeWidth={0.06} />
                      <rect x={-0.85} y={-0.95} width={10.7} height={7.9} fill="none" stroke="#94a3b8" strokeWidth={0.02} />
                      <text x={7.0} y={0.62} transform="scale(1, -1)" fill="#f8fafc" fontSize={0.22}>
                        {doc.name} · {doc.layout} · {annoScale}
                      </text>
                    </g>
                  )}

                  {doc.entities.filter((e) => visibleLayerIds.has(e.layerId)).map((e) => {
                    const isSel = selectedIds.has(e.id)
                    const c = isSel ? '#38bdf8' : resolveColor(e, doc.layers)
                    const dash = resolveLinetype(e, doc.layers)
                    const sw = isSel ? 0.055 : Math.max(0.024, (settings.lwDisplay ? resolveLineweight(e, doc.layers) : 0.2) * 0.09)
                    const op = 1 - (e.transparency ?? 0) / 100

                    if (e.type === 'line') return <line key={e.id} x1={e.x} y1={e.y} x2={e.x2} y2={e.y2} stroke={c} strokeWidth={sw} strokeDasharray={dash} opacity={op} />
                    if (e.type === 'rect') return <rect key={e.id} x={e.x} y={e.y} width={e.w} height={e.h} rx={e.cornerRadius ?? 0} ry={e.cornerRadius ?? 0} fill={e.layerId === 'walls' && e.color !== '#ef4444' ? 'rgba(226,232,240,0.08)' : e.color === '#ef4444' ? 'rgba(239,68,68,0.45)' : 'none'} stroke={c} strokeWidth={sw} strokeDasharray={dash} opacity={op} />
                    if (e.type === 'circle') return <circle key={e.id} cx={e.x} cy={e.y} r={e.r} fill="none" stroke={c} strokeWidth={sw} strokeDasharray={dash} opacity={op} />
                    if (e.type === 'ellipse') return <ellipse key={e.id} cx={e.x} cy={e.y} rx={e.rx} ry={e.ry} fill="none" stroke={c} strokeWidth={sw} opacity={op} />
                    if (e.type === 'arc') {
                      const r = e.r ?? 1, sa = e.startAngle ?? 0, ea = e.endAngle ?? Math.PI / 2
                      return <path key={e.id} d={`M ${(e.x ?? 0) + r * Math.cos(sa)} ${(e.y ?? 0) + r * Math.sin(sa)} A ${r} ${r} 0 0 1 ${(e.x ?? 0) + r * Math.cos(ea)} ${(e.y ?? 0) + r * Math.sin(ea)}`} fill="none" stroke={c} strokeWidth={sw} opacity={op} />
                    }
                    if ((e.type === 'polyline' || e.type === 'polygon' || e.type === 'spline') && e.points?.length) {
                      const dStr = e.points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + (e.closed ? ' Z' : '')
                      return <path key={e.id} d={dStr} fill="none" stroke={c} strokeWidth={sw} strokeDasharray={dash} opacity={op} />
                    }
                    if ((e.type === 'hatch' || e.type === 'gradient' || e.type === 'region' || e.type === 'wipeout') && e.points?.length) {
                      const dStr = e.points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + ' Z'
                      const fill = e.type === 'gradient' ? 'url(#pro-grad)' : e.type === 'wipeout' ? '#090d14' : e.type === 'region' ? 'rgba(56,189,248,0.12)' : 'url(#pro-hatch-grid)'
                      return <path key={e.id} d={dStr} fill={fill} stroke={c} strokeWidth={0.025} opacity={0.85} />
                    }
                    if (e.type === 'point') return <circle key={e.id} cx={e.x} cy={e.y} r={0.055} fill={c} />
                    if (e.type === 'text') return <text key={e.id} x={e.x} y={-(e.y ?? 0)} transform="scale(1, -1)" fill={c} fontSize={e.fontSize ?? 0.28} fontFamily="Inter, Arial, sans-serif">{e.text}</text>
                    if (e.type === 'dimension') {
                      const x1 = e.x ?? 0, y1 = e.y ?? 0, x2 = e.x2 ?? x1, y2 = e.y2 ?? y1
                      const len = Math.hypot(x2 - x1, y2 - y1) || 1
                      const nx = -(y2 - y1) / len, ny = (x2 - x1) / len
                      const off = e.dimOffset ?? 0.65
                      const ax = x1 + nx * off, ay = y1 + ny * off, bx = x2 + nx * off, by = y2 + ny * off
                      const mx = (ax + bx) / 2, my = (ay + by) / 2
                      const dc = isSel ? '#38bdf8' : dimStyle.color
                      return (
                        <g key={e.id}>
                          <line x1={x1} y1={y1} x2={ax} y2={ay} stroke={dc} strokeWidth={0.015} opacity={0.75} />
                          <line x1={x2} y1={y2} x2={bx} y2={by} stroke={dc} strokeWidth={0.015} opacity={0.75} />
                          <line x1={ax} y1={ay} x2={bx} y2={by} stroke={dc} strokeWidth={0.022} />
                          <circle cx={ax} cy={ay} r={0.055} fill={dc} />
                          <circle cx={bx} cy={by} r={0.055} fill={dc} />
                          <text x={mx} y={-(my + 0.14)} transform="scale(1, -1)" textAnchor="middle" fill={dc} fontSize={dimStyle.textHeight} fontWeight="500">
                            {len.toFixed(dimStyle.precision)}{dimStyle.unitSuffix}
                          </text>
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
                            s.kind === 'rect' ? <rect key={idx} x={s.x} y={s.y} width={s.w} height={s.h} fill={s.fill ?? 'none'} stroke={c} strokeWidth={0.026 / sc} />
                              : s.kind === 'circle' ? <circle key={idx} cx={s.cx} cy={s.cy} r={s.r} fill={s.fill ?? 'none'} stroke={c} strokeWidth={0.026 / sc} />
                                : s.kind === 'line' ? <line key={idx} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={c} strokeWidth={0.024 / sc} strokeDasharray={s.dashed ? '0.07 0.05' : undefined} />
                                  : <path key={idx} d={blockArcPath(s.cx, s.cy, s.r, s.startDeg, s.endDeg)} fill="none" stroke={c} strokeWidth={0.024 / sc} />,
                          )}
                        </g>
                      )
                    }
                    return null
                  })}

                  {/* Real draggable Stretch Grip Handles on selected entity */}
                  {selectedEntity && (
                    <g>
                      {selectedEntity.type === 'line' && (
                        <>
                          <rect x={(selectedEntity.x ?? 0) - 0.1} y={(selectedEntity.y ?? 0) - 0.1} width={0.2} height={0.2} fill="#38bdf8" stroke="#fff" strokeWidth={0.02} className="cursor-move" onPointerDown={(ev) => { ev.stopPropagation(); gripDragRef.current = { entityId: selectedEntity.id, grip: 'p1' } }} />
                          <rect x={(selectedEntity.x2 ?? 0) - 0.1} y={(selectedEntity.y2 ?? 0) - 0.1} width={0.2} height={0.2} fill="#38bdf8" stroke="#fff" strokeWidth={0.02} className="cursor-move" onPointerDown={(ev) => { ev.stopPropagation(); gripDragRef.current = { entityId: selectedEntity.id, grip: 'p2' } }} />
                        </>
                      )}
                      {selectedEntity.type === 'rect' && (
                        <rect x={(selectedEntity.x ?? 0) + (selectedEntity.w ?? 0) - 0.1} y={(selectedEntity.y ?? 0) + (selectedEntity.h ?? 0) - 0.1} width={0.2} height={0.2} fill="#38bdf8" stroke="#fff" strokeWidth={0.02} className="cursor-nwse-resize" onPointerDown={(ev) => { ev.stopPropagation(); gripDragRef.current = { entityId: selectedEntity.id, grip: 'br' } }} />
                      )}
                      {selectedEntity.type === 'circle' && (
                        <rect x={(selectedEntity.x ?? 0) + (selectedEntity.r ?? 0.5) - 0.1} y={(selectedEntity.y ?? 0) - 0.1} width={0.2} height={0.2} fill="#38bdf8" stroke="#fff" strokeWidth={0.02} className="cursor-ew-resize" onPointerDown={(ev) => { ev.stopPropagation(); gripDragRef.current = { entityId: selectedEntity.id, grip: 'r' } }} />
                      )}
                    </g>
                  )}

                  {/* Rubber-band preview */}
                  {draftPoints.length > 0 && (
                    <g opacity={0.85}>
                      {['line', 'dimension', 'measure_dist', 'move', 'copy', 'stretch', 'rotate', 'mirror', 'scale'].includes(tool) && (
                        <line x1={draftPoints[0].x} y1={draftPoints[0].y} x2={cursorWorld.x} y2={cursorWorld.y} stroke="#38bdf8" strokeWidth={0.03} strokeDasharray="0.14 0.09" />
                      )}
                      {tool === 'rect' && (
                        <rect x={Math.min(draftPoints[0].x, cursorWorld.x)} y={Math.min(draftPoints[0].y, cursorWorld.y)} width={Math.abs(cursorWorld.x - draftPoints[0].x)} height={Math.abs(cursorWorld.y - draftPoints[0].y)} fill="rgba(56,189,248,0.08)" stroke="#38bdf8" strokeWidth={0.03} />
                      )}
                      {(tool === 'circle' || tool === 'polygon' || tool === 'arc') && (
                        <circle cx={draftPoints[0].x} cy={draftPoints[0].y} r={Math.max(0.05, dist(draftPoints[0], cursorWorld))} fill="none" stroke="#38bdf8" strokeWidth={0.03} strokeDasharray="0.12 0.08" />
                      )}
                      {['polyline', 'spline', 'hatch', 'gradient', 'region', 'wipeout', 'measure_area'].includes(tool) && (
                        <path d={[...draftPoints, cursorWorld].map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')} fill="none" stroke="#38bdf8" strokeWidth={0.03} />
                      )}
                    </g>
                  )}

                  {snap && (
                    <g>
                      {snap.kind === 'endpoint' && <rect x={snap.point.x - 0.12} y={snap.point.y - 0.12} width={0.24} height={0.24} fill="none" stroke="#4ade80" strokeWidth={0.03} />}
                      {snap.kind === 'midpoint' && <polygon points={`${snap.point.x},${snap.point.y + 0.14} ${snap.point.x - 0.12},${snap.point.y - 0.1} ${snap.point.x + 0.12},${snap.point.y - 0.1}`} fill="none" stroke="#4ade80" strokeWidth={0.03} />}
                      {(snap.kind === 'center' || snap.kind === 'quadrant') && <circle cx={snap.point.x} cy={snap.point.y} r={0.12} fill="none" stroke="#4ade80" strokeWidth={0.03} />}
                    </g>
                  )}

                  {/* UCS X/Y Icon */}
                  <g transform={`translate(${vb.x + 0.55}, ${vb.y + 0.55})`}>
                    <line x1={0} y1={0} x2={0.85} y2={0} stroke="#e2e8f0" strokeWidth={0.03} />
                    <line x1={0} y1={0} x2={0} y2={0.85} stroke="#e2e8f0" strokeWidth={0.03} />
                    <text x={0.98} y={0.08} transform="scale(1, -1)" fill="#e2e8f0" fontSize={0.24}>X</text>
                    <text x={-0.06} y={-0.98} transform="scale(1, -1)" fill="#e2e8f0" fontSize={0.24}>Y</text>
                  </g>
                </g>
              </svg>
            )}

            {/* Inline double-click quick edit */}
            {inlineEdit && (
              <div className="fixed z-40 w-60 rounded border border-[#3b82f6] bg-[#141923]/95 p-2 text-xs shadow-2xl" style={{ left: Math.min(inlineEdit.x, window.innerWidth - 260), top: Math.min(inlineEdit.y, window.innerHeight - 100) }}>
                <form onSubmit={(ev) => {
                  ev.preventDefault()
                  commitEntities(doc.entities.map((e) => e.id === inlineEdit.id ? (e.type === 'text' ? { ...e, text: inlineEdit.text, label: inlineEdit.text } : { ...e, label: inlineEdit.text }) : e), `Renamed → "${inlineEdit.text}"`)
                  setInlineEdit(null)
                }} className="flex gap-1">
                  <input autoFocus value={inlineEdit.text} onChange={(ev) => setInlineEdit({ ...inlineEdit, text: ev.target.value })} className="flex-1 rounded border border-[#323c52] bg-[#0b0e14] px-2 py-1 text-white outline-none" />
                  <button type="submit" className="rounded bg-[#2563eb] px-2 text-white">OK</button>
                </form>
              </div>
            )}

            {/* AI Agent Drawer */}
            {showAgent && (
              <div className="absolute top-2 right-24 z-30 flex w-72 flex-col gap-2 rounded-lg border border-[#32405a] bg-[#131823]/95 p-3 text-xs shadow-2xl backdrop-blur-md">
                <div className="flex items-center justify-between font-semibold text-white">
                  <span>Cad-Lab AI Agent (Niss54)</span>
                  <button type="button" onClick={() => setShowAgent(false)}>×</button>
                </div>
                <form onSubmit={(ev) => { ev.preventDefault(); if (agentPrompt.trim()) { applyAiPrompt(agentPrompt); setAgentPrompt('') } }} className="flex gap-1">
                  <input value={agentPrompt} onChange={(ev) => setAgentPrompt(ev.target.value)} placeholder="3BHK 15x11m" className="flex-1 rounded border border-[#323c52] bg-[#0b0e14] px-2 py-1 text-white outline-none focus:border-[#3b82f6]" />
                  <button type="submit" className="rounded bg-[#2563eb] px-2.5 text-white">Run</button>
                </form>
                <div className="flex flex-wrap gap-1">
                  {['2BHK 9x6m', '3BHK 15x11m', '4BHK 18x12m'].map((p) => (
                    <button key={p} type="button" onClick={() => applyAiPrompt(p)} className="rounded border border-[#2f394e] bg-[#19202e] px-2 py-0.5 text-[10px] hover:border-[#3b82f6]">{p}</button>
                  ))}
                </div>
              </div>
            )}

            {/* Plot Preview Overlay */}
            {showPlotPreview && (
              <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-6" onClick={() => setShowPlotPreview(false)}>
                <div className="flex h-[80vh] w-[min(92vw,760px)] flex-col rounded border border-[#3b475f] bg-white p-4 text-[#0f172a] shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                    <span>Plot Preview — {doc.name} ({plot.paperSize} · {plot.plotStyle})</span>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => { setShowPlotPreview(false); void handleExecutePlot() }} className="rounded bg-[#2563eb] px-3 py-1 text-white">Print / Export</button>
                      <button type="button" onClick={() => setShowPlotPreview(false)} className="rounded border border-[#cbd5e1] px-2.5 py-1">Close</button>
                    </div>
                  </div>
                  <div className="min-h-0 flex-1 border border-[#cbd5e1]" dangerouslySetInnerHTML={{ __html: exportDocToSvg(doc, plot.plotStyle === 'monochrome.ctb') }} />
                </div>
              </div>
            )}
          </div>

          {/* Model / Layout1 / Layout2 Strip */}
          <div className="flex h-6 shrink-0 items-center justify-between border-t border-[#242c3c] bg-[#0c1017] px-2 text-[10.5px]">
            <div className="flex items-center gap-1">
              {(['Model', 'Layout1', 'Layout2'] as const).map((lt) => (
                <button key={lt} type="button" onClick={() => updateDoc((d) => ({ ...d, layout: lt }))} className={`rounded px-2 py-0.5 ${doc.layout === lt ? 'bg-[#1e2636] font-semibold text-white' : 'text-[#8892a6] hover:text-white'}`}>
                  {lt}
                </button>
              ))}
              <button type="button" onClick={handleNewDoc} className="px-1.5 text-[#8892a6] hover:text-white">+</button>
            </div>
            <div className="text-[10px] text-[#7c889e]">{doc.entities.length} entities · Drag blue grips to Stretch</div>
          </div>

          {/* Optional Command Line */}
          {showCmdLine && (
            <div className="shrink-0 border-t border-[#222938] bg-[#10141d] px-2 py-0.5 font-mono text-[10.5px]">
              <div className="truncate text-[9.5px] text-[#7f8ba3]">{cmdLog[cmdLog.length - 1]}</div>
              <form onSubmit={handleCommandSubmit} className="flex items-center gap-1.5">
                <span className="font-semibold text-[#93c5fd]">Command:</span>
                <input value={cmdInput} onChange={(e) => setCmdInput(e.target.value)} placeholder="L, PL, C, REC, TR, F, S, M, CO, U, ZE, AI 3BHK 15x11m" className="min-w-0 flex-1 bg-transparent text-white outline-none placeholder-[#566176]" />
              </form>
            </div>
          )}

          {/* Drafting Status Bar */}
          <div className="flex h-6 shrink-0 items-center justify-between border-t border-[#222938] bg-[#0a0e14] px-2.5 text-[10px]">
            <span className="num text-[#cbd5e1]">{cursorWorld.x.toFixed(3)}, {cursorWorld.y.toFixed(3)}, 0.000</span>
            <div className="flex items-center gap-1">
              {([['grid', 'GRID'], ['snap', 'SNAP'], ['ortho', 'ORTHO'], ['polar', 'POLAR'], ['osnap', 'OSNAP'], ['lwDisplay', 'LW']] as [keyof DraftingSettings, string][]).map(([k, lbl]) => (
                <button key={k} type="button" onClick={() => setSettings((s) => ({ ...s, [k]: !s[k] }))} className={`rounded px-1.5 py-0 text-[9.5px] ${settings[k] ? 'bg-[#1e3a5f] text-[#93c5fd]' : 'text-[#64748b] hover:text-white'}`}>
                  {lbl}
                </button>
              ))}
              <select value={annoScale} onChange={(e) => setAnnoScale(e.target.value)} className="rounded border border-[#2a3346] bg-[#131823] px-1 text-[9.5px] text-white">
                {['1:10', '1:25', '1:50', '1:100', '1:200'].map((sc) => <option key={sc}>{sc}</option>)}
              </select>
              <button type="button" onClick={() => setShowCmdLine((v) => !v)} className="rounded px-1.5 text-[9.5px] text-[#93c5fd] hover:bg-[#1a2232]">CMD</button>
              <button type="button" onClick={() => setShowManagers((v) => !v)} className="rounded px-1.5 text-[9.5px] text-[#93c5fd] hover:bg-[#1a2232]">DOCK</button>
            </div>
          </div>
        </div>

        {/* RIGHT: Full-Height Properties Palette matching screenshot */}
        <aside className="hidden w-[224px] shrink-0 flex-col border-l border-[#273041] bg-[#131823] text-[10.5px] lg:flex">
          <div className="border-b border-[#242c3c] px-2.5 py-1.5 text-xs font-semibold text-[#e6ecf5]">Properties</div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            <div className="mb-2 rounded border border-[#2f394e] bg-[#0c1017] px-2 py-1 font-medium text-[#93c5fd]">
              {selectedEntity ? `${selectedEntity.type.toUpperCase()} (${selectedEntity.label ?? selectedEntity.id.slice(0, 6)})` : selectedIds.size > 1 ? `${selectedIds.size} selected` : 'No selection'}
            </div>

            <div className="mb-1 text-[10px] font-semibold text-[#e2e8f0]">▾ General</div>
            <div className="space-y-1 border-b border-[#232b3a] pb-2 text-[#b9c4d6]">
              <label className="flex items-center justify-between">
                <span>Color</span>
                {selectedEntity ? (
                  <input type="color" value={selectedEntity.color === 'ByLayer' ? resolveColor(selectedEntity, doc.layers) : selectedEntity.color} onChange={(e) => patchSelected({ color: e.target.value })} className="h-4 w-10 bg-transparent" />
                ) : <span>ByLayer</span>}
              </label>
              <label className="flex items-center justify-between">
                <span>Layer</span>
                {selectedEntity ? (
                  <select value={selectedEntity.layerId} onChange={(e) => patchSelected({ layerId: e.target.value })} className="w-24 rounded border border-[#313b52] bg-[#0c1017] px-1 text-white">
                    {doc.layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                ) : <span>{doc.layers.find((l) => l.id === doc.activeLayerId)?.name ?? '0'}</span>}
              </label>
              <label className="flex items-center justify-between">
                <span>Linetype</span>
                {selectedEntity ? (
                  <select value={selectedEntity.linetype} onChange={(e) => patchSelected({ linetype: e.target.value as Linetype })} className="w-24 rounded border border-[#313b52] bg-[#0c1017] px-1 text-white">
                    {(['ByLayer', 'Continuous', 'Dashed', 'Center', 'Hidden'] as Linetype[]).map((lt) => <option key={lt}>{lt}</option>)}
                  </select>
                ) : <span>ByLayer</span>}
              </label>
              <div className="flex justify-between"><span>Linetype scale</span><span className="num">1.0000</span></div>
              <div className="flex justify-between"><span>Lineweight</span><span>ByLayer</span></div>
              <label className="flex items-center justify-between">
                <span>Transparency</span>
                {selectedEntity ? (
                  <input type="number" min="0" max="90" value={selectedEntity.transparency} onChange={(e) => patchSelected({ transparency: Number(e.target.value) || 0 })} className="w-14 rounded border border-[#313b52] bg-[#0c1017] px-1 text-right text-white" />
                ) : <span>0%</span>}
              </label>
              <label className="flex items-center justify-between">
                <span>Thickness (3D)</span>
                {selectedEntity ? (
                  <input type="number" step="0.1" value={selectedEntity.thickness} onChange={(e) => patchSelected({ thickness: Math.max(0, Number(e.target.value) || 0) })} className="w-14 rounded border border-[#313b52] bg-[#0c1017] px-1 text-right text-white" />
                ) : <span className="num">0.0000</span>}
              </label>
            </div>

            {selectedEntity && (
              <>
                <div className="my-1.5 text-[10px] font-semibold text-[#e2e8f0]">▾ Geometry</div>
                <div className="space-y-1 border-b border-[#232b3a] pb-2 text-[#b9c4d6]">
                  {selectedEntity.type === 'rect' && (
                    <>
                      <label className="flex justify-between">Width <input type="number" step="0.1" value={Number((selectedEntity.w ?? 0).toFixed(2))} onChange={(e) => patchSelected({ w: Number(e.target.value) || 0.1 })} className="w-16 rounded border border-[#313b52] bg-[#0c1017] px-1 text-right text-white" /></label>
                      <label className="flex justify-between">Height <input type="number" step="0.1" value={Number((selectedEntity.h ?? 0).toFixed(2))} onChange={(e) => patchSelected({ h: Number(e.target.value) || 0.1 })} className="w-16 rounded border border-[#313b52] bg-[#0c1017] px-1 text-right text-white" /></label>
                      <label className="flex justify-between">Fillet R <input type="number" step="0.05" min="0" value={Number((selectedEntity.cornerRadius ?? 0).toFixed(2))} onChange={(e) => patchSelected({ cornerRadius: Math.max(0, Number(e.target.value) || 0) })} className="w-16 rounded border border-[#313b52] bg-[#0c1017] px-1 text-right text-white" /></label>
                    </>
                  )}
                  {selectedEntity.type === 'circle' && (
                    <label className="flex justify-between">Radius <input type="number" step="0.1" value={Number((selectedEntity.r ?? 0.5).toFixed(2))} onChange={(e) => patchSelected({ r: Math.max(0.05, Number(e.target.value) || 0.5) })} className="w-16 rounded border border-[#313b52] bg-[#0c1017] px-1 text-right text-white" /></label>
                  )}
                  {selectedEntity.type === 'text' && (
                    <input value={selectedEntity.text ?? ''} onChange={(e) => patchSelected({ text: e.target.value, label: e.target.value })} className="w-full rounded border border-[#313b52] bg-[#0c1017] px-1.5 py-0.5 text-white" />
                  )}
                  <div className="flex justify-between"><span>Length</span><span className="num">{entityLength(selectedEntity).toFixed(2)} m</span></div>
                  <div className="flex justify-between"><span>Area</span><span className="num">{entityArea(selectedEntity).toFixed(2)} m²</span></div>
                  <div className="flex justify-between"><span>Min XY</span><span className="num">{entityBBox(selectedEntity).minX.toFixed(1)}, {entityBBox(selectedEntity).minY.toFixed(1)}</span></div>
                </div>
              </>
            )}

            <div className="mt-2 mb-1 text-[10px] font-semibold text-[#e2e8f0]">▾ View</div>
            <div className="space-y-1 text-[#b9c4d6]">
              <div className="flex justify-between"><span>Center X</span><span className="num">{cam.cx.toFixed(3)}</span></div>
              <div className="flex justify-between"><span>Center Y</span><span className="num">{cam.cy.toFixed(3)}</span></div>
              <div className="flex justify-between"><span>Center Z</span><span className="num">0.000</span></div>
              <div className="flex justify-between"><span>Height</span><span className="num">{vb.h.toFixed(3)}</span></div>
              <div className="flex justify-between"><span>Width</span><span className="num">{vb.w.toFixed(3)}</span></div>
            </div>
          </div>
        </aside>
      </div>

      {/* 5. Bottom 5-Panel Dock matching screenshot */}
      {showManagers && (
        <BottomManagers
          doc={doc}
          tool={tool}
          onSelectTool={(t) => { setTool(t); setDraftPoints([]); setActiveBlock(null); pushLog(`Tool: ${t.toUpperCase()}`) }}
          onSelectLayer={(id) => updateDoc((d) => ({ ...d, activeLayerId: id }))}
          onPatchLayer={patchLayer}
          onAddLayer={() => {
            const nl: CadLayer = { id: nextId('lay'), name: `Layer${doc.layers.length}`, color: '#fbbf24', visible: true, frozen: false, locked: false, linetype: 'Continuous', lineweight: 0.25 }
            updateDoc((d) => ({ ...d, layers: [...d.layers, nl], activeLayerId: nl.id, dirty: true }))
            pushLog(`Created layer "${nl.name}".`)
          }}
          onDeleteLayer={(id) => {
            if (id === '0') return
            updateDoc((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== id), activeLayerId: '0', dirty: true }))
          }}
          onChangeDimStyle={(id) => { updateDoc((d) => ({ ...d, activeDimStyleId: id })); pushLog(`DimStyle: ${id}`) }}
          onAddDimStyle={(name) => {
            const ns: DimensionStyle = { id: nextId('ds'), name, textHeight: 0.26, arrowSize: 0.18, precision: 2, color: '#86efac', unitSuffix: ` ${doc.units}`, extOffset: 0.12 }
            updateDoc((d) => ({ ...d, dimStyles: [...d.dimStyles, ns], activeDimStyleId: ns.id }))
          }}
          onUpdateDimStyle={(id, patch) => updateDoc((d) => ({ ...d, dimStyles: d.dimStyles.map((s) => (s.id === id ? { ...s, ...patch } : s)) }))}
          plot={plot}
          onPlotChange={setPlot}
          onExecutePlot={() => void handleExecutePlot()}
          onPreviewPlot={() => setShowPlotPreview(true)}
          onQuickAction={(act) => {
            if (act === 'new') handleNewDoc()
            else if (act === 'open') void handleOpenFile()
            else if (act === 'save') void handleSaveFile(false)
            else if (act === 'saveas') void handleSaveFile(true)
            else if (act === 'print') void handleExecutePlot()
            else if (act === 'undo') handleUndo()
            else if (act === 'redo') handleRedo()
            else if (act === 'workspace') setShowAgent((v) => !v)
          }}
          onCloseTray={() => setShowManagers(false)}
        />
      )}
    </div>
  )
}
