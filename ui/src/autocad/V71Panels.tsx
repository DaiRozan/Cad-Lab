import { useEffect, useMemo, useRef, useState } from 'react'
import type { DrawingDiffReport, DrawingSnapshot } from './drawingDiff'
import { computeGrayscale, computeOtsuThreshold, traceBitmapToEntities, type RasterBitmap, type TraceResult } from './imageTracer'
import type { CadDocument, CadEntity, RasterUnderlay } from './types'

// Build a clean synthetic 3-room architectural floor-plan image for instant testing
function createSamplePlanBitmap(): { dataUrl: string; bmp: RasterBitmap } {
  const w = 220
  const h = 150
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = '#111827'
  ctx.lineWidth = 5
  ctx.strokeRect(18, 18, 184, 114)
  ctx.lineWidth = 4
  ctx.beginPath()
  // Internal partition walls
  ctx.moveTo(96, 18); ctx.lineTo(96, 132)
  ctx.moveTo(96, 76); ctx.lineTo(202, 76)
  // Angled foyer wall segment
  ctx.moveTo(18, 86); ctx.lineTo(54, 132)
  ctx.stroke()
  const img = ctx.getImageData(0, 0, w, h)
  return { dataUrl: c.toDataURL('image/png'), bmp: { width: w, height: h, rgba: img.data } }
}

function downsampleToBitmap(img: HTMLImageElement, maxDim = 220): RasterBitmap {
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
  const w = Math.max(16, Math.round((img.naturalWidth || 100) * scale))
  const h = Math.max(16, Math.round((img.naturalHeight || 100) * scale))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, 0, 0, w, h)
  return { width: w, height: h, rgba: ctx.getImageData(0, 0, w, h).data }
}

interface ImageTracerDialogProps {
  units: string
  onInsertVectors: (entities: CadEntity[], underlay: RasterUnderlay | null, summary: string) => void
  onInsertUnderlayOnly: (underlay: RasterUnderlay) => void
  onClose: () => void
}

export function ImageTracerDialog({ units, onInsertVectors, onInsertUnderlayOnly, onClose }: ImageTracerDialogProps) {
  const fileRef = useRef<HTMLInputElement | null>(null)
  const previewRef = useRef<HTMLCanvasElement | null>(null)
  const [name, setName] = useState('')
  const [dataUrl, setDataUrl] = useState<string | null>(null)
  const [bmp, setBmp] = useState<RasterBitmap | null>(null)
  const [autoThresh, setAutoThresh] = useState(true)
  const [threshold, setThreshold] = useState(140)
  const [invert, setInvert] = useState(false)
  const [worldWidth, setWorldWidth] = useState('30')
  const [minLenPx, setMinLenPx] = useState(6)
  const [orthoDeg, setOrthoDeg] = useState(6)
  const [keepUnderlay, setKeepUnderlay] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const handleLoadSample = () => {
    const sample = createSamplePlanBitmap()
    setName('Sample_FloorPlan.png')
    setDataUrl(sample.dataUrl)
    setBmp(sample.bmp)
    setInvert(false)
    setAutoThresh(true)
    setError(null)
  }

  const handleFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result ?? '')
      const img = new Image()
      img.onload = () => {
        setName(file.name)
        setDataUrl(url)
        setBmp(downsampleToBitmap(img))
        setError(null)
      }
      img.onerror = () => setError('Could not decode image file.')
      img.src = url
    }
    reader.readAsDataURL(file)
  }

  const otsuVal = useMemo(() => (bmp ? computeOtsuThreshold(computeGrayscale(bmp)) : 140), [bmp])
  const effectiveThreshold = autoThresh ? otsuVal : threshold
  const wVal = Math.max(2, Number(worldWidth) || 30)

  const trace: TraceResult | null = useMemo(() => {
    if (!bmp) return null
    return traceBitmapToEntities(bmp, {
      threshold: effectiveThreshold,
      invert,
      worldWidth: wVal,
      minLenPx,
      orthoSnapDeg: orthoDeg,
      layerId: 'traced',
    })
  }, [bmp, effectiveThreshold, invert, wVal, minLenPx, orthoDeg])

  useEffect(() => {
    const cv = previewRef.current
    if (!cv || !bmp || !trace) return
    cv.width = bmp.width
    cv.height = bmp.height
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const imgData = new ImageData(new Uint8ClampedArray(bmp.rgba), bmp.width, bmp.height)
    ctx.putImageData(imgData, 0, 0)
    // Dark tint improves contrast of glowing cyan traced lines
    ctx.fillStyle = 'rgba(8, 12, 20, 0.58)'
    ctx.fillRect(0, 0, bmp.width, bmp.height)
    ctx.strokeStyle = '#22d3ee'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    for (const s of trace.pixelSegments) {
      ctx.moveTo(s.x1, s.y1)
      ctx.lineTo(s.x2, s.y2)
    }
    ctx.stroke()
  }, [bmp, trace])

  const buildUnderlay = (): RasterUnderlay | null => {
    if (!dataUrl || !bmp) return null
    return {
      id: `rst_${Date.now()}`,
      name: name || 'Raster.png',
      dataUrl,
      x: 0,
      y: 0,
      w: wVal,
      h: wVal * (bmp.height / Math.max(1, bmp.width)),
      opacity: 0.35,
      visible: true,
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Image Tracer (Raster to Vector)"
        className="flex max-h-[88vh] w-[min(95vw,760px)] flex-col rounded-xl border border-[#3b475f] bg-[#141923] p-4 text-xs text-[#e2e8f0] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) handleFile(f)
            e.target.value = ''
          }}
        />
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Image Tracer — Raster Floor Plan → Vector Walls</h2>
            <p className="text-[10px] text-[#94a3b8]">Offline Otsu threshold + Zhang-Suen skeleton thinning + ortho-snap merging</p>
          </div>
          <button type="button" onClick={onClose} className="rounded px-2 py-0.5 text-[#94a3b8] hover:bg-[#1f293d] hover:text-white">×</button>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => fileRef.current?.click()} className="rounded-lg bg-[#2563eb] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1d4ed8]">
            Upload PNG / JPG
          </button>
          <button type="button" onClick={handleLoadSample} className="rounded-lg border border-[#334155] bg-[#1a2232] px-3 py-1.5 text-[11px] text-[#93c5fd] hover:border-[#3b82f6]">
            Load Sample Plan
          </button>
          {name && <span className="truncate text-[10.5px] text-[#cbd5e1]">{name}</span>}
          {trace && (
            <span className="ml-auto rounded border border-[#155e75] bg-[#083344] px-2 py-0.5 font-mono text-[10px] text-[#67e8f9]">
              {trace.stats.mergedLines} lines · {trace.stats.elapsedMs}ms
            </span>
          )}
        </div>

        {error && <div className="mb-2 rounded border border-[#7f1d1d] bg-[#2a1215] px-2.5 py-1.5 text-[10.5px] text-[#fca5a5]">{error}</div>}

        <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-[1fr_220px]">
          <div className="grid min-h-[240px] place-items-center overflow-hidden rounded-lg border border-[#273041] bg-[#090d14] p-2">
            {bmp ? (
              <canvas ref={previewRef} className="max-h-[340px] w-full object-contain" />
            ) : (
              <div className="text-center text-[11px] text-[#64748b]">
                Upload a scanned floor plan or click <strong className="text-[#93c5fd]">Load Sample Plan</strong> to preview live vectorization.
              </div>
            )}
          </div>

          <div className="space-y-2.5 rounded-lg border border-[#273041] bg-[#0b0f17] p-3 text-[10.5px]">
            <label className="flex items-center justify-between text-[#cbd5e1]">
              <span>Calibrated Width ({units})</span>
              <input
                type="number"
                min={2}
                value={worldWidth}
                onChange={(e) => setWorldWidth(e.target.value)}
                className="w-16 rounded border border-[#2d374c] bg-[#141923] px-1.5 py-0.5 text-right text-white"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between text-[#cbd5e1]">
              <span>Auto Otsu Threshold</span>
              <input type="checkbox" checked={autoThresh} onChange={(e) => setAutoThresh(e.target.checked)} className="accent-[#3b82f6]" />
            </label>

            <label className="block space-y-1 text-[#94a3b8]">
              <div className="flex justify-between">
                <span>Threshold</span>
                <span className="num text-[#cbd5e1]">{effectiveThreshold}</span>
              </div>
              <input
                type="range"
                min={20}
                max={235}
                disabled={autoThresh}
                value={effectiveThreshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                className="w-full accent-[#3b82f6]"
              />
            </label>

            <label className="block space-y-1 text-[#94a3b8]">
              <div className="flex justify-between">
                <span>Min Segment (px)</span>
                <span className="num text-[#cbd5e1]">{minLenPx}</span>
              </div>
              <input type="range" min={3} max={24} value={minLenPx} onChange={(e) => setMinLenPx(Number(e.target.value))} className="w-full accent-[#3b82f6]" />
            </label>

            <label className="block space-y-1 text-[#94a3b8]">
              <div className="flex justify-between">
                <span>Ortho Snap (±°)</span>
                <span className="num text-[#cbd5e1]">{orthoDeg}°</span>
              </div>
              <input type="range" min={0} max={15} value={orthoDeg} onChange={(e) => setOrthoDeg(Number(e.target.value))} className="w-full accent-[#3b82f6]" />
            </label>

            <label className="flex cursor-pointer items-center justify-between text-[#cbd5e1]">
              <span>Invert (dark bg)</span>
              <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} className="accent-[#3b82f6]" />
            </label>

            <label className="flex cursor-pointer items-center justify-between text-[#cbd5e1]">
              <span>Keep faded underlay</span>
              <input type="checkbox" checked={keepUnderlay} onChange={(e) => setKeepUnderlay(e.target.checked)} className="accent-[#3b82f6]" />
            </label>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={!bmp}
            onClick={() => {
              const u = buildUnderlay()
              if (u) onInsertUnderlayOnly(u)
            }}
            className="rounded-lg border border-[#334155] bg-[#1a2232] px-3 py-1.5 text-[11px] text-[#e2e8f0] hover:border-[#3b82f6] disabled:opacity-40"
          >
            Insert Underlay Only
          </button>
          <button
            type="button"
            disabled={!trace || !trace.entities.length}
            onClick={() => {
              if (!trace) return
              const u = keepUnderlay ? buildUnderlay() : null
              onInsertVectors(
                trace.entities,
                u,
                `TRACE: inserted ${trace.stats.mergedLines} vector wall line(s) on layer "TRACED" (${trace.stats.elapsedMs}ms).`,
              )
            }}
            className="rounded-lg bg-[#0891b2] px-4 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0e7490] disabled:opacity-40"
          >
            Trace &amp; Insert Vectors
          </button>
        </div>
      </div>
    </div>
  )
}

interface ActivityDiffDialogProps {
  doc: CadDocument
  docs: CadDocument[]
  snapshots: DrawingSnapshot[]
  diffReport: DrawingDiffReport | null
  onSaveSnapshot: (label?: string) => void
  onCompareSnapshot: (snap: DrawingSnapshot) => void
  onCompareDoc: (other: CadDocument) => void
  onCompareFile: (name: string, content: string) => void
  onRestoreSnapshot: (snap: DrawingSnapshot) => void
  onClearDiff: () => void
  onClose: () => void
}

export function ActivityDiffDialog({
  doc,
  docs,
  snapshots,
  diffReport,
  onSaveSnapshot,
  onCompareSnapshot,
  onCompareDoc,
  onCompareFile,
  onRestoreSnapshot,
  onClearDiff,
  onClose,
}: ActivityDiffDialogProps) {
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [snapLabel, setSnapLabel] = useState('')
  const otherDocs = docs.filter((d) => d.id !== doc.id)

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Activity Insights & Visual DXF Diff"
        className="flex max-h-[86vh] w-[min(95vw,740px)] flex-col rounded-xl border border-[#3b475f] bg-[#141923] p-4 text-xs text-[#e2e8f0] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={fileRef}
          type="file"
          accept=".dxf,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (!f) return
            const r = new FileReader()
            r.onload = () => onCompareFile(f.name, String(r.result ?? ''))
            r.readAsText(f)
            e.target.value = ''
          }}
        />
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Activity Insights &amp; Visual DXF Diff ({doc.name})</h2>
            <p className="text-[10px] text-[#94a3b8]">Compare against saved snapshots, open tabs, or DXF/JSON files — green=added, red=removed, amber=moved</p>
          </div>
          <button type="button" onClick={onClose} className="rounded px-2 py-0.5 text-[#94a3b8] hover:bg-[#1f293d] hover:text-white">×</button>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input
            value={snapLabel}
            onChange={(e) => setSnapLabel(e.target.value)}
            placeholder="Snapshot label (optional)"
            className="w-48 rounded-lg border border-[#2d374c] bg-[#0b0f17] px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-[#3b82f6]"
          />
          <button
            type="button"
            onClick={() => { onSaveSnapshot(snapLabel); setSnapLabel('') }}
            className="rounded-lg bg-[#2563eb] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1d4ed8]"
          >
            Save Snapshot
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="rounded-lg border border-[#334155] bg-[#1a2232] px-3 py-1.5 text-[11px] text-[#93c5fd] hover:border-[#3b82f6]"
          >
            Compare DXF / JSON File
          </button>
          {diffReport && (
            <button
              type="button"
              onClick={onClearDiff}
              className="ml-auto rounded-lg border border-[#7f1d1d] bg-[#2a1215] px-2.5 py-1.5 text-[10.5px] text-[#fca5a5] hover:bg-[#7f1d1d]"
            >
              Clear Overlay
            </button>
          )}
        </div>

        {diffReport && (
          <div className="mb-3 grid grid-cols-4 gap-2 text-center">
            <div className="rounded-lg border border-[#166534] bg-[#052e16]/70 py-1.5">
              <div className="num text-sm font-bold text-[#4ade80]">+{diffReport.added.length}</div>
              <div className="text-[9.5px] text-[#86efac]">Added</div>
            </div>
            <div className="rounded-lg border border-[#7f1d1d] bg-[#2a1215]/80 py-1.5">
              <div className="num text-sm font-bold text-[#f87171]">−{diffReport.removed.length}</div>
              <div className="text-[9.5px] text-[#fca5a5]">Removed</div>
            </div>
            <div className="rounded-lg border border-[#854d0e] bg-[#2a1f0b]/80 py-1.5">
              <div className="num text-sm font-bold text-[#fbbf24]">~{diffReport.moved.length}</div>
              <div className="text-[9.5px] text-[#fde047]">Moved / Edited</div>
            </div>
            <div className="rounded-lg border border-[#273041] bg-[#0b0f17] py-1.5">
              <div className="num text-sm font-bold text-[#cbd5e1]">{diffReport.unchangedCount}</div>
              <div className="text-[9.5px] text-[#94a3b8]">Unchanged</div>
            </div>
          </div>
        )}

        <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-[260px_1fr]">
          <div className="flex min-h-0 flex-col gap-2 overflow-y-auto rounded-lg border border-[#273041] bg-[#0b0f17] p-2">
            <div className="text-[9.5px] font-semibold uppercase tracking-wide text-[#94a3b8]">Revision Snapshots ({snapshots.length})</div>
            {!snapshots.length ? (
              <div className="py-3 text-center text-[10px] text-[#64748b]">No snapshots yet. Click Save Snapshot before editing.</div>
            ) : (
              [...snapshots].reverse().map((s) => (
                <div key={s.id} className="rounded border border-[#232c3d] bg-[#121824] p-2">
                  <div className="truncate font-medium text-white">{s.label}</div>
                  <div className="text-[9px] text-[#64748b]">{s.entityCount} ents · {new Date(s.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>
                  <div className="mt-1.5 flex gap-1">
                    <button type="button" onClick={() => onCompareSnapshot(s)} className="flex-1 rounded bg-[#1e3a5f] py-0.5 text-[9.5px] font-medium text-white hover:bg-[#2563eb]">
                      Compare
                    </button>
                    <button type="button" onClick={() => onRestoreSnapshot(s)} className="rounded border border-[#334155] px-2 py-0.5 text-[9.5px] text-[#cbd5e1] hover:border-[#4ade80]">
                      Restore
                    </button>
                  </div>
                </div>
              ))
            )}
            {otherDocs.length > 0 && (
              <>
                <div className="mt-1 border-t border-[#232c3d] pt-2 text-[9.5px] font-semibold uppercase tracking-wide text-[#94a3b8]">Open Tabs</div>
                {otherDocs.map((od) => (
                  <button
                    key={od.id}
                    type="button"
                    onClick={() => onCompareDoc(od)}
                    className="flex items-center justify-between rounded border border-[#232c3d] bg-[#121824] px-2 py-1 text-left text-[10px] hover:border-[#3b82f6]"
                  >
                    <span className="truncate text-white">{od.name}</span>
                    <span className="shrink-0 text-[9px] text-[#93c5fd]">{od.entities.length} ents</span>
                  </button>
                ))}
              </>
            )}
          </div>

          <div className="min-h-0 overflow-y-auto rounded-lg border border-[#273041] bg-[#0b0f17] p-2">
            <div className="mb-1.5 text-[9.5px] font-semibold uppercase tracking-wide text-[#94a3b8]">
              {diffReport ? `Entity Changes (${diffReport.baseLabel} → ${diffReport.targetLabel})` : 'Select a baseline to diff'}
            </div>
            {!diffReport ? (
              <div className="py-10 text-center text-[10.5px] text-[#64748b]">
                Pick a snapshot, tab, or external DXF file on the left to highlight added, removed, and moved geometry live on the canvas.
              </div>
            ) : diffReport.added.length + diffReport.removed.length + diffReport.moved.length === 0 ? (
              <div className="py-10 text-center text-[11px] text-[#86efac]">Identical — zero geometric differences detected.</div>
            ) : (
              <div className="space-y-1">
                {[...diffReport.added, ...diffReport.removed, ...diffReport.moved].map((entry) => {
                  const chip =
                    entry.kind === 'added'
                      ? 'bg-[#052e16] text-[#4ade80] border-[#166534]'
                      : entry.kind === 'removed'
                        ? 'bg-[#2a1215] text-[#f87171] border-[#7f1d1d]'
                        : 'bg-[#2a1f0b] text-[#fbbf24] border-[#854d0e]'
                  const lbl = entry.kind === 'added' ? 'ADD' : entry.kind === 'removed' ? 'DEL' : 'MOV'
                  return (
                    <div key={entry.key} className="flex items-center gap-2 rounded border border-[#1f293d] bg-[#101520] px-2 py-1 text-[10px]">
                      <span className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[8.5px] font-bold ${chip}`}>{lbl}</span>
                      <span className="shrink-0 font-semibold uppercase text-white">{entry.entityType}</span>
                      <span className="min-w-0 flex-1 truncate text-[#cbd5e1]">{entry.summary}</span>
                      <span className="shrink-0 text-[9px] text-[#64748b]">{entry.layerId}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
