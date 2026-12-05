import { useState } from 'react'
import { useTracePlayer } from '../hooks/useTracePlayer'
import { activeLine } from '../lib/tracePlayer'
import { scorePrediction } from '../lib/predictStep'
import type { LineMap, TraceFrame } from '../lib/tracePlayer'
import type { Graph } from '../lib/graphTraces'
import { isTree } from '../lib/treeTraces'
import type { Tree } from '../lib/treeTraces'
import { dpHeaders, isCells, isTable } from '../lib/dpTraces'
import type { DpSpec, Table } from '../lib/dpTraces'

const SPEEDS = [0.5, 1, 2, 4]

const isNumbers = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => typeof x === 'number')

function Bars({ values, compare, swap }: { values: number[]; compare: unknown; swap: unknown }) {
  const max = Math.max(...values, 1)
  const marked = (v: unknown, i: number) => isNumbers(v) && v.includes(i)
  return (
    <div className="trace-player-bars" aria-hidden="true">
      {values.map((v, i) => (
        <div
          key={i}
          className={marked(swap, i) ? 'trace-player-bar swap' : marked(compare, i) ? 'trace-player-bar compare' : 'trace-player-bar'}
          style={{ height: `${Math.max((v / max) * 100, 2)}%` }}
        />
      ))}
    </div>
  )
}

function GraphView({ graph, vars }: { graph: Graph; vars: Record<string, unknown> }) {
  const n = graph.nodes.length
  const pos = graph.nodes.map((_, i) => ({
    x: 100 + 80 * Math.cos((2 * Math.PI * i) / n - Math.PI / 2),
    y: 100 + 80 * Math.sin((2 * Math.PI * i) / n - Math.PI / 2),
  }))
  const visited = Array.isArray(vars.visited) ? vars.visited : []
  const dist = Array.isArray(vars.dist) ? vars.dist : null
  const edge = Array.isArray(vars.edge) ? vars.edge : []
  const weighted = graph.edges.some(([, , w]) => w !== 1)
  return (
    <svg className="trace-player-graph" viewBox="0 0 200 200" aria-hidden="true">
      {graph.edges.map(([a, b, w], i) => {
        const p = pos[a]
        const q = pos[b]
        if (!p || !q) return null
        const on = edge.includes(a) && edge.includes(b)
        return (
          <g key={i} className={on ? 'graph-edge on' : 'graph-edge'}>
            <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} />
            {weighted && (
              <text x={(p.x + q.x) / 2} y={(p.y + q.y) / 2}>
                {w}
              </text>
            )}
          </g>
        )
      })}
      {graph.nodes.map((name, i) => {
        const p = pos[i]
        if (!p) return null
        const cls = vars.cur === i ? 'graph-node cur' : visited[i] ? 'graph-node seen' : 'graph-node'
        return (
          <g key={name} className={cls}>
            <circle cx={p.x} cy={p.y} r={13} />
            <text x={p.x} y={p.y + 4}>
              {name}
            </text>
            {dist && (
              <text className="graph-dist" x={p.x} y={p.y + 26}>
                {dist[i] === null || dist[i] === undefined ? '∞' : String(dist[i])}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

function TreeView({ tree, cur }: { tree: NonNullable<Tree>; cur: unknown }) {
  const nodes: { key: number; x: number; y: number }[] = []
  const edges: [number, number, number, number][] = []
  let col = 0
  let depth = 0
  const lay = (t: Tree, d: number): { x: number; y: number } | null => {
    if (!t) return null
    depth = Math.max(depth, d)
    const l = lay(t[1], d + 1)
    const me = { x: 14 + 28 * col++, y: 18 + 36 * d }
    nodes.push({ key: t[0], ...me })
    for (const c of [l, lay(t[2], d + 1)]) if (c) edges.push([me.x, me.y, c.x, c.y])
    return me
  }
  lay(tree, 0)
  return (
    <svg className="trace-player-tree" viewBox={`0 0 ${28 * col} ${36 * depth + 36}`} style={{ width: 28 * col }} aria-hidden="true">
      {edges.map(([x1, y1, x2, y2], i) => (
        <line key={i} className="tree-edge" x1={x1} y1={y1} x2={x2} y2={y2} />
      ))}
      {nodes.map((n) => (
        <g key={n.key} className={cur === n.key ? 'tree-node cur' : 'tree-node'}>
          <circle cx={n.x} cy={n.y} r={12} />
          <text x={n.x} y={n.y + 4}>
            {n.key}
          </text>
        </g>
      ))}
    </svg>
  )
}

function TableView({ table, cell, deps, spec }: { table: Table; cell: unknown; deps: unknown; spec: DpSpec }) {
  const head = dpHeaders(spec)
  const on = isCells(deps) ? deps : []
  const cur = isCells([cell]) ? (cell as number[]) : null
  return (
    <table className="trace-player-table" aria-hidden="true">
      <thead>
        <tr>
          <th />
          {head.cols.map((c, j) => (
            <th key={j}>{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.map((row, i) => (
          <tr key={i}>
            <th>{head.rows[i]}</th>
            {row.map((v, j) => (
              <td
                key={j}
                className={cur && cur[0] === i && cur[1] === j ? 'dp-cell cur' : on.some(([r, c]) => r === i && c === j) ? 'dp-cell dep' : 'dp-cell'}
              >
                {v ?? ''}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

interface TracePlayerProps {
  code: string
  frames: TraceFrame[]
  map: LineMap
  graph?: Graph
  dp?: DpSpec
  onPredict?: (frame: number, answer: string, score: number) => void
}

export function TracePlayer({ code, frames, map, graph, dp, onPredict }: TracePlayerProps) {
  const { state, dispatch } = useTracePlayer(frames.length)
  const [predicting, setPredicting] = useState(false)
  const [guess, setGuess] = useState<Record<string, string>>({})
  const [scored, setScored] = useState<{ index: number; score: number } | null>(null)
  const frame = frames[state.index]
  const lines = code.split('\n')
  const active = activeLine(frame, map, lines.length)

  return (
    <div className="trace-player">
      <pre>
        {lines.map((text, i) => (
          <div key={i} className={active === i + 1 ? 'trace-player-line active' : 'trace-player-line'}>
            {text || ' '}
          </div>
        ))}
      </pre>
      {frame && graph && <GraphView graph={graph} vars={frame.vars} />}
      {frame && dp && isTable(frame.vars.table) && (
        <TableView table={frame.vars.table} cell={frame.vars.cell} deps={frame.vars.deps} spec={dp} />
      )}
      {frame && isTree(frame.vars.tree) && frame.vars.tree && <TreeView tree={frame.vars.tree} cur={frame.vars.cur} />}
      {frame && isNumbers(frame.vars.a) && <Bars values={frame.vars.a} compare={frame.vars.compare} swap={frame.vars.swap} />}
      <div className="trace-player-vars">
        {frame &&
          Object.entries(frame.vars).map(([name, value]) => (
            <span key={name}>
              {name} = {JSON.stringify(value)}
            </span>
          ))}
      </div>
      {predicting && frame && state.index < frames.length - 1 && (
        <div className="trace-player-predict">
          <span>Predict the next step</span>
          {Object.entries(frame.vars).map(([name, value]) => (
            <label key={name}>
              {name} =
              <input
                aria-label={`Predict ${name}`}
                value={guess[name] ?? JSON.stringify(value)}
                disabled={scored?.index === state.index}
                onChange={(e) => setGuess({ ...guess, [name]: e.target.value })}
              />
            </label>
          ))}
          {scored?.index === state.index ? (
            <>
              <span role="status">{Math.round(scored.score * 100)}% correct</span>
              <button
                type="button"
                onClick={() => {
                  setGuess({})
                  dispatch({ type: 'step', by: 1 })
                }}
              >
                Next step
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                const full = Object.fromEntries(Object.entries(frame.vars).map(([n, v]) => [n, guess[n] ?? JSON.stringify(v)]))
                const score = scorePrediction(frames, state.index, full)
                if (score === null) return
                setScored({ index: state.index, score })
                onPredict?.(state.index, JSON.stringify(full), score)
              }}
            >
              Check
            </button>
          )}
        </div>
      )}
      <div className="trace-player-controls">
        <button type="button" aria-label="Previous step" onClick={() => dispatch({ type: 'step', by: -1 })}>
          ‹
        </button>
        <button
          type="button"
          aria-label={state.playing ? 'Pause' : 'Play'}
          onClick={() => dispatch({ type: state.playing ? 'pause' : 'play' })}
        >
          {state.playing ? '❚❚' : '▶'}
        </button>
        <button type="button" aria-label="Next step" onClick={() => dispatch({ type: 'step', by: 1 })}>
          ›
        </button>
        <input
          type="range"
          aria-label="Scrub"
          min={0}
          max={frames.length - 1}
          value={state.index}
          onChange={(e) => dispatch({ type: 'seek', to: Number(e.target.value) })}
        />
        <span>
          {state.index + 1} / {frames.length}
        </span>
        {onPredict && (
          <button
            type="button"
            aria-pressed={predicting}
            onClick={() => {
              setPredicting(!predicting)
              setGuess({})
              dispatch({ type: 'pause' })
            }}
          >
            Predict
          </button>
        )}
        <select
          aria-label="Speed"
          value={state.speed}
          onChange={(e) => dispatch({ type: 'speed', value: Number(e.target.value) })}
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
