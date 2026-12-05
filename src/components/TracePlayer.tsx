import { useTracePlayer } from '../hooks/useTracePlayer'
import { activeLine } from '../lib/tracePlayer'
import type { LineMap, TraceFrame } from '../lib/tracePlayer'

const SPEEDS = [0.5, 1, 2, 4]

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
