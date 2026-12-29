// Local autosave & tab/crash recovery (localStorage on web + atomic userData/autosave.json on Electron desktop)

import type { CadDocument } from './types'

export interface AutosavePayload {
  version: number
  savedAt: string
  activeDocId: string
  docs: CadDocument[]
}

const STORAGE_KEY = 'cadlab_workspace_autosave_v1'

type DesktopAutosaveApi = {
  autosaveLoad?: () => Promise<string | null>
  autosaveSave?: (content: string) => Promise<{ ok: boolean }>
}

function getDesktopApi(): DesktopAutosaveApi | undefined {
  return (window as unknown as { cadDesktop?: DesktopAutosaveApi }).cadDesktop
}

export function loadAutosaveSync(): AutosavePayload | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<AutosavePayload>
    if (!Array.isArray(parsed.docs) || !parsed.docs.length) return null
    return {
      version: Number(parsed.version) || 1,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
      activeDocId: typeof parsed.activeDocId === 'string' ? parsed.activeDocId : parsed.docs[0].id,
      docs: parsed.docs.map((d) => ({
        ...d,
        historyPast: [],
        historyFuture: [],
        txPast: [],
        txFuture: [],
      })),
    }
  } catch {
    return null
  }
}

export async function loadAutosaveDesktop(): Promise<AutosavePayload | null> {
  const api = getDesktopApi()
  if (!api?.autosaveLoad) return null
  try {
    const raw = await api.autosaveLoad()
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<AutosavePayload>
    if (!Array.isArray(parsed.docs) || !parsed.docs.length) return null
    return {
      version: Number(parsed.version) || 1,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
      activeDocId: typeof parsed.activeDocId === 'string' ? parsed.activeDocId : parsed.docs[0].id,
      docs: parsed.docs.map((d) => ({
        ...d,
        historyPast: [],
        historyFuture: [],
        txPast: [],
        txFuture: [],
      })),
    }
  } catch {
    return null
  }
}

export function saveAutosave(docs: CadDocument[], activeDocId: string): string {
  const savedAt = new Date().toISOString()
  // Strip undo/redo stacks and heavy raster dataUrls so localStorage stays lean and instant
  const slimDocs = docs.map((d) => ({
    ...d,
    historyPast: [],
    historyFuture: [],
    txPast: [],
    txFuture: [],
    rasters: d.rasters?.filter((r) => r.dataUrl.length < 120000),
  }))
  const json = JSON.stringify({ version: 1, savedAt, activeDocId, docs: slimDocs })
  try {
    window.localStorage.setItem(STORAGE_KEY, json)
  } catch {
    // Storage quota exceeded — desktop disk autosave still runs below
  }
  const api = getDesktopApi()
  if (api?.autosaveSave) {
    void api.autosaveSave(json).catch(() => {})
  }
  return savedAt
}

export function formatSavedTime(iso: string | null): string {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch {
    return 'saved'
  }
}
