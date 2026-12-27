import { useState } from 'react'

interface Props {
  onSendToCommand?: (value: string) => void
}

// Safe recursive arithmetic evaluator (no eval / new Function)
function safeCalc(expr: string): number {
  const cleaned = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/[^0-9.+\-*/() ]/g, '')
  if (!cleaned.trim()) return 0
  let i = 0
  const skipWs = () => {
    while (i < cleaned.length && cleaned[i] === ' ') i++
  }
  const parseExpr = (): number => {
    let val = parseTerm()
    skipWs()
    while (i < cleaned.length && (cleaned[i] === '+' || cleaned[i] === '-')) {
      const op = cleaned[i++]
      const rhs = parseTerm()
      val = op === '+' ? val + rhs : val - rhs
      skipWs()
    }
    return val
  }
  const parseTerm = (): number => {
    let val = parseFactor()
    skipWs()
    while (i < cleaned.length && (cleaned[i] === '*' || cleaned[i] === '/')) {
      const op = cleaned[i++]
      const rhs = parseFactor()
      val = op === '*' ? val * rhs : rhs === 0 ? NaN : val / rhs
      skipWs()
    }
    return val
  }
  const parseFactor = (): number => {
    skipWs()
    if (cleaned[i] === '(') {
      i++
      const v = parseExpr()
      skipWs()
      if (cleaned[i] === ')') i++
      return v
    }
    if (cleaned[i] === '-') {
      i++
      return -parseFactor()
    }
    const start = i
    while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) i++
    const n = Number(cleaned.slice(start, i))
    return Number.isFinite(n) ? n : 0
  }
  const result = parseExpr()
  return Number.isFinite(result) ? Number(result.toFixed(6)) : NaN
}

export default function QuickCalc({ onSendToCommand }: Props) {
  const [expr, setExpr] = useState('250.75')
  const [memory, setMemory] = useState(0)
  const [mode, setMode] = useState<'Standard' | 'Unit'>('Standard')
  const [ftVal, setFtVal] = useState('30')

  const press = (key: string) => {
    if (key === 'C') {
      setExpr('0')
      return
    }
    if (key === '⌫') {
      setExpr((e) => (e.length <= 1 ? '0' : e.slice(0, -1)))
      return
    }
    if (key === '=') {
      const res = safeCalc(expr)
      setExpr(Number.isNaN(res) ? 'Error' : String(res))
      return
    }
    if (key === '√') {
      const val = safeCalc(expr)
      setExpr(Number.isNaN(val) || val < 0 ? 'Error' : String(Number(Math.sqrt(val).toFixed(6))))
      return
    }
    if (key === 'MC') return setMemory(0)
    if (key === 'MR') return setExpr(String(memory))
    if (key === 'MS') return setMemory(safeCalc(expr) || 0)
    if (key === 'M+') return setMemory((m) => Number((m + (safeCalc(expr) || 0)).toFixed(4)))
    if (key === 'M-') return setMemory((m) => Number((m - (safeCalc(expr) || 0)).toFixed(4)))
    setExpr((e) => (e === '0' || e === 'Error' ? key : e + key))
  }

  const currentVal = safeCalc(expr)
  const ftNum = Number(ftVal) || 0

  return (
    <div className="flex h-full flex-col gap-1 p-1.5 text-[10px]">
      <div className="flex items-center justify-between gap-1">
        <select
          value={mode}
          onChange={(e) => setMode(e.target.value as 'Standard' | 'Unit')}
          className="rounded border border-[#2f394e] bg-[#0c1017] px-1.5 py-0.5 text-[10px] text-white"
        >
          <option value="Standard">Standard</option>
          <option value="Unit">ft ↔ m / mm</option>
        </select>
        {onSendToCommand && (
          <button
            type="button"
            title="Send value to Command Line"
            onClick={() => onSendToCommand(String(Number.isNaN(currentVal) ? 0 : currentVal))}
            className="rounded border border-[#334155] bg-[#162033] px-1.5 py-0.5 text-[9px] text-[#93c5fd] hover:border-[#3b82f6]"
          >
            → Cmd
          </button>
        )}
      </div>

      {mode === 'Unit' ? (
        <div className="flex flex-1 flex-col justify-center gap-1.5 rounded border border-[#273144] bg-[#0c1017] p-2">
          <label className="flex items-center justify-between gap-2 text-[#cbd5e1]">
            Feet (ft)
            <input
              type="number"
              value={ftVal}
              onChange={(e) => setFtVal(e.target.value)}
              className="w-20 rounded border border-[#334155] bg-[#151a24] px-1.5 py-0.5 text-right text-white"
            />
          </label>
          <div className="flex justify-between text-[#93c5fd]">
            <span>Meters</span>
            <span className="num">{(ftNum * 0.3048).toFixed(3)} m</span>
          </div>
          <div className="flex justify-between text-[#86efac]">
            <span>Millimeters</span>
            <span className="num">{(ftNum * 304.8).toFixed(1)} mm</span>
          </div>
          <div className="flex justify-between text-[#fde047]">
            <span>Inches</span>
            <span className="num">{(ftNum * 12).toFixed(1)} in</span>
          </div>
        </div>
      ) : (
        <>
          <div className="num truncate rounded border border-[#2c3548] bg-[#0a0e14] px-2 py-1 text-right font-mono text-sm font-semibold text-white">
            = {expr}
          </div>
          <div className="grid grid-cols-6 gap-0.5 text-[8.5px]">
            {['MC', 'MR', 'M+', 'M-', 'MS', 'C'].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => press(k)}
                className="rounded bg-[#1a2232] py-0.5 text-[#cbd5e1] hover:bg-[#243047]"
              >
                {k}
              </button>
            ))}
          </div>
          <div className="grid flex-1 grid-cols-4 gap-0.5 text-[10px] font-medium">
            {['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '√', '+', '=', '⌫'].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => press(k)}
                className={`rounded transition ${
                  k === '='
                    ? 'col-span-3 bg-[#2563eb] text-white hover:bg-[#1d4ed8]'
                    : ['÷', '×', '−', '+', '√'].includes(k)
                      ? 'bg-[#1f293d] text-[#93c5fd] hover:bg-[#2a3852]'
                      : 'bg-[#121824] text-white hover:bg-[#1d2638]'
                }`}
              >
                {k}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
