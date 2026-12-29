import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { aiEditCadElement, aiGenerateCadEntities, getPreset, isAiReady, loadAiConfig, type AiConfig } from '../ai/aiProviders'
import AiSettingsModal from '../ai/AiSettingsModal'
import { blockArcPath, getBlockDef } from './blocks'
import { DesignCenterDialog, DimensionStyleDialog, HatchGradientDialog, InputPromptDialog, InsertBlockDialog } from './CadDialogs'
import CadViewport3D from './CadViewport3D'
import { COMMAND_ALIASES, COMMAND_HELP, parseCoordInput } from './commands'
import { exportDocToDxf, exportDocToSvg, importDxfText } from './dxfIO'
import { formatSavedTime, loadAutosaveDesktop, loadAutosaveSync, saveAutosave } from './localPersistence'
import {
  applyOrthoPolar,
  auditDrawing,
  build15x10MetricPlan,
  build36x24Plan,
  buildRevCloudPath,
  buildStarterFloorPlan,
  computeAngleDeg,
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
import LeftToolPalettes, { type HatchSwatch } from './LeftToolPalettes'
import RightDockPanels from './RightDockPanels'
import UpdateButton, { type UpdateInfo, type UpdateProgress } from './UpdateButton'
import {
  PAPER_SIZES_MM,
  type CadDocument,
  type CadEntity,
  type CadLayer,
  type CadTool,
  type DraftingSettings,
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
      nativeInfo: () => Promise<{ rustParser: boolean; cppSidecar: boolean; platform: string; version?: string }>
      checkUpdate?: () => Promise<UpdateInfo>
      downloadAndInstallUpdate?: () => Promise<{ ok: boolean; path?: string; verified?: boolean; error?: string }>
      openReleasePage?: (url: string) => Promise<{ ok: boolean }>
      onUpdateProgress?: (cb: (data: UpdateProgress) => void) => () => void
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

  const initialSave = useMemo(() => loadAutosaveSync(), [])
  const [docs, setDocs] = useState<CadDocument[]>(() => initialSave?.docs ?? [createDocument('Drawing1', false)])
  const [activeDocId, setActiveDocId] = useState<string>(() => {
    const list = initialSave?.docs
    if (list?.length && initialSave?.activeDocId && list.some((d) => d.id === initialSave.activeDocId)) return initialSave.activeDocId
    return list?.[0]?.id ?? ''
  })
  const doc = useMemo(() => docs.find((d) => d.id === activeDocId) ?? docs[0], [docs, activeDocId])
  const [savedAt, setSavedAt] = useState<string | null>(() => initialSave?.savedAt ?? null)
  const [aiCfg, setAiCfg] = useState<AiConfig>(() => loadAiConfig())
  const [showAiModal, setShowAiModal] = useState(false)
  const [inlineBusy, setInlineBusy] = useState(false)
  const [inlineErr, setInlineErr] = useState<string | null>(null)
  const docsRef = useRef(docs)
  const activeIdRef = useRef(activeDocId)
  docsRef.current = docs
  activeIdRef.current = activeDocId

  const [ribbonTab, setRibbonTab] = useState<RibbonTab>('Home')
  const [showLeftPalette, setShowLeftPalette] = useState(true)
  const [showPlotModal, setShowPlotModal] = useState(false)
  const [showHatchDlg, setShowHatchDlg] = useState(false)
  const [showDimStyleDlg, setShowDimStyleDlg] = useState(false)
  const [showInsertDlg, setShowInsertDlg] = useState(false)
  const [showDesignCenter, setShowDesignCenter] = useState(false)
  const [vpMode, setVpMode] = useState<'single' | '2v' | '2h'>('single')
  const [matchSource, setMatchSource] = useState<CadEntity | null>(null)
  const [workspaceMode, setWorkspaceMode] = useState<'Drafting & Annotation' | '3D Modeling'>('Drafting & Annotation')
  const [searchQuery, setSearchQuery] = useState('')
  const [annoScale, setAnnoScale] = useState('1:1')

  const [tool, setTool] = useState<CadTool>('select')
  const [activeBlock, setActiveBlock] = useState<string | null>(null)
  const [activeHatch, setActiveHatch] = useState<HatchSwatch>('concrete')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [clipboard, setClipboard] = useState<CadEntity[]>([])
  const [draftPoints, setDraftPoints] = useState<Vec2[]>([])
  const [cursorWorld, setCursorWorld] = useState<Vec2>({ x: 0, y: 0 })
  const [cursorScreen, setCursorScreen] = useState<{ x: number; y: number } | null>(null)
  const [marquee, setMarquee] = useState<{ a: Vec2; b: Vec2 } | null>(null)
  const [lastTool, setLastTool] = useState<CadTool>('line')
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

  const [cam, setCam] = useState<{ cx: number; cy: number; scale: number }>({ cx: 14.2, cy: 10.8, scale: 14.6 })
  const panDragRef = useRef<{ startX: number; startY: number; cx: number; cy: number } | null>(null)
  const gripDragRef = useRef<{ entityId: string; grip: string } | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const logEndRef = useRef<HTMLDivElement | null>(null)

  const [cmdInput, setCmdInput] = useState('')
  const [cmdLog, setCmdLog] = useState<string[]>(() =>
    initialSave
      ? [
          `Restored ${initialSave.docs.length} drawing(s) from local autosave (${formatSavedTime(initialSave.savedAt)}).`,
          'Double-click any element to edit by AI prompt · Configure keys via "AI Key" top-right.',
        ]
      : [
          'Cad-Lab 2026 ready · Blank canvas (Drawing1). Pick Line (L), Rect (REC), Circle (C), or drag box to select.',
          'All designs auto-save locally · Double-click any element to edit by AI prompt · Connect API keys via "AI Key".',
        ],
  )
  const [inlineEdit, setInlineEdit] = useState<{ id: string; text: string; x: number; y: number } | null>(null)
  const [promptModal, setPromptModal] = useState<{
    title: string
    label: string
    defaultValue: string
    confirmText: string
    onConfirm: (val: string) => void
  } | null>(null)
  const [nativeCaps, setNativeCaps] = useState<{ rustParser: boolean; cppSidecar: boolean } | null>(null)

  useEffect(() => {
    window.cadDesktop?.nativeInfo?.().then((c) => setNativeCaps({ rustParser: c.rustParser, cppSidecar: c.cppSidecar })).catch(() => {})
    const raf = requestAnimationFrame(() => {
      const rect = svgRef.current?.getBoundingClientRect()
      if (!rect || rect.width < 100 || rect.height < 100) return
      const b = drawingBBox(docs[0]?.entities ?? [])
      const bw = Math.max(10, b.maxX - b.minX + 5)
      const bh = Math.max(8, b.maxY - b.minY + 5)
      setCam({
        cx: (b.minX + b.maxX) / 2,
        cy: (b.minY + b.maxY) / 2,
        scale: Math.max(4, Math.min(80, Math.min(rect.width / bw, rect.height / bh) * 0.86)),
      })
    })
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ block: 'end' })
  }, [cmdLog])

  const pushLog = useCallback((msg: string) => {
    setCmdLog((prev) => [...prev.slice(-40), msg])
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
      historyPast: [...d.historyPast.slice(-49), d.entities],
      historyFuture: d.historyFuture.slice(1),
    }))
    pushLog('Command: REDO')
  }, [doc.historyFuture, updateDoc, pushLog])

  const handleZoomExtents = useCallback(() => {
    const b = drawingBBox(doc.entities)
    const rect = svgRef.current?.getBoundingClientRect()
    const w = rect?.width ?? 760
    const h = rect?.height ?? 420
    const bw = Math.max(10, b.maxX - b.minX + 5)
    const bh = Math.max(8, b.maxY - b.minY + 5)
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
    setCam({ cx: 15, cy: 10, scale: 18 })
    pushLog(`Created ${nd.name}.`)
  }, [docs.length, pushLog])

  const handleSaveFile = useCallback(
    async (forceSaveAs = false) => {
      const content = JSON.stringify(
        { format: 'cadlab-2026-v4', name: doc.name, units: doc.units, layers: doc.layers, dimStyles: doc.dimStyles, entities: doc.entities },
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
      pushLog(`Downloaded ${doc.name}.cadlab.json`)
    },
    [doc, updateDoc, pushLog],
  )

  const handleExportDxf = useCallback(async () => {
    const dxf = exportDocToDxf(doc)
    if (window.cadDesktop?.saveFile) {
      const res = await window.cadDesktop.saveFile({
        path: null,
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
    pushLog(`Exported ${doc.name}.dxf (AC1015).`)
  }, [doc, pushLog])

  const loadOpenedText = useCallback(
    (name: string, content: string, path: string | null = null) => {
      try {
        if (name.toLowerCase().endsWith('.dxf')) {
          const ents = importDxfText(content, doc.layers)
          const nd = { ...createDocument(name.replace(/\.dxf$/i, ''), false), filePath: path, entities: ents }
          setDocs((p) => [...p, nd])
          setActiveDocId(nd.id)
          pushLog(`Opened DXF "${name}" (${ents.length} entities).`)
          return
        }
        const data = JSON.parse(content) as Partial<CadDocument>
        const nd: CadDocument = { ...createDocument((data.name || name).replace(/\.json$/i, ''), false), filePath: path, units: data.units ?? 'ft', entities: Array.isArray(data.entities) ? data.entities : [], layers: Array.isArray(data.layers) && data.layers.length ? data.layers : doc.layers }
        setDocs((p) => [...p, nd])
        setActiveDocId(nd.id)
        pushLog(`Opened "${name}" (${nd.entities.length} entities).`)
      } catch (err) {
        pushLog(`Open failed: ${err instanceof Error ? err.message : 'invalid file'}`)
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
    if (plot.printer === 'dxf') return handleExportDxf()
    if (plot.printer === 'svg') {
      const svg = exportDocToSvg(doc, plot.plotStyle === 'monochrome.ctb')
      const blob = new Blob([svg], { type: 'image/svg+xml' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${doc.name}.svg`
      a.click()
      URL.revokeObjectURL(a.href)
      pushLog(`Plotted ${doc.name}.svg (${plot.paperSize}).`)
      return
    }
    if (window.cadDesktop?.printToPdf) {
      const res = await window.cadDesktop.printToPdf({ paperSize: plot.paperSize.replace('ISO ', ''), landscape: plot.orientation === 'landscape', defaultName: `${doc.name}.pdf` })
      if (res) pushLog(`Plotted PDF: ${res.path}`)
      return
    }
    window.print()
    pushLog('Opened browser Print / Save as PDF dialog.')
  }, [plot, doc, handleExportDxf, pushLog])

  const handleCopyClipboard = useCallback(() => {
    const items = doc.entities.filter((e) => selectedIds.has(e.id))
    if (!items.length) return pushLog('COPYCLIP: select object(s) first.')
    setClipboard(items)
    pushLog(`Copied ${items.length} object(s) to clipboard.`)
  }, [doc.entities, selectedIds, pushLog])

  const handlePasteClipboard = useCallback(() => {
    if (!clipboard.length) return pushLog('PASTECLIP: clipboard is empty.')
    const pasted = clipboard.map((e) => translateEntity({ ...e, id: nextId() }, 2.0, 2.0))
    commitEntities([...doc.entities, ...pasted], `Pasted ${pasted.length} object(s).`)
    setSelectedIds(new Set(pasted.map((e) => e.id)))
  }, [clipboard, doc.entities, commitEntities, pushLog])

  const handleEraseSelected = useCallback(() => {
    if (!selectedIds.size) return pushLog('ERASE: select object(s) first.')
    const locked = new Set(doc.layers.filter((l) => l.locked).map((l) => l.id))
    const next = doc.entities.filter((e) => !selectedIds.has(e.id) || locked.has(e.layerId))
    const diff = doc.entities.length - next.length
    setSelectedIds(new Set())
    commitEntities(next, `ERASE: removed ${diff} object(s).`)
  }, [selectedIds, doc.entities, doc.layers, commitEntities, pushLog])

  const handleExplodeSelected = useCallback(() => {
    if (!selectedIds.size) return pushLog('EXPLODE: select a polyline, rect, or block first.')
    const next: CadEntity[] = []
    let count = 0
    for (const e of doc.entities) {
      if (selectedIds.has(e.id)) {
        const parts = explodeEntity(e)
        next.push(...parts)
        count += parts.length
      } else next.push(e)
    }
    setSelectedIds(new Set())
    commitEntities(next, `EXPLODE → ${count} segment(s).`)
  }, [selectedIds, doc.entities, commitEntities, pushLog])

  useEffect(() => {
    const syncAi = () => setAiCfg(loadAiConfig())
    window.addEventListener('cadlab-ai-config-changed', syncAi)
    return () => window.removeEventListener('cadlab-ai-config-changed', syncAi)
  }, [])

  // Restore Electron desktop disk autosave if newer than localStorage
  useEffect(() => {
    if (!desktop) return
    let cancelled = false
    void loadAutosaveDesktop().then((disk) => {
      if (cancelled || !disk?.docs?.length) return
      const localTime = savedAt ? Date.parse(savedAt) : 0
      const diskTime = disk.savedAt ? Date.parse(disk.savedAt) : 0
      if (diskTime > localTime) {
        setDocs(disk.docs)
        setActiveDocId(disk.activeDocId)
        setSavedAt(disk.savedAt)
        pushLog(`Restored ${disk.docs.length} drawing(s) from desktop autosave (${formatSavedTime(disk.savedAt)}).`)
      }
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop])

  // Debounced local autosave on every change + immediate flush on tab close / hide
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const ts = saveAutosave(docs, activeDocId)
      setSavedAt(ts)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [docs, activeDocId])

  useEffect(() => {
    const flush = () => {
      saveAutosave(docsRef.current, activeIdRef.current)
    }
    const onVis = () => { if (document.visibilityState === 'hidden') flush() }
    window.addEventListener('beforeunload', flush)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('beforeunload', flush)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])

  const applyAiPrompt = useCallback(
    async (prompt: string) => {
      if (isAiReady(aiCfg)) {
        const preset = getPreset(aiCfg.provider)
        pushLog(`AI (${preset.name} · ${aiCfg.model}) generating: "${prompt}"…`)
        try {
          const { entities, summary } = await aiGenerateCadEntities(aiCfg, prompt, doc.units)
          commitEntities(entities, `AI (${aiCfg.model}): ${summary} (${entities.length} entities).`)
          setTimeout(handleZoomExtents, 40)
          return
        } catch (err) {
          pushLog(`AI generation error: ${err instanceof Error ? err.message : 'failed'}. Falling back to local template.`)
        }
      }
      const txt = prompt.toLowerCase()
      const m = txt.match(/(\d+(?:\.\d+)?)\s*(?:ft|'|m)?\s*[x×by]+\s*(\d+(?:\.\d+)?)/)
      const bhkM = txt.match(/(\d)\s*bhk/)
      const w = m ? Math.max(20, Math.min(90, Number(m[1]))) : 30
      const d = m ? Math.max(16, Math.min(60, Number(m[2]))) : 20
      const bhk = bhkM ? Math.max(1, Math.min(5, Number(bhkM[1]))) : 2
      const generated = buildStarterFloorPlan(w, d, bhk)
      commitEntities(generated, `Local template: ${bhk}BHK plan (${w}'-0" × ${d}'-0", ${generated.length} entities). Add "AI Key" for custom AI generation.`)
      setTimeout(handleZoomExtents, 30)
    },
    [aiCfg, doc.units, commitEntities, handleZoomExtents, pushLog],
  )

  const handleInlineAiSubmit = useCallback(
    async (entityId: string, prompt: string) => {
      const target = doc.entities.find((e) => e.id === entityId)
      const clean = prompt.trim()
      if (!target || !clean) return
      setInlineBusy(true)
      setInlineErr(null)
      try {
        const res = await aiEditCadElement(aiCfg, target, clean, doc.units)
        if (res.delete) {
          commitEntities(doc.entities.filter((e) => e.id !== entityId), `${res.viaAi ? `AI (${aiCfg.model})` : 'Local'}: ${res.summary}`)
          setSelectedIds(new Set())
        } else {
          commitEntities(
            doc.entities.map((e) => (e.id === entityId ? { ...e, ...res.patch } : e)),
            `${res.viaAi ? `AI (${aiCfg.model})` : 'Local'}: ${res.summary}`,
          )
        }
        setInlineEdit(null)
      } catch (err) {
        setInlineErr(err instanceof Error ? err.message : 'AI edit failed')
      } finally {
        setInlineBusy(false)
      }
    },
    [aiCfg, doc.entities, doc.units, commitEntities],
  )

  const handlePickHatch = useCallback(
    (pattern: HatchSwatch) => {
      setActiveHatch(pattern)
      const selRects = doc.entities.filter((e) => selectedIds.has(e.id) && e.type === 'rect')
      if (selRects.length > 0) {
        commitEntities(
          doc.entities.map((e) => (selectedIds.has(e.id) && e.type === 'rect' ? { ...e, hatchPattern: pattern } : e)),
          `HATCH applied (${pattern}) to ${selRects.length} region(s).`,
        )
        return
      }
      setTool('hatch')
      setDraftPoints([])
      pushLog(`Command: HATCH (${pattern}) — click a rectangle to fill.`)
    },
    [doc.entities, selectedIds, commitEntities, pushLog],
  )

  const handleSetVisualStyle = useCallback(
    (vs: VisualStyle) => {
      updateDoc((d) => ({ ...d, visualStyle: vs }))
      setWorkspaceMode(vs === '2D Wireframe' ? 'Drafting & Annotation' : '3D Modeling')
      pushLog(`Visual style → ${vs}`)
    },
    [updateDoc, pushLog],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null
      const typing = el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)
      if (e.key === 'F8') { e.preventDefault(); setSettings((s) => ({ ...s, ortho: !s.ortho })); return }
      if (e.key === 'F3') { e.preventDefault(); setSettings((s) => ({ ...s, osnap: !s.osnap })); return }
      if (e.key === 'Escape') {
        setTool('select'); setDraftPoints([]); setActiveBlock(null); setInlineEdit(null); setShowPlotModal(false); setMarquee(null)
        return
      }
      if (typing) return
      if (e.key === ' ') {
        e.preventDefault()
        if (tool !== 'select' && draftPoints.length > 0) {
          finishMultiPoint()
          setDraftPoints([])
          setTool('select')
        } else {
          setTool(lastTool)
          setDraftPoints([])
          pushLog(`Command: ${lastTool.toUpperCase()} (repeat)`)
        }
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); handleUndo() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); handleRedo() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void handleSaveFile(e.shiftKey) }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); handleCopyClipboard() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') { e.preventDefault(); handlePasteClipboard() }
      else if (e.key === 'Delete' || e.key === 'Backspace') handleEraseSelected()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tool, draftPoints.length, lastTool, pushLog, handleUndo, handleRedo, handleSaveFile, handleCopyClipboard, handlePasteClipboard, handleEraseSelected])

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
        thickness: layerId === 'walls' ? 9.0 : layerId === 'doors' ? 7 : 0,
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
        setPromptModal({
          title: 'Add Text Annotation',
          label: 'Enter text:',
          defaultValue: 'Room Note',
          confirmText: 'Place',
          onConfirm: (label) =>
            commitEntities([...doc.entities, { ...base, type: 'text', layerId: 'text', x: pt.x, y: pt.y, text: label, fontSize: 0.85, label }], `TEXT "${label}"`),
        })
        return
      }
      if (tool === 'table') {
        const rows = 3, cols = 3, cw = 2.6, rh = 0.95
        const lines: CadEntity[] = [
          { ...base, id: nextId('tb'), type: 'rect', layerId: 'text', x: pt.x, y: pt.y, w: cols * cw, h: rows * rh, label: 'Schedule Table' },
          { ...base, id: nextId('tbt'), type: 'text', layerId: 'text', x: pt.x + (cols * cw) / 2, y: pt.y + rows * rh - 0.55, text: 'Door/Room Schedule', fontSize: 0.45 },
        ]
        for (let r = 1; r < rows; r++) lines.push({ ...base, id: nextId('tbl'), type: 'line', layerId: 'text', x: pt.x, y: pt.y + r * rh, x2: pt.x + cols * cw, y2: pt.y + r * rh })
        for (let c = 1; c < cols; c++) lines.push({ ...base, id: nextId('tbl'), type: 'line', layerId: 'text', x: pt.x + c * cw, y: pt.y, x2: pt.x + c * cw, y2: pt.y + rows * rh })
        commitEntities([...doc.entities, ...lines], 'TABLE 3×3 inserted.')
        return
      }
      if (tool === 'block_place' && activeBlock) {
        const def = getBlockDef(activeBlock)
        commitEntities(
          [...doc.entities, { ...base, type: 'block', layerId: def?.defaultLayer ?? layerId, blockName: activeBlock, x: pt.x, y: pt.y, rotation: 0, scale: 2.0, thickness: activeBlock === 'Door' ? 7 : 2.2, label: activeBlock }],
          `INSERT ${activeBlock} (${pt.x.toFixed(2)}, ${pt.y.toFixed(2)})`,
        )
        return
      }

      if (tool === 'hatch') {
        const hit = [...doc.entities].reverse().find((e) => e.type === 'rect' && hitTestEntity(e, pt, 12 / cam.scale))
        if (!hit) return pushLog('HATCH: click inside or on a rectangle.')
        commitEntities(
          doc.entities.map((e) => (e.id === hit.id ? { ...e, hatchPattern: activeHatch } : e)),
          `HATCH (${activeHatch}) applied to ${hit.label ?? 'rectangle'}.`,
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
      if (tool === 'dim_angular') {
        if (pts.length === 3) {
          const deg = computeAngleDeg(pts[0], pts[1], pts[2])
          commitEntities(
            [...doc.entities, { ...base, type: 'angular_dim', layerId: 'dimensions', color: '#4ade80', x: pts[0].x, y: pts[0].y, x2: pts[1].x, y2: pts[1].y, x3: pts[2].x, y3: pts[2].y, label: `${deg.toFixed(1)}°` }],
            `DIMANGULAR = ${deg.toFixed(1)}°`,
          )
          setDraftPoints([])
        } else {
          setDraftPoints(pts)
          pushLog(pts.length === 1 ? 'Specify first ray endpoint:' : 'Specify second ray endpoint:')
        }
        return
      }

      if (tool === 'line' && pts.length === 2) {
        commitEntities([...doc.entities, { ...base, type: 'line', x: pts[0].x, y: pts[0].y, x2: pts[1].x, y2: pts[1].y }], `LINE len=${dist(pts[0], pts[1]).toFixed(2)} ${doc.units} (continue, C=close, Esc/Right-click=end)`)
        setDraftPoints([pts[1]])
        setLastTool('line')
      } else if (tool === 'leader' && pts.length === 2) {
        const p0 = pts[0]
        const p1 = pts[1]
        setPromptModal({
          title: 'Leader Callout',
          label: 'Callout text:',
          defaultValue: 'Note',
          confirmText: 'Place',
          onConfirm: (note) =>
            commitEntities([...doc.entities, { ...base, type: 'leader', layerId: 'dimensions', x: p0.x, y: p0.y, x2: p1.x, y2: p1.y, text: note, fontSize: 0.6 }], `LEADER "${note}"`),
        })
        setDraftPoints([])
      } else if (tool === 'rect' && pts.length === 2) {
        const x = Math.min(pts[0].x, pts[1].x), y = Math.min(pts[0].y, pts[1].y)
        const w = Math.abs(pts[1].x - pts[0].x), h = Math.abs(pts[1].y - pts[0].y)
        if (w > 0.1 && h > 0.1) commitEntities([...doc.entities, { ...base, type: 'rect', x, y, w, h }], `RECT ${w.toFixed(1)}×${h.toFixed(1)}`)
        setDraftPoints([])
      } else if (tool === 'revcloud' && pts.length === 2) {
        const x = Math.min(pts[0].x, pts[1].x), y = Math.min(pts[0].y, pts[1].y)
        const w = Math.max(1.2, Math.abs(pts[1].x - pts[0].x)), h = Math.max(1.0, Math.abs(pts[1].y - pts[0].y))
        commitEntities([...doc.entities, { ...base, type: 'revcloud', layerId: 'dimensions', color: '#4ade80', x, y, w, h, label: 'Revision Cloud' }], `REVCLOUD ${w.toFixed(1)}×${h.toFixed(1)}`)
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
      } else if ((tool === 'dimension' || tool === 'dim_aligned') && pts.length === 2) {
        commitEntities([...doc.entities, { ...base, type: 'dimension', layerId: 'dimensions', color: '#f8fafc', x: pts[0].x, y: pts[0].y, x2: pts[1].x, y2: pts[1].y, dimStyleId: doc.activeDimStyleId, dimOffset: 1.6 }], `${tool === 'dim_aligned' ? 'DIMALIGNED' : 'DIMLINEAR'} ${dist(pts[0], pts[1]).toFixed(2)}`)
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
    [tool, doc, activeBlock, activeHatch, draftPoints, selectedIds, cam.scale, commitEntities, pushLog],
  )

  const finishMultiPoint = useCallback(() => {
    if (tool === 'measure_area' && draftPoints.length >= 3) {
      let sum = 0
      for (let i = 0; i < draftPoints.length; i++) {
        const a = draftPoints[i], b = draftPoints[(i + 1) % draftPoints.length]
        sum += a.x * b.y - b.x * a.y
      }
      pushLog(`AREA = ${(Math.abs(sum) / 2).toFixed(2)} sq ${doc.units}`)
      setDraftPoints([])
      return
    }
    if ((tool === 'polyline' || tool === 'spline') && draftPoints.length >= 2) {
      commitEntities([...doc.entities, { id: nextId(), type: tool, layerId: doc.activeLayerId, color: 'ByLayer', linetype: 'ByLayer', lineweight: 0, transparency: 0, material: 'ByLayer', thickness: 0, points: draftPoints, closed: false }], `${tool.toUpperCase()} (${draftPoints.length} pts)`)
      setDraftPoints([])
    }
  }, [tool, draftPoints, doc, commitEntities, pushLog])

  const handleUtility = useCallback(
    (action: string) => {
      const sel = doc.entities.find((e) => selectedIds.has(e.id))
      if (action === 'measure') { setTool('measure_dist'); setDraftPoints([]); pushLog('Command: DIST — pick 2 points.') }
      else if (action === 'id') { setTool('id_point'); pushLog('Command: ID — click a point.') }
      else if (action === 'area') { setTool('measure_area'); setDraftPoints([]); pushLog('Command: AREA — click vertices, double-click to finish.') }
      else if (action === 'list') {
        if (sel) {
          pushLog(`LIST: ${sel.type.toUpperCase()} | layer=${sel.layerId} | len=${entityLength(sel).toFixed(2)} | area=${entityArea(sel).toFixed(2)}`)
        } else {
          pushLog(`LIST: ${doc.entities.length} objects across ${doc.layers.length} layers (select one for details).`)
        }
      } else if (action === 'check') {
        pushLog(auditDrawing(doc))
      } else if (action === 'ai') {
        setPromptModal({
          title: 'AI Floor Plan Generator',
          label: 'Describe your floor plan or diagram (e.g. 3BHK 36x24):',
          defaultValue: '3BHK 36x24',
          confirmText: 'Generate',
          onConfirm: (prompt) => void applyAiPrompt(prompt),
        })
      }
    },
    [doc, selectedIds, pushLog, applyAiPrompt],
  )

  const handleLoadTemplate = useCallback(
    (tpl: '30x20' | '36x24' | '15x10m') => {
      const ents = tpl === '36x24' ? build36x24Plan() : tpl === '15x10m' ? build15x10MetricPlan() : buildStarterFloorPlan(30, 20, 2)
      const name = tpl === '36x24' ? 'Plan_36x24' : tpl === '15x10m' ? 'Metric_15x10m' : 'Drawing_30x20'
      const units = tpl === '15x10m' ? 'm' : 'ft'
      const nd: CadDocument = { ...createDocument(name, false), units, activeDimStyleId: units === 'm' ? 'iso25' : 'arch-ft', entities: ents }
      setDocs((prev) => [...prev, nd])
      setActiveDocId(nd.id)
      setSelectedIds(new Set())
      setDraftPoints([])
      setTimeout(() => {
        const rect = svgRef.current?.getBoundingClientRect()
        if (!rect) return
        const b = drawingBBox(ents)
        const bw = Math.max(8, b.maxX - b.minX + (units === 'm' ? 2.5 : 5))
        const bh = Math.max(6, b.maxY - b.minY + (units === 'm' ? 2.5 : 5))
        setCam({ cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, scale: Math.max(4, Math.min(80, Math.min(rect.width / bw, rect.height / bh) * 0.86)) })
      }, 40)
      pushLog(`Opened template "${name}" (${ents.length} entities, ${units}).`)
    },
    [pushLog],
  )

  const handleGroupSelected = useCallback(() => {
    if (selectedIds.size < 2) return pushLog('GROUP: select 2 or more objects (Shift+click).')
    const gid = nextId('grp')
    commitEntities(doc.entities.map((e) => (selectedIds.has(e.id) ? { ...e, groupId: gid } : e)), `GROUP: linked ${selectedIds.size} object(s) (${gid}).`)
  }, [selectedIds, doc.entities, commitEntities, pushLog])

  const handleCommandSubmit = useCallback(
    (rawInput?: string) => {
      const raw = (rawInput ?? cmdInput).trim()
      if (!raw) return finishMultiPoint()
      setCmdInput('')
      if (/^ai\s+/i.test(raw)) return applyAiPrompt(raw.replace(/^ai\s+/i, ''))
      const lastPt = draftPoints[draftPoints.length - 1] ?? null
      const lower = raw.toLowerCase()
      // Close active Polyline / Line loop with "C"
      if ((lower === 'c' || lower === 'close') && draftPoints.length >= 2 && (tool === 'polyline' || tool === 'spline')) {
        commitEntities([...doc.entities, { id: nextId(), type: tool, layerId: doc.activeLayerId, color: 'ByLayer', linetype: 'ByLayer', lineweight: 0, transparency: 0, material: 'ByLayer', thickness: 0, points: draftPoints, closed: true }], `${tool.toUpperCase()} closed (${draftPoints.length} pts).`)
        setDraftPoints([])
        return
      }
      // Direct-distance entry: plain number like "12" draws exact length along cursor angle!
      const numVal = Number(raw)
      if (Number.isFinite(numVal) && numVal > 0 && lastPt && ['line', 'polyline', 'spline', 'circle', 'polygon', 'arc', 'move', 'copy', 'stretch', 'dimension', 'dim_aligned'].includes(tool)) {
        const dx = cursorWorld.x - lastPt.x
        const dy = cursorWorld.y - lastPt.y
        const ang = Math.hypot(dx, dy) > 1e-4 ? Math.atan2(dy, dx) : 0
        finishEntityAt({ x: lastPt.x + Math.cos(ang) * numVal, y: lastPt.y + Math.sin(ang) * numVal })
        return
      }
      const coord = parseCoordInput(raw, lastPt)
      if (coord && tool !== 'select') return finishEntityAt(coord)

      const key = lower
      if (key === 'check' || key === 'audit') return handleUtility('check')
      if (key === 'list' || key === 'li') return handleUtility('list')
      const found = COMMAND_ALIASES[key]
      if (!found) return pushLog(`Unknown command "${raw}". Type HELP.`)
      if (found.action === 'tool' && found.tool) {
        setTool(found.tool); if (found.tool !== 'select') setLastTool(found.tool); setDraftPoints([]); setMatchSource(null); pushLog(`Command: ${found.label}`)
      } else if (found.cmd === 'erase') handleEraseSelected()
      else if (found.cmd === 'explode') handleExplodeSelected()
      else if (found.cmd === 'group') handleGroupSelected()
      else if (found.cmd === 'dimstyle') setShowDimStyleDlg(true)
      else if (found.cmd === 'hatch_dialog') setShowHatchDlg(true)
      else if (found.cmd === 'design_center') setShowDesignCenter(true)
      else if (found.cmd === 'insert_dialog') setShowInsertDlg(true)
      else if (found.cmd === 'undo') handleUndo()
      else if (found.cmd === 'redo') handleRedo()
      else if (found.cmd === 'zoom_extents') handleZoomExtents()
      else if (found.cmd === 'save') void handleSaveFile(false)
      else if (found.cmd === 'open') void handleOpenFile()
      else if (found.cmd === 'new') handleNewDoc()
      else if (found.cmd === 'plot') setShowPlotModal(true)
      else if (found.cmd === 'export_dxf') void handleExportDxf()
      else if (found.cmd === 'toggle_3d') handleSetVisualStyle(doc.visualStyle === '2D Wireframe' ? 'Shaded with Edges' : '2D Wireframe')
      else if (found.cmd === 'layers') setShowLeftPalette(true)
      else if (found.cmd === 'blocks') setShowInsertDlg(true)
      else if (found.cmd === 'help') pushLog(COMMAND_HELP)
    },
    [cmdInput, draftPoints, tool, doc.visualStyle, finishMultiPoint, applyAiPrompt, finishEntityAt, handleUtility, pushLog, handleEraseSelected, handleExplodeSelected, handleGroupSelected, handleUndo, handleRedo, handleZoomExtents, handleSaveFile, handleOpenFile, handleNewDoc, handleExportDxf, handleSetVisualStyle],
  )

  const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (panDragRef.current) {
      const dx = (e.clientX - panDragRef.current.startX) / cam.scale
      const dy = (e.clientY - panDragRef.current.startY) / cam.scale
      setCam((c) => ({ ...c, cx: panDragRef.current!.cx - dx, cy: panDragRef.current!.cy + dy }))
      return
    }
    const raw = screenToWorld(e.clientX, e.clientY)
    if (gripDragRef.current) {
      const { entityId, grip } = gripDragRef.current
      updateDoc((d) => ({
        ...d,
        dirty: true,
        entities: d.entities.map((ent) => {
          if (ent.id !== entityId) return ent
          if (ent.type === 'line' && grip === 'p1') return { ...ent, x: raw.x, y: raw.y }
          if (ent.type === 'line' && grip === 'p2') return { ...ent, x2: raw.x, y2: raw.y }
          if (ent.type === 'rect' && grip === 'br') return { ...ent, w: Math.max(0.2, raw.x - (ent.x ?? 0)), h: Math.max(0.2, raw.y - (ent.y ?? 0)) }
          if (ent.type === 'circle' && grip === 'r') return { ...ent, r: Math.max(0.2, dist({ x: ent.x ?? 0, y: ent.y ?? 0 }, raw)) }
          return ent
        }),
      }))
      return
    }
    const sn = findSnap(raw, doc.entities, doc.layers, settings, 14 / cam.scale)
    setSnap(sn)
    const rect = svgRef.current?.getBoundingClientRect()
    if (rect) setCursorScreen({ x: e.clientX - rect.left, y: e.clientY - rect.top })
    const nextW = applyOrthoPolar(sn ? sn.point : raw, draftPoints[draftPoints.length - 1] ?? null, settings)
    setCursorWorld(nextW)
    if (marquee) setMarquee({ ...marquee, b: raw })
  }

  const finishMarqueeSelect = () => {
    if (!marquee) return
    const { a, b } = marquee
    const dx = Math.abs(b.x - a.x)
    const dy = Math.abs(b.y - a.y)
    setMarquee(null)
    if (dx < 0.15 && dy < 0.15) return
    const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x)
    const minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y)
    const isWindow = b.x >= a.x // left->right = blue window (fully inside), right->left = green crossing (intersects)
    const picked = doc.entities
      .filter((ent) => {
        const eb = entityBBox(ent)
        return isWindow
          ? eb.minX >= minX && eb.maxX <= maxX && eb.minY >= minY && eb.maxY <= maxY
          : eb.maxX >= minX && eb.minX <= maxX && eb.maxY >= minY && eb.minY <= maxY
      })
      .map((ent) => ent.id)
    setSelectedIds(new Set(picked))
    if (picked.length) pushLog(`${isWindow ? 'WINDOW' : 'CROSSING'} select: ${picked.length} object(s).`)
  }

  const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || tool === 'pan') {
      panDragRef.current = { startX: e.clientX, startY: e.clientY, cx: cam.cx, cy: cam.cy }
      return
    }
    if (e.button !== 0) return
    const pt = snap ? snap.point : applyOrthoPolar(screenToWorld(e.clientX, e.clientY), draftPoints[draftPoints.length - 1] ?? null, settings)
    if (tool === 'matchprop') {
      const hit = [...doc.entities].reverse().find((ent) => hitTestEntity(ent, pt, 12 / cam.scale))
      if (!hit) return pushLog('MATCHPROP: click an entity.')
      if (!matchSource) {
        setMatchSource(hit)
        pushLog(`MATCHPROP source picked (${hit.layerId}). Now click target entity.`)
      } else {
        commitEntities(
          doc.entities.map((ent) =>
            ent.id === hit.id
              ? { ...ent, layerId: matchSource.layerId, color: matchSource.color, linetype: matchSource.linetype, lineweight: matchSource.lineweight }
              : ent,
          ),
          `MATCHPROP applied layer "${matchSource.layerId}" & style.`,
        )
      }
      return
    }
    if (tool === 'select') {
      const hit = [...doc.entities].reverse().find((ent) => hitTestEntity(ent, pt, 12 / cam.scale))
      if (!hit) {
        setSelectedIds(new Set())
        setMarquee({ a: screenToWorld(e.clientX, e.clientY), b: screenToWorld(e.clientX, e.clientY) })
      } else if (e.shiftKey) setSelectedIds((prev) => { const s = new Set(prev); if (s.has(hit.id)) s.delete(hit.id); else s.add(hit.id); return s })
      else setSelectedIds(new Set([hit.id]))
      return
    }
    finishEntityAt(pt)
  }

  const visibleLayerIds = useMemo(() => new Set(doc.layers.filter((l) => l.visible && !l.frozen).map((l) => l.id)), [doc.layers])
  const selectedEntity = useMemo(() => (selectedIds.size === 1 ? doc.entities.find((e) => selectedIds.has(e.id)) ?? null : null), [doc.entities, selectedIds])
  const dimStyle = useMemo(() => doc.dimStyles.find((s) => s.id === doc.activeDimStyleId) ?? doc.dimStyles[0], [doc.dimStyles, doc.activeDimStyleId])

  const vb = useMemo(() => {
    const rect = svgRef.current?.getBoundingClientRect()
    const w = (rect?.width ?? 760) / cam.scale
    const h = (rect?.height ?? 420) / cam.scale
    return { x: cam.cx - w / 2, y: cam.cy - h / 2, w, h }
  }, [cam])

  const propBounds = useMemo(() => {
    if (!selectedEntity) return { x: cam.cx, y: cam.cy, w: vb.w, h: vb.h }
    const b = entityBBox(selectedEntity)
    return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, w: b.maxX - b.minX, h: b.maxY - b.minY }
  }, [selectedEntity, cam.cx, cam.cy, vb.w, vb.h])

  const ribbonBtn = (t: CadTool, label: string, icon: string, compact = false) => (
    <button
      type="button"
      onClick={() => { setTool(t); setDraftPoints([]); pushLog(`Command: ${label.toUpperCase()}`) }}
      className={`flex shrink-0 items-center justify-center rounded whitespace-nowrap transition ${
        compact ? 'h-[26px] gap-1 px-1.5 text-[9.5px]' : 'min-w-[44px] flex-col px-1.5 py-1 text-[9.5px] leading-tight'
      } ${
        tool === t ? 'bg-[#1e3a5f] text-white ring-1 ring-[#3b82f6]' : 'text-[#cbd5e1] hover:bg-[#1f293d] hover:text-white'
      }`}
    >
      <span className={`${compact ? 'text-[11px]' : 'text-[13px]'} leading-none`}>{icon}</span>
      <span className={compact ? '' : 'mt-0.5'}>{label}</span>
    </button>
  )

  const ribbonPanel = (title: string, children: React.ReactNode, last = false) => (
    <div className={`flex shrink-0 flex-col justify-between ${last ? '' : 'border-r border-[#2b3446] pr-2.5'}`}>
      <div className="flex flex-1 items-center gap-1">{children}</div>
      <span className="mt-0.5 text-center text-[8.5px] leading-none text-[#7c889e]">{title}</span>
    </div>
  )

  const ribbonActionBtn = (label: string, onClick: () => void, accent = false, title?: string) => (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`shrink-0 rounded px-2 py-1 text-[9.5px] whitespace-nowrap transition ${
        accent ? 'bg-[#2563eb] font-semibold text-white hover:bg-[#1d4ed8]' : 'bg-[#1f293d] text-[#e2e8f0] hover:bg-[#2a3852]'
      }`}
    >
      {label}
    </button>
  )

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#0e1118] text-[#e2e8f0] select-none">
      <input ref={fileInputRef} type="file" accept=".json,.dxf" className="hidden" onChange={(e) => {
        const f = e.target.files?.[0]; if (!f) return
        const r = new FileReader(); r.onload = () => loadOpenedText(f.name, String(r.result ?? '')); r.readAsText(f); e.target.value = ''
      }} />

      {/* Title Bar */}
      <header className="flex h-9 shrink-0 items-center justify-between border-b border-[#252c3b] bg-[#0b0e14] px-2.5 text-xs" style={desktop ? ({ WebkitAppRegion: 'drag' } as React.CSSProperties) : undefined}>
        <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          {onBackToLanding && !desktop && (
            <button type="button" onClick={onBackToLanding} className="rounded px-1.5 py-0.5 text-[#8892a6] hover:bg-[#1e2433] hover:text-white">←</button>
          )}
          <div className="grid h-5 w-5 place-items-center rounded-[4px] bg-gradient-to-br from-[#dc2626] to-[#991b1b] text-[11px] font-black text-white">C</div>
          <div className="hidden items-center gap-1 border-r border-[#252c3b] pr-2 text-[#cbd5e1] sm:flex">
            <button type="button" title="New" onClick={handleNewDoc} className="rounded px-1 py-0.5 hover:bg-[#1e2433]">📄</button>
            <button type="button" title="Open" onClick={() => void handleOpenFile()} className="rounded px-1 py-0.5 hover:bg-[#1e2433]">📂</button>
            <button type="button" title="Save" onClick={() => void handleSaveFile(false)} className="rounded px-1 py-0.5 hover:bg-[#1e2433]">💾</button>
            <button type="button" title="Plot" onClick={() => setShowPlotModal(true)} className="rounded px-1 py-0.5 hover:bg-[#1e2433]">🖨</button>
            <button type="button" title="Undo" onClick={handleUndo} className="rounded px-1 py-0.5 hover:bg-[#1e2433]">↶</button>
            <button type="button" title="Redo" onClick={handleRedo} className="rounded px-1 py-0.5 hover:bg-[#1e2433]">↷</button>
          </div>
          <span className="font-semibold tracking-tight text-white">
            Cad-Lab 2026 <span className="font-normal text-[#8892a6]">- {doc.name}.dxf{doc.dirty ? '*' : ''}</span>
          </span>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); handleCommandSubmit(searchQuery); setSearchQuery('') }} className="hidden w-64 md:block" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Type a keyword or phrase..." className="w-full rounded border border-[#2c3445] bg-[#151a24] px-2.5 py-1 text-[11px] text-white outline-none placeholder:text-[#64748b] focus:border-[#3b82f6]" />
        </form>

        <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          <button
            type="button"
            onClick={() => setShowAiModal(true)}
            title={isAiReady(aiCfg) ? `AI Connected: ${getPreset(aiCfg.provider).name} (${aiCfg.model})` : 'Configure AI API Key (OpenRouter, OpenAI, Gemini, Groq, NVIDIA, Ollama)'}
            className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition ${
              isAiReady(aiCfg)
                ? 'border-[#14532d] bg-[#052e16]/70 text-[#86efac] hover:border-[#22c55e]'
                : 'border-[#713f12] bg-[#2a1f0b]/80 text-[#fde047] hover:border-[#eab308]'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${isAiReady(aiCfg) ? 'bg-[#4ade80]' : 'bg-[#facc15]'}`} />
            <span>{isAiReady(aiCfg) ? getPreset(aiCfg.provider).name.replace('Google ', '').replace(' NIM', '') : 'AI Key'}</span>
          </button>
          <UpdateButton desktop={desktop} />
          <div className="flex items-center gap-1.5 rounded-full bg-[#151a24] py-0.5 pl-0.5 pr-2.5 text-[11px] text-[#e2e8f0]">
            <span className="grid h-5 w-5 place-items-center rounded-full bg-[#0284c7] text-[10px] font-bold text-white">N</span>
            <span>Niss54</span>
          </div>
          {desktop && (
            <div className="flex items-center gap-0.5 pl-1">
              <button type="button" onClick={() => void window.cadDesktop?.minimize?.()} className="px-2 py-0.5 text-[#9aa0a6] hover:bg-[#1e2433] hover:text-white">─</button>
              <button type="button" onClick={() => void window.cadDesktop?.maximize?.()} className="px-2 py-0.5 text-[#9aa0a6] hover:bg-[#1e2433] hover:text-white">□</button>
              <button type="button" onClick={() => void window.cadDesktop?.close?.()} className="px-2 py-0.5 text-[#9aa0a6] hover:bg-[#b91c1c] hover:text-white">✕</button>
            </div>
          )}
        </div>
      </header>

      {/* Ribbon Tabs */}
      <nav className="flex h-7 shrink-0 items-center gap-1 overflow-x-auto border-b border-[#252c3b] bg-[#12161f] px-2 text-[11px]">
        {RIBBON_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => {
              setRibbonTab(tab)
              if (tab === 'Insert') setShowLeftPalette(true)
            }}
            className={`whitespace-nowrap border-b-2 px-2 py-1 transition ${
              ribbonTab === tab ? 'border-[#3b82f6] bg-[#1a2232] font-medium text-white' : 'border-transparent text-[#8892a6] hover:text-white'
            }`}
          >
            {tab}
          </button>
        ))}
        {nativeCaps?.rustParser && (
          <span className="ml-auto hidden rounded bg-[#0f2b1d] px-1.5 py-0.5 text-[9.5px] text-[#4ade80] lg:inline">
            Rust + C++ Native
          </span>
        )}
      </nav>

      {/* Context-aware Ribbon Toolbar — switches panels per tab without overlap */}
      <section className="flex min-h-[82px] shrink-0 items-stretch gap-2.5 overflow-x-auto border-b border-[#252c3b] bg-[#171c27] px-2.5 py-1.5">
        {ribbonTab === 'Home' && (
          <>
            {ribbonPanel(
              'Modify',
              <>
                <button
                  type="button"
                  onClick={() => { setTool('select'); setDraftPoints([]) }}
                  className={`flex h-[54px] shrink-0 flex-col items-center justify-center rounded px-2.5 text-[9.5px] font-medium transition ${
                    tool === 'select' ? 'bg-[#1d4ed8] text-white' : 'bg-[#101622] text-[#cbd5e1] hover:bg-[#1f293d]'
                  }`}
                >
                  <span className="text-[14px] leading-none">↖</span>
                  <span className="mt-1">Select</span>
                </button>
                <div className="grid shrink-0 grid-cols-5 gap-1">
                  {ribbonBtn('move', 'Move', '✢', true)}
                  {ribbonBtn('copy', 'Copy', '⧉', true)}
                  {ribbonBtn('scale', 'Scale', '⤢', true)}
                  {ribbonBtn('rotate', 'Rotate', '↻', true)}
                  {ribbonBtn('mirror', 'Mirror', '◫', true)}
                  {ribbonBtn('trim', 'Trim', '✂', true)}
                  {ribbonBtn('extend', 'Extend', '⇥', true)}
                  {ribbonBtn('fillet', 'Fillet', '╭', true)}
                  {ribbonBtn('chamfer', 'Chamfer', '⟋', true)}
                  {ribbonBtn('array', 'Array', '⊞', true)}
                </div>
              </>,
            )}

            {ribbonPanel(
              'Draw',
              <div className="flex shrink-0 items-center gap-0.5">
                {ribbonBtn('line', 'Line', '╱')}
                {ribbonBtn('polyline', 'Polyline', '⌇')}
                {ribbonBtn('circle', 'Circle', '◯')}
                {ribbonBtn('arc', 'Arc', '⌒')}
                {ribbonBtn('rect', 'Rect', '▭')}
                {ribbonBtn('revcloud', 'Cloud', '☁')}
              </div>,
            )}

            {ribbonPanel(
              'Annotation',
              <div className="flex shrink-0 items-center gap-0.5">
                {ribbonBtn('text', 'Text', 'A')}
                {ribbonBtn('dimension', 'Dimension', '↔')}
                {ribbonBtn('leader', 'Leader', '↗')}
                {ribbonBtn('table', 'Table', '▦')}
                {ribbonActionBtn('DimStyle', () => setShowDimStyleDlg(true))}
              </div>,
            )}

            {ribbonPanel(
              'Layers & Block',
              <>
                <select
                  value={doc.activeLayerId}
                  onChange={(e) => updateDoc((d) => ({ ...d, activeLayerId: e.target.value }))}
                  className="shrink-0 rounded border border-[#2f394e] bg-[#0c1017] px-1.5 py-1 text-[10px] text-white"
                >
                  {doc.layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
                {ribbonActionBtn('Insert', () => setShowInsertDlg(true))}
                {ribbonActionBtn('Hatch', () => setShowHatchDlg(true))}
              </>,
            )}

            {ribbonPanel(
              'Utilities',
              <>
                <button type="button" onClick={() => { setTool('matchprop'); setMatchSource(null); pushLog('MATCHPROP: click source object.') }} className={`shrink-0 rounded px-2 py-1 text-[9.5px] whitespace-nowrap ${tool === 'matchprop' ? 'bg-[#1d4ed8] text-white' : 'bg-[#1f293d] text-[#e2e8f0] hover:bg-[#2a3852]'}`}>Match</button>
                {ribbonActionBtn('Group', handleGroupSelected)}
                {ribbonActionBtn('Design Ctr', () => setShowDesignCenter(true))}
              </>,
            )}

            {ribbonPanel(
              'Clipboard',
              <>
                {ribbonActionBtn('Copy', handleCopyClipboard)}
                {ribbonActionBtn('Paste', handlePasteClipboard)}
              </>,
            )}

            {ribbonPanel(
              'View / Output',
              <>
                {ribbonActionBtn('Fit', handleZoomExtents)}
                <button
                  type="button"
                  onClick={() => handleSetVisualStyle(doc.visualStyle === '2D Wireframe' ? 'Shaded with Edges' : '2D Wireframe')}
                  className={`shrink-0 rounded px-2 py-1 text-[9.5px] font-medium whitespace-nowrap ${doc.visualStyle !== '2D Wireframe' ? 'bg-[#1d4ed8] text-white' : 'bg-[#1f293d] text-[#93c5fd] hover:bg-[#2a3852]'}`}
                >
                  {doc.visualStyle === '2D Wireframe' ? '3D View' : '2D View'}
                </button>
                {ribbonActionBtn('Plot', () => setShowPlotModal(true), true)}
                {ribbonActionBtn('DXF', () => void handleExportDxf())}
              </>,
              true,
            )}
          </>
        )}

        {ribbonTab === 'Insert' && (
          <>
            {ribbonPanel('Blocks', <>{ribbonActionBtn('Insert Block…', () => setShowInsertDlg(true), true)}{ribbonActionBtn('Design Center', () => setShowDesignCenter(true))}{ribbonActionBtn('Tool Palettes', () => setShowLeftPalette(true))}</>)}
            {ribbonPanel('Drawings & Files', <>{ribbonActionBtn('Open DXF / JSON', () => void handleOpenFile())}{ribbonActionBtn('New Drawing', handleNewDoc)}</>)}
            {ribbonPanel('Templates', <>{ribbonActionBtn("30'×20' 2BHK", () => handleLoadTemplate('30x20'))}{ribbonActionBtn("36'×24' 3BHK", () => handleLoadTemplate('36x24'))}{ribbonActionBtn('15×10m Metric', () => handleLoadTemplate('15x10m'))}</>, true)}
          </>
        )}

        {ribbonTab === 'Annotate' && (
          <>
            {ribbonPanel('Text', <>{ribbonBtn('text', 'Text', 'A')}{ribbonBtn('leader', 'Leader', '↗')}{ribbonBtn('table', 'Table', '▦')}</>)}
            {ribbonPanel('Dimensions', <>{ribbonBtn('dimension', 'Linear', '↔')}{ribbonBtn('dim_aligned', 'Aligned', '⤢')}{ribbonBtn('dim_angular', 'Angular', '∠')}{ribbonActionBtn('DimStyle Manager', () => setShowDimStyleDlg(true), true)}</>)}
            {ribbonPanel('Markup & Hatch', <>{ribbonBtn('revcloud', 'RevCloud', '☁')}{ribbonActionBtn('Hatch & Gradient', () => setShowHatchDlg(true))}</>, true)}
          </>
        )}

        {ribbonTab === 'Parametric' && (
          <>
            {ribbonPanel('Drafting Aids', <>{ribbonActionBtn(`Ortho: ${settings.ortho ? 'ON' : 'OFF'} (F8)`, () => setSettings((s) => ({ ...s, ortho: !s.ortho })), settings.ortho)}{ribbonActionBtn(`OSNAP: ${settings.osnap ? 'ON' : 'OFF'} (F3)`, () => setSettings((s) => ({ ...s, osnap: !s.osnap })), settings.osnap)}{ribbonActionBtn(`Polar: ${settings.polar ? 'ON' : 'OFF'}`, () => setSettings((s) => ({ ...s, polar: !s.polar })), settings.polar)}</>)}
            {ribbonPanel('Geometry Verify', <>{ribbonActionBtn('Audit Drawing', () => handleUtility('check'))}{ribbonActionBtn('List Entity', () => handleUtility('list'))}{onOpenExternalTab && ribbonActionBtn('Open Verify Suite ↗', () => onOpenExternalTab('verify'), true)}</>, true)}
          </>
        )}

        {ribbonTab === 'View' && (
          <>
            {ribbonPanel('Viewport Layout', <>{ribbonActionBtn('Single (1)', () => setVpMode('single'), vpMode === 'single')}{ribbonActionBtn('Split Vertical (2V)', () => setVpMode('2v'), vpMode === '2v')}{ribbonActionBtn('Split Horizontal (2H)', () => setVpMode('2h'), vpMode === '2h')}</>)}
            {ribbonPanel('Visual Style', <>{ribbonActionBtn('2D Wireframe', () => handleSetVisualStyle('2D Wireframe'), doc.visualStyle === '2D Wireframe')}{ribbonActionBtn('Shaded w/ Edges', () => handleSetVisualStyle('Shaded with Edges'), doc.visualStyle === 'Shaded with Edges')}{ribbonActionBtn('Conceptual', () => handleSetVisualStyle('Conceptual'), doc.visualStyle === 'Conceptual')}{ribbonActionBtn('Realistic', () => handleSetVisualStyle('Realistic'), doc.visualStyle === 'Realistic')}</>)}
            {ribbonPanel('Navigate', <>{ribbonActionBtn('Zoom Extents', handleZoomExtents)}{ribbonActionBtn('Toggle Palettes', () => setShowLeftPalette((s) => !s))}</>, true)}
          </>
        )}

        {ribbonTab === 'Manage' && (
          <>
            {ribbonPanel('History', <>{ribbonActionBtn('Undo (Ctrl+Z)', handleUndo)}{ribbonActionBtn('Redo (Ctrl+Y)', handleRedo)}</>)}
            {ribbonPanel('Standards', <>{ribbonActionBtn('DimStyle Manager', () => setShowDimStyleDlg(true))}{ribbonActionBtn('Hatch Dialog', () => setShowHatchDlg(true))}{ribbonActionBtn('AI Key Settings', () => setShowAiModal(true), true)}</>)}
            {ribbonPanel('Performance', <>{ribbonActionBtn('Audit / Check', () => handleUtility('check'))}{onOpenExternalTab && ribbonActionBtn('Open Perf Profiler ↗', () => onOpenExternalTab('perf'))}</>, true)}
          </>
        )}

        {ribbonTab === 'Output' && (
          <>
            {ribbonPanel('Plot', <>{ribbonActionBtn('Plot - Model…', () => setShowPlotModal(true), true)}{ribbonActionBtn('Export Vector SVG', () => { setPlot((p) => ({ ...p, printer: 'svg' })); setShowPlotModal(true) })}{ribbonActionBtn('Export DXF R2000', () => void handleExportDxf())}</>)}
            {ribbonPanel('Save & Share', <>{ribbonActionBtn('Save (.cadlab.json)', () => void handleSaveFile(false))}{ribbonActionBtn('Save As…', () => void handleSaveFile(true))}</>, true)}
          </>
        )}

        {ribbonTab === 'Add-ins' && (
          <>
            {ribbonPanel('AI Connections', <>{ribbonActionBtn('Configure AI Provider Key', () => setShowAiModal(true), true)}{ribbonActionBtn('AI Floor Plan Prompt…', () => handleUtility('ai'))}</>)}
            {ribbonPanel('Interoperability', <>{onOpenExternalTab && ribbonActionBtn('Open Interop Hub ↗', () => onOpenExternalTab('interop'))}{onOpenExternalTab && ribbonActionBtn('Open Verify Suite ↗', () => onOpenExternalTab('verify'))}</>, true)}
          </>
        )}

        {ribbonTab === 'Collaborate' && (
          <>
            {ribbonPanel('Local Revisions', <>{ribbonActionBtn('Save Snapshot', () => void handleSaveFile(false))}{ribbonActionBtn('Export DXF Share', () => void handleExportDxf())}</>)}
            {ribbonPanel('Team Hub', <>{onOpenExternalTab && ribbonActionBtn('Open Collaboration Hub ↗', () => onOpenExternalTab('collab'), true)}</>, true)}
          </>
        )}

        {ribbonTab === 'Express Tools' && (
          <>
            {ribbonPanel('Modify Fast', <>{ribbonActionBtn('Explode', handleExplodeSelected)}{ribbonActionBtn('Group', handleGroupSelected)}{ribbonBtn('offset', 'Offset', '◫', true)}</>)}
            {ribbonPanel('Measure', <>{ribbonActionBtn('Distance', () => handleUtility('measure'))}{ribbonActionBtn('Area', () => handleUtility('area'))}{ribbonActionBtn('ID Point', () => handleUtility('id'))}</>, true)}
          </>
        )}

        {ribbonTab === 'Featured Apps' && (
          <>
            {ribbonPanel('Cad-Lab Suites', <>{onOpenExternalTab && ribbonActionBtn('3D Design View ↗', () => onOpenExternalTab('design'))}{onOpenExternalTab && ribbonActionBtn('Perf Profiler ↗', () => onOpenExternalTab('perf'))}{onOpenExternalTab && ribbonActionBtn('Interop Engine ↗', () => onOpenExternalTab('interop'))}{onOpenExternalTab && ribbonActionBtn('Verify CI ↗', () => onOpenExternalTab('verify'))}</>, true)}
          </>
        )}
      </section>

      {/* Main 3-Column Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT: Searchable Tool Palettes (Blocks / Hatches / Dimensions / Draw / Modify / Others) */}
        {showLeftPalette && (
          <LeftToolPalettes
            activeTool={tool}
            activeBlock={activeBlock}
            activeHatch={activeHatch}
            onSelectTool={(t) => { setTool(t); setDraftPoints([]); pushLog(`Command: ${t.toUpperCase()}`) }}
            onPickBlock={(name) => { setActiveBlock(name); setTool('block_place'); setDraftPoints([]); pushLog(`INSERT ${name} — click canvas to place.`) }}
            onPickHatch={handlePickHatch}
            onOpenHatchDialog={() => setShowHatchDlg(true)}
            onCollapse={() => setShowLeftPalette(false)}
          />
        )}

        {/* CENTER: Tabs + Canvas + Model Strip + Full-width Command Line */}
        <div className="flex min-w-0 flex-1 flex-col bg-[#080b10]">
          {/* Document Tab Bar */}
          <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#242c3c] bg-[#0e1219] px-1.5 text-[10.5px]">
            <div className="flex items-center gap-1 overflow-x-auto">
              {docs.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setActiveDocId(d.id)}
                  className={`flex items-center gap-2 rounded-t border-t px-2.5 py-1 transition ${
                    d.id === doc.id ? 'border-[#3b82f6] bg-[#161c28] font-medium text-white' : 'border-transparent text-[#8892a6] hover:text-white'
                  }`}
                >
                  <span>{d.name}{d.dirty ? '*' : ''}</span>
                  {docs.length > 1 && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation()
                        const rest = docs.filter((x) => x.id !== d.id)
                        setDocs(rest)
                        if (activeDocId === d.id && rest[0]) setActiveDocId(rest[0].id)
                      }}
                      className="text-[#64748b] hover:text-white"
                    >
                      ×
                    </span>
                  )}
                </button>
              ))}
              <button type="button" onClick={handleNewDoc} title="New Drawing" className="px-2 py-0.5 text-[#8892a6] hover:text-white">+</button>
            </div>
            {!showLeftPalette && (
              <button type="button" onClick={() => setShowLeftPalette(true)} className="rounded bg-[#1a2232] px-2 py-0.5 text-[9.5px] text-[#93c5fd]">
                Tool Palettes
              </button>
            )}
          </div>

          {/* Interactive 2D/3D Canvas */}
          <div className="relative min-h-0 flex-1 overflow-hidden">
            <div className="pointer-events-none absolute top-2 left-2.5 z-10 text-[10.5px] text-[#94a3b8]">
              [-][{doc.visualStyle === '2D Wireframe' ? 'Top' : '3D Iso'}][{doc.visualStyle}]
              {tool !== 'select' && <span className="ml-2 rounded bg-[#1d4ed8]/80 px-1.5 py-0.5 text-[9px] text-white">{tool.toUpperCase()}</span>}
              {snap && snap.kind !== 'grid' && <span className="ml-2 rounded bg-[#052e16]/90 px-1.5 py-0.5 text-[8.5px] text-[#4ade80]">{snap.kind.toUpperCase()}</span>}
            </div>

            {doc.entities.length === 0 && doc.visualStyle === '2D Wireframe' && (
              <div className="absolute top-2.5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#2d374c] bg-[#0e1420]/90 px-3 py-1 text-[10px] text-[#cbd5e1] shadow-lg">
                <span>Blank canvas ready — start drawing:</span>
                <button type="button" onClick={() => { setTool('line'); setLastTool('line'); setDraftPoints([]); pushLog('Command: LINE — click points (type length + Enter, Esc/Right-click to stop).') }} className="rounded bg-[#1d4ed8] px-2 py-0.5 text-white hover:bg-[#2563eb]">Line</button>
                <button type="button" onClick={() => { setTool('rect'); setLastTool('rect'); setDraftPoints([]) }} className="rounded bg-[#1e293b] px-2 py-0.5 hover:bg-[#334155]">Rect</button>
                <button type="button" onClick={() => { setTool('circle'); setLastTool('circle'); setDraftPoints([]) }} className="rounded bg-[#1e293b] px-2 py-0.5 hover:bg-[#334155]">Circle</button>
                <button type="button" onClick={() => setShowDesignCenter(true)} className="text-[#93c5fd] hover:underline">Examples</button>
              </div>
            )}

            {/* Dynamic Input HUD beside cursor while drafting */}
            {cursorScreen && draftPoints.length > 0 && doc.visualStyle === '2D Wireframe' && (() => {
              const p0 = draftPoints[draftPoints.length - 1]
              const segLen = dist(p0, cursorWorld)
              const deg = ((Math.atan2(cursorWorld.y - p0.y, cursorWorld.x - p0.x) * 180) / Math.PI + 360) % 360
              const wBox = Math.abs(cursorWorld.x - draftPoints[0].x)
              const hBox = Math.abs(cursorWorld.y - draftPoints[0].y)
              const label =
                tool === 'rect' || tool === 'revcloud'
                  ? `W ${wBox.toFixed(2)} × H ${hBox.toFixed(2)} ${doc.units}`
                  : tool === 'circle' || tool === 'polygon' || tool === 'arc'
                    ? `R ${segLen.toFixed(2)} ${doc.units}`
                    : `L ${segLen.toFixed(2)} ${doc.units}  ∠ ${deg.toFixed(1)}°`
              return (
                <div
                  className="pointer-events-none absolute z-20 rounded border border-[#3b82f6]/80 bg-[#0b0f17]/95 px-2 py-0.5 font-mono text-[10px] text-[#93c5fd] shadow-lg"
                  style={{ left: Math.min(cursorScreen.x + 16, 680), top: Math.max(28, cursorScreen.y - 24) }}
                >
                  {label}
                </div>
              )
            })()}

            {/* ViewCube + Compact Navigation Bar */}
            <div className="absolute top-2.5 right-3 z-10 flex flex-col items-center gap-1 text-[9.5px] text-[#cbd5e1]">
              <div className="relative grid h-[82px] w-[82px] place-items-center">
                <span className="absolute top-0 text-[8.5px] font-semibold">N</span>
                <span className="absolute bottom-0 text-[8.5px] font-semibold">S</span>
                <span className="absolute left-0.5 text-[8.5px] font-semibold">W</span>
                <span className="absolute right-0.5 text-[8.5px] font-semibold">E</span>
                <button
                  type="button"
                  onClick={() => handleSetVisualStyle(doc.visualStyle === '2D Wireframe' ? 'Shaded with Edges' : '2D Wireframe')}
                  className="grid h-11 w-11 place-items-center rounded border border-[#4f5d78] bg-[#1e2636]/95 font-semibold shadow-lg hover:border-[#3b82f6] hover:text-white"
                >
                  {doc.visualStyle === '2D Wireframe' ? 'TOP' : 'ISO'}
                </button>
              </div>
              <span className="rounded border border-[#334155] bg-[#121722] px-1.5 py-0.5 text-[8.5px]">WCS ▾</span>
              <div className="mt-1 flex flex-col gap-0.5 rounded border border-[#2d374c] bg-[#0e1420]/90 p-0.5 text-[9.5px] shadow-lg">
                <button type="button" title="Zoom In" onClick={() => setCam((c) => ({ ...c, scale: Math.min(120, c.scale * 1.2) }))} className="rounded px-1.5 py-0.5 hover:bg-[#1e3a5f]">+</button>
                <button type="button" title="Zoom Out" onClick={() => setCam((c) => ({ ...c, scale: Math.max(4, c.scale * 0.82) }))} className="rounded px-1.5 py-0.5 hover:bg-[#1e3a5f]">−</button>
                <button type="button" title="Zoom Extents" onClick={handleZoomExtents} className="rounded px-1.5 py-0.5 hover:bg-[#1e3a5f]">⊡</button>
                <button type="button" title="Pan" onClick={() => setTool((t) => (t === 'pan' ? 'select' : 'pan'))} className={`rounded px-1.5 py-0.5 ${tool === 'pan' ? 'bg-[#1d4ed8] text-white' : 'hover:bg-[#1e3a5f]'}`}>✋</button>
                <button type="button" title="Single Viewport" onClick={() => setVpMode('single')} className={`rounded px-1 py-0.5 text-[8px] ${vpMode === 'single' ? 'bg-[#1e3a5f] text-[#93c5fd]' : 'hover:bg-[#1e3a5f]'}`}>1</button>
                <button type="button" title="2 Vertical Viewports (2D + 3D)" onClick={() => setVpMode('2v')} className={`rounded px-1 py-0.5 text-[8px] ${vpMode === '2v' ? 'bg-[#1e3a5f] text-[#93c5fd]' : 'hover:bg-[#1e3a5f]'}`}>2V</button>
                <button type="button" title="2 Horizontal Viewports (2D + 3D)" onClick={() => setVpMode('2h')} className={`rounded px-1 py-0.5 text-[8px] ${vpMode === '2h' ? 'bg-[#1e3a5f] text-[#93c5fd]' : 'hover:bg-[#1e3a5f]'}`}>2H</button>
              </div>
            </div>

            <div className={`grid h-full w-full ${vpMode === '2v' ? 'grid-cols-2 divide-x divide-[#2d374c]' : vpMode === '2h' ? 'grid-rows-2 divide-y divide-[#2d374c]' : 'grid-cols-1'}`}>
            {doc.visualStyle !== '2D Wireframe' && doc.layout === 'Model' && vpMode === 'single' ? (
              <CadViewport3D doc={doc} selectedIds={selectedIds} onSelect={(id) => setSelectedIds(id ? new Set([id]) : new Set())} />
            ) : (
              <svg
                ref={svgRef}
                viewBox={`${vb.x} ${-vb.y - vb.h} ${vb.w} ${vb.h}`}
                onPointerMove={handleCanvasPointerMove}
                onPointerDown={handleCanvasPointerDown}
                onPointerUp={() => { panDragRef.current = null; gripDragRef.current = null; finishMarqueeSelect() }}
                onPointerLeave={() => { panDragRef.current = null; gripDragRef.current = null; setCursorScreen(null) }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  if (draftPoints.length >= 2 && ['polyline', 'spline', 'measure_area'].includes(tool)) {
                    finishMultiPoint()
                  } else if (tool !== 'select') {
                    setDraftPoints([])
                    setTool('select')
                    pushLog('Command ended.')
                  }
                }}
                onDoubleClick={(e) => {
                  if (['polyline', 'spline', 'measure_area'].includes(tool)) return finishMultiPoint()
                  const pt = screenToWorld(e.clientX, e.clientY)
                  const hit = [...doc.entities].reverse().find((ent) => hitTestEntity(ent, pt, 14 / cam.scale))
                  if (hit) {
                    setSelectedIds(new Set([hit.id]))
                    setInlineErr(null)
                    setInlineEdit({ id: hit.id, text: '', x: e.clientX, y: e.clientY })
                  }
                }}
                onWheel={(e) => {
                  e.preventDefault()
                  setCam((c) => ({ ...c, scale: Math.max(4, Math.min(120, c.scale * (e.deltaY < 0 ? 1.14 : 0.88))) }))
                }}
                className={`h-full w-full ${tool === 'pan' ? 'cursor-grab' : 'cursor-crosshair'}`}
              >
                <defs>
                  <pattern id="hatch-concrete" width="1.2" height="1.2" patternUnits="userSpaceOnUse">
                    <rect width="1.2" height="1.2" fill="#334155" fillOpacity="0.45" />
                    <circle cx="0.25" cy="0.3" r="0.06" fill="#cbd5e1" />
                    <circle cx="0.85" cy="0.2" r="0.05" fill="#94a3b8" />
                    <polygon points="0.45,0.75 0.65,0.9 0.4,1.0" fill="#cbd5e1" opacity="0.7" />
                  </pattern>
                  <pattern id="hatch-brick" width="1.2" height="0.8" patternUnits="userSpaceOnUse">
                    <rect width="1.2" height="0.8" fill="#5c2824" fillOpacity="0.45" />
                    <path d="M0 0h1.2M0 0.4h1.2M0.6 0v0.4M0 0.4v0.4M1.2 0.4v0.4" stroke="#fca5a5" strokeWidth="0.045" opacity="0.75" />
                  </pattern>
                  <pattern id="hatch-steel" width="0.8" height="0.8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <rect width="0.8" height="0.8" fill="#1e293b" fillOpacity="0.45" />
                    <line x1="0" y1="0" x2="0" y2="0.8" stroke="#cbd5e1" strokeWidth="0.06" opacity="0.75" />
                  </pattern>
                  <pattern id="hatch-angle" width="0.9" height="0.9" patternUnits="userSpaceOnUse">
                    <path d="M0 0h0.9M0 0v0.9" stroke="#38bdf8" strokeWidth="0.06" opacity="0.75" />
                  </pattern>
                  <pattern id="hatch-ansi31" width="0.8" height="0.8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <line x1="0" y1="0" x2="0" y2="0.8" stroke="#38bdf8" strokeWidth="0.055" opacity="0.8" />
                  </pattern>
                  <pattern id="hatch-ansi32" width="1.1" height="1.1" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <path d="M0 0v1.1M0.28 0v1.1" stroke="#cbd5e1" strokeWidth="0.05" opacity="0.8" />
                  </pattern>
                  <pattern id="hatch-ansi33" width="0.9" height="0.9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <line x1="0" y1="0" x2="0" y2="0.9" stroke="#fde047" strokeWidth="0.055" strokeDasharray="0.22 0.14" opacity="0.8" />
                  </pattern>
                  <pattern id="hatch-ansi34" width="1.2" height="1.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <path d="M0 0v1.2M0.22 0v1.2M0.44 0v1.2" stroke="#93c5fd" strokeWidth="0.045" opacity="0.8" />
                  </pattern>
                  <linearGradient id="hatch-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.65" />
                    <stop offset="100%" stopColor="#1e3a8a" stopOpacity="0.75" />
                  </linearGradient>
                </defs>

                <g transform="scale(1, -1)">
                  {settings.grid && (
                    <g opacity={0.52}>
                      {Array.from({ length: Math.ceil(vb.w / 2) + 2 }, (_, i) => Math.floor(vb.x / 2) * 2 + i * 2).map((gx) => (
                        <line key={`gx_${gx}`} x1={gx} y1={vb.y - 2} x2={gx} y2={vb.y + vb.h + 2} stroke={gx === 0 ? '#ef4444' : gx % 10 === 0 ? '#2a354a' : '#161e2b'} strokeWidth={gx === 0 ? 0.11 : gx % 10 === 0 ? 0.08 : 0.045} opacity={gx === 0 ? 0.5 : 1} />
                      ))}
                      {Array.from({ length: Math.ceil(vb.h / 2) + 2 }, (_, i) => Math.floor(vb.y / 2) * 2 + i * 2).map((gy) => (
                        <line key={`gy_${gy}`} x1={vb.x - 2} y1={gy} x2={vb.x + vb.w + 2} y2={gy} stroke={gy === 0 ? '#4ade80' : gy % 10 === 0 ? '#2a354a' : '#161e2b'} strokeWidth={gy === 0 ? 0.11 : gy % 10 === 0 ? 0.08 : 0.045} opacity={gy === 0 ? 0.5 : 1} />
                      ))}
                    </g>
                  )}

                  {doc.entities.filter((e) => visibleLayerIds.has(e.layerId)).map((e) => {
                    const isSel = selectedIds.has(e.id)
                    const c = isSel ? '#38bdf8' : resolveColor(e, doc.layers)
                    const dash = resolveLinetype(e, doc.layers)
                    const sw = isSel ? 0.14 : Math.max(0.065, (settings.lwDisplay ? resolveLineweight(e, doc.layers) : 0.2) * 0.22)

                    if (e.type === 'line') return <line key={e.id} x1={e.x} y1={e.y} x2={e.x2} y2={e.y2} stroke={c} strokeWidth={sw} strokeDasharray={dash} />
                    if (e.type === 'leader') return (
                      <g key={e.id}>
                        <line x1={e.x} y1={e.y} x2={e.x2} y2={e.y2} stroke={c} strokeWidth={0.08} />
                        <text x={(e.x2 ?? 0) + 0.25} y={-(e.y2 ?? 0)} transform="scale(1, -1)" fill={c} fontSize={e.fontSize ?? 0.58}>{e.text}</text>
                      </g>
                    )
                    if (e.type === 'rect') {
                      const patMap: Record<string, string> = {
                        concrete: 'url(#hatch-concrete)',
                        brick: 'url(#hatch-brick)',
                        steel: 'url(#hatch-steel)',
                        angle: 'url(#hatch-angle)',
                        ansi31: 'url(#hatch-ansi31)',
                        ansi32: 'url(#hatch-ansi32)',
                        ansi33: 'url(#hatch-ansi33)',
                        ansi34: 'url(#hatch-ansi34)',
                        gradient: 'url(#hatch-gradient)',
                      }
                      const fill = e.hatchPattern && patMap[e.hatchPattern]
                        ? patMap[e.hatchPattern]
                        : e.hatchPattern === 'solid'
                          ? (isSel ? '#38bdf8' : e.hatchColor || c)
                          : e.layerId === 'walls'
                            ? 'rgba(226,232,240,0.08)'
                            : 'none'
                      return <rect key={e.id} x={e.x} y={e.y} width={e.w} height={e.h} rx={e.cornerRadius ?? 0} ry={e.cornerRadius ?? 0} fill={fill} fillOpacity={e.hatchPattern === 'solid' ? 0.72 : 1} stroke={c} strokeWidth={sw} strokeDasharray={dash} />
                    }
                    if (e.type === 'revcloud') return <path key={e.id} d={buildRevCloudPath(e.x ?? 0, e.y ?? 0, e.w ?? 2, e.h ?? 2, 1.0)} fill="rgba(74,222,128,0.05)" stroke={c} strokeWidth={sw * 1.1} />
                    if (e.type === 'angular_dim') {
                      const vx = e.x ?? 0, vy = e.y ?? 0, ax = e.x2 ?? vx + 2, ay = e.y2 ?? vy, bx = e.x3 ?? vx, by = e.y3 ?? vy + 2
                      const deg = computeAngleDeg({ x: vx, y: vy }, { x: ax, y: ay }, { x: bx, y: by })
                      const r = Math.min(2.6, Math.max(0.8, Math.hypot(ax - vx, ay - vy) * 0.42))
                      return (
                        <g key={e.id} stroke={c} strokeWidth={0.07}>
                          <line x1={vx} y1={vy} x2={ax} y2={ay} />
                          <line x1={vx} y1={vy} x2={bx} y2={by} />
                          <circle cx={vx} cy={vy} r={r} fill="none" strokeDasharray="0.2 0.15" />
                          <text x={vx + r * 0.85} y={-(vy + r * 0.55)} transform="scale(1, -1)" fill={c} stroke="none" fontSize={0.75} fontWeight="600">{deg.toFixed(1)}°</text>
                        </g>
                      )
                    }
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
                    if (e.type === 'point') return <circle key={e.id} cx={e.x} cy={e.y} r={0.18} fill={c} />
                    if (e.type === 'text') return <text key={e.id} x={e.x} y={-(e.y ?? 0)} transform="scale(1, -1)" textAnchor="middle" fill={c} fontSize={e.fontSize ?? 0.8} fontFamily="Inter, Arial, sans-serif">{e.text}</text>
                    if (e.type === 'dimension') {
                      const x1 = e.x ?? 0, y1 = e.y ?? 0, x2 = e.x2 ?? x1, y2 = e.y2 ?? y1
                      const len = Math.hypot(x2 - x1, y2 - y1) || 1
                      const nx = -(y2 - y1) / len, ny = (x2 - x1) / len
                      const off = e.dimOffset ?? 2.0
                      const ax = x1 + nx * off, ay = y1 + ny * off, bx = x2 + nx * off, by = y2 + ny * off
                      const mx = (ax + bx) / 2, my = (ay + by) / 2
                      const dc = isSel ? '#38bdf8' : e.color !== 'ByLayer' ? e.color : dimStyle.color
                      const label = doc.units === 'ft' ? formatFeetInches(len) : `${len.toFixed(dimStyle.precision)} ${doc.units}`
                      return (
                        <g key={e.id}>
                          <line x1={x1} y1={y1} x2={ax} y2={ay} stroke={dc} strokeWidth={0.055} opacity={0.78} />
                          <line x1={x2} y1={y2} x2={bx} y2={by} stroke={dc} strokeWidth={0.055} opacity={0.78} />
                          <line x1={ax} y1={ay} x2={bx} y2={by} stroke={dc} strokeWidth={0.075} />
                          <circle cx={ax} cy={ay} r={0.16} fill={dc} />
                          <circle cx={bx} cy={by} r={0.16} fill={dc} />
                          <text x={mx} y={-(my + 0.45)} transform="scale(1, -1)" textAnchor="middle" fill={dc} fontSize={0.92} fontWeight="600">{label}</text>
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
                            s.kind === 'rect' ? <rect key={idx} x={s.x} y={s.y} width={s.w} height={s.h} fill={s.fill ?? 'none'} stroke={c} strokeWidth={0.07 / sc} />
                              : s.kind === 'circle' ? <circle key={idx} cx={s.cx} cy={s.cy} r={s.r} fill={s.fill ?? 'none'} stroke={c} strokeWidth={0.07 / sc} />
                                : s.kind === 'line' ? <line key={idx} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={c} strokeWidth={0.065 / sc} strokeDasharray={s.dashed ? '0.09 0.07' : undefined} />
                                  : <path key={idx} d={blockArcPath(s.cx, s.cy, s.r, s.startDeg, s.endDeg)} fill="none" stroke={c} strokeWidth={0.065 / sc} />,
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
                          <rect x={(selectedEntity.x ?? 0) - 0.3} y={(selectedEntity.y ?? 0) - 0.3} width={0.6} height={0.6} fill="#38bdf8" stroke="#fff" strokeWidth={0.06} className="cursor-move" onPointerDown={(ev) => { ev.stopPropagation(); gripDragRef.current = { entityId: selectedEntity.id, grip: 'p1' } }} />
                          <rect x={(selectedEntity.x2 ?? 0) - 0.3} y={(selectedEntity.y2 ?? 0) - 0.3} width={0.6} height={0.6} fill="#38bdf8" stroke="#fff" strokeWidth={0.06} className="cursor-move" onPointerDown={(ev) => { ev.stopPropagation(); gripDragRef.current = { entityId: selectedEntity.id, grip: 'p2' } }} />
                        </>
                      )}
                      {selectedEntity.type === 'rect' && (
                        <rect x={(selectedEntity.x ?? 0) + (selectedEntity.w ?? 0) - 0.3} y={(selectedEntity.y ?? 0) + (selectedEntity.h ?? 0) - 0.3} width={0.6} height={0.6} fill="#38bdf8" stroke="#fff" strokeWidth={0.06} className="cursor-nwse-resize" onPointerDown={(ev) => { ev.stopPropagation(); gripDragRef.current = { entityId: selectedEntity.id, grip: 'br' } }} />
                      )}
                      {selectedEntity.type === 'circle' && (
                        <rect x={(selectedEntity.x ?? 0) + (selectedEntity.r ?? 1) - 0.3} y={(selectedEntity.y ?? 0) - 0.3} width={0.6} height={0.6} fill="#38bdf8" stroke="#fff" strokeWidth={0.06} className="cursor-ew-resize" onPointerDown={(ev) => { ev.stopPropagation(); gripDragRef.current = { entityId: selectedEntity.id, grip: 'r' } }} />
                      )}
                    </g>
                  )}

                  {draftPoints.length > 0 && (() => {
                    const pLast = draftPoints[draftPoints.length - 1]
                    return (
                      <g opacity={0.9}>
                        {['line', 'leader', 'dimension', 'dim_aligned', 'measure_dist', 'move', 'copy', 'stretch', 'rotate', 'mirror', 'scale'].includes(tool) && (
                          <line x1={pLast.x} y1={pLast.y} x2={cursorWorld.x} y2={cursorWorld.y} stroke="#38bdf8" strokeWidth={0.11} strokeDasharray="0.45 0.3" />
                        )}
                        {['polyline', 'spline', 'measure_area'].includes(tool) && (
                          <path d={[...draftPoints, cursorWorld].map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')} fill={tool === 'measure_area' ? 'rgba(56,189,248,0.12)' : 'none'} stroke="#38bdf8" strokeWidth={0.11} strokeDasharray="0.45 0.3" />
                        )}
                        {tool === 'dim_angular' && (
                          <>
                            <line x1={draftPoints[0].x} y1={draftPoints[0].y} x2={(draftPoints[1] ?? cursorWorld).x} y2={(draftPoints[1] ?? cursorWorld).y} stroke="#4ade80" strokeWidth={0.1} strokeDasharray="0.4 0.25" />
                            {draftPoints[1] && <line x1={draftPoints[0].x} y1={draftPoints[0].y} x2={cursorWorld.x} y2={cursorWorld.y} stroke="#4ade80" strokeWidth={0.1} strokeDasharray="0.4 0.25" />}
                          </>
                        )}
                        {(tool === 'rect' || tool === 'revcloud') && (
                          <rect x={Math.min(draftPoints[0].x, cursorWorld.x)} y={Math.min(draftPoints[0].y, cursorWorld.y)} width={Math.abs(cursorWorld.x - draftPoints[0].x)} height={Math.abs(cursorWorld.y - draftPoints[0].y)} fill="rgba(56,189,248,0.08)" stroke={tool === 'revcloud' ? '#4ade80' : '#38bdf8'} strokeWidth={0.1} />
                        )}
                        {tool === 'ellipse' && (
                          <ellipse cx={draftPoints[0].x} cy={draftPoints[0].y} rx={Math.max(0.2, Math.abs(cursorWorld.x - draftPoints[0].x))} ry={Math.max(0.2, Math.abs(cursorWorld.y - draftPoints[0].y))} fill="none" stroke="#38bdf8" strokeWidth={0.1} strokeDasharray="0.4 0.25" />
                        )}
                        {(tool === 'circle' || tool === 'polygon' || tool === 'arc') && <circle cx={draftPoints[0].x} cy={draftPoints[0].y} r={Math.max(0.2, dist(draftPoints[0], cursorWorld))} fill="none" stroke="#38bdf8" strokeWidth={0.1} />}
                      </g>
                    )
                  })()}

                  {marquee && (
                    <rect
                      x={Math.min(marquee.a.x, marquee.b.x)}
                      y={Math.min(marquee.a.y, marquee.b.y)}
                      width={Math.abs(marquee.b.x - marquee.a.x)}
                      height={Math.abs(marquee.b.y - marquee.a.y)}
                      fill={marquee.b.x >= marquee.a.x ? 'rgba(59,130,246,0.18)' : 'rgba(74,222,128,0.16)'}
                      stroke={marquee.b.x >= marquee.a.x ? '#3b82f6' : '#4ade80'}
                      strokeWidth={0.09}
                      strokeDasharray={marquee.b.x >= marquee.a.x ? undefined : '0.45 0.25'}
                    />
                  )}

                  {snap && snap.kind !== 'grid' && (
                    snap.kind === 'midpoint'
                      ? <polygon points={`${snap.point.x},${snap.point.y + 0.36} ${snap.point.x - 0.34},${snap.point.y - 0.26} ${snap.point.x + 0.34},${snap.point.y - 0.26}`} fill="none" stroke="#4ade80" strokeWidth={0.1} />
                      : snap.kind === 'center'
                        ? <circle cx={snap.point.x} cy={snap.point.y} r={0.34} fill="none" stroke="#4ade80" strokeWidth={0.1} />
                        : <rect x={snap.point.x - 0.32} y={snap.point.y - 0.32} width={0.64} height={0.64} fill="none" stroke="#4ade80" strokeWidth={0.1} />
                  )}
                </g>
              </svg>
            )}
            {vpMode !== 'single' && (
              <div className="relative h-full w-full min-h-0 bg-[#0d1016]">
                <span className="pointer-events-none absolute top-2 left-2 z-10 rounded bg-[#0b0e14]/80 px-1.5 py-0.5 text-[9px] text-[#93c5fd]">Live 3D Iso</span>
                <CadViewport3D doc={{ ...doc, visualStyle: doc.visualStyle === '2D Wireframe' ? 'Shaded with Edges' : doc.visualStyle }} selectedIds={selectedIds} onSelect={(id) => setSelectedIds(id ? new Set([id]) : new Set())} />
              </div>
            )}
            </div>

            {inlineEdit && (() => {
              const target = doc.entities.find((ent) => ent.id === inlineEdit.id)
              const aiOn = isAiReady(aiCfg)
              const quick = target?.type === 'rect'
                ? ['wider 4', 'brick hatch', 'color #ef4444', 'double', 'delete']
                : target?.type === 'circle'
                  ? ['radius 5', 'color #38bdf8', 'double', 'delete']
                  : target?.type === 'text'
                    ? ['rename Living Room', 'color #fde047', 'delete']
                    : ['move right 2', 'color #38bdf8', 'delete']
              return (
                <div
                  className="fixed z-40 w-80 rounded-xl border border-[#3b82f6]/80 bg-[#121722]/96 p-3 text-xs shadow-2xl backdrop-blur-md"
                  style={{ left: Math.min(Math.max(12, inlineEdit.x), window.innerWidth - 336), top: Math.min(Math.max(44, inlineEdit.y), window.innerHeight - 190) }}
                >
                  <div className="mb-1.5 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-white">
                        Edit {target?.label || target?.type.toUpperCase() || 'Element'}
                      </div>
                      <div className="truncate text-[10px] text-[#94a3b8]">
                        {target ? `${target.type.toUpperCase()} · layer=${target.layerId}${target.type === 'rect' ? ` · ${(target.w ?? 0).toFixed(1)}×${(target.h ?? 0).toFixed(1)} ${doc.units}` : target.type === 'circle' ? ` · r=${(target.r ?? 0).toFixed(1)} ${doc.units}` : ''}` : ''}
                      </div>
                    </div>
                    <button type="button" onClick={() => setInlineEdit(null)} className="rounded px-1 text-[#8892a6] hover:bg-[#1e2636] hover:text-white">×</button>
                  </div>

                  <div className="mb-2 flex items-center justify-between text-[9.5px]">
                    <span className={aiOn ? 'text-[#86efac]' : 'text-[#fde047]'}>
                      {aiOn ? `● ${getPreset(aiCfg.provider).name} · ${aiCfg.model}` : '○ No API key — local rule mode'}
                    </span>
                    <button type="button" onClick={() => setShowAiModal(true)} className="text-[#93c5fd] hover:underline">
                      {aiOn ? 'Change' : 'Connect AI'}
                    </button>
                  </div>

                  <form
                    onSubmit={(ev) => {
                      ev.preventDefault()
                      void handleInlineAiSubmit(inlineEdit.id, inlineEdit.text)
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      autoFocus
                      disabled={inlineBusy}
                      value={inlineEdit.text}
                      onChange={(ev) => setInlineEdit({ ...inlineEdit, text: ev.target.value })}
                      placeholder={target?.type === 'text' ? 'rename Kitchen, color #fde047…' : 'make width 12, brick hatch, red…'}
                      className="min-w-0 flex-1 rounded-lg border border-[#323c52] bg-[#090d14] px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-[#3b82f6] disabled:opacity-60"
                    />
                    <button
                      type="submit"
                      disabled={inlineBusy || !inlineEdit.text.trim()}
                      className="rounded-lg bg-[#2563eb] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-50"
                    >
                      {inlineBusy ? '…' : 'Apply'}
                    </button>
                  </form>

                  {inlineErr && (
                    <div className="mt-1.5 rounded border border-[#7f1d1d] bg-[#2a1215] px-2 py-1 text-[10px] text-[#fca5a5]">
                      {inlineErr}
                    </div>
                  )}

                  <div className="mt-2 flex flex-wrap gap-1">
                    {quick.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={inlineBusy}
                        onClick={() => void handleInlineAiSubmit(inlineEdit.id, q)}
                        className="rounded-full border border-[#2d374c] bg-[#1a2232] px-2 py-0.5 text-[9.5px] text-[#cbd5e1] hover:border-[#3b82f6] hover:text-white"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })()}

            {showAiModal && <AiSettingsModal onClose={() => setShowAiModal(false)} onSaved={(c) => { setAiCfg(c); pushLog(`AI configured: ${getPreset(c.provider).name} (${c.model}) — stored locally.`) }} />}

            {promptModal && (
              <InputPromptDialog
                title={promptModal.title}
                label={promptModal.label}
                defaultValue={promptModal.defaultValue}
                confirmText={promptModal.confirmText}
                onConfirm={promptModal.onConfirm}
                onClose={() => setPromptModal(null)}
              />
            )}

            {showPlotModal && (
              <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-6" onClick={() => setShowPlotModal(false)}>
                <div role="dialog" aria-modal="true" aria-label={`Plot - Model (${doc.name})`} className="flex h-[78vh] w-[min(92vw,760px)] flex-col rounded-lg border border-[#3b475f] bg-[#141923] p-4 text-xs shadow-2xl" onClick={(e) => e.stopPropagation()}>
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
                  <div className="min-h-0 flex-1 overflow-hidden rounded border border-[#323c52] bg-white p-2">
                    <img
                      alt={`Plot preview for ${doc.name}`}
                      className="h-full w-full object-contain"
                      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(exportDocToSvg(doc, plot.plotStyle === 'monochrome.ctb'))}`}
                    />
                  </div>
                </div>
              </div>
            )}

            {showHatchDlg && (
              <HatchGradientDialog
                selectedCount={selectedIds.size}
                initialPattern={activeHatch}
                onApply={({ pattern, angle, scale, color, color2 }) => {
                  const selRects = doc.entities.filter((e) => selectedIds.has(e.id) && e.type === 'rect')
                  if (selRects.length > 0) {
                    commitEntities(
                      doc.entities.map((e) => (selectedIds.has(e.id) && e.type === 'rect' ? { ...e, hatchPattern: pattern, hatchAngle: angle, hatchScale: scale, hatchColor: color, hatchColor2: color2 } : e)),
                      `HATCH (${pattern.toUpperCase()}, ${angle}°, ×${scale.toFixed(1)}) applied.`,
                    )
                  } else {
                    if (['concrete', 'brick', 'steel'].includes(pattern)) setActiveHatch(pattern as HatchSwatch)
                    setTool('hatch')
                    pushLog(`Command: HATCH (${pattern.toUpperCase()}) — click a rectangle.`)
                  }
                }}
                onClose={() => setShowHatchDlg(false)}
              />
            )}

            {showDimStyleDlg && (
              <DimensionStyleDialog
                styles={doc.dimStyles}
                activeId={doc.activeDimStyleId}
                onSetCurrent={(id) => { updateDoc((d) => ({ ...d, activeDimStyleId: id })); pushLog(`DimStyle → ${doc.dimStyles.find((s) => s.id === id)?.name}`) }}
                onAddStyle={(ns) => { updateDoc((d) => ({ ...d, dimStyles: [...d.dimStyles, ns], activeDimStyleId: ns.id })); pushLog(`Created DimStyle "${ns.name}".`) }}
                onUpdateStyle={(id, patch) => updateDoc((d) => ({ ...d, dimStyles: d.dimStyles.map((s) => (s.id === id ? { ...s, ...patch } : s)) }))}
                onClose={() => setShowDimStyleDlg(false)}
              />
            )}

            {showInsertDlg && (
              <InsertBlockDialog
                onInsertExact={({ blockName, x, y, scale, rotationDeg }) => {
                  const def = getBlockDef(blockName)
                  commitEntities(
                    [...doc.entities, { id: nextId('b'), type: 'block', layerId: def?.defaultLayer ?? doc.activeLayerId, color: 'ByLayer', linetype: 'ByLayer', lineweight: 0, transparency: 0, material: 'ByLayer', thickness: blockName === 'Door' ? 7 : 2.2, blockName, x, y, scale, rotation: (rotationDeg * Math.PI) / 180, label: blockName }],
                    `INSERT ${blockName} at (${x}, ${y}), scale ${scale}.`,
                  )
                }}
                onPickOnScreen={(blockName) => { setActiveBlock(blockName); setTool('block_place'); pushLog(`INSERT ${blockName} — click canvas to place.`) }}
                onClose={() => setShowInsertDlg(false)}
              />
            )}

            {showDesignCenter && (
              <DesignCenterDialog
                docs={docs}
                onLoadTemplate={handleLoadTemplate}
                onSelectDoc={(id) => setActiveDocId(id)}
                onPickBlock={(name) => { setActiveBlock(name); setTool('block_place'); pushLog(`INSERT ${name} — click canvas to place.`) }}
                onClose={() => setShowDesignCenter(false)}
              />
            )}
          </div>

          {/* Model / Layout Tabs */}
          <div className="flex h-6 shrink-0 items-center justify-between border-t border-[#242c3c] bg-[#0e1219] px-2 text-[10px]">
            <div className="flex items-center gap-1">
              {(['Model', 'Layout1', 'Layout2'] as const).map((lt) => (
                <button key={lt} type="button" onClick={() => updateDoc((d) => ({ ...d, layout: lt }))} className={`rounded px-2 py-0.5 ${doc.layout === lt ? 'bg-[#1e3a5f] font-semibold text-white' : 'text-[#8892a6] hover:text-white'}`}>
                  {lt}
                </button>
              ))}
              <button type="button" onClick={handleNewDoc} className="px-1.5 text-[#8892a6] hover:text-white">+</button>
            </div>
            <div className="flex items-center gap-1 text-[9.5px]">
              <button type="button" onClick={() => setShowDimStyleDlg(true)} className="rounded bg-[#151c28] px-1.5 py-0.5 text-[#cbd5e1] hover:bg-[#1e3a5f] hover:text-white">DimStyle</button>
              <button type="button" onClick={() => setShowHatchDlg(true)} className="rounded bg-[#151c28] px-1.5 py-0.5 text-[#cbd5e1] hover:bg-[#1e3a5f] hover:text-white">Hatch</button>
              <button type="button" onClick={() => setShowDesignCenter(true)} className="rounded bg-[#151c28] px-1.5 py-0.5 text-[#cbd5e1] hover:bg-[#1e3a5f] hover:text-white">Templates</button>
              {(['check', 'list', 'id', 'area', 'measure', 'ai'] as const).map((u) => (
                <button key={u} type="button" onClick={() => handleUtility(u)} className="rounded bg-[#151c28] px-1.5 py-0.5 uppercase text-[#93c5fd] hover:bg-[#1e3a5f] hover:text-white">
                  {u === 'measure' ? 'Dist' : u}
                </button>
              ))}
            </div>
          </div>

          {/* Full-width Command Line Docked Directly Beneath Canvas */}
          <div className="flex h-[108px] shrink-0 flex-col border-t border-[#252c3b] bg-[#0d1118] px-2.5 py-1.5 font-mono text-[10.5px]">
            <div className="mb-1 flex items-center justify-between text-[9.5px] text-[#8892a6]">
              <span className="font-sans font-semibold text-[#cbd5e1]">Command Line</span>
              <span>Type HELP · Coords: 10,5 | @5,0 | @5&lt;45</span>
            </div>
            <div className="flex-1 overflow-y-auto leading-snug text-[#cbd5e1]">
              {cmdLog.map((line, i) => (
                <div key={i} className="whitespace-pre-wrap">{line}</div>
              ))}
              <div ref={logEndRef} />
            </div>
            <form onSubmit={(e) => { e.preventDefault(); handleCommandSubmit() }} className="mt-1 flex items-center gap-1.5 rounded border border-[#2d374c] bg-[#080b10] px-2 py-0.5">
              <span className="text-[#38bdf8]">&gt;</span>
              <input
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                placeholder="Type a command..."
                className="flex-1 bg-transparent text-[10.5px] text-white outline-none placeholder:text-[#4b5563]"
              />
            </form>
          </div>
        </div>

        {/* RIGHT: Properties + Layers (top) + Calculator (bottom) */}
        <RightDockPanels
          doc={doc}
          selectedEntity={selectedEntity}
          selectedCount={selectedIds.size}
          centerWorld={propBounds}
          onUpdateSelected={(patch) => {
            if (!selectedEntity) return
            commitEntities(doc.entities.map((e) => (e.id === selectedEntity.id ? { ...e, ...patch } : e)))
          }}
          onUpdateLayer={(layerId, patch) => updateDoc((d) => ({ ...d, layers: d.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)) }))}
          onAddLayer={(name) => {
            const nl: CadLayer = { id: name.toLowerCase().replace(/[^a-z0-9]+/g, '_'), name, color: '#93c5fd', visible: true, frozen: false, locked: false, linetype: 'Continuous', lineweight: 0.25 }
            updateDoc((d) => ({ ...d, layers: [...d.layers, nl], activeLayerId: nl.id }))
            pushLog(`Layer "${name}" added.`)
          }}
          onDeleteLayer={(layerId) => {
            if (layerId === '0') return pushLog('Layer "0" cannot be deleted.')
            updateDoc((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== layerId), activeLayerId: '0' }))
            pushLog(`Deleted layer "${layerId}".`)
          }}
          onSetActiveLayer={(layerId) => updateDoc((d) => ({ ...d, activeLayerId: layerId }))}
          onSetVisualStyle={handleSetVisualStyle}
          onSendCalcToCmd={(v) => { setCmdInput((prev) => `${prev}${prev ? ' ' : ''}${v}`); pushLog(`QuickCalc → Cmd: ${v}`) }}
        />
      </div>

      {/* Bottom Status Bar matching screenshot */}
      <footer className="flex h-6 shrink-0 items-center justify-between border-t border-[#252c3b] bg-[#0b0e14] px-2.5 text-[10px]">
        <div className="flex items-center gap-3">
          <span className="num text-[#cbd5e1]">{cursorWorld.x.toFixed(4)}, {cursorWorld.y.toFixed(4)}, 0.0000</span>
          <span className="hidden items-center gap-1 text-[9.5px] text-[#86efac] md:flex" title="Automatically saved locally on this device">
            <span className="h-1.5 w-1.5 rounded-full bg-[#4ade80]" />
            Saved locally{savedAt ? ` · ${formatSavedTime(savedAt)}` : ''}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-[#1b2230] px-1.5 py-0.5 font-medium text-[#93c5fd]">{doc.layout.toUpperCase()}</span>
          {([['grid', '⊞', 'Grid'], ['snap', '⋮', 'Snap'], ['ortho', '∟', 'Ortho F8'], ['polar', '∠', 'Polar'], ['osnap', '⌖', 'Osnap F3'], ['lwDisplay', '≡', 'Lineweight']] as [keyof DraftingSettings, string, string][]).map(([k, ic, label]) => (
            <button key={k} type="button" title={label} onClick={() => setSettings((s) => ({ ...s, [k]: !s[k] }))} className={`rounded px-1.5 py-0.5 ${settings[k] ? 'bg-[#1e3a5f] text-[#93c5fd]' : 'text-[#64748b] hover:text-white'}`}>
              {ic}
            </button>
          ))}
          <select
            value={doc.units}
            onChange={(e) => { updateDoc((d) => ({ ...d, units: e.target.value as CadDocument['units'] })); pushLog(`Units → ${e.target.value}`) }}
            className="rounded border border-[#2a3346] bg-[#131823] px-1 text-[9.5px] text-[#93c5fd]"
            title="Drawing Units"
          >
            <option value="ft">ft</option>
            <option value="m">m</option>
            <option value="mm">mm</option>
          </select>
          <select value={annoScale} onChange={(e) => setAnnoScale(e.target.value)} className="rounded border border-[#2a3346] bg-[#131823] px-1 text-[9.5px] text-white">
            {['1:1', '1:25', '1:50', '1:100'].map((sc) => <option key={sc}>{sc}</option>)}
          </select>
          <div className="relative hidden items-center sm:flex">
            <select
              value={workspaceMode}
              onChange={(e) => {
                const mode = e.target.value as 'Drafting & Annotation' | '3D Modeling'
                setWorkspaceMode(mode)
                handleSetVisualStyle(mode === '3D Modeling' ? 'Shaded with Edges' : '2D Wireframe')
              }}
              className="h-5 appearance-none whitespace-nowrap rounded border border-[#2a3346] bg-[#131823] pl-2 pr-5 text-[9.5px] leading-none text-[#e2e8f0]"
            >
              <option value="Drafting & Annotation">Drafting &amp; Annotation</option>
              <option value="3D Modeling">3D Modeling</option>
            </select>
            <span className="pointer-events-none absolute right-1.5 text-[8px] text-[#94a3b8]">▾</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
