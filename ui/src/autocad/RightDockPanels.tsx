import { useState } from 'react'
import { InputPromptDialog } from './CadDialogs'
import { BLOCK_DESIGN_TABLES, BLOCK_VISIBILITY_STATES, applyDesignPreset } from './dynamicBlocks'
import QuickCalc from './QuickCalc'
import { VISUAL_STYLES, type CadDocument, type CadEntity, type CadLayer, type Linetype, type VisualStyle } from './types'

interface Props {
  doc: CadDocument
  selectedEntity: CadEntity | null
  selectedCount: number
  centerWorld: { x: number; y: number; w: number; h: number }
  onUpdateSelected: (patch: Partial<CadEntity>) => void
  onUpdateLayer: (layerId: string, patch: Partial<CadLayer>) => void
  onAddLayer: (name: string) => void
  onDeleteLayer: (layerId: string) => void
  onSetActiveLayer: (layerId: string) => void
  onSetVisualStyle: (style: VisualStyle) => void
  onSendCalcToCmd: (val: string) => void
}

export default function RightDockPanels({
  doc,
  selectedEntity,
  selectedCount,
  centerWorld,
  onUpdateSelected,
  onUpdateLayer,
  onAddLayer,
  onDeleteLayer,
  onSetActiveLayer,
  onSetVisualStyle,
  onSendCalcToCmd,
}: Props) {
  const [layerQuery, setLayerQuery] = useState('')
  const [addingLayer, setAddingLayer] = useState(false)
  const [newAttrKey, setNewAttrKey] = useState('')
  const [newAttrVal, setNewAttrVal] = useState('')
  const filteredLayers = doc.layers.filter((l) => l.name.toLowerCase().includes(layerQuery.trim().toLowerCase()))

  return (
    <div className="hidden shrink-0 border-l border-[#273041] bg-[#131823] text-[10px] lg:flex">
      {/* Inner Column: Properties */}
      <aside className="flex w-[198px] min-w-0 flex-col border-r border-[#242c3c]">
        <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#242c3c] px-2.5 text-[11px] font-semibold text-[#e6ecf5]">
          <span>Properties</span>
          <span className="text-[10px] text-[#64748b]">⊞</span>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto overflow-x-hidden p-2">
          <div className="rounded border border-[#2d374c] bg-[#0b0f17] px-2 py-1 text-[10px] font-medium text-[#e2e8f0]">
            {selectedEntity
              ? selectedEntity.label || selectedEntity.type.toUpperCase()
              : selectedCount > 1
                ? `${selectedCount} objects selected`
                : 'No selection'}
          </div>

          <div className="space-y-1.5">
            <div className="text-[9.5px] font-semibold uppercase tracking-wide text-[#94a3b8]">▾ General</div>
            <label className="grid grid-cols-[68px_1fr] items-center gap-1 text-[#9aa6ba]">
              <span>Color</span>
              <div className="flex items-center gap-1">
                <input
                  type="color"
                  disabled={!selectedEntity}
                  value={selectedEntity && selectedEntity.color !== 'ByLayer' ? selectedEntity.color : '#cbd5e1'}
                  onChange={(e) => onUpdateSelected({ color: e.target.value })}
                  className="h-4 w-5 cursor-pointer rounded border border-[#2d374c] bg-transparent p-0"
                />
                <span className="truncate text-[#e2e8f0]">
                  {selectedEntity?.color ?? 'ByLayer'}
                </span>
              </div>
            </label>

            <label className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-1.5 text-[#9aa6ba]">
              <span>Layer</span>
              <select
                value={selectedEntity ? selectedEntity.layerId : doc.activeLayerId}
                onChange={(e) =>
                  selectedEntity ? onUpdateSelected({ layerId: e.target.value }) : onSetActiveLayer(e.target.value)
                }
                className="min-w-0 w-full rounded border border-[#2d374c] bg-[#0b0f17] px-1.5 py-0.5 text-[#e2e8f0]"
              >
                {doc.layers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-1.5 text-[#9aa6ba]">
              <span>Linetype</span>
              <select
                disabled={!selectedEntity}
                value={selectedEntity?.linetype ?? 'ByLayer'}
                onChange={(e) => onUpdateSelected({ linetype: e.target.value as Linetype })}
                className="min-w-0 w-full rounded border border-[#2d374c] bg-[#0b0f17] px-1.5 py-0.5 text-[#e2e8f0]"
              >
                {(['ByLayer', 'Continuous', 'Dashed', 'Center', 'Hidden'] as Linetype[]).map((lt) => (
                  <option key={lt} value={lt}>{lt}</option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-1.5 text-[#9aa6ba]">
              <span>LT Scale</span>
              <span className="num text-[#e2e8f0]">1.0000</span>
            </div>

            <label className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-1.5 text-[#9aa6ba]">
              <span>Lineweight</span>
              <input
                type="number"
                step="0.05"
                min="0"
                disabled={!selectedEntity}
                value={selectedEntity?.lineweight ?? 0}
                onChange={(e) => onUpdateSelected({ lineweight: Math.max(0, Number(e.target.value) || 0) })}
                className="min-w-0 w-full rounded border border-[#2d374c] bg-[#0b0f17] px-1.5 py-0.5 text-[#e2e8f0]"
              />
            </label>

            <label className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-1.5 text-[#9aa6ba]">
              <span>Thickness</span>
              <input
                type="number"
                step="0.5"
                min="0"
                disabled={!selectedEntity}
                value={selectedEntity?.thickness ?? 0}
                onChange={(e) => onUpdateSelected({ thickness: Math.max(0, Number(e.target.value) || 0) })}
                className="min-w-0 w-full rounded border border-[#2d374c] bg-[#0b0f17] px-1.5 py-0.5 text-[#e2e8f0]"
              />
            </label>

            {selectedEntity && ['text', 'dimension', 'leader', 'angular_dim'].includes(selectedEntity.type) && (
              <label className="flex cursor-pointer items-center justify-between text-[#9aa6ba]">
                <span>Annotative</span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedEntity.annotative)}
                  onChange={(e) => onUpdateSelected({ annotative: e.target.checked })}
                  className="accent-[#3b82f6]"
                />
              </label>
            )}
          </div>

          <div className="space-y-1.5 border-t border-[#242c3c] pt-2">
            <div className="text-[9.5px] font-semibold uppercase tracking-wide text-[#94a3b8]">▾ 3D Visualization</div>
            <div className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-1.5 text-[#9aa6ba]">
              <span>Material</span>
              <span className="truncate text-[#e2e8f0]">{selectedEntity?.material ?? 'ByLayer'}</span>
            </div>
            <label className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-1.5 text-[#9aa6ba]">
              <span>Visual Style</span>
              <select
                value={doc.visualStyle}
                onChange={(e) => onSetVisualStyle(e.target.value as VisualStyle)}
                className="min-w-0 w-full truncate rounded border border-[#2d374c] bg-[#0b0f17] px-1.5 py-0.5 text-[9.5px] text-[#93c5fd]"
              >
                {VISUAL_STYLES.map((vs) => (
                  <option key={vs} value={vs}>{vs}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-1 border-t border-[#242c3c] pt-2">
            <div className="text-[9.5px] font-semibold uppercase tracking-wide text-[#94a3b8]">▾ View</div>
            <div className="grid grid-cols-[68px_1fr] text-[#9aa6ba]">
              <span>Center X</span>
              <span className="num text-right text-[#e2e8f0]">{centerWorld.x.toFixed(4)}</span>
            </div>
            <div className="grid grid-cols-[68px_1fr] text-[#9aa6ba]">
              <span>Center Y</span>
              <span className="num text-right text-[#e2e8f0]">{centerWorld.y.toFixed(4)}</span>
            </div>
            <div className="grid grid-cols-[68px_1fr] text-[#9aa6ba]">
              <span>Center Z</span>
              <span className="num text-right text-[#e2e8f0]">0.0000</span>
            </div>
            <div className="grid grid-cols-[68px_1fr] text-[#9aa6ba]">
              <span>Height</span>
              <span className="num text-right text-[#e2e8f0]">{centerWorld.h.toFixed(2)}</span>
            </div>
            <div className="grid grid-cols-[68px_1fr] text-[#9aa6ba]">
              <span>Width</span>
              <span className="num text-right text-[#e2e8f0]">{centerWorld.w.toFixed(2)}</span>
            </div>
            {selectedEntity?.type === 'hatch' && selectedEntity.hatchArea !== undefined && (
              <>
                <div className="mt-1 border-t border-[#242c3c] pt-1 text-[9.5px] font-semibold uppercase tracking-wide text-[#94a3b8]">▾ Section Props</div>
                <div className="grid grid-cols-[60px_1fr] text-[#9aa6ba]">
                  <span>Area</span>
                  <span className="num text-right text-[#4ade80]">{selectedEntity.hatchArea.toFixed(2)}</span>
                </div>
                {selectedEntity.hatchCentroid && (
                  <div className="grid grid-cols-[60px_1fr] text-[#9aa6ba]">
                    <span>Centroid</span>
                    <span className="num text-right text-[#e2e8f0]">{selectedEntity.hatchCentroid.x.toFixed(1)}, {selectedEntity.hatchCentroid.y.toFixed(1)}</span>
                  </div>
                )}
                {selectedEntity.hatchInertia && (
                  <>
                    <div className="grid grid-cols-[60px_1fr] text-[#9aa6ba]">
                      <span>Ixx</span>
                      <span className="num text-right text-[#93c5fd]">{selectedEntity.hatchInertia.ixx.toFixed(1)}</span>
                    </div>
                    <div className="grid grid-cols-[60px_1fr] text-[#9aa6ba]">
                      <span>Iyy</span>
                      <span className="num text-right text-[#93c5fd]">{selectedEntity.hatchInertia.iyy.toFixed(1)}</span>
                    </div>
                  </>
                )}
              </>
            )}
            {selectedEntity?.type === 'block' && (() => {
              const bName = selectedEntity.blockName ?? ''
              const presets = BLOCK_DESIGN_TABLES[bName] ?? []
              const visStates = BLOCK_VISIBILITY_STATES[bName] ?? []
              const attribs = selectedEntity.attribs ?? {}
              return (
                <>
                  <div className="mt-1 border-t border-[#242c3c] pt-1 text-[9.5px] font-semibold uppercase tracking-wide text-[#94a3b8]">▾ Block / Attributes</div>
                  {presets.length > 0 && (
                    <label className="grid grid-cols-[54px_minmax(0,1fr)] items-center gap-1 text-[#9aa6ba]">
                      <span>Preset</span>
                      <select
                        value=""
                        onChange={(e) => {
                          const p = presets.find((x) => x.code === e.target.value)
                          if (p) onUpdateSelected(applyDesignPreset(selectedEntity, p))
                        }}
                        className="min-w-0 w-full rounded border border-[#2d374c] bg-[#0b0f17] px-1 py-0.5 text-[9.5px] text-[#93c5fd]"
                      >
                        <option value="">Choose {bName}…</option>
                        {presets.map((p) => (
                          <option key={p.code} value={p.code}>{p.label}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {visStates.length > 0 && (
                    <label className="grid grid-cols-[54px_minmax(0,1fr)] items-center gap-1 text-[#9aa6ba]">
                      <span>State</span>
                      <select
                        value={selectedEntity.visibilityState ?? visStates[0]}
                        onChange={(e) => onUpdateSelected({ visibilityState: e.target.value })}
                        className="min-w-0 w-full rounded border border-[#2d374c] bg-[#0b0f17] px-1 py-0.5 text-[9.5px] text-[#cbd5e1]"
                      >
                        {visStates.map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {Object.entries(attribs).map(([k, v]) => (
                    <label key={k} className="grid grid-cols-[54px_minmax(0,1fr)] items-center gap-1 text-[#9aa6ba]">
                      <span className="truncate" title={k}>{k}</span>
                      <input
                        value={v}
                        onChange={(e) => onUpdateSelected({ attribs: { ...attribs, [k]: e.target.value } })}
                        className="min-w-0 w-full rounded border border-[#2d374c] bg-[#0b0f17] px-1 py-0.5 text-right text-[9.5px] text-[#fde047] outline-none focus:border-[#3b82f6]"
                      />
                    </label>
                  ))}
                  <form
                    className="flex items-center gap-1 pt-0.5"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const k = newAttrKey.trim().toUpperCase()
                      if (!k) return
                      onUpdateSelected({ attribs: { ...attribs, [k]: newAttrVal.trim() } })
                      setNewAttrKey('')
                      setNewAttrVal('')
                    }}
                  >
                    <input
                      value={newAttrKey}
                      onChange={(e) => setNewAttrKey(e.target.value)}
                      placeholder="KEY"
                      className="w-12 rounded border border-[#2d374c] bg-[#0b0f17] px-1 py-0.5 text-[9px] text-white outline-none"
                    />
                    <input
                      value={newAttrVal}
                      onChange={(e) => setNewAttrVal(e.target.value)}
                      placeholder="value"
                      className="min-w-0 flex-1 rounded border border-[#2d374c] bg-[#0b0f17] px-1 py-0.5 text-[9px] text-[#fde047] outline-none"
                    />
                    <button
                      type="submit"
                      title="Add ATTRIB tag"
                      className="rounded border border-[#2e3a52] bg-[#192233] px-1.5 py-0.5 text-[9px] text-[#93c5fd] hover:border-[#3b82f6]"
                    >
                      +
                    </button>
                  </form>
                </>
              )
            })()}
          </div>
        </div>
      </aside>

      {/* Outer Column: Layers (top) + Calculator (bottom) */}
      <aside className="hidden w-[206px] min-w-0 flex-col xl:flex">
        {/* Layers Panel */}
        <div className="flex min-h-0 flex-[1.2] flex-col border-b border-[#242c3c]">
          <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#242c3c] px-2.5 text-[11px] font-semibold text-[#e6ecf5]">
            <span>Layers</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="New Layer"
                onClick={() => setAddingLayer(true)}
                className="rounded border border-[#2e3a52] bg-[#192233] px-1.5 py-0.5 text-[9px] text-[#93c5fd] hover:border-[#3b82f6]"
              >
                +
              </button>
              <button
                type="button"
                title="Delete Active Layer"
                onClick={() => onDeleteLayer(doc.activeLayerId)}
                className="rounded border border-[#2e3a52] bg-[#192233] px-1.5 py-0.5 text-[9px] text-[#fca5a5] hover:border-[#ef4444]"
              >
                −
              </button>
            </div>
          </div>

          <div className="border-b border-[#242c3c] p-1.5">
            <input
              value={layerQuery}
              onChange={(e) => setLayerQuery(e.target.value)}
              placeholder="Search Layers..."
              className="w-full rounded border border-[#2d374c] bg-[#0b0f17] px-2 py-0.5 text-[10px] text-white outline-none placeholder:text-[#64748b] focus:border-[#3b82f6]"
            />
          </div>

          <div className="flex-1 overflow-y-auto px-1 py-1">
            {filteredLayers.map((l) => {
              const active = l.id === doc.activeLayerId
              return (
                <div
                  key={l.id}
                  onClick={() => onSetActiveLayer(l.id)}
                  className={`flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-[10px] transition ${
                    active ? 'bg-[#1e3a5f] text-white' : 'text-[#cbd5e1] hover:bg-[#1a2232]'
                  }`}
                >
                  <button
                    type="button"
                    title="Toggle visibility"
                    onClick={(e) => {
                      e.stopPropagation()
                      onUpdateLayer(l.id, { visible: !l.visible })
                    }}
                    className={`w-4 text-center ${l.visible ? 'text-[#e2e8f0]' : 'text-[#475569] line-through'}`}
                  >
                    {l.visible ? '◉' : '○'}
                  </button>
                  <button
                    type="button"
                    title="Toggle lock"
                    onClick={(e) => {
                      e.stopPropagation()
                      onUpdateLayer(l.id, { locked: !l.locked })
                    }}
                    className="w-3 text-[8.5px]"
                  >
                    {l.locked ? '🔒' : '·'}
                  </button>
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[2px] border border-white/25"
                    style={{ background: l.color }}
                  />
                  <span className="flex-1 truncate">{l.name}</span>
                </div>
              )
            })}
          </div>
        </div>

        {/* Calculator Panel */}
        <div className="flex min-h-[228px] flex-1 flex-col">
          <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#242c3c] px-2.5 text-[11px] font-semibold text-[#e6ecf5]">
            <span>Calculator</span>
            <span className="text-[9px] font-normal text-[#64748b]">QuickCalc</span>
          </div>
          <div className="min-h-0 flex-1">
            <QuickCalc onSendToCommand={onSendCalcToCmd} />
          </div>
        </div>
      </aside>
      {addingLayer && (
        <InputPromptDialog
          title="New Layer"
          label="Layer name:"
          defaultValue={`Layer${doc.layers.length}`}
          confirmText="Create"
          onConfirm={(name) => onAddLayer(name)}
          onClose={() => setAddingLayer(false)}
        />
      )}
    </div>
  )
}
