import type { TraceFrame } from './tracePlayer'

export class StepLangError extends Error {}

const fail = (message: string): never => {
  throw new StepLangError(message)
}

export interface StepLangLimits {
  maxSource: number
  maxSteps: number
  maxOps: number
  maxCells: number
  maxTraceCells: number
  maxDepth: number
  maxString: number
}

export interface RunOptions extends Partial<StepLangLimits> {
  hidden?: string[]
}

const DEFAULTS: StepLangLimits = {
  maxSource: 50_000,
  maxSteps: 20_000,
  maxOps: 1_000_000,
  maxCells: 1_000_000,
  maxTraceCells: 2_000_000,
  maxDepth: 200,
  maxString: 10_000,
}

type Tok = { t: 'num'; v: number } | { t: 'id' | 'str' | 'op'; v: string }

type Expr =
  | { k: 'lit'; v: unknown }
  | { k: 'name'; v: string }
  | { k: 'list'; items: Expr[] }
  | { k: 'neg' | 'not'; a: Expr }
  | { k: 'index'; a: Expr; i: Expr }
  | { k: 'call'; f: string; args: Expr[] }
  | { k: 'bin'; op: string; a: Expr; b: Expr }

interface Branch {
  cond: Expr | null
  line: number | null
  body: Stmt[]
}

type Stmt =
  | { k: 'proc'; name: string; params: string[]; body: Stmt[] }
  | { k: 'global'; names: string[] }
  | { k: 'if'; chain: Branch[] }
  | { k: 'while'; cond: Expr; line: number | null; body: Stmt[] }
  | { k: 'for'; v: string; from: Expr; to: Expr; line: number | null; body: Stmt[] }
  | { k: 'foreach'; v: string; list: Expr; line: number | null; body: Stmt[] }
  | { k: 'return'; e: Expr | null; line: number | null }
  | { k: 'assign'; target: Expr; e: Expr; line: number | null }
  | { k: 'exec'; e: Expr; line: number | null }

const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|([A-Za-z_]\w*)|("[^"]*")|(==|!=|<=|>=|[-+*/<>()[\],]))/y

function tokenize(src: string): Tok[] {
  const toks: Tok[] = []
  const text = src.trim()
  TOKEN.lastIndex = 0
  let m: RegExpExecArray | null
  while (TOKEN.lastIndex < text.length && (m = TOKEN.exec(text))) {
    if (m[1] !== undefined) toks.push({ t: 'num', v: Number(m[1]) })
    else if (m[2] !== undefined) toks.push({ t: 'id', v: m[2] })
    else if (m[3] !== undefined) toks.push({ t: 'str', v: m[3].slice(1, -1) })
    else toks.push({ t: 'op', v: m[4] ?? '' })
  }
  if (TOKEN.lastIndex < text.length) fail(`cannot read: ${src}`)
  return toks
}

const PREC: Record<string, number> = { or: 1, and: 2, '==': 4, '!=': 4, '<': 4, '<=': 4, '>': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6 }
const LITERALS: Record<string, unknown> = { true: true, false: false, inf: Infinity }

function parseExpr(src: string): Expr {
  const toks = tokenize(src)
  let i = 0
  const isOp = (v: string) => {
    const t = toks[i]
    return t !== undefined && (t.t === 'op' || t.t === 'id') && t.v === v
  }
  const expect = (v: string) => {
    if (!isOp(v)) fail(`expected ${v} in: ${src}`)
    i++
  }
  const commaList = (close: string): Expr[] => {
    const items: Expr[] = []
    while (!isOp(close)) {
      if (i >= toks.length) fail(`expected ${close} in: ${src}`)
      items.push(expr(0))
      if (isOp(',')) i++
    }
    expect(close)
    return items
  }
  const primary = (): Expr => {
    const t = toks[i++]
    if (!t) return fail(`unexpected end in: ${src}`)
    let node: Expr
    if (t.t === 'num' || t.t === 'str') node = { k: 'lit', v: t.v }
    else if (t.t === 'op' && t.v === '(') {
      node = expr(0)
      expect(')')
    } else if (t.t === 'op' && t.v === '[') node = { k: 'list', items: commaList(']') }
    else if (t.t === 'op' && t.v === '-') node = { k: 'neg', a: primary() }
    else if (t.t === 'id' && t.v === 'not') node = { k: 'not', a: expr(3) }
    else if (t.t === 'id' && Object.hasOwn(LITERALS, t.v)) node = { k: 'lit', v: LITERALS[t.v] }
    else if (t.t === 'id') node = { k: 'name', v: t.v }
    else return fail(`unexpected ${t.v} in: ${src}`)
    for (;;) {
      if (isOp('[')) {
        i++
        const idx = expr(0)
        expect(']')
        node = { k: 'index', a: node, i: idx }
      } else if (isOp('(') && node.k === 'name') {
        i++
        node = { k: 'call', f: node.v, args: commaList(')') }
      } else return node
    }
  }
  const expr = (min: number): Expr => {
    let left = primary()
    for (;;) {
      const t = toks[i]
      const p = t && (t.t === 'op' || t.t === 'id') ? PREC[t.v] : undefined
      if (t === undefined || p === undefined || p <= min) return left
      i++
      left = { k: 'bin', op: String(t.v), a: left, b: expr(p) }
    }
  }
  const e = expr(0)
  if (i < toks.length) fail(`unexpected text in: ${src}`)
  return e
}

interface Item {
  indent: number
  text: string
  line: number | null
}

const names = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean)

function parse(src: string): Stmt[] {
  const items: Item[] = src
    .split('\n')
    .filter((l) => l.trim() && !l.trim().startsWith('//'))
    .map((l) => {
      const m = l.match(/^(\s*)(.*?)\s*#\s*(\d+)\s*$/)
      return {
        indent: (m?.[1] ?? l.match(/^\s*/)?.[0] ?? '').length,
        text: (m?.[2] ?? l.trim()).replace(/\s+#.*$/, ''),
        line: m?.[3] !== undefined ? Number(m[3]) : null,
      }
    })
  let pos = 0
  const block = (indent: number): Stmt[] => {
    const out: Stmt[] = []
    while (pos < items.length && items[pos]?.indent === indent) {
      const it = items[pos++] as Item
      const body = () => {
        const next = items[pos]
        return next !== undefined && next.indent > indent ? block(next.indent) : []
      }
      let m: RegExpMatchArray | null
      if ((m = it.text.match(/^proc\s+(\w+)\s*\((.*)\)\s*:$/))) out.push({ k: 'proc', name: m[1] ?? '', params: names(m[2] ?? ''), body: body() })
      else if ((m = it.text.match(/^global\s+(.*)$/))) out.push({ k: 'global', names: names(m[1] ?? '') })
      else if ((m = it.text.match(/^(if|elif|while)\s+(.*):$/))) {
        const cond = parseExpr(m[2] ?? '')
        const branch: Branch = { cond, line: it.line, body: body() }
        const prev = out[out.length - 1]
        if (m[1] === 'while') out.push({ k: 'while', cond, line: it.line, body: branch.body })
        else if (m[1] === 'if') out.push({ k: 'if', chain: [branch] })
        else if (prev?.k === 'if') prev.chain.push(branch)
        else fail('elif without if')
      } else if (it.text === 'else:') {
        const prev = out[out.length - 1]
        if (prev?.k !== 'if') fail('else without if')
        else prev.chain.push({ cond: null, line: null, body: body() })
      } else if ((m = it.text.match(/^for\s+(\w+)\s*=\s*(.*?)\s+to\s+(.*):$/)))
        out.push({ k: 'for', v: m[1] ?? '', from: parseExpr(m[2] ?? ''), to: parseExpr(m[3] ?? ''), line: it.line, body: body() })
      else if ((m = it.text.match(/^for\s+(\w+)\s+in\s+(.*):$/))) out.push({ k: 'foreach', v: m[1] ?? '', list: parseExpr(m[2] ?? ''), line: it.line, body: body() })
      else if ((m = it.text.match(/^return(?:\s+(.*))?$/))) out.push({ k: 'return', e: m[1] ? parseExpr(m[1]) : null, line: it.line })
      else if ((m = it.text.match(/^(.+?)(?<![<>!=])=(?!=)\s*(.+)$/))) {
        const target = parseExpr(m[1] ?? '')
        if (target.k !== 'name' && target.k !== 'index') fail(`cannot assign to: ${m[1]}`)
        out.push({ k: 'assign', target, e: parseExpr(m[2] ?? ''), line: it.line })
      }
      else out.push({ k: 'exec', e: parseExpr(it.text), line: it.line })
    }
    return out
  }
  const prog = block(items[0]?.indent ?? 0)
  if (pos < items.length) fail(`bad indentation near: ${items[pos]?.text}`)
  return prog
}

function clone(v: unknown, tick: () => void): unknown {
  tick()
  if (Array.isArray(v)) return v.map((x) => clone(x, tick))
  if (typeof v === 'object' && v !== null) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x, tick)]))
  return v
}

const same = (a: unknown, b: unknown): boolean =>
  Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => same(x, b[i])) : a === b

interface Frame {
  vars: Map<string, unknown>
  globals: Set<string>
}

class Ret {
  constructor(readonly v: unknown) {}
}

/**
 * Runs a step-language program and returns its trace, one frame per executed line.
 * The language has no I/O, imports or host access: the only things a program can touch
 * are its own variables and the builtins below, and every loop, call and allocation is capped.
 * `input` is deep-copied; `entry` is a call such as `bubble(A)`.
 */
export function runStepLang(source: string, input: Record<string, unknown>, entry: string, options: RunOptions = {}): TraceFrame[] {
  const lim = { ...DEFAULTS, ...options }
  try {
    return execute(source, input, entry, lim, new Set(options.hidden))
  } catch (e) {
    if (e instanceof StepLangError) throw e
    if (e instanceof RangeError) throw new StepLangError('program too deeply nested')
    throw e
  }
}

function execute(source: string, input: Record<string, unknown>, entry: string, lim: StepLangLimits, hidden: Set<string>): TraceFrame[] {
  if (source.length > lim.maxSource) fail('program too long')
  const prog = parse(source)
  const entryCall = parseExpr(entry)
  if (entryCall.k !== 'call') fail('the entry must be a call such as main()')

  const procs = new Map<string, Extract<Stmt, { k: 'proc' }>>()
  for (const s of prog) if (s.k === 'proc') procs.set(s.name, s)
  const globals = new Map<string, unknown>(Object.entries(input).map(([k, v]) => [k, structuredClone(v)]))
  const frames: Frame[] = []
  const steps: TraceFrame[] = []
  let stepCount = 0
  let ops = 0
  let cells = 0
  let traceCells = 0

  const tick = () => {
    if (++ops > lim.maxOps) fail('step limit exceeded (infinite loop?)')
  }
  // ponytail: counts allocations, not live cells, so a loop that churns new lists can hit the cap; raise maxCells if lectures need it
  const alloc = (n: number) => {
    cells += n
    if (cells > lim.maxCells) fail('memory limit exceeded')
  }
  const traceTick = () => {
    if (++traceCells > lim.maxTraceCells) fail('memory limit exceeded (trace too large)')
  }
  const copyIn = (v: unknown) => (Array.isArray(v) ? clone(v, () => alloc(1)) : v)

  const top = () => frames[frames.length - 1] as Frame
  const record = (line: number | null, extra?: [string, unknown]) => {
    if (++stepCount > lim.maxSteps) fail('step limit exceeded (infinite loop?)')
    if (line === null) return
    const merged = new Map([...globals, ...top().vars])
    if (extra) merged.set(...extra)
    const vars = Object.fromEntries([...merged].filter(([k]) => !hidden.has(k)).map(([k, v]) => [k, clone(v, traceTick)]))
    const last = steps[steps.length - 1]
    if (last?.line === line) last.vars = vars
    else steps.push({ line, vars })
  }
  const lookup = (name: string): unknown => {
    const f = top()
    if (!f.globals.has(name) && f.vars.has(name)) return f.vars.get(name)
    if (globals.has(name)) return globals.get(name)
    return fail(`undefined variable ${name}`)
  }
  const store = (name: string, v: unknown) => {
    const f = top()
    if (f.globals.has(name)) globals.set(name, v)
    else f.vars.set(name, v)
  }
  const num = (v: unknown): number => (typeof v === 'number' ? v : fail('expected a number'))
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : fail('indexing a non-list'))
  const at = (a: unknown, i: unknown): number => {
    const arr = list(a)
    if (typeof i !== 'number' || !Number.isInteger(i) || i < 1 || i > arr.length) fail(`index ${String(i)} out of range 1..${arr.length}`)
    return (i as number) - 1
  }
  const extreme = (sign: number) => (a: unknown, skip?: unknown) => {
    const arr = list(a)
    let best = 0
    arr.forEach((x, i) => {
      if (skip !== undefined && list(skip)[i]) return
      if (best === 0 || sign * (num(x) - num(arr[best - 1])) < 0) best = i + 1
    })
    return best
  }
  const builtins = new Map<string, (...args: unknown[]) => unknown>([
    ['len', (a) => list(a).length],
    ['floor', (x) => Math.floor(num(x))],
    ['min', (...xs) => Math.min(...xs.map(num))],
    ['max', (...xs) => Math.max(...xs.map(num))],
    ['argmin', extreme(1)],
    ['argmax', extreme(-1)],
    ['copy', (a, i, j) => {
      const arr = list(a)
      const out = arr.slice(num(i) - 1, num(j))
      alloc(out.length + 1)
      return out.map(copyIn)
    }],
    ['newlist', (n, v) => {
      const size = num(n)
      if (!Number.isInteger(size) || size < 0) fail('newlist needs a count of 0 or more')
      alloc(size * (Array.isArray(v) ? v.length + 1 : 1) + 1)
      return Array.from({ length: size }, () => clone(v, () => undefined))
    }],
    ['swap', (a, i, j) => {
      const arr = list(a)
      const x = at(arr, i)
      const y = at(arr, j)
      ;[arr[x], arr[y]] = [arr[y], arr[x]]
    }],
    ['append', (a, x) => void (alloc(1), list(a).push(copyIn(x)))],
    ['enqueue', (a, x) => void (alloc(1), list(a).push(copyIn(x)))],
    ['dequeue', (a) => (list(a).length ? list(a).shift() : fail('dequeue from empty queue'))],
  ])

  const compare = (op: string, a: unknown, b: unknown): boolean => {
    if (!((typeof a === 'number' && typeof b === 'number') || (typeof a === 'string' && typeof b === 'string'))) fail(`cannot compare with ${op}`)
    const x = a as number
    const y = b as number
    return op === '<' ? x < y : op === '<=' ? x <= y : op === '>' ? x > y : x >= y
  }
  const binary = (op: string, a: unknown, b: unknown): unknown => {
    if (op === '==') return same(a, b)
    if (op === '!=') return !same(a, b)
    if (op === '<' || op === '<=' || op === '>' || op === '>=') return compare(op, a, b)
    if (op === '+' && typeof a === 'string' && typeof b === 'string') {
      if (a.length + b.length > lim.maxString) fail('memory limit exceeded')
      return a + b
    }
    const x = num(a)
    const y = num(b)
    if (op === '+') return x + y
    if (op === '-') return x - y
    if (op === '*') return x * y
    if (y === 0) fail('division by zero')
    return x / y
  }

  const ev = (n: Expr): unknown => {
    tick()
    switch (n.k) {
      case 'lit': return n.v
      case 'name': return lookup(n.v)
      case 'list': {
        alloc(n.items.length + 1)
        return n.items.map((x) => copyIn(ev(x)))
      }
      case 'neg': return -num(ev(n.a))
      case 'not': return !ev(n.a)
      case 'index': {
        const a = ev(n.a)
        return list(a)[at(a, ev(n.i))]
      }
      case 'call': {
        const args = n.args.map(ev)
        const builtin = builtins.get(n.f)
        if (builtin) return builtin(...args)
        const p = procs.get(n.f)
        return p ? callProc(p, args) : fail(`unknown procedure ${n.f}`)
      }
      case 'bin': {
        if (n.op === 'and') return ev(n.a) && ev(n.b)
        if (n.op === 'or') return ev(n.a) || ev(n.b)
        return binary(n.op, ev(n.a), ev(n.b))
      }
    }
  }

  const exec = (stmts: Stmt[]): Ret | undefined => {
    for (const s of stmts) {
      const r = execOne(s)
      if (r) return r
    }
    return undefined
  }
  const execOne = (s: Stmt): Ret | undefined => {
    tick()
    switch (s.k) {
      case 'proc': return undefined
      case 'global':
        for (const nm of s.names) top().globals.add(nm)
        return undefined
      case 'assign': {
        const v = copyIn(ev(s.e))
        if (s.target.k === 'name') store(s.target.v, v)
        else if (s.target.k === 'index') {
          const a = ev(s.target.a)
          list(a)[at(a, ev(s.target.i))] = v
        }
        record(s.line)
        return undefined
      }
      case 'exec':
        ev(s.e)
        record(s.line)
        return undefined
      case 'return': {
        const v = s.e ? ev(s.e) : null
        record(s.line, ['return', v])
        return new Ret(v)
      }
      case 'if':
        for (const br of s.chain) {
          if (br.cond === null) return exec(br.body)
          const c = ev(br.cond)
          record(br.line)
          if (c) return exec(br.body)
        }
        return undefined
      case 'while':
        for (;;) {
          const c = ev(s.cond)
          record(s.line)
          if (!c) return undefined
          const r = exec(s.body)
          if (r) return r
        }
      case 'for': {
        const to = num(ev(s.to))
        for (let i = num(ev(s.from)); i <= to; i++) {
          tick()
          store(s.v, i)
          record(s.line)
          const r = exec(s.body)
          if (r) return r
        }
        return undefined
      }
      case 'foreach':
        for (const x of [...list(ev(s.list))]) {
          store(s.v, x)
          record(s.line)
          const r = exec(s.body)
          if (r) return r
        }
        return undefined
    }
  }
  const callProc = (p: Extract<Stmt, { k: 'proc' }>, args: unknown[]): unknown => {
    if (frames.length > lim.maxDepth) fail('recursion too deep')
    frames.push({ vars: new Map(p.params.map((nm, i) => [nm, args[i]])), globals: new Set() })
    const r = exec(p.body)
    frames.pop()
    return r ? r.v : null
  }

  frames.push({ vars: new Map(), globals: new Set() })
  ev(entryCall)
  return steps
}
