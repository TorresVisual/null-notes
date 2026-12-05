import type { TraceFrame } from './tracePlayer'

function parseGuess(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text.trim()
  }
}

/** Share of the next frame's variables the guess matches exactly, or null on the last frame. */
export function scorePrediction(frames: TraceFrame[], index: number, guess: Record<string, string>): number | null {
  const next = frames[index + 1]
  if (!next) return null
  const names = Object.keys(next.vars)
  if (names.length === 0) return 1
  const right = names.filter((n) => n in guess && JSON.stringify(parseGuess(guess[n] ?? '')) === JSON.stringify(next.vars[n]))
  return right.length / names.length
}
