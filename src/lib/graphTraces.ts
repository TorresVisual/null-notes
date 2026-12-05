import { parseRecords } from './tracePlayer'

export interface Graph {
  nodes: string[]
  edges: [number, number, number][]
}

export type GraphAlgo = 'bfs' | 'dfs' | 'dijkstra'

export interface GraphSpec {
  algo: GraphAlgo
  start: string
  edges: string
}

type Line = [label: string | null, text: string]

const CODE: Record<GraphAlgo, Line[]> = {
  bfs: [
    ['start', 'bfs(G, s)'],
    [null, '  visit s; queue = [s]'],
    [null, '  while queue is not empty'],
    ['pop', '    u = dequeue'],
    [null, '    for each neighbour v of u'],
    ['visit', '      if v is new: visit v; enqueue v'],
    ['done', '  return visited'],
  ],
  dfs: [
    ['start', 'dfs(G, s)'],
    [null, '  stack = [s]'],
    [null, '  while stack is not empty'],
    ['pop', '    u = pop'],
    [null, '    if u is new'],
    ['visit', '      visit u; push its new neighbours'],
    ['done', '  return visited'],
  ],
  dijkstra: [
    ['start', 'dijkstra(G, s)'],
    [null, '  dist[s] = 0; pq = [s]'],
    [null, '  while pq is not empty'],
    ['pop', '    u = extract-min; settle u'],
    [null, '    for each edge (u, v, w)'],
    ['relax', '      if dist[u] + w < dist[v]: dist[v] = dist[u] + w; push v'],
    ['done', '  return dist'],
  ],
}

export function parseGraph(text: string): Graph {
  const nodes: string[] = []
  const edges: [number, number, number][] = []
  const id = (name: string) => {
    let i = nodes.indexOf(name)
    if (i < 0) i = nodes.push(name) - 1
    return i
  }
  for (const token of text.split(/[,\n]+/).map((t) => t.trim()).filter(Boolean)) {
    const m = /^([^-:\s]+)(?:-([^-:\s]+)(?::(\S+))?)?$/.exec(token)
    if (!m) throw new Error(`cannot read "${token}": write A-B or A-B:3`)
    const [, from = '', to, w] = m
    const weight = w === undefined ? 1 : Number(w)
    if (!Number.isFinite(weight) || weight < 0) throw new Error(`"${token}": the weight must be a number, 0 or more`)
    const a = id(from)
    if (to !== undefined) edges.push([a, id(to), weight])
  }
  if (nodes.length === 0) throw new Error('the graph has no nodes')
  return { nodes, edges }
}

function neighbours(g: Graph, u: number): [number, number][] {
  const out: [number, number][] = []
  for (const [a, b, w] of g.edges) {
    if (a === u) out.push([b, w])
    else if (b === u) out.push([a, w])
  }
  return out.sort((x, y) => x[0] - y[0])
}

// Floyd-Warshall, so the check does not share logic with the traversals it checks.
export function referenceDistances(g: Graph, start: number): (number | null)[] {
  const n = g.nodes.length
  const d = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)))
  const set = (i: number, j: number, w: number) => {
    const row = d[i]
    if (row && w < (row[j] ?? Infinity)) row[j] = w
  }
  for (const [a, b, w] of g.edges) {
    set(a, b, w)
    set(b, a, w)
  }
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) set(i, j, (d[i]?.[k] ?? Infinity) + (d[k]?.[j] ?? Infinity))
  return (d[start] ?? []).map((x) => (Number.isFinite(x) ? x : null))
}

export function graphSource(spec: GraphSpec): string {
  const sort = CODE[spec.algo]
  if (!sort) throw new Error(`unknown algorithm: ${spec.algo}`)
  const g = parseGraph(spec.edges)
  const s = g.nodes.indexOf(spec.start)
  if (s < 0) throw new Error(`start node "${spec.start}" is not in the graph`)
  const n = g.nodes.length
  const visited = Array<number>(n).fill(0)
  const dist: (number | null)[] = Array<number | null>(n).fill(null)
  const frontier: number[] = [s]
  const weighted = spec.algo === 'dijkstra'
  const records: unknown[] = [{ graph: spec }]
  const emit = (at: string, cur: number | null = null, edge: number[] | null = null) => {
    const vars: Record<string, unknown> = { visited: [...visited], frontier: frontier.map((i) => g.nodes[i]), cur, edge }
    if (weighted) vars.dist = [...dist]
    records.push({ at, vars })
  }
  const line = Object.fromEntries(sort.flatMap(([label], i) => (label ? [[label, i + 1]] : [])))
  records.push({ map: line })
  const reference = referenceDistances(g, s)
  const checks: unknown[] = [
    { kind: 'visited', var: 'visited' },
    { kind: 'reference', var: 'visited', expected: reference.map((d) => (d === null ? 0 : 1)) },
  ]
  if (weighted) checks.push({ kind: 'reference', var: 'dist', expected: reference })
  records.push({ check: checks })

  if (weighted) dist[s] = 0
  else if (spec.algo === 'bfs') visited[s] = 1
  emit('start')
  if (spec.algo === 'bfs') {
    while (frontier.length) {
      const u = frontier.shift() ?? 0
      emit('pop', u)
      for (const [v] of neighbours(g, u)) {
        if (visited[v]) continue
        visited[v] = 1
        frontier.push(v)
        emit('visit', u, [u, v])
      }
    }
  } else if (spec.algo === 'dfs') {
    while (frontier.length) {
      const u = frontier.pop() ?? 0
      emit('pop', u)
      if (visited[u]) continue
      visited[u] = 1
      for (const [v] of neighbours(g, u).reverse()) if (!visited[v]) frontier.push(v)
      emit('visit', u)
    }
  } else {
    while (frontier.length) {
      const key = (i: number) => dist[i] ?? Infinity
      const u = frontier.reduce((best, i) => (key(i) < key(best) || (key(i) === key(best) && i < best) ? i : best))
      frontier.splice(frontier.indexOf(u), 1)
      visited[u] = 1
      emit('pop', u)
      for (const [v, w] of neighbours(g, u)) {
        if ((dist[u] ?? 0) + w < key(v)) {
          dist[v] = (dist[u] ?? 0) + w
          if (!frontier.includes(v)) frontier.push(v)
          emit('relax', u, [u, v])
        }
      }
    }
  }
  emit('done')
  return [sort.map(([, text]) => text).join('\n'), '--- trace', ...records.map((r) => JSON.stringify(r))].join('\n')
}

export function parseGraphSpec(trace: string): GraphSpec | null {
  for (const { graph } of parseRecords(trace)) {
    const g = graph as Partial<GraphSpec> | null | undefined
    if (g && typeof g.algo === 'string' && g.algo in CODE && typeof g.start === 'string' && typeof g.edges === 'string') {
      return { algo: g.algo as GraphAlgo, start: g.start, edges: g.edges }
    }
  }
  return null
}

export const GRAPH_ALGOS = Object.keys(CODE) as GraphAlgo[]
