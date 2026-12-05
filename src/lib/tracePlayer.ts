export interface TraceFrame {
  line?: number
  at?: string
  vars: Record<string, unknown>
}

export type LineMap = Record<string, number>

export function parseRecords(trace: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = []
  for (const text of trace.split('\n')) {
    if (!text.trim()) continue
    try {
      const v: unknown = JSON.parse(text)
      if (typeof v === 'object' && v !== null) out.push(v as Record<string, unknown>)
    } catch {
      continue
    }
  }
  return out
}

export function parseFrames(trace: string): TraceFrame[] {
  const frames: TraceFrame[] = []
  for (const { line, at, vars } of parseRecords(trace)) {
    const frame: TraceFrame = { vars: typeof vars === 'object' && vars !== null ? (vars as Record<string, unknown>) : {} }
    if (typeof line === 'number') frame.line = line
    else if (typeof at === 'string') frame.at = at
    else continue
    frames.push(frame)
  }
  return frames
}

export function parseLineMap(trace: string): LineMap {
  const map: LineMap = {}
  for (const { map: m } of parseRecords(trace)) {
    if (typeof m !== 'object' || m === null) continue
    for (const [label, line] of Object.entries(m)) if (typeof line === 'number') map[label] = line
  }
  return map
}

export function activeLine(frame: TraceFrame | undefined, map: LineMap, lineCount: number): number | null {
  if (!frame) return null
  const line = frame.line ?? (frame.at !== undefined ? map[frame.at] : undefined)
  return line !== undefined && line >= 1 && line <= lineCount ? line : null
}

export interface PlayerState {
  index: number
  playing: boolean
  speed: number
  count: number
}

export type PlayerAction =
  | { type: 'step'; by: number }
  | { type: 'seek'; to: number }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'speed'; value: number }
  | { type: 'tick' }
  | { type: 'load'; count: number }

export function initPlayer(count: number): PlayerState {
  return { index: 0, playing: false, speed: 1, count }
}

function at(state: PlayerState, to: number): PlayerState {
  const index = Math.min(Math.max(Math.round(to), 0), Math.max(state.count - 1, 0))
  return { ...state, index, playing: state.playing && index < state.count - 1 }
}

export function playerReducer(state: PlayerState, action: PlayerAction): PlayerState {
  switch (action.type) {
    case 'step':
      return at(state, state.index + action.by)
    case 'seek':
      return at(state, action.to)
    case 'tick':
      return at(state, state.index + 1)
    case 'play':
      if (state.count === 0) return state
      return state.index >= state.count - 1 ? { ...state, index: 0, playing: true } : { ...state, playing: true }
    case 'pause':
      return { ...state, playing: false }
    case 'speed':
      return { ...state, speed: action.value }
    case 'load':
      return action.count === state.count ? state : at({ ...state, count: action.count }, state.index)
  }
}
