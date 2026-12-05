import { useTracePlayer } from '../hooks/useTracePlayer'
import { activeLine } from '../lib/tracePlayer'
import type { LineMap, TraceFrame } from '../lib/tracePlayer'
import type { Graph } from '../lib/graphTraces'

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

interface TracePlayerProps {
  code: string
  frames: TraceFrame[]
  map: LineMap
  graph?: Graph
}

export function TracePlayer({ code, frames, map, graph }: TracePlayerProps) {
  const { state, dispatch } = useTracePlayer(frames.length)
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
      {frame && isNumbers(frame.vars.a) && <Bars values={frame.vars.a} compare={frame.vars.compare} swap={frame.vars.swap} />}
      <div className="trace-player-vars">
        {frame &&
          Object.entries(frame.vars).map(([name, value]) => (
            <span key={name}>
              {name} = {JSON.stringify(value)}
            </span>
          ))}
      </div>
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
