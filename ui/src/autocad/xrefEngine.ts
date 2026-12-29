// Live XREF External Reference Underlay Manager (non-destructive faded background drawings)

import { importDxfFull } from './dxfIO'
import { nextId } from './geometry'
import type { CadEntity, CadLayer, XRefItem } from './types'

export function parseXrefFileContent(name: string, content: string, hostLayers: CadLayer[], opacity = 0.45): XRefItem {
  let entities: CadEntity[] = []
  if (name.toLowerCase().endsWith('.dxf')) {
    entities = importDxfFull(content, hostLayers).entities
  } else {
    const parsed = JSON.parse(content) as { entities?: CadEntity[] }
    if (Array.isArray(parsed.entities)) entities = parsed.entities
  }
  return {
    id: nextId('xref'),
    name,
    path: name,
    visible: true,
    entityCount: entities.length,
    opacity: Math.max(0.1, Math.min(1, opacity)),
    entities,
    loadedAt: new Date().toISOString(),
  }
}

export function toggleXrefVisibility(xrefs: XRefItem[], id: string): XRefItem[] {
  return xrefs.map((x) => (x.id === id ? { ...x, visible: !x.visible } : x))
}

export function setXrefOpacity(xrefs: XRefItem[], id: string, opacity: number): XRefItem[] {
  return xrefs.map((x) => (x.id === id ? { ...x, opacity: Math.max(0.1, Math.min(1, opacity)) } : x))
}

export function detachXref(xrefs: XRefItem[], id: string): XRefItem[] {
  return xrefs.filter((x) => x.id !== id)
}
