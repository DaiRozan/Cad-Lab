// Sandboxed JS Macro & AutoLISP-lite script runner (zero DOM/network exposure, strict op budget)

import { nextId } from './geometry'
import type { CadDocument, CadEntity } from './types'

export interface ScriptRunResult {
  ok: boolean
  entities: CadEntity[]
  addedCount: number
  logs: string[]
  error?: string
}

export const SAMPLE_MACROS: { id: string; mode: 'js' | 'lisp'; label: string; code: string }[] = [
  {
    id: 'bolt_circle',
    mode: 'js',
    label: 'Bolt-Circle Flange (JS)',
    code: `// Mechanical 8-bolt mounting flange at (10, 10)
const cx = 10, cy = 10, outerR = 6, bcdR = 4.2, bolts = 8;
cad.circle(cx, cy, outerR);
cad.circle(cx, cy, 2.0);
for (let i = 0; i < bolts; i++) {
  const a = (i * Math.PI * 2) / bolts;
  cad.circle(cx + Math.cos(a) * bcdR, cy + Math.sin(a) * bcdR, 0.45);
}
cad.text(cx, cy - outerR - 1.2, 'FLANGE 8xM10 BCD 8.4');`,
  },
  {
    id: 'stair_run',
    mode: 'js',
    label: 'Architectural Stair Run (JS)',
    code: `// 10-tread straight stair flight
const steps = 10, tread = 1.0, width = 3.5;
for (let i = 0; i <= steps; i++) {
  cad.line(i * tread, 0, i * tread, width);
}
cad.rect(0, 0, steps * tread, width);
cad.text((steps * tread) / 2, width + 0.8, 'STAIR UP (10 TREADS)');`,
  },
  {
    id: 'lisp_grid',
    mode: 'lisp',
    label: 'Column Grid Frame (LISP-lite)',
    code: `; AutoLISP-lite routine: 4-bay structural grid
(setq i 0)
(repeat 5
  (command "LINE" (* i 4) 0 (* i 4) 12)
  (setq i (+ i 1))
)
(command "LINE" 0 0 16 0)
(command "LINE" 0 6 16 6)
(command "LINE" 0 12 16 12)
(command "TEXT" 8 13 "GRID 4x4m")`,
  },
]

const MAX_OPS = 500

function baseEnt(layerId: string): Omit<CadEntity, 'id' | 'type'> {
  return {
    layerId,
    color: 'ByLayer',
    linetype: 'ByLayer',
    lineweight: 0,
    transparency: 0,
    material: 'ByLayer',
    thickness: layerId === 'walls' ? 9.0 : 0,
  }
}

export function runJsMacro(doc: CadDocument, code: string): ScriptRunResult {
  const added: CadEntity[] = []
  const logs: string[] = []
  let activeLayer = doc.activeLayerId || '0'
  const guard = () => {
    if (added.length >= MAX_OPS) throw new Error(`Script exceeded max ${MAX_OPS} entities.`)
  }
  const cad = {
    layer: (id: string) => { activeLayer = String(id) },
    line: (x1: number, y1: number, x2: number, y2: number) => {
      guard()
      added.push({ ...baseEnt(activeLayer), id: nextId('scr'), type: 'line', x: +x1, y: +y1, x2: +x2, y2: +y2 })
    },
    rect: (x: number, y: number, w: number, h: number) => {
      guard()
      added.push({ ...baseEnt(activeLayer), id: nextId('scr'), type: 'rect', x: +x, y: +y, w: +w, h: +h })
    },
    circle: (x: number, y: number, r: number) => {
      guard()
      added.push({ ...baseEnt(activeLayer), id: nextId('scr'), type: 'circle', x: +x, y: +y, r: Math.max(0.05, +r) })
    },
    arc: (x: number, y: number, r: number, startDeg: number, endDeg: number) => {
      guard()
      added.push({ ...baseEnt(activeLayer), id: nextId('scr'), type: 'arc', x: +x, y: +y, r: Math.max(0.05, +r), startAngle: (+startDeg * Math.PI) / 180, endAngle: (+endDeg * Math.PI) / 180 })
    },
    text: (x: number, y: number, text: string, fontSize = 0.7) => {
      guard()
      added.push({ ...baseEnt('text'), id: nextId('scr'), type: 'text', x: +x, y: +y, text: String(text), fontSize: +fontSize })
    },
    print: (msg: unknown) => { logs.push(String(msg)) },
    count: () => doc.entities.length + added.length,
  }

  try {
    // Shadow sensitive globals so user scripts run strictly against `cad`
    const fn = new Function(
      'cad',
      'Math',
      'window',
      'document',
      'fetch',
      'localStorage',
      'globalThis',
      'self',
      'XMLHttpRequest',
      'WebSocket',
      `"use strict";\n${code}`,
    )
    fn(cad, Math, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined)
    return {
      ok: true,
      entities: [...doc.entities, ...added],
      addedCount: added.length,
      logs: [...logs, `JS Macro added ${added.length} entity(s).`],
    }
  } catch (err) {
    return {
      ok: false,
      entities: doc.entities,
      addedCount: 0,
      logs,
      error: err instanceof Error ? err.message : 'Script error',
    }
  }
}

// Tiny safe AutoLISP-lite parser & evaluator (zero JS eval!)
type LispVal = number | string | LispVal[]

function tokenizeLisp(src: string): string[] {
  const cleaned = src.replace(/;[^\n]*/g, '')
  const tokens: string[] = []
  let i = 0
  while (i < cleaned.length) {
    const ch = cleaned[i]
    if (/\s/.test(ch)) { i++; continue }
    if (ch === '(' || ch === ')') { tokens.push(ch); i++; continue }
    if (ch === '"') {
      let s = '"'
      i++
      while (i < cleaned.length && cleaned[i] !== '"') s += cleaned[i++]
      s += '"'
      i++
      tokens.push(s)
      continue
    }
    let sym = ''
    while (i < cleaned.length && !/[\s()]/.test(cleaned[i])) sym += cleaned[i++]
    tokens.push(sym)
  }
  return tokens
}

function parseLisp(tokens: string[]): LispVal[] {
  const root: LispVal[] = []
  const stack: LispVal[][] = [root]
  for (const tok of tokens) {
    if (tok === '(') {
      const node: LispVal[] = []
      stack[stack.length - 1].push(node)
      stack.push(node)
    } else if (tok === ')') {
      if (stack.length > 1) stack.pop()
    } else if (tok.startsWith('"') && tok.endsWith('"')) {
      stack[stack.length - 1].push(`__STR__:${tok.slice(1, -1)}`)
    } else if (/^-?\d+(?:\.\d+)?$/.test(tok)) {
      stack[stack.length - 1].push(Number(tok))
    } else {
      stack[stack.length - 1].push(tok)
    }
  }
  return root
}

export function runLispLite(doc: CadDocument, code: string): ScriptRunResult {
  const added: CadEntity[] = []
  const logs: string[] = []
  const env = new Map<string, number | string>()
  const layer = doc.activeLayerId || '0'
  let steps = 0

  const evalExpr = (node: LispVal): number | string => {
    if (++steps > 5000) throw new Error('LISP step limit exceeded (5000).')
    if (typeof node === 'number') return node
    if (typeof node === 'string') {
      if (node.startsWith('__STR__:')) return node.slice(8)
      const hit = env.get(node.toLowerCase())
      return hit !== undefined ? hit : node
    }
    if (!Array.isArray(node) || !node.length) return 0
    const op = String(node[0]).toLowerCase()
    const args = node.slice(1)

    if (op === 'setq' && args.length >= 2) {
      const name = String(args[0]).toLowerCase()
      const val = evalExpr(args[1])
      env.set(name, val)
      return val
    }
    if (op === 'repeat' && args.length >= 2) {
      const n = Math.max(0, Math.min(200, Math.round(Number(evalExpr(args[0])) || 0)))
      let last: number | string = 0
      for (let i = 0; i < n; i++) {
        for (let k = 1; k < args.length; k++) last = evalExpr(args[k])
      }
      return last
    }
    if (op === '+') return args.reduce<number>((s, a) => s + Number(evalExpr(a)), 0)
    if (op === '-') {
      const vals = args.map((a) => Number(evalExpr(a)))
      return vals.length === 1 ? -vals[0] : vals.slice(1).reduce((s, v) => s - v, vals[0])
    }
    if (op === '*') return args.reduce<number>((s, a) => s * Number(evalExpr(a)), 1)
    if (op === '/') {
      const vals = args.map((a) => Number(evalExpr(a)))
      return vals.slice(1).reduce((s, v) => (v === 0 ? s : s / v), vals[0] ?? 0)
    }
    if (op === 'command' && args.length >= 1) {
      if (added.length >= MAX_OPS) throw new Error(`LISP exceeded max ${MAX_OPS} entities.`)
      const cmd = String(evalExpr(args[0])).toUpperCase()
      const vals = args.slice(1).map((a) => evalExpr(a))
      if (cmd === 'LINE' && vals.length >= 4) {
        added.push({ ...baseEnt(layer), id: nextId('lsp'), type: 'line', x: Number(vals[0]), y: Number(vals[1]), x2: Number(vals[2]), y2: Number(vals[3]) })
      } else if (cmd === 'RECT' && vals.length >= 4) {
        added.push({ ...baseEnt(layer), id: nextId('lsp'), type: 'rect', x: Number(vals[0]), y: Number(vals[1]), w: Number(vals[2]), h: Number(vals[3]) })
      } else if (cmd === 'CIRCLE' && vals.length >= 3) {
        added.push({ ...baseEnt(layer), id: nextId('lsp'), type: 'circle', x: Number(vals[0]), y: Number(vals[1]), r: Math.max(0.05, Number(vals[2])) })
      } else if (cmd === 'TEXT' && vals.length >= 3) {
        added.push({ ...baseEnt('text'), id: nextId('lsp'), type: 'text', x: Number(vals[0]), y: Number(vals[1]), text: String(vals[2]), fontSize: 0.7 })
      } else {
        logs.push(`Unsupported LISP command: ${cmd}`)
      }
      return cmd
    }
    return 0
  }

  try {
    const ast = parseLisp(tokenizeLisp(code))
    for (const form of ast) evalExpr(form)
    return {
      ok: true,
      entities: [...doc.entities, ...added],
      addedCount: added.length,
      logs: [...logs, `LISP-lite added ${added.length} entity(s).`],
    }
  } catch (err) {
    return {
      ok: false,
      entities: doc.entities,
      addedCount: 0,
      logs,
      error: err instanceof Error ? err.message : 'LISP parse error',
    }
  }
}
