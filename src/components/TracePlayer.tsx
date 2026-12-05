import { useTracePlayer } from '../hooks/useTracePlayer'
import { activeLine } from '../lib/tracePlayer'
import type { LineMap, TraceFrame } from '../lib/tracePlayer'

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

interface TracePlayerProps {
  code: string
  frames: TraceFrame[]
  map: LineMap
}

export function TracePlayer({ code, frames, map }: TracePlayerProps) {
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
