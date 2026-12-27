// Real AutoCAD DXF R2000 (AC1015) exporter and lightweight importer for desktop/web CAD interoperability

import { blockArcPath, getBlockDef } from './blocks'
import { buildRevCloudPath, computeAngleDeg, drawingBBox, formatFeetInches, nextId, resolveColor } from './geometry'
import type { CadDocument, CadEntity, CadLayer } from './types'

const HEX_TO_ACI: Record<string, number> = {
  '#f87171': 1,
  '#ef4444': 1,
  '#fde047': 2,
  '#fbbf24': 2,
  '#4ade80': 3,
  '#34d399': 3,
  '#38bdf8': 4,
  '#60a5fa': 5,
  '#818cf8': 5,
  '#e879f9': 6,
  '#f1f5f9': 7,
  '#f8fafc': 7,
  '#e2e8f0': 7,
  '#94a3b8': 8,
}

function aciForHex(hex: string): number {
  return HEX_TO_ACI[hex.toLowerCase()] ?? 7
}

function lineEnt(layer: string, x1: number, y1: number, x2: number, y2: number): string[] {
  return [
    '0', 'LINE',
    '8', layer,
    '10', x1.toFixed(4),
    '20', y1.toFixed(4),
    '30', '0',
    '11', x2.toFixed(4),
    '21', y2.toFixed(4),
    '31', '0',
  ]
}

export function exportDocToDxf(doc: CadDocument): string {
  const out: string[] = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1015',
    '9', '$INSUNITS', '70', doc.units === 'mm' ? '4' : doc.units === 'ft' ? '2' : '6',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LAYER', '70', String(doc.layers.length),
  ]

  for (const l of doc.layers) {
    out.push('0', 'LAYER', '2', l.name, '70', l.frozen ? '1' : '0', '62', String(l.visible ? aciForHex(l.color) : -aciForHex(l.color)), '6', l.linetype.toUpperCase())
  }
  out.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES')

  const layerName = (id: string) => doc.layers.find((l) => l.id === id)?.name ?? '0'

  for (const e of doc.entities) {
    const ln = layerName(e.layerId)
    if (e.type === 'line') {
      out.push(...lineEnt(ln, e.x ?? 0, e.y ?? 0, e.x2 ?? 0, e.y2 ?? 0))
    } else if (e.type === 'rect') {
      const x = e.x ?? 0
      const y = e.y ?? 0
      const w = e.w ?? 0
      const h = e.h ?? 0
      out.push('0', 'LWPOLYLINE', '8', ln, '90', '4', '70', '1', '10', x.toFixed(4), '20', y.toFixed(4), '10', (x + w).toFixed(4), '20', y.toFixed(4), '10', (x + w).toFixed(4), '20', (y + h).toFixed(4), '10', x.toFixed(4), '20', (y + h).toFixed(4))
    } else if ((e.type === 'polyline' || e.type === 'spline' || e.type === 'hatch') && e.points?.length) {
      out.push('0', 'LWPOLYLINE', '8', ln, '90', String(e.points.length), '70', e.closed ? '1' : '0')
      for (const p of e.points) out.push('10', p.x.toFixed(4), '20', p.y.toFixed(4))
    } else if (e.type === 'circle') {
      out.push('0', 'CIRCLE', '8', ln, '10', (e.x ?? 0).toFixed(4), '20', (e.y ?? 0).toFixed(4), '30', '0', '40', (e.r ?? 0.5).toFixed(4))
    } else if (e.type === 'arc') {
      const sDeg = ((e.startAngle ?? 0) * 180) / Math.PI
      const eDeg = ((e.endAngle ?? Math.PI / 2) * 180) / Math.PI
      out.push('0', 'ARC', '8', ln, '10', (e.x ?? 0).toFixed(4), '20', (e.y ?? 0).toFixed(4), '30', '0', '40', (e.r ?? 1).toFixed(4), '50', sDeg.toFixed(2), '51', eDeg.toFixed(2))
    } else if (e.type === 'text') {
      out.push('0', 'TEXT', '8', ln, '10', (e.x ?? 0).toFixed(4), '20', (e.y ?? 0).toFixed(4), '30', '0', '40', (e.fontSize ?? 0.35).toFixed(3), '1', e.text ?? '')
    } else if (e.type === 'point') {
      out.push('0', 'POINT', '8', ln, '10', (e.x ?? 0).toFixed(4), '20', (e.y ?? 0).toFixed(4), '30', '0')
    } else if (e.type === 'dimension') {
      const x1 = e.x ?? 0
      const y1 = e.y ?? 0
      const x2 = e.x2 ?? 0
      const y2 = e.y2 ?? 0
      const len = Math.hypot(x2 - x1, y2 - y1)
      out.push(...lineEnt(ln, x1, y1, x2, y2))
      out.push('0', 'TEXT', '8', ln, '10', ((x1 + x2) / 2).toFixed(4), '20', ((y1 + y2) / 2 + (e.dimOffset ?? 0.8)).toFixed(4), '30', '0', '40', '0.28', '1', `${len.toFixed(2)} ${doc.units}`)
    } else if (e.type === 'block') {
      out.push('0', 'TEXT', '8', ln, '10', (e.x ?? 0).toFixed(4), '20', (e.y ?? 0).toFixed(4), '30', '0', '40', '0.25', '1', `[${e.blockName ?? 'BLOCK'}]`)
    }
  }

  out.push('0', 'ENDSEC', '0', 'EOF')
  return out.join('\n') + '\n'
}

function escXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function exportDocToSvg(doc: CadDocument, monochrome = false): string {
  const stroke = (el: CadEntity) => (monochrome ? '#111827' : resolveColor(el, doc.layers))
  const visible = new Set(doc.layers.filter((l) => l.visible && !l.frozen).map((l) => l.id))
  const ents = doc.entities.filter((e) => visible.has(e.layerId))
  const bbox = drawingBBox(ents)
  const rawW = Math.max(8, bbox.maxX - bbox.minX)
  const rawH = Math.max(6, bbox.maxY - bbox.minY)
  const pad = Math.max(2, Math.max(rawW, rawH) * 0.14)
  const minX = bbox.minX - pad
  const minY = bbox.minY - pad
  const maxX = bbox.maxX + pad
  const maxY = bbox.maxY + pad
  const maxSpan = Math.max(rawW, rawH)
  const sw = Math.max(0.03, maxSpan * 0.0028)
  const swHeavy = sw * 1.45

  const body = ents
    .map((e) => {
      const c = stroke(e)
      if (e.type === 'line') return `<line x1="${e.x}" y1="${-(e.y ?? 0)}" x2="${e.x2}" y2="${-(e.y2 ?? 0)}" stroke="${c}" stroke-width="${sw}"/>`
      if (e.type === 'rect') {
        const fill = e.hatchPattern === 'solid' ? (monochrome ? '#e5e7eb' : c) : 'none'
        return `<rect x="${e.x}" y="${-((e.y ?? 0) + (e.h ?? 0))}" width="${e.w}" height="${e.h}" fill="${fill}" fill-opacity="${e.hatchPattern === 'solid' ? '0.65' : '0'}" stroke="${c}" stroke-width="${e.layerId === 'walls' ? swHeavy : sw}"/>`
      }
      if (e.type === 'revcloud') {
        const d = buildRevCloudPath(e.x ?? 0, -((e.y ?? 0) + (e.h ?? 0)), e.w ?? 2, e.h ?? 2, 1.0)
        return `<path d="${d}" fill="none" stroke="${c}" stroke-width="${sw}"/>`
      }
      if (e.type === 'angular_dim') {
        const vx = e.x ?? 0, vy = e.y ?? 0, ax = e.x2 ?? vx + 2, ay = e.y2 ?? vy, bx = e.x3 ?? vx, by = e.y3 ?? vy + 2
        const deg = computeAngleDeg({ x: vx, y: vy }, { x: ax, y: ay }, { x: bx, y: by })
        const r = Math.min(2.6, Math.max(0.8, Math.hypot(ax - vx, ay - vy) * 0.4))
        const fs = Math.max(0.32, maxSpan * 0.024)
        return `<g stroke="${c}" stroke-width="${sw * 0.8}" fill="${c}"><line x1="${vx}" y1="${-vy}" x2="${ax}" y2="${-ay}"/><line x1="${vx}" y1="${-vy}" x2="${bx}" y2="${-by}"/><circle cx="${vx}" cy="${-vy}" r="${r}" fill="none" stroke-dasharray="0.2 0.2"/><text x="${vx + r * 0.8}" y="${-(vy + r * 0.5)}" font-size="${fs}" stroke="none">${deg.toFixed(1)}°</text></g>`
      }
      if (e.type === 'block') {
        const def = getBlockDef(e.blockName)
        if (!def) return ''
        const sc = e.scale ?? 1
        const rot = -((e.rotation ?? 0) * 180) / Math.PI
        const inner = def.shapes
          .map((s) =>
            s.kind === 'rect'
              ? `<rect x="${s.x}" y="${-(s.y + s.h)}" width="${s.w}" height="${s.h}" fill="none" stroke="${c}" stroke-width="${sw / sc}"/>`
              : s.kind === 'circle'
                ? `<circle cx="${s.cx}" cy="${-s.cy}" r="${s.r}" fill="none" stroke="${c}" stroke-width="${sw / sc}"/>`
                : s.kind === 'line'
                  ? `<line x1="${s.x1}" y1="${-s.y1}" x2="${s.x2}" y2="${-s.y2}" stroke="${c}" stroke-width="${sw / sc}"/>`
                  : `<path d="${blockArcPath(s.cx, -s.cy, s.r, -s.endDeg, -s.startDeg)}" fill="none" stroke="${c}" stroke-width="${sw / sc}"/>`,
          )
          .join('')
        return `<g transform="translate(${e.x ?? 0}, ${-(e.y ?? 0)}) rotate(${rot}) scale(${sc})">${inner}</g>`
      }
      if (e.type === 'circle') return `<circle cx="${e.x}" cy="${-(e.y ?? 0)}" r="${e.r}" fill="none" stroke="${c}" stroke-width="${sw}"/>`
      if (e.type === 'arc') {
        const cx = e.x ?? 0
        const cy = e.y ?? 0
        const r = e.r ?? 1
        const sa = e.startAngle ?? 0
        const ea = e.endAngle ?? Math.PI / 2
        const x1 = cx + r * Math.cos(sa)
        const y1 = cy + r * Math.sin(sa)
        const x2 = cx + r * Math.cos(ea)
        const y2 = cy + r * Math.sin(ea)
        const large = Math.abs(ea - sa) > Math.PI ? 1 : 0
        return `<path d="M ${x1} ${-y1} A ${r} ${r} 0 ${large} 0 ${x2} ${-y2}" fill="none" stroke="${c}" stroke-width="${sw}"/>`
      }
      if ((e.type === 'polyline' || e.type === 'spline') && e.points?.length) {
        const pts = e.points.map((p) => `${p.x},${-p.y}`).join(' ')
        return e.closed
          ? `<polygon points="${pts}" fill="none" stroke="${c}" stroke-width="${sw}"/>`
          : `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="${sw}"/>`
      }
      if (e.type === 'text') {
        const fs = e.fontSize ?? maxSpan * 0.024
        return `<text x="${e.x}" y="${-(e.y ?? 0)}" fill="${c}" font-size="${fs}" text-anchor="middle" font-family="Arial, sans-serif">${escXml(e.text ?? '')}</text>`
      }
      if (e.type === 'dimension') {
        const x1 = e.x ?? 0
        const y1 = e.y ?? 0
        const x2 = e.x2 ?? x1
        const y2 = e.y2 ?? y1
        const off = e.dimOffset ?? Math.max(1.2, maxSpan * 0.055)
        const dx = x2 - x1
        const dy = y2 - y1
        const len = Math.hypot(dx, dy) || 1
        const nx = -dy / len
        const ny = dx / len
        const ax1 = x1 + nx * off
        const ay1 = y1 + ny * off
        const ax2 = x2 + nx * off
        const ay2 = y2 + ny * off
        const label = e.text || (doc.units === 'ft' ? formatFeetInches(len) : `${len.toFixed(2)} ${doc.units}`)
        const fs = Math.max(0.32, maxSpan * 0.026)
        return `<g stroke="${c}" stroke-width="${sw * 0.75}" fill="${c}">
          <line x1="${x1}" y1="${-y1}" x2="${ax1}" y2="${-ay1}" stroke-opacity="0.7"/>
          <line x1="${x2}" y1="${-y2}" x2="${ax2}" y2="${-ay2}" stroke-opacity="0.7"/>
          <line x1="${ax1}" y1="${-ay1}" x2="${ax2}" y2="${-ay2}"/>
          <circle cx="${ax1}" cy="${-ay1}" r="${sw * 1.9}"/>
          <circle cx="${ax2}" cy="${-ay2}" r="${sw * 1.9}"/>
          <text x="${(ax1 + ax2) / 2}" y="${-((ay1 + ay2) / 2) - fs * 0.35}" font-size="${fs}" stroke="none" text-anchor="middle" font-family="Arial, sans-serif">${escXml(label)}</text>
        </g>`
      }
      return ''
    })
    .join('\n')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" viewBox="${minX} ${-maxY} ${maxX - minX} ${maxY - minY}" style="background:${monochrome ? '#fff' : '#0f1218'}">\n${body}\n</svg>`
}

// Lightweight DXF ASCII importer for LINE, LWPOLYLINE, CIRCLE, TEXT
export function importDxfText(content: string, existingLayers: CadLayer[]): CadEntity[] {
  const lines = content.split(/\r?\n/).map((s) => s.trim())
  const entities: CadEntity[] = []
  let inEntities = false
  let i = 0
  const layerIdByName = (name: string) =>
    existingLayers.find((l) => l.name.toLowerCase() === name.toLowerCase())?.id ?? '0'

  while (i + 1 < lines.length) {
    const code = lines[i]
    const val = lines[i + 1]
    if (code === '2' && val === 'ENTITIES') {
      inEntities = true
      i += 2
      continue
    }
    if (inEntities && code === '0' && val === 'ENDSEC') break
    if (inEntities && code === '0') {
      const kind = val
      i += 2
      const pairs: [string, string][] = []
      while (i + 1 < lines.length && lines[i] !== '0') {
        pairs.push([lines[i], lines[i + 1]])
        i += 2
      }
      const get = (c: string, d = 0) => {
        const hit = pairs.find((p) => p[0] === c)
        return hit ? Number(hit[1]) : d
      }
      const getStr = (c: string, d = '') => pairs.find((p) => p[0] === c)?.[1] ?? d
      const layerId = layerIdByName(getStr('8', '0'))
      const common = {
        id: nextId('imp'),
        layerId,
        color: 'ByLayer',
        linetype: 'ByLayer' as const,
        lineweight: 0,
        transparency: 0,
        material: 'ByLayer',
        thickness: layerId === 'walls' ? 2.85 : 0,
      }
      if (kind === 'LINE') {
        entities.push({ ...common, type: 'line', x: get('10'), y: get('20'), x2: get('11'), y2: get('21') })
      } else if (kind === 'CIRCLE') {
        entities.push({ ...common, type: 'circle', x: get('10'), y: get('20'), r: Math.max(0.05, get('40', 0.5)) })
      } else if (kind === 'TEXT') {
        entities.push({ ...common, type: 'text', x: get('10'), y: get('20'), fontSize: Math.max(0.15, get('40', 0.3)), text: getStr('1', '') })
      } else if (kind === 'LWPOLYLINE') {
        const pts: { x: number; y: number }[] = []
        for (let k = 0; k < pairs.length; k++) {
          if (pairs[k][0] === '10') {
            const x = Number(pairs[k][1])
            const nextY = pairs[k + 1]?.[0] === '20' ? Number(pairs[k + 1][1]) : 0
            pts.push({ x, y: nextY })
          }
        }
        if (pts.length >= 2) {
          const closed = (get('70', 0) & 1) === 1
          entities.push({ ...common, type: 'polyline', points: pts, closed })
        }
      }
      continue
    }
    i += 2
  }
  return entities
}
