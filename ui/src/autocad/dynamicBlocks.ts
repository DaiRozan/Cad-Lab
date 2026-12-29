// Dynamic/Parametric Block helpers: visibility states, lookup design tables, ATTRIB tags & BOM CSV export

import type { CadDocument, CadEntity } from './types'

export interface BlockDesignPreset {
  code: string
  label: string
  scale: number
  attribs: Record<string, string>
}

export const BLOCK_DESIGN_TABLES: Record<string, BlockDesignPreset[]> = {
  Door: [
    { code: 'D1', label: 'D1 · 900×2100 Single', scale: 2.35, attribs: { MARK: 'D1', SIZE: '900×2100', TYPE: 'Flush Wood', FIRE: '30m' } },
    { code: 'D2', label: 'D2 · 750×2100 Bath', scale: 1.95, attribs: { MARK: 'D2', SIZE: '750×2100', TYPE: 'WPC Waterproof', FIRE: 'N/A' } },
    { code: 'D3', label: 'D3 · 1200×2100 Main', scale: 3.1, attribs: { MARK: 'D3', SIZE: '1200×2100', TYPE: 'Teak Double', FIRE: '60m' } },
  ],
  Window: [
    { code: 'W1', label: 'W1 · 1500×1200 Std', scale: 2.8, attribs: { MARK: 'W1', SIZE: '1500×1200', TYPE: 'UPVC Sliding' } },
    { code: 'W2', label: 'W2 · 1200×1200 Bed', scale: 2.2, attribs: { MARK: 'W2', SIZE: '1200×1200', TYPE: 'UPVC Casement' } },
    { code: 'V1', label: 'V1 · 600×600 Vent', scale: 1.15, attribs: { MARK: 'V1', SIZE: '600×600', TYPE: 'Louvered Vent' } },
  ],
  Bed: [
    { code: 'B1', label: 'Queen (1500×2000)', scale: 1.9, attribs: { MARK: 'B1', SIZE: 'Queen' } },
    { code: 'B2', label: 'King (1800×2000)', scale: 2.15, attribs: { MARK: 'B2', SIZE: 'King' } },
  ],
}

export const BLOCK_VISIBILITY_STATES: Record<string, string[]> = {
  Door: ['Open 90°', 'Closed', 'Double Swing'],
  Window: ['Plan Glazing', 'Sliding', 'Fixed'],
}

export interface BomRow {
  blockName: string
  mark: string
  layer: string
  count: number
  sampleSize: string
  notes: string
}

export function buildBomSchedule(doc: CadDocument): BomRow[] {
  const groups = new Map<string, BomRow>()
  for (const e of doc.entities) {
    if (e.type !== 'block') continue
    const bn = e.blockName ?? 'BLOCK'
    const mark = e.attribs?.MARK ?? e.attribs?.TAG ?? '—'
    const size = e.attribs?.SIZE ?? `scale ${(e.scale ?? 1).toFixed(2)}`
    const notes = [e.attribs?.TYPE, e.attribs?.FIRE ? `Fire ${e.attribs.FIRE}` : undefined, e.attribs?.ROOM].filter(Boolean).join(', ')
    const key = `${bn}|${mark}|${e.layerId}`
    const hit = groups.get(key)
    if (hit) hit.count++
    else groups.set(key, { blockName: bn, mark, layer: e.layerId, count: 1, sampleSize: size, notes })
  }
  return Array.from(groups.values()).sort((a, b) => a.blockName.localeCompare(b.blockName) || a.mark.localeCompare(b.mark))
}

function csvCell(v: string | number): string {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function exportBomCsv(rows: BomRow[]): string {
  const header = 'Block,Mark,Layer,Qty,Size/Spec,Notes'
  const lines = rows.map((r) => [r.blockName, r.mark, r.layer, r.count, r.sampleSize, r.notes].map(csvCell).join(','))
  return [header, ...lines].join('\n') + '\n'
}

export function applyDesignPreset(e: CadEntity, preset: BlockDesignPreset): Partial<CadEntity> {
  return {
    scale: preset.scale,
    label: `${e.blockName ?? 'Block'} (${preset.code})`,
    attribs: { ...(e.attribs ?? {}), ...preset.attribs },
  }
}
