// Paper Space Layout, MVIEW viewports, Annotative Scale & Multi-Sheet Publish bundle engine

import { drawingBBox } from './geometry'
import { PAPER_SIZES_MM, type CadDocument, type CadEntity, type PaperViewport, type PlotStyleTable, type SheetMeta } from './types'

export const STANDARD_SCALES = [1, 10, 20, 25, 50, 100, 200]

export function defaultSheetMeta(doc: CadDocument, layout: 'Layout1' | 'Layout2'): SheetMeta {
  const b = drawingBBox(doc.entities)
  const cx = (b.minX + b.maxX) / 2
  const cy = (b.minY + b.maxY) / 2
  const paper = PAPER_SIZES_MM['ISO A3']
  const margin = 12
  const titleBlockH = 30
  const usableW = paper.w - margin * 2
  const usableH = paper.h - margin * 2 - titleBlockH - 4

  if (layout === 'Layout1') {
    const span = Math.max(8, b.maxX - b.minX, b.maxY - b.minY)
    const fitDenom = doc.units === 'mm' ? Math.max(10, Math.ceil(span / 200) * 10) : span > 26 ? 100 : 50
    return {
      layout,
      sheetCode: 'A01',
      sheetTitle: 'Overall Floor Plan',
      projectName: doc.name,
      drawnBy: 'Niss54',
      revision: 'R0',
      dateStr: new Date().toISOString().slice(0, 10),
      paperSize: 'ISO A3',
      viewports: [
        {
          id: 'vp_main_a01',
          title: 'FLOOR PLAN',
          xMm: margin,
          yMm: margin,
          wMm: usableW,
          hMm: usableH,
          centerWorld: { x: cx, y: cy },
          scaleDenom: fitDenom,
          locked: true,
          frozenLayerIds: [],
        },
      ],
    }
  }

  // Layout2 demonstrates multi-scale viewports side-by-side (1:100 Overall + 1:25 Detail)
  const leftW = Math.round(usableW * 0.58)
  const rightW = usableW - leftW - 6
  return {
    layout,
    sheetCode: 'A02',
    sheetTitle: 'Plan & Enlarged Detail',
    projectName: doc.name,
    drawnBy: 'Niss54',
    revision: 'R0',
    dateStr: new Date().toISOString().slice(0, 10),
    paperSize: 'ISO A3',
    viewports: [
      {
        id: 'vp_overall_a02',
        title: 'KEY PLAN',
        xMm: margin,
        yMm: margin,
        wMm: leftW,
        hMm: usableH,
        centerWorld: { x: cx, y: cy },
        scaleDenom: 100,
        locked: true,
        frozenLayerIds: ['hatch'],
      },
      {
        id: 'vp_detail_a02',
        title: 'ENLARGED DETAIL',
        xMm: margin + leftW + 6,
        yMm: margin,
        wMm: rightW,
        hMm: usableH,
        centerWorld: { x: cx, y: cy },
        scaleDenom: 25,
        locked: false,
        frozenLayerIds: [],
      },
    ],
  }
}

export function getSheetMeta(doc: CadDocument, layout: 'Layout1' | 'Layout2'): SheetMeta {
  return doc.layoutsMeta?.[layout] ?? defaultSheetMeta(doc, layout)
}

// Convert target paper text height (mm) into world units at viewport scaleDenom
export function annotativeWorldTextHeight(paperHeightMm: number, scaleDenom: number, units: CadDocument['units']): number {
  const worldMm = paperHeightMm * Math.max(1, scaleDenom)
  if (units === 'mm') return worldMm
  if (units === 'm') return worldMm / 1000
  return worldMm / 304.8 // feet
}

export function computeViewportWorldBox(vp: PaperViewport, units: CadDocument['units']): { minX: number; minY: number; w: number; h: number } {
  const factorMmToWorld = units === 'mm' ? 1 : units === 'm' ? 0.001 : 1 / 304.8
  // Map paper-space millimeters into world units using viewport scale denominator
  // Apply an ergonomic display baseline so architectural 30x20 ft plans frame nicely at 1:100
  const unitScale = units === 'ft' ? vp.scaleDenom * 0.0014 : vp.scaleDenom * factorMmToWorld * (units === 'm' ? 1 : 1)
  const w = Math.max(4, vp.wMm * unitScale)
  const h = Math.max(4, vp.hMm * unitScale)
  return { minX: vp.centerWorld.x - w / 2, minY: vp.centerWorld.y - h / 2, w, h }
}

export function renderEffectiveFontSize(e: CadEntity, fallback: number, vpScaleDenom: number | undefined, units: CadDocument['units']): number {
  if (vpScaleDenom && e.annotative) {
    // 2.5 mm crisp ISO paper height regardless of viewport scale!
    const scaled = annotativeWorldTextHeight(2.5, vpScaleDenom, units)
    return Math.max(0.01, scaled * (units === 'ft' ? 0.85 : 1))
  }
  return e.fontSize ?? fallback
}

// Build a standalone multi-sheet printable HTML bundle with embedded vector SVGs for Batch Publish
export function buildBatchPublishHtml(
  doc: CadDocument,
  sheetRenderers: { meta: SheetMeta; svgByViewport: Record<string, string> }[],
  plotTable: PlotStyleTable,
): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const pages = sheetRenderers
    .map(({ meta, svgByViewport }) => {
      const p = PAPER_SIZES_MM[meta.paperSize]
      const vps = meta.viewports
        .map((vp) => {
          const svg = svgByViewport[vp.id] ?? ''
          return `<div class="vp" style="left:${vp.xMm}mm;top:${vp.yMm}mm;width:${vp.wMm}mm;height:${vp.hMm}mm;">
            ${svg}
            <div class="vp-label">${esc(vp.title)} &nbsp;·&nbsp; SCALE 1:${vp.scaleDenom}${vp.locked ? ' [LOCKED]' : ''}</div>
          </div>`
        })
        .join('\n')
      return `<section class="sheet" style="width:${p.w}mm;height:${p.h}mm;">
        <div class="border"></div>
        ${vps}
        <div class="titleblock">
          <div><small>PROJECT</small><strong>${esc(meta.projectName)}</strong></div>
          <div><small>SHEET</small><strong>${esc(meta.sheetCode)} — ${esc(meta.sheetTitle)}</strong></div>
          <div><small>DRAWN BY</small><span>${esc(meta.drawnBy)}</span></div>
          <div><small>REV / DATE</small><span>${esc(meta.revision)} · ${esc(meta.dateStr)}</span></div>
          <div><small>PLOT STYLE</small><span>${esc(plotTable.name)}</span></div>
        </div>
      </section>`
    })
    .join('\n')

  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${esc(doc.name)} — Sheet Set Publish</title>
<style>
*{box-sizing:border-box;margin:0;padding:0;font-family:Inter,Arial,sans-serif}
body{background:#111827;padding:16px;display:flex;flex-direction:column;gap:20px;align-items:center}
.sheet{position:relative;background:#fff;box-shadow:0 12px 36px rgba(0,0,0,.45);page-break-after:always;overflow:hidden}
.border{position:absolute;inset:8mm;border:0.5mm solid #0f172a;pointer-events:none}
.vp{position:absolute;border:0.35mm solid #334155;overflow:hidden;background:#fff}
.vp svg{width:100%;height:100%;display:block}
.vp-label{position:absolute;bottom:2mm;left:3mm;background:rgba(255,255,255,.92);padding:0.5mm 2mm;font-size:2.4mm;font-weight:700;color:#0f172a;border:0.2mm solid #94a3b8}
.titleblock{position:absolute;left:12mm;right:12mm;bottom:10mm;height:22mm;border:0.45mm solid #0f172a;display:grid;grid-template-columns:1.6fr 2fr 1fr 1.1fr 1.1fr;align-items:center;background:#f8fafc}
.titleblock>div{padding:0 3mm;border-right:0.25mm solid #cbd5e1;display:flex;flex-direction:column;gap:1mm;font-size:3mm;color:#0f172a}
.titleblock>div:last-child{border-right:0}
.titleblock small{font-size:1.8mm;letter-spacing:.08em;color:#64748b;font-weight:700}
@media print{body{background:#fff;padding:0;gap:0}.sheet{box-shadow:none}}
</style></head><body>${pages}</body></html>`
}
