// Live 2D Parametric Geometric Constraint Solver with QR Rank DOF & Minimal Unsatisfiable Core (MUC)
// Inspired by SolveSpace system.cpp, FreeCAD PlaneGCS, and Caliper verify/constraints.py

import type { CadEntity, SketchConstraint, Vec2 } from './types'

export type SolveStatus = 'fully' | 'under' | 'over' | 'conflict'

export interface SolveReport {
  status: SolveStatus
  dof: number
  rank: number
  unknownCount: number
  equationCount: number
  residual: number
  iterations: number
  conflictingIds: string[]
  mucIds: string[]
  entityStatus: Record<string, 'fully' | 'under' | 'conflict'>
  message: string
  updatedEntities: CadEntity[]
}

interface ParamBinding {
  entityId: string
  get: (e: CadEntity) => number
  set: (e: CadEntity, v: number) => void
}

function addEntityParams(
  e: CadEntity,
  bindings: ParamBinding[],
  slotMap: Map<string, number>,
): void {
  const reg = (key: string, get: (ent: CadEntity) => number, set: (ent: CadEntity, v: number) => void) => {
    const full = `${e.id}:${key}`
    if (!slotMap.has(full)) {
      slotMap.set(full, bindings.length)
      bindings.push({ entityId: e.id, get, set })
    }
  }
  if (e.type === 'line') {
    reg('x1', (ent) => ent.x ?? 0, (ent, v) => { ent.x = v })
    reg('y1', (ent) => ent.y ?? 0, (ent, v) => { ent.y = v })
    reg('x2', (ent) => ent.x2 ?? 0, (ent, v) => { ent.x2 = v })
    reg('y2', (ent) => ent.y2 ?? 0, (ent, v) => { ent.y2 = v })
  } else if (e.type === 'circle' || e.type === 'arc') {
    reg('x1', (ent) => ent.x ?? 0, (ent, v) => { ent.x = v })
    reg('y1', (ent) => ent.y ?? 0, (ent, v) => { ent.y = v })
    reg('r', (ent) => ent.r ?? 1, (ent, v) => { ent.r = Math.max(0.05, v) })
  } else if (e.type === 'point' || e.type === 'block') {
    reg('x1', (ent) => ent.x ?? 0, (ent, v) => { ent.x = v })
    reg('y1', (ent) => ent.y ?? 0, (ent, v) => { ent.y = v })
  } else if (e.type === 'rect') {
    reg('x1', (ent) => ent.x ?? 0, (ent, v) => { ent.x = v })
    reg('y1', (ent) => ent.y ?? 0, (ent, v) => { ent.y = v })
    reg('x2', (ent) => (ent.x ?? 0) + (ent.w ?? 0), (ent, v) => { ent.w = Math.max(0.1, v - (ent.x ?? 0)) })
    reg('y2', (ent) => (ent.y ?? 0) + (ent.h ?? 0), (ent, v) => { ent.h = Math.max(0.1, v - (ent.y ?? 0)) })
  }
}

function pointSlots(slotMap: Map<string, number>, entityId: string, end: 'start' | 'end' = 'start'): [number, number] | null {
  const sx = slotMap.get(`${entityId}:${end === 'end' ? 'x2' : 'x1'}`)
  const sy = slotMap.get(`${entityId}:${end === 'end' ? 'y2' : 'y1'}`)
  if (sx === undefined || sy === undefined) return null
  return [sx, sy]
}

interface Equation {
  constraintId: string
  residual: (p: number[]) => number
  grads: { idx: number; val: (p: number[]) => number }[]
}

function buildEquations(constraints: SketchConstraint[], slotMap: Map<string, number>, pInit: number[]): Equation[] {
  const eqs: Equation[] = []
  for (const c of constraints) {
    const a1 = pointSlots(slotMap, c.a, c.aEnd ?? 'start')
    const a2 = pointSlots(slotMap, c.a, 'end')
    const b1 = c.b ? pointSlots(slotMap, c.b, c.bEnd ?? 'start') : null
    const b2 = c.b ? pointSlots(slotMap, c.b, 'end') : null

    if (c.type === 'fix' && a1) {
      const tx = c.fixPoint?.x ?? pInit[a1[0]]
      const ty = c.fixPoint?.y ?? pInit[a1[1]]
      eqs.push({ constraintId: c.id, residual: (p) => p[a1[0]] - tx, grads: [{ idx: a1[0], val: () => 1 }] })
      eqs.push({ constraintId: c.id, residual: (p) => p[a1[1]] - ty, grads: [{ idx: a1[1], val: () => 1 }] })
    } else if (c.type === 'horizontal' && a1 && a2) {
      eqs.push({
        constraintId: c.id,
        residual: (p) => p[a2[1]] - p[a1[1]],
        grads: [{ idx: a1[1], val: () => -1 }, { idx: a2[1], val: () => 1 }],
      })
    } else if (c.type === 'vertical' && a1 && a2) {
      eqs.push({
        constraintId: c.id,
        residual: (p) => p[a2[0]] - p[a1[0]],
        grads: [{ idx: a1[0], val: () => -1 }, { idx: a2[0], val: () => 1 }],
      })
    } else if (c.type === 'coincident' && a1 && b1) {
      eqs.push({
        constraintId: c.id,
        residual: (p) => p[a1[0]] - p[b1[0]],
        grads: [{ idx: a1[0], val: () => 1 }, { idx: b1[0], val: () => -1 }],
      })
      eqs.push({
        constraintId: c.id,
        residual: (p) => p[a1[1]] - p[b1[1]],
        grads: [{ idx: a1[1], val: () => 1 }, { idx: b1[1], val: () => -1 }],
      })
    } else if (c.type === 'distance' && a1 && a2 && c.value !== undefined) {
      const target = Math.max(0.01, c.value)
      eqs.push({
        constraintId: c.id,
        residual: (p) => Math.hypot(p[a2[0]] - p[a1[0]], p[a2[1]] - p[a1[1]]) - target,
        grads: [
          { idx: a1[0], val: (p) => { const d = Math.hypot(p[a2[0]] - p[a1[0]], p[a2[1]] - p[a1[1]]) || 1; return -(p[a2[0]] - p[a1[0]]) / d } },
          { idx: a1[1], val: (p) => { const d = Math.hypot(p[a2[0]] - p[a1[0]], p[a2[1]] - p[a1[1]]) || 1; return -(p[a2[1]] - p[a1[1]]) / d } },
          { idx: a2[0], val: (p) => { const d = Math.hypot(p[a2[0]] - p[a1[0]], p[a2[1]] - p[a1[1]]) || 1; return (p[a2[0]] - p[a1[0]]) / d } },
          { idx: a2[1], val: (p) => { const d = Math.hypot(p[a2[0]] - p[a1[0]], p[a2[1]] - p[a1[1]]) || 1; return (p[a2[1]] - p[a1[1]]) / d } },
        ],
      })
    } else if (c.type === 'radius' && c.value !== undefined) {
      const ri = slotMap.get(`${c.a}:r`)
      if (ri !== undefined) {
        const target = Math.max(0.05, c.value)
        eqs.push({ constraintId: c.id, residual: (p) => p[ri] - target, grads: [{ idx: ri, val: () => 1 }] })
      }
    } else if (c.type === 'equal' && a1 && a2 && b1 && b2) {
      eqs.push({
        constraintId: c.id,
        residual: (p) =>
          Math.hypot(p[a2[0]] - p[a1[0]], p[a2[1]] - p[a1[1]]) -
          Math.hypot(p[b2[0]] - p[b1[0]], p[b2[1]] - p[b1[1]]),
        grads: [
          { idx: a1[0], val: (p) => { const d = Math.hypot(p[a2[0]] - p[a1[0]], p[a2[1]] - p[a1[1]]) || 1; return -(p[a2[0]] - p[a1[0]]) / d } },
          { idx: a1[1], val: (p) => { const d = Math.hypot(p[a2[0]] - p[a1[0]], p[a2[1]] - p[a1[1]]) || 1; return -(p[a2[1]] - p[a1[1]]) / d } },
          { idx: a2[0], val: (p) => { const d = Math.hypot(p[a2[0]] - p[a1[0]], p[a2[1]] - p[a1[1]]) || 1; return (p[a2[0]] - p[a1[0]]) / d } },
          { idx: a2[1], val: (p) => { const d = Math.hypot(p[a2[0]] - p[a1[0]], p[a2[1]] - p[a1[1]]) || 1; return (p[a2[1]] - p[a1[1]]) / d } },
          { idx: b1[0], val: (p) => { const d = Math.hypot(p[b2[0]] - p[b1[0]], p[b2[1]] - p[b1[1]]) || 1; return (p[b2[0]] - p[b1[0]]) / d } },
          { idx: b1[1], val: (p) => { const d = Math.hypot(p[b2[0]] - p[b1[0]], p[b2[1]] - p[b1[1]]) || 1; return (p[b2[1]] - p[b1[1]]) / d } },
          { idx: b2[0], val: (p) => { const d = Math.hypot(p[b2[0]] - p[b1[0]], p[b2[1]] - p[b1[1]]) || 1; return -(p[b2[0]] - p[b1[0]]) / d } },
          { idx: b2[1], val: (p) => { const d = Math.hypot(p[b2[0]] - p[b1[0]], p[b2[1]] - p[b1[1]]) || 1; return -(p[b2[1]] - p[b1[1]]) / d } },
        ],
      })
    } else if (c.type === 'parallel' && a1 && a2 && b1 && b2) {
      // Cross product of unit directions = sin(theta) == 0 (scale-invariant conditioning!)
      const res = (p: number[]) => {
        const dx1 = p[a2[0]] - p[a1[0]], dy1 = p[a2[1]] - p[a1[1]]
        const dx2 = p[b2[0]] - p[b1[0]], dy2 = p[b2[1]] - p[b1[1]]
        const s = (Math.hypot(dx1, dy1) * Math.hypot(dx2, dy2)) || 1
        return (dx1 * dy2 - dy1 * dx2) / s
      }
      const numGrad = (idx: number) => (p: number[]) => {
        const eps = 1e-6
        const v0 = p[idx]
        p[idx] = v0 + eps; const fp = res(p)
        p[idx] = v0 - eps; const fm = res(p)
        p[idx] = v0
        return (fp - fm) / (2 * eps)
      }
      eqs.push({
        constraintId: c.id,
        residual: res,
        grads: [a1[0], a1[1], a2[0], a2[1], b1[0], b1[1], b2[0], b2[1]].map((idx) => ({ idx, val: numGrad(idx) })),
      })
    } else if (c.type === 'perpendicular' && a1 && a2 && b1 && b2) {
      const res = (p: number[]) => {
        const dx1 = p[a2[0]] - p[a1[0]], dy1 = p[a2[1]] - p[a1[1]]
        const dx2 = p[b2[0]] - p[b1[0]], dy2 = p[b2[1]] - p[b1[1]]
        const s = (Math.hypot(dx1, dy1) * Math.hypot(dx2, dy2)) || 1
        return (dx1 * dx2 + dy1 * dy2) / s
      }
      const numGrad = (idx: number) => (p: number[]) => {
        const eps = 1e-6
        const v0 = p[idx]
        p[idx] = v0 + eps; const fp = res(p)
        p[idx] = v0 - eps; const fm = res(p)
        p[idx] = v0
        return (fp - fm) / (2 * eps)
      }
      eqs.push({
        constraintId: c.id,
        residual: res,
        grads: [a1[0], a1[1], a2[0], a2[1], b1[0], b1[1], b2[0], b2[1]].map((idx) => ({ idx, val: numGrad(idx) })),
      })
    } else if (c.type === 'angle' && a1 && a2 && c.value !== undefined) {
      const rad = (c.value * Math.PI) / 180
      const nx = -Math.sin(rad)
      const ny = Math.cos(rad)
      eqs.push({
        constraintId: c.id,
        residual: (p) => {
          const dx = p[a2[0]] - p[a1[0]], dy = p[a2[1]] - p[a1[1]]
          const l = Math.hypot(dx, dy) || 1
          return (dx * nx + dy * ny) / l
        },
        grads: [a1[0], a1[1], a2[0], a2[1]].map((idx) => ({
          idx,
          val: (p: number[]) => {
            const eps = 1e-6
            const v0 = p[idx]
            p[idx] = v0 + eps; const fp = (() => { const dx = p[a2[0]] - p[a1[0]], dy = p[a2[1]] - p[a1[1]]; return (dx * nx + dy * ny) / (Math.hypot(dx, dy) || 1) })()
            p[idx] = v0 - eps; const fm = (() => { const dx = p[a2[0]] - p[a1[0]], dy = p[a2[1]] - p[a1[1]]; return (dx * nx + dy * ny) / (Math.hypot(dx, dy) || 1) })()
            p[idx] = v0
            return (fp - fm) / (2 * eps)
          },
        })),
      })
    }
  }
  return eqs
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length
  const M = A.map((row, i) => [...row, b[i]])
  for (let col = 0; col < n; col++) {
    let pivotRow = col
    let bestAbs = Math.abs(M[col][col])
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col])
      if (v > bestAbs) { bestAbs = v; pivotRow = r }
    }
    if (bestAbs < 1e-12) continue
    if (pivotRow !== col) {
      const tmp = M[col]; M[col] = M[pivotRow]; M[pivotRow] = tmp
    }
    const piv = M[col][col]
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / piv
      for (let k = col; k <= n; k++) M[r][k] -= factor * M[col][k]
    }
  }
  const x = Array<number>(n).fill(0)
  for (let r = n - 1; r >= 0; r--) {
    if (Math.abs(M[r][r]) < 1e-12) continue
    let sum = M[r][n]
    for (let k = r + 1; k < n; k++) sum -= M[r][k] * x[k]
    x[r] = sum / M[r][r]
  }
  return x
}

// Compute numerical rank of Jacobian rows using modified Gram-Schmidt orthogonalization
function jacobianRank(J: number[][], tol = 1e-5): number {
  const basis: number[][] = []
  for (const row of J) {
    const v = [...row]
    for (const q of basis) {
      let dot = 0
      for (let j = 0; j < v.length; j++) dot += v[j] * q[j]
      for (let j = 0; j < v.length; j++) v[j] -= dot * q[j]
    }
    let normSq = 0
    for (let j = 0; j < v.length; j++) normSq += v[j] * v[j]
    const norm = Math.sqrt(normSq)
    if (norm > tol) {
      for (let j = 0; j < v.length; j++) v[j] /= norm
      basis.push(v)
    }
  }
  return basis.length
}

function runNumericalLM(
  pStart: number[],
  eqs: Equation[],
  maxIter = 80,
): { p: number[]; residual: number; iterations: number; conflictingIds: string[]; rank: number } {
  const n = pStart.length
  const m = eqs.length
  if (!n || !m) return { p: [...pStart], residual: 0, iterations: 0, conflictingIds: [], rank: 0 }

  let p = [...pStart]
  let lambda = 1e-4

  const evalRes = (pv: number[]) => eqs.map((eq) => eq.residual(pv))
  const normMax = (rv: number[]) => rv.reduce((mx, v) => Math.max(mx, Math.abs(v)), 0)
  const normSq = (rv: number[]) => rv.reduce((s, v) => s + v * v, 0)

  let r = evalRes(p)
  let errSq = normSq(r)
  let iter = 0
  let lastJ: number[][] = []

  for (iter = 0; iter < maxIter; iter++) {
    if (normMax(r) < 1e-4) break
    const J: number[][] = eqs.map((eq) => {
      const row = Array<number>(n).fill(0)
      for (const g of eq.grads) row[g.idx] += g.val(p)
      return row
    })
    lastJ = J

    // Form damped normal equations (J^T J + lambda I) dp = -J^T r
    const JTJ: number[][] = Array.from({ length: n }, () => Array<number>(n).fill(0))
    const gVec = Array<number>(n).fill(0)
    for (let i = 0; i < m; i++) {
      for (let a = 0; a < n; a++) {
        const jia = J[i][a]
        if (jia === 0) continue
        gVec[a] -= jia * r[i]
        for (let b = 0; b < n; b++) {
          if (J[i][b] !== 0) JTJ[a][b] += jia * J[i][b]
        }
      }
    }
    for (let a = 0; a < n; a++) JTJ[a][a] += lambda

    const dp = solveLinearSystem(JTJ, gVec)
    const pTrial = p.map((v, i) => v + dp[i])
    const rTrial = evalRes(pTrial)
    const errTrial = normSq(rTrial)

    if (errTrial < errSq) {
      p = pTrial
      r = rTrial
      errSq = errTrial
      lambda = Math.max(1e-7, lambda * 0.35)
    } else {
      lambda = Math.min(1e6, lambda * 5)
    }
  }

  if (!lastJ.length) {
    lastJ = eqs.map((eq) => {
      const row = Array<number>(n).fill(0)
      for (const g of eq.grads) row[g.idx] += g.val(p)
      return row
    })
  }
  const maxErr = normMax(r)
  const badSet = new Set<string>()
  if (maxErr > 1e-2) {
    for (let i = 0; i < m; i++) {
      if (Math.abs(r[i]) > 1e-2) badSet.add(eqs[i].constraintId)
    }
  }
  return { p, residual: maxErr, iterations: iter, conflictingIds: Array.from(badSet), rank: jacobianRank(lastJ) }
}

// Deletion-based Minimal Unsatisfiable Core (MUC) extraction (mirrors verify/constraints.py find_muc_linear)
function extractMinimalConflictCore(
  constraints: SketchConstraint[],
  baseParams: number[],
  slotMap: Map<string, number>,
): string[] {
  const isFeasible = (subset: SketchConstraint[]): boolean => {
    const eqs = buildEquations(subset, slotMap, baseParams)
    if (!eqs.length) return true
    const res = runNumericalLM(baseParams, eqs, 55)
    return res.residual < 1e-2
  }
  if (isFeasible(constraints)) return []
  let core = [...constraints]
  let idx = 0
  while (idx < core.length) {
    const trial = [...core.slice(0, idx), ...core.slice(idx + 1)]
    if (!isFeasible(trial)) core = trial
    else idx++
  }
  return core.map((c) => c.id)
}

export function solveSketchConstraints(entities: CadEntity[], constraints: SketchConstraint[]): SolveReport {
  if (!constraints.length) {
    return {
      status: 'under',
      dof: 0,
      rank: 0,
      unknownCount: 0,
      equationCount: 0,
      residual: 0,
      iterations: 0,
      conflictingIds: [],
      mucIds: [],
      entityStatus: {},
      message: 'No parametric constraints active.',
      updatedEntities: entities,
    }
  }

  const byId = new Map<string, CadEntity>(entities.map((e) => [e.id, e]))
  const bindings: ParamBinding[] = []
  const slotMap = new Map<string, number>()

  for (const c of constraints) {
    const ea = byId.get(c.a)
    if (ea) addEntityParams(ea, bindings, slotMap)
    if (c.b) {
      const eb = byId.get(c.b)
      if (eb) addEntityParams(eb, bindings, slotMap)
    }
  }

  const pInit = bindings.map((b) => {
    const e = byId.get(b.entityId)
    return e ? b.get(e) : 0
  })

  const eqs = buildEquations(constraints, slotMap, pInit)
  const solved = runNumericalLM(pInit, eqs, 90)
  const dof = Math.max(0, bindings.length - solved.rank)

  let mucIds: string[] = []
  let status: SolveStatus
  if (solved.residual > 1e-2) {
    status = 'conflict'
    mucIds = extractMinimalConflictCore(constraints, pInit, slotMap)
  } else if (eqs.length > solved.rank) {
    status = 'over'
  } else if (dof === 0) {
    status = 'fully'
  } else {
    status = 'under'
  }

  // Write solved values back into cloned entities only when solver converged cleanly (avoid mangling on conflict)
  const updatedEntities = entities.map((e) => ({ ...e }))
  const updatedById = new Map<string, CadEntity>(updatedEntities.map((e) => [e.id, e]))
  if (status !== 'conflict') {
    for (let i = 0; i < bindings.length; i++) {
      const target = updatedById.get(bindings[i].entityId)
      if (target) bindings[i].set(target, solved.p[i])
    }
  }

  const entityStatus: Record<string, 'fully' | 'under' | 'conflict'> = {}
  const mucSet = new Set(mucIds)
  for (const c of constraints) {
    const s = mucSet.has(c.id) ? 'conflict' : status === 'fully' ? 'fully' : 'under'
    entityStatus[c.a] = s === 'conflict' || entityStatus[c.a] === 'conflict' ? 'conflict' : s
    if (c.b) entityStatus[c.b] = s === 'conflict' || entityStatus[c.b] === 'conflict' ? 'conflict' : s
  }

  const message =
    status === 'conflict'
      ? `CONFLICT: MUC isolated ${mucIds.length} conflicting constraint(s) [${mucIds.join(', ')}] (residual=${solved.residual.toFixed(3)}).`
      : status === 'fully'
        ? `SOLVED: Fully constrained (DOF=0, ${eqs.length} eqs, ${solved.iterations} iters).`
        : status === 'over'
          ? `SOLVED: Redundant/over-constrained (rank=${solved.rank} < eqs=${eqs.length}, DOF=${dof}).`
          : `SOLVED: Under-constrained (DOF=${dof}, ${solved.rank} independent eqs, ${solved.iterations} iters).`

  return {
    status,
    dof,
    rank: solved.rank,
    unknownCount: bindings.length,
    equationCount: eqs.length,
    residual: solved.residual,
    iterations: solved.iterations,
    conflictingIds: solved.conflictingIds,
    mucIds,
    entityStatus,
    message,
    updatedEntities: status === 'conflict' ? entities : updatedEntities,
  }
}

export function constraintAnchorPoint(c: SketchConstraint, entities: CadEntity[]): Vec2 | null {
  const ea = entities.find((e) => e.id === c.a)
  if (!ea) return null
  if (ea.type === 'line') {
    if (c.type === 'fix' || c.type === 'coincident') return { x: ea.x ?? 0, y: ea.y ?? 0 }
    return { x: ((ea.x ?? 0) + (ea.x2 ?? 0)) / 2, y: ((ea.y ?? 0) + (ea.y2 ?? 0)) / 2 }
  }
  return { x: ea.x ?? 0, y: ea.y ?? 0 }
}
