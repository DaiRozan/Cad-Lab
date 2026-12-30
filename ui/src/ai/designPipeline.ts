// Unified AI Design Pipeline orchestrating LLM providers, deterministic DesignIR fallback,
// pure 3D scene compilation, and pluggable post-processor hooks for issues #59-#70.
// Never mutates req.doc directly — always returns proposedEntities for caller/diff confirmation.

import { aiGenerateCadEntities, isAiReady, type AiConfig } from './aiProviders'
import { compileDesignIRTo2D, compileDesignIRTo3D, type DesignIR, type DesignMode } from '../autocad/designIR'
import { classifyDesignPrompt, compilePromptToDesignIR, summarizeDocForAi } from '../autocad/promptEngine'
import { compileDocToScene3D, type Scene3DReport } from '../autocad/solid3d'
import type { CadDocument, CadEntity } from '../autocad/types'

export interface PromptDesignRequest {
  cfg: AiConfig
  doc: CadDocument
  prompt: string
  forceLocal?: boolean
  includeDocContext?: boolean
  replaceMode?: 'replace' | 'append'
}

export interface PromptDesignResult {
  ok: boolean
  source: 'llm' | 'local-engine'
  mode: DesignMode
  summary: string
  designIR: DesignIR | null
  proposedEntities: CadEntity[]
  scene3d: Scene3DReport
  warnings: string[]
  usedFallback: boolean
  latencyMs: number
}

export type PipelinePostProcessor = (
  ctx: { request: PromptDesignRequest; result: PromptDesignResult },
) => PromptDesignResult | void

const postProcessors = new Map<string, PipelinePostProcessor>()

/** Register a named stage hook (e.g. schema validator, room solver, auto-furniture, auto-annotate). */
export function registerPipelinePostProcessor(name: string, fn: PipelinePostProcessor): void {
  const key = name.trim()
  if (!key) return
  postProcessors.set(key, fn)
}

export function unregisterPipelinePostProcessor(name: string): boolean {
  return postProcessors.delete(name.trim())
}

export function clearPipelinePostProcessors(): void {
  postProcessors.clear()
}

export function listPipelinePostProcessors(): string[] {
  return [...postProcessors.keys()]
}

export async function runPromptDesignPipeline(request: PromptDesignRequest): Promise<PromptDesignResult> {
  const t0 = Date.now()
  const warnings: string[] = []
  const intent = classifyDesignPrompt(request.prompt, request.doc.units)
  let result: PromptDesignResult | null = null

  const canUseLlm = !request.forceLocal && isAiReady(request.cfg)
  if (canUseLlm) {
    try {
      const ctxBlock =
        request.includeDocContext !== false && request.doc.entities.length > 0
          ? `\n\nExisting drawing context:\n${summarizeDocForAi(request.doc)}`
          : ''
      const llm = await aiGenerateCadEntities(request.cfg, `${request.prompt}${ctxBlock}`, request.doc.units)
      const projectedDoc: CadDocument = { ...request.doc, entities: llm.entities }
      result = {
        ok: true,
        source: 'llm',
        mode: intent.mode,
        summary: llm.summary,
        designIR: null,
        proposedEntities: llm.entities,
        scene3d: compileDocToScene3D(projectedDoc),
        warnings,
        usedFallback: false,
        latencyMs: Date.now() - t0,
      }
    } catch (err) {
      warnings.push(
        `LLM generation failed (${err instanceof Error ? err.message : 'unknown error'}). Fell back to local DesignIR engine.`,
      )
    }
  }

  if (!result) {
    const ir = compilePromptToDesignIR(request.prompt, request.doc.units)
    const entities = compileDesignIRTo2D(ir)
    const scene3d = compileDesignIRTo3D(ir)
    result = {
      ok: entities.length > 0,
      source: 'local-engine',
      mode: ir.mode,
      summary: `${ir.title} (${entities.length} entities, ${ir.mode})`,
      designIR: ir,
      proposedEntities: entities,
      scene3d,
      warnings: [...warnings, ...ir.notes],
      usedFallback: canUseLlm,
      latencyMs: Date.now() - t0,
    }
  }

  for (const [name, hook] of postProcessors.entries()) {
    try {
      const next = hook({ request, result })
      if (next) result = next
    } catch (err) {
      result = {
        ...result,
        warnings: [...result.warnings, `Post-processor "${name}" failed: ${err instanceof Error ? err.message : 'error'}`],
      }
    }
  }

  return { ...result, latencyMs: Date.now() - t0 }
}
